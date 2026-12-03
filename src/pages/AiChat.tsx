import { Fragment, useEffect, useRef, useState } from 'react'
import { ImagePlus, Mic, Send, Sparkles, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { canListen, canSpeak, listen, speak, speakable, stopListening, stopSpeaking, type VoiceLang } from '@/lib/voice'
import { AiMarkdown } from '@/components/ui/AiMarkdown'
import { compressImage } from '@/lib/attach'
import { PageHeader } from '@/components/ui/PageHeader'
import { askAi, type AiImage, type AiMessage } from '@/services/ai'

const KEY = 'iconnecto.aiChat'
const NOTES: Record<string, string> = {
  not_configured: 'iConnecto AI এখনো চালু হয়নি। কিছুদিনের মধ্যে আসছে।',
  limit: 'আজকের জন্য আপনার AI ব্যবহারের সীমা শেষ। কাল আবার চেষ্টা করুন।',
  busy: 'AI এখন ব্যস্ত। একটু পরে আবার চেষ্টা করুন।',
  network: 'ইন্টারনেট সংযোগে সমস্যা। আবার চেষ্টা করুন।',
  error: 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।',
}

function load(): AiMessage[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as AiMessage[]
    return Array.isArray(v) ? v.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').slice(-40) : []
  } catch { return [] }
}

const VKEY = 'iconnecto.aiVoice'
const VLKEY = 'iconnecto.aiVoiceLang'
const VOICE_NOTES: Record<string, string> = {
  denied: 'মাইক্রোফোনের অনুমতি দিন (ফোনের সেটিংস > অ্যাপ > iConnecto > অনুমতি)।',
  unavailable: 'এই ফোনে ভয়েস চেনা চালু নেই। Google অ্যাপ/Speech Services আপডেট করে দেখুন।',
  nospeech: 'কিছু শোনা যায়নি। মাইক চেপে আবার বলুন।',
  error: 'ভয়েস শুনতে সমস্যা হয়েছে। আবার চেষ্টা করুন।',
}
const readFlag = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d } catch { return d } }

/** iConnecto AI: a simple chat assistant. History stays on this device only. */
export default function AiChatPage() {
  const [msgs, setMsgs] = useState<AiMessage[]>(load)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [listening, setListening] = useState(false)
  const [speakOn, setSpeakOn] = useState(() => readFlag(VKEY, '0') === '1')
  const [vlang, setVlang] = useState<VoiceLang>(() => (readFlag(VLKEY, 'bn-BD') === 'en-US' ? 'en-US' : 'bn-BD'))
  const end = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ url: string; img: AiImage } | null>(null)

  const onPhoto = async (f: File | undefined) => {
    if (!f) return
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setNote('শুধু JPG, PNG বা WebP ছবি দেওয়া যাবে।'); return }
    try {
      const blob = await compressImage(f)
      if (blob.size > 3_500_000) { setNote('ছবিটি অনেক বড়। ছোট ছবি দিন।'); return }
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result).split(',')[1] ?? '')
        r.onerror = () => rej(new Error('read'))
        r.readAsDataURL(blob)
      })
      if (photo) URL.revokeObjectURL(photo.url)
      setNote('')
      setPhoto({ url: URL.createObjectURL(blob), img: { mime: blob.type || 'image/jpeg', data } })
    } catch { setNote('ছবিটি পড়া গেল না। আবার চেষ্টা করুন।') }
  }

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40).map((m) => ({ role: m.role, text: m.text })))) } catch { /* ignore */ }
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs, busy])

  useEffect(() => () => { stopSpeaking(); void stopListening() }, [])
  const setFlag = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }

  const talk = async () => {
    if (listening) { await stopListening(); return }
    if (busy) return
    stopSpeaking()
    setNote('')
    setListening(true)
    try {
      const said = await listen(vlang)
      setListening(false)
      if (said) void send(said, true)
      else setNote(VOICE_NOTES.nospeech)
    } catch (e) {
      setListening(false)
      setNote(VOICE_NOTES[(e as Error).message] ?? VOICE_NOTES.error)
    }
  }

  const send = async (override?: string, viaVoice = false) => {
    const t = (override ?? text).trim()
    if ((!t && !photo) || busy) return
    const sent = photo
    const next: AiMessage[] = [...msgs, { role: 'user', text: t.slice(0, 2000) || '📷', img: sent?.url }]
    setMsgs(next)
    setText('')
    setPhoto(null)
    setNote('')
    setBusy(true)
    const r = await askAi(next, sent?.img, viaVoice)
    setBusy(false)
    if (r.ok) {
      setMsgs([...next, { role: 'assistant', text: r.reply }])
      if (viaVoice || speakOn) speak(speakable(r.reply), vlang)
    }
    else setNote(NOTES[r.reason] ?? NOTES.error)
  }

  return (
    <>
      <PageHeader
        title="iConnecto AI"
        back="/messages"
        actions={msgs.length ? <button type="button" className="icon-btn" aria-label="Clear chat" onClick={() => { stopSpeaking(); setMsgs([]); setNote('') }}><Trash2 size={20} /></button> : undefined}
      />
      <div className="ai">
        {canListen() || canSpeak() ? (
          <div className="ai__voice">
            {canSpeak() ? (
              <button type="button" className={`chip ${speakOn ? 'chip--on' : ''}`} aria-pressed={speakOn} onClick={() => { const v = !speakOn; setSpeakOn(v); setFlag(VKEY, v ? '1' : '0'); if (!v) stopSpeaking() }}>
                {speakOn ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />} উত্তর শুনুন
              </button>
            ) : null}
            <button type="button" className={`chip ${vlang === 'bn-BD' ? 'chip--on' : ''}`} aria-pressed={vlang === 'bn-BD'} onClick={() => { setVlang('bn-BD'); setFlag(VLKEY, 'bn-BD') }}>বাংলা</button>
            <button type="button" className={`chip ${vlang === 'en-US' ? 'chip--on' : ''}`} aria-pressed={vlang === 'en-US'} onClick={() => { setVlang('en-US'); setFlag(VLKEY, 'en-US') }}>English</button>
          </div>
        ) : null}
        <div className="ai__list">
          {!msgs.length ? (
            <div className="ai__hello">
              <Sparkles size={30} aria-hidden />
              <strong>আমি iConnecto AI</strong>
              <span>যেকোনো প্রশ্ন করুন, লেখায় সাহায্য নিন, বা নতুন কিছু শিখুন। বাংলা, Banglish বা English, যেটায় খুশি।</span>
            </div>
          ) : null}
          {msgs.map((m, i) => m.role === 'assistant' ? (
            <Fragment key={i}>
              <div className="ai__msg ai__msg--assistant"><AiMarkdown text={m.text} /></div>
              <button type="button" className="ai__copy" onClick={() => { void navigator.clipboard?.writeText(m.text).then(() => setNote('কপি হয়েছে।'), () => undefined) }}>Copy</button>
            </Fragment>
          ) : (
            <div key={i} className="ai__msg ai__msg--user">
              {m.img ? <img className="ai__photo" src={m.img} alt="Your photo" /> : null}
              {m.text !== '📷' ? m.text : m.img ? null : '📷 ছবি'}
            </div>
          ))}
          {busy ? <div className="ai__msg ai__msg--assistant ai__typing" aria-label="AI is typing"><i /><i /><i /></div> : null}
          {note ? <p className="ai__note" role="status">{note}</p> : null}
          <div ref={end} />
        </div>
        {photo ? (
          <div className="ai__chip">
            <img src={photo.url} alt="Photo to send" />
            <span className="grow small">ছবি যোগ হয়েছে। প্রশ্ন লিখুন বা সরাসরি পাঠান।</span>
            <button type="button" className="icon-btn" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(photo.url); setPhoto(null) }}><X size={18} /></button>
          </div>
        ) : null}
        <form className="ai__bar" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <button type="button" className="icon-btn" aria-label="Attach a photo" disabled={busy} onClick={() => picker.current?.click()}><ImagePlus size={22} /></button>
          <input ref={picker} className="file-hidden" type="file" accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-hidden onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }}
            placeholder={listening ? 'শুনছি… বলুন' : 'কিছু জিজ্ঞেস করুন…'}
            rows={1}
            maxLength={2000}
            aria-label="Message to iConnecto AI"
          />
          {canListen() ? <button type="button" className={`icon-btn ${listening ? 'ai__mic--on' : ''}`} aria-label={listening ? 'Stop listening' : 'Talk to iConnecto AI'} aria-pressed={listening} disabled={busy} onClick={() => void talk()}><Mic size={22} /></button> : null}
          <button type="submit" className="icon-btn ai__send" disabled={busy || (!text.trim() && !photo)} aria-label="Send"><Send size={20} /></button>
        </form>
        <p className="small muted ai__foot">AI ভুল করতে পারে। গুরুত্বপূর্ণ বিষয় নিজে যাচাই করুন। চ্যাট শুধু এই ফোনে থাকে। ছবি শুধু AI-কে পাঠানোর সময় যায়, সেভ হয় না।</p>
      </div>
    </>
  )
}
