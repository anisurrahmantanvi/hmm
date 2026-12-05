/**
 * Cleans the microphone before it is sent in a call: removes low rumble (wind, engines), then a smart
 * "noise gate" that learns how loud the surroundings are and turns the background down whenever you are not speaking.
 * It runs on the audio thread (AudioWorklet), so it keeps working even when the screen is off.
 * If anything is unsupported or fails, the caller just uses the plain microphone: a call never breaks because of this.
 */
/** Voice cleaning: removes hiss and background, keeps your natural loudness. */
const VOICE_ENHANCE = true
/** Opus speech settings (mono, low bitrate): off, the default call sound is kept. */
const TUNE_OPUS = false
/** Volume lift for quiet voices: off, it made calls too loud. The cleaning below only removes noise; it never makes you louder. */
const LIFT_QUIET_VOICE = false

const GATE_CODE = `
const LIFT = ${LIFT_QUIET_VOICE};
class VoiceGate extends AudioWorkletProcessor {
  constructor() { super(); this.floor = 0.01; this.gain = 0.1; this.hold = 0; this.lvl = 0.03; this.agc = 1; }
  process(inputs, outputs) {
    const i = inputs[0] && inputs[0][0]; const o = outputs[0] && outputs[0][0];
    if (!i || !o) return true;
    let s = 0; for (let n = 0; n < i.length; n++) s += i[n] * i[n];
    const rms = Math.sqrt(s / i.length);
    const open = rms > Math.max(this.floor * 2.5, 0.0025);
    // Background level: goes down quickly, up slowly (much slower while you are speaking).
    if (rms < this.floor) this.floor += (rms - this.floor) * 0.1;
    else this.floor += (rms - this.floor) * (open ? 0.00005 : 0.0008);
    if (this.floor < 0.0008) this.floor = 0.0008;
    if (open) this.hold = Math.round(0.35 * sampleRate / 128); else if (this.hold > 0) this.hold--;
    // Voice level: so a whisper is lifted and a loud voice is not too loud. Only learns while you speak, and never lifts the background much.
    if (open && LIFT) {
      this.lvl += (rms - this.lvl) * (rms > this.lvl ? 0.05 : 0.01);
      const want = Math.min(8, 0.02 / this.floor, 0.07 / Math.max(this.lvl, 0.0015));
      this.agc += (Math.max(1, want) - this.agc) * 0.002;
    }
    const target = this.hold > 0 ? 1 : 0.07;
    this.gain += (target - this.gain) * (target > this.gain ? 0.5 : 0.03);
    const g = this.gain * this.agc;
    for (let n = 0; n < i.length; n++) o[n] = LIFT ? Math.tanh(i[n] * g) : i[n] * g;
    return true;
  }
}
registerProcessor('voice-gate', VoiceGate);
`

export interface CleanMic { track: MediaStreamTrack; close: () => void }


export async function cleanMicrophone(stream: MediaStream): Promise<CleanMic | null> {
  if (!VOICE_ENHANCE) return null
  try {
    const mic = stream.getAudioTracks()[0]
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!mic || !Ctx || typeof AudioWorkletNode === 'undefined') return null
    const ctx = new Ctx({ latencyHint: 'interactive' })
    const url = URL.createObjectURL(new Blob([GATE_CODE], { type: 'application/javascript' }))
    try { await ctx.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
    await ctx.resume().catch(() => undefined)
    const src = ctx.createMediaStreamSource(new MediaStream([mic]))
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 120
    const gate = new AudioWorkletNode(ctx, 'voice-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' })
    const dest = ctx.createMediaStreamDestination()
    // Hiss ("su su") lives in the high frequencies: a soft roll-off removes it and makes the voice smoother. No boost, no compressor.
    const smooth = ctx.createBiquadFilter(); smooth.type = 'lowpass'; smooth.frequency.value = 7000; smooth.Q.value = 0.6
    const soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 5000; soft.gain.value = -3
    src.connect(hp).connect(gate).connect(smooth).connect(soft).connect(dest)
    const track = dest.stream.getAudioTracks()[0]
    if (!track) { void ctx.close(); return null }
    return { track, close: () => { try { src.disconnect(); gate.disconnect(); smooth.disconnect(); soft.disconnect() } catch { /* already closed */ } void ctx.close().catch(() => undefined) } }
  } catch {
    return null
  }
}

/** Asks the Opus voice codec for speech settings: mono, forward error correction, and no data during silence. */
export function tuneOpus(sdp: string | undefined): string | undefined {
  if (!sdp || !TUNE_OPUS) return sdp
  try {
    const m = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)
    if (!m) return sdp
    const pt = m[1]
    const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`)
    const add = 'usedtx=1;useinbandfec=1;stereo=0;sprop-stereo=0;maxaveragebitrate=40000'
    if (re.test(sdp)) return sdp.replace(re, (_x, p: string) => `a=fmtp:${pt} ${p.replace(/;?(usedtx|useinbandfec|stereo|sprop-stereo|maxaveragebitrate)=\d+/g, '')};${add}`)
    return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${add}`)
  } catch {
    return sdp
  }
}
