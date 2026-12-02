// Live browser speech-to-text client and React hook for the-bridge.
// Uses AudioWorklet (16 kHz mono Int16 PCM) over WebSocket `/api/stt/stream`.
// Hardened for desktop, iPad, and iPhone Safari / Home Screen PWA:
// - creates & resumes AudioContext synchronously inside the user tap gesture
// - sets navigator.audioSession.type = 'play-and-record' when supported
// - falls back from preferred mic constraints to `{ audio: true }`
// - buffers audio captured while the WebSocket or local model warms up
// - stops tracks immediately on stop, unmount, visibilitychange, or pagehide
//   so AirPods revert from HFP and iOS audio never deadlocks.
import { useCallback, useEffect, useRef, useState } from 'react'
import { SttServerMessage } from '@bridge/contract'
import type { ComposerVoiceState } from '@eshelton328/component-library-1701'
import { readsLiveServer } from './dataSource.ts'

export type DictationDraft = {
  /** Base text present before this dictation utterance began. */
  readonly base: string
  /** Streaming text accumulated so far for the active utterance. */
  readonly spoken: string
}

/** Joins the pre-existing draft with newly dictated text, adding one separating space when needed. */
export function mergeDictatedText(base: string, spoken: string): string {
  const cleanSpoken = spoken.replace(/^\s+/, '')
  if (cleanSpoken === '') return base
  if (base === '') return cleanSpoken
  if (/\s$/.test(base)) return `${base}${cleanSpoken}`
  return `${base} ${cleanSpoken}`
}

/** Builds the WebSocket URL for `/api/stt/stream` from `window.location`. */
export function sttSocketUrl(location: Pick<Location, 'protocol' | 'host'> = window.location): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}/api/stt/stream`
}

type AudioSessionLike = {
  type?: string
}

function setAudioSessionType(type: 'play-and-record' | 'auto'): void {
  const nav: unknown = typeof navigator === 'undefined' ? undefined : navigator
  if (typeof nav !== 'object' || nav === null || !('audioSession' in nav)) return
  const session: unknown = Reflect.get(nav, 'audioSession')
  if (typeof session !== 'object' || session === null) return
  try {
    const typed: AudioSessionLike = session
    typed.type = type
  } catch {
    // Some WebKit versions restrict audioSession mutation; ignore cleanly.
  }
}

async function openMicrophone(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined) {
    throw new Error('mic-unsupported')
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
      throw err
    }
    return await navigator.mediaDevices.getUserMedia({ audio: true })
  }
}

function errorLineFor(err: unknown): string {
  if (err instanceof Error && err.message === 'mic-unsupported') {
    return 'Microphone access needs HTTPS or localhost.'
  }
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone access was denied. Allow the microphone in browser settings to dictate.'
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was found on this device.'
    }
    if (err.name === 'NotReadableError') {
      return 'The microphone is busy in another app.'
    }
  }
  return 'Could not start microphone capture.'
}

export type UseDictationOptions = {
  /** Reads the current composer text right when dictation starts. */
  readonly getText: () => string
  /** Updates the composer text as live deltas and final text arrive. */
  readonly onTextChange: (next: string) => void
  /** Enables dictation controls (defaults to `readsLiveServer()`). */
  readonly enabled?: boolean | undefined
  /** Disables starting dictation (for read-only or disabled composers). */
  readonly disabled?: boolean | undefined
  /** Enables the desktop Option+Space toggle shortcut when this composer is active. */
  readonly hotkey?: boolean | undefined
  /** Streaming delay hint in ms (default 240). */
  readonly delayMs?: number | undefined
}

export type DictationControl = {
  /** Current state for the Composer mic button (`undefined` when dictation is disabled/unavailable in fixtures). */
  readonly state: ComposerVoiceState
  /** Quiet status or error line to show below the composer (`undefined` when idle and healthy). */
  readonly line: string | undefined
  /** True when dictation controls should render on the composer. */
  readonly available: boolean
  /** Start dictation synchronously inside a tap/key handler. */
  readonly start: () => void
  /** Stop dictation and flush the final utterance text. */
  readonly stop: () => void
  /** If currently dictating, stop and wait for the final text flush before returning the merged text. */
  readonly flushBeforeSend: () => Promise<string | undefined>
}

const flushTimeoutMs = 2500

type ActiveDictationSession = {
  readonly id: number
  readonly base: string
  spoken: string
  ws: WebSocket | null
  wsReady: boolean
  readonly pendingPcm: ArrayBuffer[]
  audioCtx: AudioContext | null
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  worklet: AudioWorkletNode | null
  flushResolve: ((text: string | undefined) => void) | null
  flushTimer: number | null
}

export function useDictation({
  getText,
  onTextChange,
  enabled = readsLiveServer(),
  disabled = false,
  hotkey = false,
  delayMs = 240,
}: UseDictationOptions): DictationControl {
  const [state, setState] = useState<ComposerVoiceState>('idle')
  const [line, setLine] = useState<string | undefined>(undefined)

  const stateRef = useRef<ComposerVoiceState>('idle')
  const getTextRef = useRef(getText)
  const onTextChangeRef = useRef(onTextChange)
  getTextRef.current = getText
  onTextChangeRef.current = onTextChange

  const sessionRef = useRef<ActiveDictationSession | null>(null)
  const seqRef = useRef(0)

  const updateState = useCallback((next: ComposerVoiceState) => {
    stateRef.current = next
    setState(next)
  }, [])

  const releaseAudio = useCallback(() => {
    const s = sessionRef.current
    if (s === null) return
    if (s.worklet !== null) {
      s.worklet.port.onmessage = null
      try {
        s.worklet.disconnect()
      } catch {
        // Ignore disconnect errors on already-closed graph.
      }
      s.worklet = null
    }
    if (s.source !== null) {
      try {
        s.source.disconnect()
      } catch {
        // Ignore disconnect errors.
      }
      s.source = null
    }
    if (s.stream !== null) {
      for (const track of s.stream.getTracks()) track.stop()
      s.stream = null
    }
    if (s.audioCtx !== null) {
      void s.audioCtx.close().catch(() => undefined)
      s.audioCtx = null
    }
    setAudioSessionType('auto')
  }, [])

  const finishSession = useCallback(
    (finalText?: string) => {
      const s = sessionRef.current
      if (s === null) return
      if (s.flushTimer !== null) {
        window.clearTimeout(s.flushTimer)
        s.flushTimer = null
      }
      releaseAudio()
      if (s.ws !== null) {
        s.ws.onmessage = null
        s.ws.onerror = null
        s.ws.onclose = null
        if (s.ws.readyState === WebSocket.OPEN || s.ws.readyState === WebSocket.CONNECTING) {
          s.ws.close()
        }
        s.ws = null
      }
      const resolve = s.flushResolve
      s.flushResolve = null
      sessionRef.current = null
      updateState('idle')
      resolve?.(finalText)
    },
    [releaseAudio, updateState],
  )

  const stop = useCallback(() => {
    const s = sessionRef.current
    if (s === null || stateRef.current === 'idle' || stateRef.current === 'stopping') return
    updateState('stopping')
    releaseAudio()

    if (s.ws !== null && s.ws.readyState === WebSocket.OPEN) {
      for (const buf of s.pendingPcm.splice(0)) {
        s.ws.send(buf)
      }
      s.ws.send(JSON.stringify({ type: 'stop' }))
      s.flushTimer = window.setTimeout(() => {
        const merged = mergeDictatedText(s.base, s.spoken)
        finishSession(merged)
      }, flushTimeoutMs)
    } else {
      const merged = mergeDictatedText(s.base, s.spoken)
      finishSession(merged)
    }
  }, [finishSession, releaseAudio, updateState])

  const flushBeforeSend = useCallback((): Promise<string | undefined> => {
    const s = sessionRef.current
    if (s === null || stateRef.current === 'idle') return Promise.resolve(undefined)
    return new Promise((resolve) => {
      s.flushResolve = resolve
      if (stateRef.current !== 'stopping') stop()
    })
  }, [stop])

  const start = useCallback(() => {
    if (!enabled || disabled || stateRef.current !== 'idle') return
    setLine(undefined)
    updateState('connecting')

    const id = ++seqRef.current
    // Create and resume AudioContext synchronously inside the user gesture for iOS Safari.
    setAudioSessionType('play-and-record')
    let audioCtx: AudioContext
    try {
      audioCtx = new AudioContext()
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => undefined)
      }
    } catch {
      setAudioSessionType('auto')
      setLine('Audio capture is not supported in this browser.')
      updateState('idle')
      return
    }

    const base = getTextRef.current()
    const session: ActiveDictationSession = {
      id,
      base,
      spoken: '',
      ws: null,
      wsReady: false,
      pendingPcm: [],
      audioCtx,
      stream: null,
      source: null,
      worklet: null,
      flushResolve: null,
      flushTimer: null,
    }
    sessionRef.current = session

    const ws = new WebSocket(sttSocketUrl())
    ws.binaryType = 'arraybuffer'
    session.ws = ws

    ws.onopen = () => {
      if (sessionRef.current?.id !== id) return
      session.wsReady = true
      ws.send(JSON.stringify({ type: 'start', delayMs }))
      for (const buf of session.pendingPcm.splice(0)) {
        ws.send(buf)
      }
    }

    ws.onmessage = (event) => {
      if (sessionRef.current?.id !== id || typeof event.data !== 'string') return
      let raw: unknown
      try {
        raw = JSON.parse(event.data)
      } catch {
        return
      }
      const parsed = SttServerMessage.safeParse(raw)
      if (!parsed.success) return
      const msg = parsed.data
      switch (msg.type) {
        case 'loading':
          setLine('Warming up speech model… keep speaking')
          return
        case 'ready':
          setLine(undefined)
          if (stateRef.current === 'connecting') updateState('listening')
          return
        case 'delta': {
          session.spoken += msg.text
          const merged = mergeDictatedText(session.base, session.spoken)
          onTextChangeRef.current(merged)
          return
        }
        case 'final': {
          session.spoken = msg.text
          const merged = mergeDictatedText(session.base, msg.text)
          onTextChangeRef.current(merged)
          setLine(undefined)
          finishSession(merged)
          return
        }
        case 'error':
          setLine(msg.message)
          finishSession(mergeDictatedText(session.base, session.spoken))
          return
      }
    }

    ws.onerror = () => {
      if (sessionRef.current?.id !== id) return
      setLine('Speech server is unavailable.')
      finishSession(mergeDictatedText(session.base, session.spoken))
    }

    ws.onclose = () => {
      if (sessionRef.current?.id !== id) return
      if (stateRef.current === 'connecting') {
        setLine('Speech connection closed before starting.')
      }
      finishSession(mergeDictatedText(session.base, session.spoken))
    }

    void (async () => {
      try {
        const [stream] = await Promise.all([openMicrophone(), audioCtx.audioWorklet.addModule('/stt-processor.js')])
        if (sessionRef.current?.id !== id) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        session.stream = stream
        const source = audioCtx.createMediaStreamSource(stream)
        const worklet = new AudioWorkletNode(audioCtx, 'stt-pcm-processor')
        session.source = source
        session.worklet = worklet

        worklet.port.onmessage = (ev: MessageEvent<unknown>) => {
          if (sessionRef.current?.id !== id || !(ev.data instanceof ArrayBuffer)) return
          if (stateRef.current === 'stopping') return
          if (session.wsReady && session.ws?.readyState === WebSocket.OPEN) {
            session.ws.send(ev.data)
          } else if (session.pendingPcm.length < 256) {
            session.pendingPcm.push(ev.data)
          }
        }

        source.connect(worklet)
        if (stateRef.current === 'connecting' && session.wsReady) {
          updateState('listening')
        }
      } catch (err) {
        if (sessionRef.current?.id !== id) return
        setLine(errorLineFor(err))
        finishSession(undefined)
      }
    })()
  }, [delayMs, disabled, enabled, finishSession, updateState])

  // Stop cleanly if the tab/PWA is backgrounded or navigated away, releasing the mic immediately.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && stateRef.current !== 'idle') {
        stop()
      }
    }
    const onPageHide = () => {
      if (stateRef.current !== 'idle') finishSession(undefined)
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [finishSession, stop])

  // Desktop keyboard shortcut: Option+Space (Alt+Space) toggles dictation seamlessly.
  useEffect(() => {
    if (!enabled || !hotkey || disabled) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== 'Space') return
      event.preventDefault()
      if (stateRef.current === 'idle') start()
      else stop()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [disabled, enabled, hotkey, start, stop])

  // Clean up on unmount.
  useEffect(() => () => finishSession(undefined), [finishSession])

  return {
    state,
    line,
    available: enabled && !disabled,
    start,
    stop,
    flushBeforeSend,
  }
}
