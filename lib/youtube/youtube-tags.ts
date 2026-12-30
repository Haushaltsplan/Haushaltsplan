/**
 * YouTube Data API v3 Tag-Sanitizer & exaktes 500-Zeichen-Budget.
 * YouTube umschließt jedes Mehrwort-Tag (mit Leerzeichen) intern mit Anführungszeichen (`+2` Zeichen)
 * und lehnt Kommas, `<`, `>`, `"`, Steuerzeichen oder > 500 Gesamtzeichen mit `400 invalidTags` ab.
 */

export function tagBereinigen(roh: string): string {
  return roh
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[#<>"]/g, '')
    .replace(/[,;\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^['`.,:;!?\s-]+|['`.,:;!\s-]+$/g, '')
    .trim()
    .slice(0, 80)
    .trim()
}

export function youtubeTagKosten(tag: string): number {
  return tag.includes(' ') ? tag.length + 2 : tag.length
}

export function berechneTagZeichen(tags: string[]): number {
  if (!tags.length) return 0
  return tags.reduce((sum, t, idx) => sum + youtubeTagKosten(t) + (idx > 0 ? 1 : 0), 0)
}

/**
 * Bereinigt, dedupliziert und packt Tags strikt innerhalb des echten YouTube-API-v3-Limits
 * (Standard: max. 480 effektive Zeichen inkl. Kommas & Mehrwort-Quotes = 20 Zeichen Reserve unter 500).
 */
export function sanitiereYoutubeTags(tags: string[], maxZeichen = 480, maxAnzahl = 30): string[] {
  const unique: string[] = []
  let zeichen = 0
  for (const roh of tags) {
    const n = tagBereinigen(String(roh ?? ''))
    if (n.length < 2) continue
    if (unique.some((u) => u.toLowerCase() === n.toLowerCase())) continue
    const kosten = youtubeTagKosten(n) + (unique.length > 0 ? 1 : 0)
    if (unique.length >= maxAnzahl) break
    if (zeichen + kosten > maxZeichen) continue
    unique.push(n)
    zeichen += kosten
  }
  return unique
}

/**
 * Packt Tags strikt in Prioritätsreihenfolge (`eigene` zuerst, dann `automatisch`)
 * bis maximal 30 Tags bzw. 480 effektive YouTube-Zeichen (inkl. Kommas & Mehrwort-Quotes).
 */
export function tagsZusammen(automatisch: string[], eigene: string[]): string[] {
  return sanitiereYoutubeTags([...eigene, ...automatisch], 480, 30)
}

export function tagsSichtbar(automatisch: string[], eigene: string[], ohne: string[]): string[] {
  const weg = new Set(ohne.map((t) => t.toLowerCase()))
  return tagsZusammen(
    automatisch.filter((t) => !weg.has(t.toLowerCase())),
    eigene,
  )
}
