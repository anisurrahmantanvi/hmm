import { Fragment, type ReactNode } from 'react'
import { HtmlPreview } from '@/components/ui/HtmlPreview'

/** Small, safe Markdown for AI replies: headings, lists, tables, code blocks, bold, italic, inline code. No HTML is ever injected. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) out.push(<strong key={`${key}b${i}`}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={`${key}c${i}`} className="aimd__code">{t.slice(1, -1)}</code>)
    else out.push(<em key={`${key}e${i}`}>{t.slice(1, -1)}</em>)
    last = m.index + t.length
    i++
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
const isSep = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)

export function AiMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let k = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim().toLowerCase()
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++])
      i++
      const code = body.join('\n')
      blocks.push(lang === 'html' && /<\/?(html|body|div|section|main|header|style)/i.test(code) ? <HtmlPreview key={k++} code={code} /> : <pre key={k++} className="aimd__pre"><code>{code}</code></pre>)
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]))
      blocks.push(
        <div key={k++} className="aimd__tablewrap">
          <table className="aimd__table">
            <thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `h${k}${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c, `d${k}${a}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) { blocks.push(<p key={k++} className={`aimd__h aimd__h${h[1].length}`}>{inline(h[2], `H${k}`)}</p>); i++; continue }
    if (/^\s*([-*•])\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•])\s+/, ''))
      blocks.push(<ul key={k++} className="aimd__list">{items.map((t, j) => <li key={j}>{inline(t, `u${k}${j}`)}</li>)}</ul>)
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''))
      blocks.push(<ol key={k++} className="aimd__list">{items.map((t, j) => <li key={j}>{inline(t, `o${k}${j}`)}</li>)}</ol>)
      continue
    }
    if (!line.trim()) { i++; continue }
    const para: string[] = [line]
    i++
    while (i < lines.length && lines[i].trim() && !/^(\s*([-*•]|\d+[.)])\s+|#{1,4}\s|```)/.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]))) para.push(lines[i++])
    blocks.push(<p key={k++} className="aimd__p">{para.map((t, j) => <Fragment key={j}>{j ? <br /> : null}{inline(t, `p${k}${j}`)}</Fragment>)}</p>)
  }
  return <div className="aimd">{blocks}</div>
}
