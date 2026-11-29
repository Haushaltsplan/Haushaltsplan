/**
 * Englisches Stock-Race-Voiceover, 45–55 Wörter.
 * Modell: gemini-3.5-flash-lite über den Free-Key, kein Billing.
 * Jede Zahl kommt aus dem Faktenblatt, nicht aus dem Modell.
 */
import 'server-only'

import { resolveGeminiFreeTierProvider, runCoachCompletion } from '@/lib/ki-coach-backend'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'
import {
  STOCK_RACE_EINSATZ,
  STOCK_RACE_EINSATZ_GESPROCHEN,
  beschreibungFuerRennen,
  fallbackSkript,
  saubererEventLabel,
  siegerSeite,
  skriptIstSauber,
  spokenAus,
  titelFuerRennen,
  usdKurz,
  type StockRaceFakten,
  type StockRaceSeite,
} from '@/lib/youtube/stock-race/stock-race-format'
import { ladeStockRace, type StockRaceZeitraum } from '@/lib/youtube/stock-race/stock-race-kurse-server'
import { STOCK_RACE_MUSIK_VOLUME } from '@/lib/youtube/stock-race/stock-race-musik'
import { STOCK_RACE_GOLD, STOCK_RACE_GRUEN, type StockRaceProps } from '@/remotion/stock-race-types'

const MODELL = 'gemini-3.5-flash-lite'

const SYSTEM = `You write the spoken voiceover for "Stock Race", a 20-second YouTube Short. Two stocks. Ten thousand dollars each. A tense race call: short sentences, a held breath before the turn, then the finish. Precise. No shouting, no hype adjectives.

## Length
45 to 55 words total, across start + turn + finish. Count every word. 4 to 8 words per sentence. If a sentence would run longer, split it.

## Pacing
Build pressure. The start names the stake and refuses to say who wins. The turn lets one name look safe, then the em dash breaks it. The finish lands the two amounts, then the cup.
Use an em dash (—) exactly twice: once in turn, in the phrase "Then YEAR —", and once in finish, in the phrase "Today —". Nowhere else. No exclamation marks.

## Three acts
start (about 4 seconds): ten thousand dollars, both names, they start even. Do not say who wins. Do not say either finishing dollar amount.
turn (about 8 seconds): who looks ahead early, then the one year we give you snaps the race. That year is the only catalyst. Do not invent a second year, a percent, or a dollar figure.
finish (about 8 seconds): resolve both ending amounts with the exact sentences we give you, then the fundamental sentence if we give one, then one short question about who takes the cup.

## Voice
Contractions are fine. Tension comes from the pause and the turn, not from louder words.
Forbidden: insane, crazy, unbelievable, incredible, massive, explosive, delve, game-changer, unstoppable, groundbreaking.

## Numbers
You may only speak numbers that appear in the user message. Copy the two finishing sentences and the fundamental sentence character for character. Do not round them. Do not add a third dollar amount.`

function parseJson(reply: string): Record<string, unknown> | null {
  const t = reply.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  try {
    const j = JSON.parse(t) as unknown
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
}

function name(f: StockRaceFakten, seite: StockRaceSeite): string {
  return seite === 'a' ? f.nameA : f.nameB
}

function userPrompt(f: StockRaceFakten): string {
  const sieger = siegerSeite(f)
  const verlierer: StockRaceSeite = sieger === 'a' ? 'b' : 'a'
  const frueh = name(f, f.frueh)
  const siegerName = name(f, sieger)
  const verliererName = name(f, verlierer)
  const siegerSatz = `${siegerName} finishes at ${usdKurz(sieger === 'a' ? f.endA : f.endB)}.`
  const verliererSatz = `${verliererName} ends at ${usdKurz(verlierer === 'a' ? f.endA : f.endB)}.`
  const lage = f.flipped
    ? `${frueh} leads in the early months. The lead changes. ${siegerName} is ahead at the end.`
    : `${frueh} leads from the early months through the end. The gap widens. Nobody takes the lead away.`
  return [
    `Company A: ${f.nameA} (${f.tickerA}), ending value ${usdKurz(f.endA)}.`,
    `Company B: ${f.nameB} (${f.tickerB}), ending value ${usdKurz(f.endB)}.`,
    `Stake: ${usdKurz(STOCK_RACE_EINSATZ)} each, spoken as "${STOCK_RACE_EINSATZ_GESPROCHEN}"`,
    `Turning year: ${f.jahr}. Use it only as "Then ${f.jahr} —".`,
    lage,
    `Finish must contain these sentences verbatim: "${siegerSatz}" "${verliererSatz}"`,
    f.fundamentalSatz
      ? `Finish must also contain this sentence verbatim: "${f.fundamentalSatz}"`
      : 'No fundamental figure is available. Do not invent a margin, ROIC, or ROE.',
    'End finish with a question of at most 8 words about who takes the cup.',
    'Return JSON: {"start":"","turn":"","finish":"","eventLabel":""}.',
    `eventLabel starts with "${f.jahr}: " and then 2 to 5 words. No digits except ${f.jahr}. No dollar sign. If you are not sure of a real catalyst that year, use "${f.flipped ? 'the lead flips' : 'the gap breaks open'}".`,
  ].join('\n')
}

async function skriptVomModell(f: StockRaceFakten): Promise<{ start: string; turn: string; finish: string; eventLabel: string } | null> {
  const provider = resolveGeminiFreeTierProvider()
  if (!provider) return null
  const schema = {
    type: 'object',
    properties: {
      start: { type: 'string' },
      turn: { type: 'string' },
      finish: { type: 'string' },
      eventLabel: { type: 'string' },
    },
    required: ['start', 'turn', 'finish', 'eventLabel'],
  }
  for (let versuch = 0; versuch < 2; versuch++) {
    const hinweis =
      versuch === 0
        ? userPrompt(f)
        : `${userPrompt(f)}\nThe previous draft missed the word count or changed a number. Rewrite inside 45 to 55 words.`
    const result = await runCoachCompletion(provider.provider, provider.apiKey, SYSTEM, [{ role: 'user', content: hinweis }], {
      geminiModels: [MODELL],
      geminiForceFreeApiKey: true,
      jsonResponse: { schema },
      thinkingMinimal: true,
      maxOutputTokens: 1024,
      timeoutMs: 35_000,
      geminiTotalBudgetMs: 80_000,
    })
    if (!result.ok) continue
    const roh = parseJson(result.reply)
    if (!roh) continue
    const start = text(roh.start)
    const turn = text(roh.turn)
    const finish = text(roh.finish)
    if (!skriptIstSauber(start, turn, finish, f)) continue
    return { start, turn, finish, eventLabel: saubererEventLabel(text(roh.eventLabel), f.jahr, f.flipped) }
  }
  return null
}

export async function generiereStockRace(opts: {
  tickerA: string
  tickerB: string
  zeitraum: StockRaceZeitraum
}): Promise<{ props: StockRaceProps; warnungen: string[] }> {
  const roh = await ladeStockRace(opts.tickerA, opts.tickerB, opts.zeitraum)
  const f = roh.fakten
  const warnungen: string[] = []
  if (roh.waehrungHinweis) warnungen.push(roh.waehrungHinweis)
  if (!f.fundamentalSatz) warnungen.push('Keine Operating Margin oder ROE beim Sieger. Das Skript nennt keine Kennzahl.')
  const modell = await skriptVomModell(f)
  const skript = modell ?? fallbackSkript(f)
  if (!modell) warnungen.push('Skript aus der Zahlenschablone. Das Modell lag außerhalb der Regeln oder der Free-Key fehlt.')
  const [logoA, logoB] = await Promise.all([
    findeMoatShortLogo({ ticker: f.tickerA, firmenname: f.nameA, isin: null, website: null, symbolYahoo: f.tickerA }),
    findeMoatShortLogo({ ticker: f.tickerB, firmenname: f.nameB, isin: null, website: null, symbolYahoo: f.tickerB }),
  ])
  const spoken = spokenAus(skript.start, skript.turn, skript.finish)
  const props: StockRaceProps = {
    tickerA: f.tickerA,
    tickerB: f.tickerB,
    nameA: f.nameA,
    nameB: f.nameB,
    logoA,
    logoB,
    farbeA: STOCK_RACE_GOLD,
    farbeB: STOCK_RACE_GRUEN,
    zeitraum: opts.zeitraum,
    zeitraumLabel: roh.zeitraumLabel,
    investUsd: STOCK_RACE_EINSATZ,
    punkte: roh.punkte,
    eventIndex: roh.eventIndex,
    eventLabel: skript.eventLabel,
    flipped: f.flipped,
    endA: f.endA,
    endB: f.endB,
    pctA: (f.endA / STOCK_RACE_EINSATZ - 1) * 100,
    pctB: (f.endB / STOCK_RACE_EINSATZ - 1) * 100,
    fundamentalSatz: f.fundamentalSatz,
    start: skript.start,
    turn: skript.turn,
    finish: skript.finish,
    spoken,
    voiceSrc: null,
    voiceAlignment: null,
    stimmeTempo: 1,
    musicSrc: null,
    musicGain: STOCK_RACE_MUSIK_VOLUME,
    backgroundImageUrl: null,
    title: titelFuerRennen(f.tickerA, f.tickerB, roh.zeitraumLabel),
    description: beschreibungFuerRennen({
      nameA: f.nameA,
      nameB: f.nameB,
      tickerA: f.tickerA,
      tickerB: f.tickerB,
      label: roh.zeitraumLabel,
      endA: f.endA,
      endB: f.endB,
      eventLabel: skript.eventLabel,
    }),
  }
  return { props, warnungen }
}
