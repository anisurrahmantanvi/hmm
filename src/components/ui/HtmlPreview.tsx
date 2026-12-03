import { useState } from 'react'
import { Code2, Copy, Eye, Maximize2, X } from 'lucide-react'

/** Safe preview of an HTML design the AI wrote: no scripts, no network, no access to the app (sandboxed iframe + CSP). */
const GUARD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">'
const withGuard = (html: string) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + GUARD) : GUARD + html)

export function HtmlPreview({ code }: { code: string }) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview')
  const [full, setFull] = useState(false)
  const frame = (h: number | string) => (
    <iframe title="Design preview" sandbox="" srcDoc={withGuard(code)} className="aihtml__frame" style={{ height: h }} />
  )
  return (
    <div className="aihtml">
      <div className="aihtml__bar">
        <button type="button" className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}><Eye size={16} aria-hidden /> Preview</button>
        <button type="button" className={tab === 'code' ? 'on' : ''} onClick={() => setTab('code')}><Code2 size={16} aria-hidden /> Code</button>
        <span className="grow" />
        <button type="button" aria-label="Copy HTML" onClick={() => { void navigator.clipboard?.writeText(code) }}><Copy size={16} /></button>
        <button type="button" aria-label="Full screen" onClick={() => setFull(true)}><Maximize2 size={16} /></button>
      </div>
      {tab === 'preview' ? frame(420) : <pre className="aimd__pre"><code>{code}</code></pre>}
      {full ? (
        <div className="aihtml__full" role="dialog" aria-label="Design preview">
          <button type="button" className="aihtml__close" aria-label="Close" onClick={() => setFull(false)}><X size={24} /></button>
          {frame('100%')}
        </div>
      ) : null}
    </div>
  )
}
