// AudioWorkletProcessor: downsamples microphone input (44.1/48 kHz Float32)
// to 16 kHz mono signed 16-bit little-endian PCM in 80 ms (1280-sample) chunks.
// Runs on the browser's audio rendering thread so UI stays at 60/120 fps.
const TARGET_RATE = 16000
const CHUNK_SAMPLES = 1280 // 80 ms at 16 kHz

class SttPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this._ratio = sampleRate / TARGET_RATE
    this._cursor = 0
    this._out = new Int16Array(CHUNK_SAMPLES)
    this._outPos = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel || channel.length === 0) return true

    const ratio = this._ratio
    let pos = this._cursor
    const len = channel.length

    while (pos < len) {
      const idx = Math.floor(pos)
      const nextIdx = idx + 1 < len ? idx + 1 : idx
      const frac = pos - idx
      const sample = channel[idx] * (1 - frac) + channel[nextIdx] * frac
      const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample
      this._out[this._outPos++] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767)
      if (this._outPos >= CHUNK_SAMPLES) {
        const chunk = this._out
        this._out = new Int16Array(CHUNK_SAMPLES)
        this._outPos = 0
        this.port.postMessage(chunk.buffer, [chunk.buffer])
      }
      pos += ratio
    }

    this._cursor = pos - len
    return true
  }
}

registerProcessor('stt-pcm-processor', SttPcmProcessor)
