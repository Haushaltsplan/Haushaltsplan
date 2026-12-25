/**
 * Deterministischer HTML-KPI-Tabellenfilter für US-SEC 10-K / 10-Q Filings (0 €).
 *
 * Extrahiert aus ~300 Seiten HTML gezielt die Top 10–14 MD&A-KPI-, Segment-,
 * Disaggregations-, Volumen-, Preis- & Non-GAAP-Tabellen im kompakten Pipe-Format
 * (inkl. mehrzeiliger Köpfe wie "Three Months Ended" vs. "Nine Months Ended")
 * sowie einen kleinen Satz relevanter Fließtext-Kennzahlensätze.
 *
 * Liefert gleichzeitig einen `quellZahlenIndex` für die deterministische
 * Null-Halluzinations-Verifikation.
 */

export type SecKpiHtmlExtrakt = {
  /** Kompakter Text für die strukturierte Extraktion (Tabellen + kurze MD&A-Sätze). */
  tabellenText: string
  /** Vollständiger normalisierter Text der extrahierten Tabellen (für wörtliche Prüfung). */
  pruefText: string
  /** Menge normalisierter Zahlenstrings aus dem extrahierten Original-HTML. */
  quellZahlenIndex: Set<string>
  anzahlTabellen: number
}

const MAX_TABELLEN_PRO_FILING = 32
const MAX_TABELLEN_CHARS_PRO_FILING = 52_000
const MAX_PROSA_CHARS_PRO_FILING = 8_500

const ALWAYS_EXCLUDE_RE =
  /\b(fair value\s+(?:hierarchy|measurements?)|level\s+1\s*\|?\s*level\s+2|restricted stock units?\s+(?:activity|rollforward)|option activity|weighted[- ]average exercise price|contractual maturities|debt maturities|future minimum lease payments|operating lease liabilities|audit fees|auditor|exhibit index|table of contents|signature|power of attorney|accelerated filer|rule 13a-14|rule 10b5-1|trading arrangements?|sarbanes-oxley|effective tax rate|statutory tax rate|deferred tax\s+(?:assets|liabilities))\b/i

const SOFT_EXCLUDE_RE =
  /\b(balance sheets?|total assets|total liabilities|stockholders['’]?\s+equity|shareholders['’]?\s+equity|statements? of cash flows?|investing activities|financing activities|operating activities)\b/i

const SEGMENT_OR_KPI_OVERRIDE_RE =
  /\b(segment\s+(?:results?|reporting|revenue|operating\s+(?:income|profit|margin)|gross\s+margin|information)|reportable\s+segments?|disaggregation\s+of\s+revenue|key\s+(?:operating\s+|performance\s+|business\s+)?metrics?|operating\s+(?:income|profit|margin|metrics|statistics|ratio)|gross\s+(?:profit|margin)|gross\s+dollar\s+volume|gdv|switched\s+transactions?|purchase\s+volume|cross[- ]border|cards?\s+issued|billed\s+issuance|bond\s+issuance|global\s+issuance|aum\b|assets?\s+under\s+management|acv\b|annual(?:ized)?\s+contract\s+value|organic\s+(?:revenue\s+)?growth|average\s+daily\s+production|mboe|boe\/d|water\s+sales?|produced\s+water|surface\s+leases?|royalt(?:y|ies)|realized\s+price|backlog|remaining\s+performance\s+obligations?|rpo\b|subscribers?|arpu\b|dau\b|mau\b|same[- ]store|comparable\s+(?:sales|store)|store\s+count|branch\s+count|plant\s+count|net\s+revenue\s+retention|nrr\b|arr\b|bookings?|billings?|gmv\b|tpv\b|take\s+rate|revpar|carloads?|ton[- ]miles?|combined\s+ratio|loss\s+ratio|expense\s+ratio|net\s+interest\s+margin)\b/i

const POSITIV_KEYWORDS: Array<{ re: RegExp; punkte: number }> = [
  { re: /\b(key\s+(?:operating\s+|performance\s+|business\s+)?metrics?|operating\s+(?:metrics|statistics|data)|key\s+indicators)\b/i, punkte: 18 },
  { re: /\b(disaggregation\s+of\s+revenue|revenues?\s+by\s+(?:product|service|segment|category|type|region|geography))\b/i, punkte: 14 },
  { re: /\b(segment\s+(?:results?|revenue|operating\s+income|profit|margin|gross\s+margin|operating\s+margin|information)|reportable\s+segments?)\b/i, punkte: 15 },
  { re: /\b(results\s+of\s+operations|operating\s+results|financial\s+highlights)\b/i, punkte: 9 },
  { re: /\b(non[- ]gaap|adjusted\s+(?:ebitda|operating\s+income|operating\s+margin|net\s+income|diluted\s+eps|eps)|free\s+cash\s+flow)\b/i, punkte: 12 },
  { re: /\b(organic\s+(?:revenue\s+)?growth|constant\s+currency|currency[- ]neutral|local\s+currency)\b/i, punkte: 13 },
  // Payments / Networks (MA, V, etc.)
  { re: /\b(gross\s+dollar\s+volume|gdv|purchase\s+volume|switched\s+transactions?|cross[- ]border\s+volume|cards?\s+(?:issued|in\s+force)|rebates?\s+and\s+incentives?|payment\s+network|value[- ]added\s+services?|processed\s+transactions?|active\s+accounts?|gmv\b|tpv\b|take\s+rate)\b/i, punkte: 17 },
  // Big Tech / Ads / Cloud (GOOGL, META, MSFT, AMZN)
  { re: /\b(google\s+search|youtube\s+ads|google\s+cloud|google\s+network|other\s+bets|traffic\s+acquisition\s+costs?|tac\b|paid\s+clicks?|cost[- ]per[- ]click|impressions?|ad\s+revenue|subscriptions?,?\s+platforms|backlog|remaining\s+performance\s+obligations?|rpo\b|dau\b|mau\b|arpu\b|bookings?|billings?|arr\b)\b/i, punkte: 16 },
  // Energy / Land / Royalties (TPL, etc.)
  { re: /\b(royalt(?:y|ies)|boe\/d|mboe|bbl\/d|bpd|mbbl|barrels?\s+per\s+day|oil\s+and\s+gas\s+(?:production|royalty)|realized\s+price|average\s+daily\s+production|water\s+sales?|produced\s+water|source\s+water|surface\s+leases?|easements?|surface\s+acres?|rig\s+count|ducs?|net\s+royalty\s+acres?|natural\s+gas|ngl\b)\b/i, punkte: 18 },
  // Data / Ratings / Indices (SPGI, MCO, MSCI, FDS)
  { re: /\b(market\s+intelligence|ratings?\s+revenue|commodity\s+insights?|mobility|s&p\s+dow\s+jones\s+indices|indices\s+revenue|assets?\s+under\s+management|aum\b|etf\s+aum|index\s+aum|bond\s+issuance|global\s+issuance|billed\s+issuance|investment[- ]grade|high[- ]yield|transaction\s+revenue|non[- ]transaction|non[- ]subscription|asset[- ]linked|acv\b|annual\s+contract\s+value|annualized\s+contract\s+value)\b/i, punkte: 17 },
  // Services / Industrial / Retail / Transport / Insurance / Banks
  { re: /\b(uniform\s+rental|facility\s+services?|first\s+aid\s+and\s+safety|fire\s+protection|route\s+density|same[- ]store|comparable\s+(?:restaurant\s+|store\s+)?sales|restaurant[- ]level|average\s+unit\s+volume|auv\b|operating\s+ratio|shipments?\s+per\s+day|tons?\s+per\s+day|revenue\s+per\s+(?:cwt|hundredweight)|store\s+count|branch\s+count|plant\s+count|carloads?|ton[- ]miles?|revpar|adr\b|combined\s+ratio|loss\s+ratio|expense\s+ratio|net\s+interest\s+margin)\b/i, punkte: 16 },
  // SaaS / Allgemein
  { re: /\b(gross\s+(?:profit|margin)|operating\s+(?:income|margin)|net\s+revenue\s+retention|nrr\b|dollar[- ]based\s+net|arr\b|annual\s+recurring\s+revenue|subscribers?|arpu\b|active\s+users?|customers?|headcount|employees?|volume|pricing|yield|margin|backlog|orders?)\b/i, punkte: 8 },
]

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/&amp;|&#38;/gi, '&')
    .replace(/&lt;|&#60;/gi, '<')
    .replace(/&gt;|&#62;/gi, '>')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#8211;|&ndash;|&#x2013;/gi, '–')
    .replace(/&#8212;|&mdash;|&#x2014;/gi, '—')
    .replace(/&#8722;|&minus;|&#x2212;/gi, '-')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = parseInt(code, 10)
      return n > 31 && n < 127 ? String.fromCharCode(n) : ' '
    })
}

function stripTagsClean(s: string): string {
  return decodeHtmlEntities(s.replace(/<[^>]+>/g, ' '))
    .replace(/\u200b|\ufeff/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Verschmilzt getrennte Währungs-, Klammer- & Prozentzellen (`$` + `411,683` → `$411,683`). */
function mergeNachbarZellen(rawCells: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < rawCells.length; i++) {
    const cur = rawCells[i]!.trim()
    if (!cur) continue
    if (cur === '$' || cur === '€' || cur === '£' || cur === '(') {
      const next = rawCells[i + 1]?.trim()
      if (next) {
        out.push(cur + next)
        i++
        continue
      }
    }
    if ((cur === ')' || cur === '%' || cur === 'x' || cur === '×') && out.length > 0) {
      out[out.length - 1] = out[out.length - 1]! + cur
      continue
    }
    if (/^\(\d/.test(cur) && !cur.endsWith(')') && rawCells[i + 1]?.trim() === ')') {
      out.push(cur + ')')
      i++
      continue
    }
    out.push(cur)
  }
  return out
}

function tabelleZuPipeText(tableHtml: string): {
  text: string
  zeilen: number
  zahlenZellen: number
} {
  const rows: string[] = []
  let zahlenZellen = 0

  for (const rm of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rawCells: string[] = []
    for (const cm of rm[1]!.matchAll(/<(?:td|th)\b([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi)) {
      const colspan = parseInt(cm[1]!.match(/colspan\s*=\s*["']?(\d+)/i)?.[1] ?? '1', 10)
      const val = stripTagsClean(cm[2]!)
      if (!val) continue
      rawCells.push(val)
      // Bei breiten Header-Spalten keine Duplikate erzeugen, nur normale Zellen merken
      if (colspan > 1 && colspan <= 3 && /^(?:three|six|nine|twelve|year|years|fiscal|ended)/i.test(val)) {
        rawCells[rawCells.length - 1] = `${val} [x${colspan}]`
      }
    }
    const cells = mergeNachbarZellen(rawCells)
    if (cells.length === 0) continue
    for (const c of cells) {
      if (/\d/.test(c)) zahlenZellen++
    }
    rows.push(cells.join(' | '))
  }

  return { text: rows.join('\n'), zeilen: rows.length, zahlenZellen }
}

/** Baut normalisierte Zahlen-Tokens aus einem Text für wörtliche Halluzinations-Prüfung. */
export function baueQuellZahlenIndex(text: string): Set<string> {
  const set = new Set<string>()
  // Erfasse alle Zahlen wie 411,683 / 12.4 / -3.2 / (123.4) / 2,900
  const re = /\(?[-−–]?\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?\)?|\(?[-−–]?\$?\s*\d+(?:\.\d+)?\)?/g
  for (const m of text.matchAll(re)) {
    const raw = m[0]!
      .replace(/[$\s,()]/g, '')
      .replace(/[−–]/g, '-')
    if (!raw || raw === '-') continue
    const n = parseFloat(raw)
    if (!Number.isFinite(n)) continue
    const abs = Math.abs(n)
    // Speichere exakte String-Form und gerundete Vergleichsformen
    set.add(String(abs))
    if (Number.isInteger(abs)) {
      set.add(abs.toFixed(0))
    } else {
      set.add(abs.toFixed(1))
      set.add(abs.toFixed(2))
      set.add(abs.toFixed(3))
      set.add(String(Math.round(abs)))
    }
  }
  return set
}

const PROSA_KENNZAHL_RE =
  /\b(gross dollar volume|gdv|purchase volume|switched transactions|processed transactions|cross-border volume|rebates and incentives|payment network|value-added services|organic (?:revenue )?growth|constant currency|currency-neutral|average daily production|mboe|boe\/d|natural gas|ngl|barrels|water sales|produced water|source water|surface leases|paid clicks|cost-per-click|traffic acquisition|tac|google cloud|youtube|aum|assets under management|etf aum|index aum|billed issuance|bond issuance|investment-grade|high-yield|asset-linked|annualized contract value|acv|gross margin|operating margin|adjusted operating margin|uniform rental|first aid|fire protection|same-store|comparable (?:sales|store)|store count|branch count|plant count|operating ratio|shipments per day|net revenue retention|nrr|remaining performance obligations|rpo|backlog|bookings|billings|arr|subscribers?|arpu|dau|mau|active accounts|gmv|tpv|take rate|revpar|carloads|ton-miles|combined ratio|net interest margin|cards? issued)\b/i

function extrahiereRelevanteProsaSaetze(cleanHtml: string): string {
  const text = stripTagsClean(cleanHtml.replace(/<table\b[\s\S]*?<\/table>/gi, ' '))
  const saetze = text.split(/(?<=[.!?])\s+/)
  const treffer: string[] = []
  const seen = new Set<string>()
  let gesamtLen = 0

  for (const s of saetze) {
    if (s.length < 35 || s.length > 380) continue
    if (!/\d/.test(s)) continue
    if (!/%|\$|million|billion|thousand|boe|barrels|bpd|cards|transactions|basis points|bps/i.test(s)) continue
    if (!PROSA_KENNZAHL_RE.test(s)) continue
    const key = s.slice(0, 60).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    treffer.push(`- ${s}`)
    gesamtLen += s.length + 3
    if (gesamtLen >= MAX_PROSA_CHARS_PRO_FILING || treffer.length >= 40) break
  }

  return treffer.join('\n')
}

function berechneTabellenScore(kontext: string, tabText: string, zeilen: number, zahlenZellen: number): number {
  const combined = `${kontext}\n${tabText.slice(0, 1500)}`
  if (ALWAYS_EXCLUDE_RE.test(combined)) return -100
  if (SOFT_EXCLUDE_RE.test(combined) && !SEGMENT_OR_KPI_OVERRIDE_RE.test(combined)) return -100

  let score = 0
  for (const kw of POSITIV_KEYWORDS) {
    if (kw.re.test(kontext)) score += kw.punkte
    else if (kw.re.test(tabText)) score += Math.round(kw.punkte * 0.75)
  }

  // Mehrjährige / vergleichbare Tabellen bevorzugen
  if (/20\d{2}/.test(tabText)) score += 6
  const jahreTreffer = new Set(tabText.match(/\b20[12]\d\b/g) ?? []).size
  if (jahreTreffer >= 2) score += 6
  if (/three months ended/i.test(combined)) score += 12
  if (/\b(?:in millions|in thousands|in billions|% change|yoy)\b/i.test(combined)) score += 6

  // Kompakte, zahlenreiche Tabellen leicht bevorzugen; riesige Tabellen drosseln
  if (zeilen >= 3 && zeilen <= 38) score += 5
  if (zeilen > 60) score -= 12
  if (zahlenZellen >= 6) score += 4

  return score
}

/**
 * Extrahiert die wichtigsten MD&A-KPI-Tabellen + ausgewählte Fließtext-Sätze aus 10-K/10-Q HTML.
 */
export function extrahiereKpiKandidatenAusSecHtml(
  html: string,
  meta: { formular: '10-K' | '10-Q'; reportDate: string | null; filingLabel: string },
): SecKpiHtmlExtrakt {
  if (!html || html.length < 1_000) {
    return { tabellenText: '', pruefText: '', quellZahlenIndex: new Set(), anzahlTabellen: 0 }
  }

  const clean = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<ix:header\b[\s\S]*?<\/ix:header>/gi, ' ')
    .replace(/<ix:hidden\b[\s\S]*?<\/ix:hidden>/gi, ' ')

  type Kandidat = {
    score: number
    kontext: string
    text: string
    index: number
  }

  const kandidaten: Kandidat[] = []
  const seenText = new Set<string>()
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi
  let m: RegExpExecArray | null

  while ((m = tableRe.exec(clean)) !== null) {
    const inner = m[1]!
    // Verschachtelte Layout-Tabellen überspringen
    if (/<table\b/i.test(inner)) continue
    const { text, zeilen, zahlenZellen } = tabelleZuPipeText(inner)
    if (zeilen < 1 || zahlenZellen < 2 || text.length < 25 || text.length > 18_000) continue

    const sig = text.replace(/\s+/g, '').slice(0, 140)
    if (seenText.has(sig)) continue
    seenText.add(sig)

    const rawVorher = clean.slice(Math.max(0, m.index - 650), m.index)
    const letzteTabEnde = rawVorher.toLowerCase().lastIndexOf('</table>')
    let kontextRoh = letzteTabEnde >= 0 ? rawVorher.slice(letzteTabEnde + 8) : rawVorher
    // Abgeschnittene HTML-Anfangsfragmente entfernen (z. B. `ize:8pt">`)
    const ersterTag = kontextRoh.indexOf('<')
    const erstesGt = kontextRoh.indexOf('>')
    if (erstesGt >= 0 && (ersterTag < 0 || erstesGt < ersterTag)) {
      kontextRoh = kontextRoh.slice(erstesGt + 1)
    }
    const kontext = stripTagsClean(kontextRoh).slice(-400)
    const score = berechneTabellenScore(kontext, text, zeilen, zahlenZellen)
    // Kompakte 1-Zeilen-/2-Zahlen-Tabellen (z. B. TAC in GOOGL 10-Qs) nur bei starkem Keyword-Match zulassen
    if ((zeilen < 2 || zahlenZellen < 4) && score < 14) continue
    if (score >= 11) {
      kandidaten.push({ score, kontext: kontext.slice(-260), text, index: m.index })
    }
  }

  // Top-Tabellen nach Score wählen, dann für Lesbarkeit in Dokument-Reihenfolge sortieren
  const top = [...kandidaten]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_TABELLEN_PRO_FILING * 2)

  const ausgewaehlt: Kandidat[] = []
  let chars = 0
  for (const k of top) {
    const blockLen = k.kontext.length + k.text.length + 60
    if (ausgewaehlt.length >= MAX_TABELLEN_PRO_FILING) break
    if (chars + blockLen > MAX_TABELLEN_CHARS_PRO_FILING && ausgewaehlt.length >= 4) continue
    ausgewaehlt.push(k)
    chars += blockLen
  }
  ausgewaehlt.sort((a, b) => a.index - b.index)

  const tabellenBloecke = ausgewaehlt.map(
    (k, i) =>
      `[TABELLE ${i + 1} | ${meta.filingLabel}${meta.reportDate ? ` | Ende ${meta.reportDate}` : ''}]\nKontext: ${k.kontext}\n${k.text}`,
  )

  const prosa = extrahiereRelevanteProsaSaetze(clean)
  const parts = [...tabellenBloecke]
  if (prosa) {
    parts.push(`[MD&A FLIESSTEXT-KENNZAHLEN | ${meta.filingLabel}]\n${prosa}`)
  }

  const tabellenText = parts.join('\n\n')
  const pruefText = tabellenText
  const quellZahlenIndex = baueQuellZahlenIndex(pruefText)

  return {
    tabellenText,
    pruefText,
    quellZahlenIndex,
    anzahlTabellen: ausgewaehlt.length,
  }
}
