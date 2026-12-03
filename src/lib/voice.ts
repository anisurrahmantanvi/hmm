import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * Talking with iConnecto AI: speech to text (the phone's own recogniser) and text to speech (the phone's own voice).
 * Android app: community SpeechRecognition plugin (added to the APK by the build workflow). Web: browser Web Speech API.
 * Whether Bangla is understood or spoken depends on the voices/languages installed on the phone.
 */
interface NativeSR {
  available(): Promise<{ available: boolean }>
  requestPermissions(): Promise<{ speechRecognition: string }>
  start(o: { language?: string; maxResults?: number; prompt?: string; partialResults?: boolean; popup?: boolean }): Promise<{ matches?: string[] }>
  stop(): Promise<void>
}
const Native = registerPlugin<NativeSR>('SpeechRecognition')

interface WebRec { lang: string; interimResults: boolean; maxAlternatives: number; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void }
type WebRecCtor = new () => WebRec
const webCtor = (): WebRecCtor | null => {
  const w = window as unknown as { SpeechRecognition?: WebRecCtor; webkitSpeechRecognition?: WebRecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const native = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SpeechRecognition')
export const canListen = () => native() || !!webCtor()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export type VoiceLang = 'bn-BD' | 'en-US'
let activeWeb: WebRec | null = null

/** Listens once and resolves with what was said ('' if nothing was heard). Rejects with a short reason code. */
export async function listen(lang: VoiceLang): Promise<string> {
  if (native()) {
    const ok = await Native.available().catch(() => ({ available: false }))
    if (!ok.available) throw new Error('unavailable')
    const perm = await Native.requestPermissions().catch(() => ({ speechRecognition: 'denied' }))
    if (perm.speechRecognition !== 'granted') throw new Error('denied')
    const r = await Native.start({ language: lang, maxResults: 1, partialResults: false, popup: false })
    return (r.matches?.[0] ?? '').trim()
  }
  const C = webCtor()
  if (!C) throw new Error('unavailable')
  return await new Promise<string>((resolve, reject) => {
    const rec = new C()
    activeWeb = rec
    rec.lang = lang
    rec.interimResults = false
    rec.maxAlternatives = 1
    let said = ''
    rec.onresult = (e) => { said = (e.results[0]?.[0]?.transcript ?? '').trim() }
    rec.onerror = (e) => { activeWeb = null; reject(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error === 'no-speech' ? 'nospeech' : 'error')) }
    rec.onend = () => { activeWeb = null; resolve(said) }
    try { rec.start() } catch { reject(new Error('error')) }
  })
}

export async function stopListening(): Promise<void> {
  try { if (native()) await Native.stop(); else activeWeb?.stop() } catch { /* ignore */ }
}

/** Turns an AI reply into plain speakable text (no symbols, tables or code). */
export function speakable(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/(\*\*|\*|__|_)/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200)
}

export function speak(text: string, lang: VoiceLang, onEnd?: () => void): void {
  if (!canSpeak() || !text) { onEnd?.(); return }
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()))
  if (v) u.voice = v
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  window.speechSynthesis.speak(u)
}

export function stopSpeaking(): void {
  try { if (canSpeak()) window.speechSynthesis.cancel() } catch { /* ignore */ }
}
