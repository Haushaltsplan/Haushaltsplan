/** Reine Zahlen- und Skripthelfer für Stock Race. Keine Schätzungen, keine Netzwerkzugriffe. */

export const STOCK_RACE_EINSATZ = 10_000
export const STOCK_RACE_EINSATZ_GESPROCHEN = 'Ten thousand dollars.'

export type StockRaceSeite = 'a' | 'b'

export type StockRacePunkt = { d: string; a: number; b: number }

export type StockRaceFakten = {
  nameA: string
  nameB: string
  tickerA: string
  tickerB: string
  jahr: number
  flipped: boolean
  frueh: StockRaceSeite
  endA: number
  endB: number
  fundamentalSatz: string | null
}

export function zaehleWoerter(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9$%]/.test(w)).length
}

export function usdKurz(n: number): string {
  const v = Math.round(n)
  return `$${v.toLocaleString('en-US')}`
}

export function pctKurz(n: number): string {
  const v = Math.round(n)
  const sign = v > 0 ? '+' : ''
  return `${sign}${v}%`
}

export function kurzName(raw: string, ticker: string): string {
  const t = raw
    .replace(/\b(incorporated|corporation|corp\.?|inc\.?|ltd\.?|limited|plc|se|ag|n\.v\.|sa|holdings?|group|class [a-c])\b/gi, '')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 18) return ticker
  return t
}

export function spokenAus(start: string, turn: string, finish: string): string {
  return [start, turn, finish]
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
}

export function saubererEventLabel(roh: string, jahr: number, flipped: boolean): string {
  const fallback = flipped ? `${jahr}: the lead flips` : `${jahr}: the gap breaks open`
  const t = roh.replace(/\s+/g, ' ').trim()
  if (!t.startsWith(`${jahr}:`)) return fallback
  if (t.length < 8 || t.length > 42) return fallback
  if (/[$%]/.test(t)) return fallback
  const ohneJahr = t.replace(String(jahr), '')
  if (/\d/.test(ohneJahr)) return fallback
  return t
}

function name(f: StockRaceFakten, seite: StockRaceSeite): string {
  return seite === 'a' ? f.nameA : f.nameB
}

function betrag(f: StockRaceFakten, seite: StockRaceSeite): number {
  return seite === 'a' ? f.endA : f.endB
}

export function siegerSeite(f: Pick<StockRaceFakten, 'endA' | 'endB'>): StockRaceSeite {
  return f.endA >= f.endB ? 'a' : 'b'
}

/** Schablone nur aus mitgegebenen Zahlen. Trifft 45–55 Wörter. */
export function fallbackSkript(f: StockRaceFakten): { start: string; turn: string; finish: string; eventLabel: string } {
  const frueh = name(f, f.frueh)
  const sieger = siegerSeite(f)
  const siegerName = name(f, sieger)
  const verlierer: StockRaceSeite = sieger === 'a' ? 'b' : 'a'
  const verliererName = name(f, verlierer)
  const startVoll = `${STOCK_RACE_EINSATZ_GESPROCHEN} ${f.nameA} and ${f.nameB} start even. No winner yet.`
  const startKurz = `${STOCK_RACE_EINSATZ_GESPROCHEN} ${f.nameA} and ${f.nameB} start even.`
  const turn = f.flipped
    ? `${frueh} leads the first stretch. Then ${f.jahr} — the lead flips. ${siegerName} pulls away and holds.`
    : `${frueh} leads from the open. Then ${f.jahr} — the gap breaks open. ${siegerName} keeps the lead.`
  const kern = `Today — ${siegerName} finishes at ${usdKurz(betrag(f, sieger))}. ${verliererName} ends at ${usdKurz(betrag(f, verlierer))}.`
  const frage = 'Which name would you have held?'
  const extra = f.fundamentalSatz ?? 'The tape tells the story.'
  const polster = ['', 'The start is level.', 'The start is level. Both names are in.']
  const varianten = polster.flatMap((p) => {
    const start = p ? `${startVoll} ${p}` : startVoll
    const startOhne = p ? `${startKurz} ${p}` : startKurz
    return [
      { start, finish: `${kern} ${extra} ${frage}` },
      { start: startOhne, finish: `${kern} ${extra} ${frage}` },
      { start, finish: `${kern} ${frage}` },
    ]
  })
  const treffer = varianten.find((v) => skriptIstSauber(v.start, turn, v.finish, f))
  const gewaehlt = treffer ?? varianten[0]!
  return {
    start: gewaehlt.start,
    turn,
    finish: gewaehlt.finish,
    eventLabel: saubererEventLabel('', f.jahr, f.flipped),
  }
}

export function skriptIstSauber(
  start: string,
  turn: string,
  finish: string,
  f: StockRaceFakten,
): boolean {
  const text = spokenAus(start, turn, finish)
  const worte = zaehleWoerter(text)
  if (worte < 45 || worte > 55) return false
  if (!/—/.test(turn) || !/—/.test(finish)) return false
  if ((start.match(/—/g) ?? []).length > 0) return false
  if (/!/.test(text)) return false
  if (/\b(insane|crazy|unbelievable|incredible|massive|explosive)\b/i.test(text)) return false
  const sieger = siegerSeite(f)
  const verlierer: StockRaceSeite = sieger === 'a' ? 'b' : 'a'
  const siegerSatz = `${name(f, sieger)} finishes at ${usdKurz(betrag(f, sieger))}.`
  const verliererSatz = `${name(f, verlierer)} ends at ${usdKurz(betrag(f, verlierer))}.`
  if (!finish.includes(siegerSatz) || !finish.includes(verliererSatz)) return false
  if (start.includes(usdKurz(f.endA)) || start.includes(usdKurz(f.endB))) return false
  if (!turn.includes(`Then ${f.jahr} —`)) return false
  if (f.fundamentalSatz && !finish.includes(f.fundamentalSatz)) return false
  const erlaubt = new Set([usdKurz(f.endA), usdKurz(f.endB), usdKurz(STOCK_RACE_EINSATZ), '$10000'])
  for (const bet of text.match(/\$\d[\d,]*/g) ?? []) {
    if (!erlaubt.has(bet)) return false
  }
  const prozentErlaubt = new Set<string>()
  if (f.fundamentalSatz) {
    for (const p of f.fundamentalSatz.match(/\d+(?:\.\d+)?%/g) ?? []) prozentErlaubt.add(p)
  }
  for (const p of text.match(/\d+(?:\.\d+)?%/g) ?? []) {
    if (!prozentErlaubt.has(p)) return false
  }
  for (const jahr of text.match(/\b(?:19|20)\d{2}\b/g) ?? []) {
    if (jahr !== String(f.jahr)) return false
  }
  const saetze = text.split(/[.?]+\s*/).filter((s) => /[A-Za-z0-9]/.test(s))
  if (saetze.some((s) => zaehleWoerter(s) > 8)) return false
  return true
}

export function gapText(tickerA: string, a: number, tickerB: string, b: number): string {
  const lead = a >= b ? tickerA : tickerB
  const diff = Math.abs(a - b)
  const klein = Math.max(1, Math.min(a, b))
  const mult = Math.max(a, b) / klein
  const multTxt = mult >= 1.35 ? ` · ${mult.toFixed(1)}x` : ''
  return `${lead} LEAD: +${usdKurz(diff)}${multTxt}`
}

export function fundamentalSatz(name: string, operatingMargin: number | null, roe: number | null): string | null {
  if (operatingMargin != null && operatingMargin > 0 && operatingMargin < 0.9) {
    return `${name}'s operating margin is ${Math.round(operatingMargin * 100)}%.`
  }
  if (roe != null && roe > 0 && roe < 1.5) {
    return `${name}'s return on equity is ${Math.round(roe * 100)}%.`
  }
  return null
}

export function titelFuerRennen(tickerA: string, tickerB: string, label: string): string {
  const titel = `${tickerA} vs ${tickerB}: ${usdKurz(STOCK_RACE_EINSATZ)} ${label}`
  return titel.length <= 70 ? titel : `${tickerA} vs ${tickerB}: ${usdKurz(STOCK_RACE_EINSATZ)} race`
}

export function beschreibungFuerRennen(opts: {
  nameA: string
  nameB: string
  tickerA: string
  tickerB: string
  label: string
  endA: number
  endB: number
  eventLabel: string
}): string {
  const { nameA, nameB, tickerA, tickerB, label, endA, endB, eventLabel } = opts
  return [
    `${nameA} (${tickerA}) vs ${nameB} (${tickerB}): ${usdKurz(STOCK_RACE_EINSATZ)} invested, ${label}.`,
    `Finish: ${tickerA} ${usdKurz(endA)} · ${tickerB} ${usdKurz(endB)}.`,
    eventLabel,
    '',
    'Not investment advice. Altered or synthetic media.',
    `#Shorts #${tickerA} #${tickerB} #investing`,
  ].join('\n')
}
