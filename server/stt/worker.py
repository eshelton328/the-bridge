"""Local streaming STT worker for the-bridge.

Runs Voxtral Mini 4B Realtime (4-bit MLX) on Apple Silicon over a local
127.0.0.1 WebSocket endpoint (`/v1/stt`) with lazy loading and automatic idle
unloading so the Mac stays light when the owner is not dictating (d-112).

Wire protocol (`/v1/stt`):
- Client sends binary frames: 16 kHz mono Int16 little-endian PCM.
- Client sends JSON frames:
    {"type": "start", "delayMs": 240}
    {"type": "stop"}
- Server sends JSON frames:
    {"type": "loading"}
    {"type": "ready", "model": "..."}
    {"type": "delta", "text": "..."}
    {"type": "final", "text": "..."}
    {"type": "error", "code": "...", "message": "..."}

Never logs audio content or transcribed text.
"""

from __future__ import annotations

import argparse
import asyncio
import gc
import json
import logging
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import numpy as np
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s stt-worker %(message)s")
log = logging.getLogger("stt-worker")

DEFAULT_MODEL = os.environ.get(
    "BRIDGE_STT_MODEL", "mlx-community/Voxtral-Mini-4B-Realtime-2602-4bit"
)
DEFAULT_DELAY_MS = int(os.environ.get("BRIDGE_STT_DELAY_MS", "240"))
DEFAULT_IDLE_SECONDS = int(os.environ.get("BRIDGE_STT_IDLE_SECONDS", "900"))
MAX_CHUNK_BYTES = 65_536

# Lightweight, zero-latency normalization for workspace terms Voxtral occasionally splits or misspells.
TERM_FIXUPS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bwork\s+tree(s?)\b", re.IGNORECASE), r"worktree\1"),
    (re.compile(r"\bHanno\b"), "Hono"),
    (re.compile(r"\bherder\b", re.IGNORECASE), "herdr"),
    (re.compile(r"\b(?:in\s+cc|ncc|n\.c\.c\.)\s*1701\b", re.IGNORECASE), "ncc-1701"),
    (re.compile(r"\bthe\s+Bridge\b"), "the-bridge"),
    (re.compile(r"\bnpm\s+verify\b", re.IGNORECASE), "pnpm verify"),
    (re.compile(r"\bp\.?\s*n\.?\s*p\.?\s*m\.?\b", re.IGNORECASE), "pnpm"),
    (re.compile(r"\bTan\s+[Ss]tack\b"), "TanStack"),
    (re.compile(r"\bAirPod\s+switch\b"), "AirPods switch"),
)


def normalize_terms(text: str) -> str:
    result = text
    for pattern, replacement in TERM_FIXUPS:
        result = pattern.sub(replacement, result)
    return result.strip()


class ModelManager:
    """Lazy-loads the MLX model on first dictation and unloads it after idle timeout."""

    def __init__(self, model_id: str, idle_seconds: int) -> None:
        self.model_id = model_id
        self.idle_seconds = idle_seconds
        self._model: Any = None
        self._lock = asyncio.Lock()
        self._active_sessions = 0
        self._last_used = 0.0
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stt-mlx")

    @property
    def loaded(self) -> bool:
        return self._model is not None

    async def acquire(self) -> Any:
        async with self._lock:
            self._active_sessions += 1
            try:
                if self._model is None:
                    t0 = time.perf_counter()
                    loop = asyncio.get_running_loop()
                    self._model = await loop.run_in_executor(self._executor, self._load_sync)
                    log.info("model loaded in %.2fs", time.perf_counter() - t0)
                self._last_used = time.monotonic()
                return self._model
            except Exception:
                self._active_sessions = max(0, self._active_sessions - 1)
                raise

    async def release(self) -> None:
        async with self._lock:
            self._active_sessions = max(0, self._active_sessions - 1)
            self._last_used = time.monotonic()

    async def maybe_unload_idle(self) -> None:
        if self.idle_seconds <= 0:
            return
        async with self._lock:
            if (
                self._model is not None
                and self._active_sessions == 0
                and (time.monotonic() - self._last_used) >= self.idle_seconds
            ):
                loop = asyncio.get_running_loop()
                await loop.run_in_executor(self._executor, self._unload_sync)
                log.info("model unloaded after idle timeout")

    def _load_sync(self) -> Any:
        from mlx_audio.stt.utils import load_model

        return load_model(self.model_id)

    def _unload_sync(self) -> None:
        import mlx.core as mx

        self._model = None
        gc.collect()
        mx.clear_cache()

    async def run(self, fn: Any, *args: Any) -> Any:
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(self._executor, fn, *args)


def create_app(model_id: str = DEFAULT_MODEL, idle_seconds: int = DEFAULT_IDLE_SECONDS) -> FastAPI:
    manager = ModelManager(model_id=model_id, idle_seconds=idle_seconds)
    session_semaphore = asyncio.Semaphore(1)
    app = FastAPI(title="the-bridge local STT worker")

    @app.on_event("startup")
    async def start_reaper() -> None:
        async def reaper() -> None:
            while True:
                await asyncio.sleep(30)
                await manager.maybe_unload_idle()

        app.state.reaper_task = asyncio.create_task(reaper())

    @app.on_event("shutdown")
    async def stop_reaper() -> None:
        task = getattr(app.state, "reaper_task", None)
        if task is not None:
            task.cancel()

    @app.get("/health")
    async def health() -> dict[str, Any]:
        return {
            "ok": True,
            "model": model_id,
            "loaded": manager.loaded,
        }

    @app.websocket("/v1/stt")
    async def stt_stream(ws: WebSocket) -> None:
        await ws.accept()
        if session_semaphore.locked():
            await ws.send_json(
                {"type": "error", "code": "busy", "message": "another dictation session is active"}
            )
            await ws.close(code=1013)
            return

        async with session_semaphore:
            await _handle_session(ws, manager, model_id)

    return app


async def _handle_session(ws: WebSocket, manager: ModelManager, model_id: str) -> None:
    delay_ms = DEFAULT_DELAY_MS
    pending_audio: list[np.ndarray] = []
    stop_requested = False

    # Wait briefly for an optional "start" control frame, or accept immediate audio frames.
    # Simultaneously warm the model so cold start overlaps with early audio capture.
    if not manager.loaded:
        await ws.send_json({"type": "loading"})

    load_task = asyncio.create_task(manager.acquire())
    model: Any = None
    sess: Any = None
    pieces: list[str] = []

    try:
        # While loading, keep draining incoming WebSocket frames so no audio is dropped.
        while not load_task.done():
            recv_task = asyncio.create_task(ws.receive())
            done, _ = await asyncio.wait(
                {load_task, recv_task}, return_when=asyncio.FIRST_COMPLETED
            )
            if recv_task in done:
                msg = recv_task.result()
                if msg.get("type") == "websocket.disconnect":
                    load_task.cancel()
                    return
                if msg.get("bytes") is not None:
                    raw: bytes = msg["bytes"]
                    if len(raw) > MAX_CHUNK_BYTES:
                        await ws.send_json(
                            {"type": "error", "code": "audio-too-large", "message": "audio frame too large"}
                        )
                        return
                    if raw:
                        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                        pending_audio.append(samples)
                elif msg.get("text") is not None:
                    ctrl = _parse_control(msg["text"])
                    if ctrl is None:
                        await ws.send_json(
                            {"type": "error", "code": "bad-message", "message": "invalid control message"}
                        )
                        return
                    if ctrl["type"] == "start" and "delayMs" in ctrl:
                        delay_ms = int(ctrl["delayMs"])
                    elif ctrl["type"] == "stop":
                        stop_requested = True
            else:
                recv_task.cancel()
                try:
                    await recv_task
                except (asyncio.CancelledError, WebSocketDisconnect):
                    pass

        model = await load_task
        sess = await manager.run(
            lambda: model.create_streaming_session(transcription_delay_ms=delay_ms)
        )
        await ws.send_json({"type": "ready", "model": model_id})

        # Flush any buffered audio captured during cold start.
        if pending_audio:
            buffered = np.concatenate(pending_audio)
            pending_audio.clear()
            deltas = await manager.run(_feed_and_step, sess, buffered)
            for delta in deltas:
                pieces.append(delta)
                await ws.send_json({"type": "delta", "text": delta})

        while not stop_requested:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                return
            if msg.get("bytes") is not None:
                raw = msg["bytes"]
                if len(raw) > MAX_CHUNK_BYTES:
                    await ws.send_json(
                        {"type": "error", "code": "audio-too-large", "message": "audio frame too large"}
                    )
                    return
                if not raw:
                    continue
                samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                deltas = await manager.run(_feed_and_step, sess, samples)
                for delta in deltas:
                    pieces.append(delta)
                    await ws.send_json({"type": "delta", "text": delta})
            elif msg.get("text") is not None:
                ctrl = _parse_control(msg["text"])
                if ctrl is None:
                    await ws.send_json(
                        {"type": "error", "code": "bad-message", "message": "invalid control message"}
                    )
                    return
                if ctrl["type"] == "start":
                    # Already started; ignore duplicate start if delay matches.
                    continue
                if ctrl["type"] == "stop":
                    stop_requested = True

        # Flush trailing tokens cleanly.
        tail_deltas = await manager.run(_finish_session, sess)
        for delta in tail_deltas:
            pieces.append(delta)
            await ws.send_json({"type": "delta", "text": delta})

        final_text = normalize_terms("".join(pieces))
        await ws.send_json({"type": "final", "text": final_text})
    except WebSocketDisconnect:
        return
    except Exception:
        log.exception("stt session error")
        try:
            await ws.send_json(
                {"type": "error", "code": "worker-failed", "message": "speech transcription failed"}
            )
        except Exception:
            pass
    finally:
        if sess is not None:
            await manager.run(_clear_mlx_cache)
        if model is not None:
            await manager.release()


def _parse_control(raw_text: str) -> dict[str, Any] | None:
    try:
        data = json.loads(raw_text)
    except Exception:
        return None
    if not isinstance(data, dict):
        return None
    msg_type = data.get("type")
    if msg_type == "stop":
        return {"type": "stop"}
    if msg_type == "start":
        delay = data.get("delayMs")
        if delay is not None:
            if not isinstance(delay, int) or delay < 80 or delay > 2400:
                return None
            return {"type": "start", "delayMs": delay}
        return {"type": "start"}
    return None


def _feed_and_step(sess: Any, samples: np.ndarray) -> list[str]:
    sess.feed(samples)
    out: list[str] = []
    for delta in sess.step(max_decode_tokens=16):
        if delta:
            out.append(delta)
    return out


def _finish_session(sess: Any) -> list[str]:
    sess.close()
    out: list[str] = []
    while not sess.done:
        for delta in sess.step(max_decode_tokens=16):
            if delta:
                out.append(delta)
    return out


def _clear_mlx_cache() -> None:
    import mlx.core as mx

    mx.clear_cache()


def main() -> None:
    parser = argparse.ArgumentParser(description="the-bridge local streaming STT worker")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("BRIDGE_STT_PORT", "5182")))
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--idle-seconds", type=int, default=DEFAULT_IDLE_SECONDS)
    args = parser.parse_args()

    app = create_app(model_id=args.model, idle_seconds=args.idle_seconds)
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
