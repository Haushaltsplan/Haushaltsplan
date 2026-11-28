/** Kleine Texthelfer für RSS, Untertitel und Kommentar-Entwürfe. */

export function decodeXml(raw: string): string {
  const ohneCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  return ohneCdata
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/&#(\d+);/g, (_, n: string) => zeichen(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => zeichen(Number.parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function zeichen(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return ''
  try {
    return String.fromCodePoint(code)
  } catch {
    return ''
  }
}

export function kuerze(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const schnitt = clean.lastIndexOf(' ', max)
  return (schnitt > max * 0.8 ? clean.slice(0, schnitt) : clean.slice(0, max)).trim()
}

export function textAusUntertitel(raw: string): string {
  const t = raw.trim()
  if (!t) return ''
  if (t.startsWith('{')) {
    try {
      const o = JSON.parse(t) as { events?: Array<{ segs?: Array<{ utf8?: string }> }> }
      const teile: string[] = []
      for (const ev of o.events ?? []) {
        for (const seg of ev.segs ?? []) {
          if (seg.utf8) teile.push(seg.utf8)
        }
      }
      const text = teile.join('').replace(/\s+/g, ' ').trim()
      if (text) return text
    } catch {
      /* XML darunter versuchen */
    }
  }
  const teile: string[] = []
  const re = /<(?:p|text)\b[^>]*>([\s\S]*?)<\/(?:p|text)>/gi
  for (const m of t.matchAll(re)) teile.push(m[1] ?? '')
  const joined = (teile.length ? teile.join(' ') : t).replace(/<[^>]+>/g, ' ')
  return decodeXml(joined).replace(/\s+/g, ' ').trim()
}

export function begrenzeSaetze(text: string, maxSaetze: number): string {
  const sauber = text
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE0F\u200D]/g, '')
    .replace(/^(great video|nice video|awesome video|love this video)[!.,\s-]*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!sauber) return ''
  const teile = sauber.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((s) => s.trim()).filter(Boolean)
  return kuerze((teile.length ? teile : [sauber]).slice(0, maxSaetze).join(' '), 900)
}
