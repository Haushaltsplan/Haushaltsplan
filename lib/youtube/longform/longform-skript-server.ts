/**
 * Skript-Pipeline (Billing-Key, Gemini 4):
 * Argon schreibt Hooks und Abschnitte, Carbon prüft Behauptungen, Hydrogen formuliert einzelne Sätze um.
 * Zahlen kommen nur aus dem Faktenblatt; `longform-pruefung` kontrolliert das danach ohne KI.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion, type CoachMessage } from '@/lib/ki-coach-backend'
import { hookKatalogFuerPrompt } from '@/lib/youtube/longform/longform-abwechslung'
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { faktenFuerPrompt } from '@/lib/youtube/longform/longform-fakten'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'
import {
  LONGFORM_ABSCHNITT_TITEL,
  LONGFORM_HOOK_TYPEN,
  LONGFORM_SZENEN,
  type LongformAbschnitt,
  type LongformAbschnittId,
  type LongformFaktenblatt,
  type LongformHookTyp,
  type LongformHookVorschlag,
  type LongformProjektZustand,
  type LongformSatz,
  type LongformSkript,
  type LongformSzenenTyp,
} from '@/lib/youtube/longform/longform-types'

export type LongformDokument = { name: string; mime: string; base64: string }

function kette(envKey: string, standard: string[]): string[] {
  const env = process.env[envKey]?.split(/[,;\s]+/).filter(Boolean) ?? []
  return [...new Set([...env, ...standard])]
}

const MODELLE = {
  schreiben: () => kette('LONGFORM_GEMINI_SCHREIBEN', ['gemini-4-argon', 'gemini-3.1-pro-preview']),
  pruefen: () => kette('LONGFORM_GEMINI_PRUEFEN', ['gemini-4-carbon', 'gemini-4-argon', 'gemini-3.1-pro-preview']),
  klein: () => kette('LONGFORM_GEMINI_KLEIN', ['gemini-4-hydrogen', 'gemini-3.8-flash']),
}

type Stufe = 'low' | 'medium' | 'high'

async function frage<T>(opts: {
  rolle: keyof typeof MODELLE
  system: string
  nutzer: string
  dokumente?: LongformDokument[]
  schema: Record<string, unknown>
  denkstufe: Stufe
  maxTokens?: number
}): Promise<{ daten: T; modell: string }> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') throw new Error('GEMINI_API_KEY fehlt (Long-Form nutzt den Billing-Key).')
  const nachricht: CoachMessage = {
    role: 'user',
    content: opts.nutzer,
    ...(opts.dokumente?.length ? { images: opts.dokumente.map((d) => ({ mimeType: d.mime, base64: d.base64 })) } : {}),
  }
  const r = await runCoachCompletion(provider.provider, provider.apiKey, opts.system, [nachricht], {
    geminiModels: MODELLE[opts.rolle](),
    geminiForcePaidApiKey: true,
    jsonResponse: { schema: opts.schema },
    skipMessageTrim: true,
    thinkingLevel: opts.denkstufe,
    timeoutMs: 120_000,
    geminiTotalBudgetMs: 240_000,
    maxOutputTokens: opts.maxTokens ?? 32_768,
  })
  if (!r.ok) throw new Error(r.hint)
  try {
    return { daten: JSON.parse(r.reply) as T, modell: r.model ?? MODELLE[opts.rolle]()[0]! }
  } catch {
    throw new Error('Gemini lieferte kein gültiges JSON. Bitte nochmal versuchen.')
  }
}

const STIL = `You write long-form YouTube stock analyses in ENGLISH ONLY for a calm, sharp, independent investor who narrates with his own cloned voice.
LANGUAGE LOCK: Every spoken word must be English. Sources may be German (company description, moat reasons) — translate meaning, never paste German words (no "Burggraben", "Technologie", "Halbleiter", "Umsatz", "Aktie", umlauts, etc.). On-screen fokus/titles: English only.
Voice: confident, warm, slightly dry humour, zero hype, but entertaining — tension and curiosity, not a spreadsheet readout. Talk to one viewer ("you"). Use contractions.
Cold open: the first sentence must land like a trailer beat (a shocking number, a sharp claim, or a dilemma). No throat-clearing.
Sentences are spoken by text-to-speech: 6 to 22 words, one idea each, no lists, no brackets, no emojis, no abbreviations the voice could misread (write "percent" only via the % sign attached to a number).
Every number you write must be copied exactly from the FACT SHEET text column and its fact id listed in faktIds. Never compute, round differently, convert or invent numbers, dates, names or events. If a fact is missing, say it qualitatively or leave it out.
Qualitative claims must come from the company description, the moat check texts or the attached documents. No outside knowledge about recent news, products or people unless it is in the sources.
Banned phrases: "let's dive in", "in today's video", "without further ado", "game changer", "buckle up", "at the end of the day", "it's worth noting", "delve", "testament to", "stay tuned", "no-brainer", "smash that like button", "now let's look at", "as you can see".
Transitions grow out of the content (a number, a tension, a question).`

const KAPITEL_MIT_DOKUMENTEN = new Set<LongformAbschnittId>(['hook', 'geschaeft', 'burggraben', 'risiken', 'fazit'])
const ZAHLEN_REIHEN = new Set(['umsatz', 'gewinn', 'fcf', 'capex', 'schulden', 'aktien', 'marge', 'roic'])
const BEWERTUNG_REIHEN = new Set(['kgv', 'ev_ebitda', 'ev_rev', 'fcf_rendite'])

/** PDFs nur bei den Kapiteln, deren Geschichte nicht vollständig im Faktenblatt steht. */
export function kapitelMitDokumenten(id: LongformAbschnittId): boolean {
  return KAPITEL_MIT_DOKUMENTEN.has(id)
}

function reiheBasis(id: string): string | null {
  if (!id.startsWith('reihe.')) return null
  const rest = id.slice('reihe.'.length)
  if (rest.startsWith('marge.')) return 'marge'
  if (rest.startsWith('fcf_rendite')) return 'fcf_rendite'
  if (rest.startsWith('ev_ebitda')) return 'ev_ebitda'
  if (rest.startsWith('ev_rev')) return 'ev_rev'
  return rest.split('.')[0] ?? null
}

function faktPasst(id: string, abschnitt: LongformAbschnittId): boolean {
  const reihe = reiheBasis(id)
  switch (abschnitt) {
    case 'hook':
      return reihe == null
    case 'chart10k':
      return id.startsWith('k10.')
    case 'geschaeft':
      return id.startsWith('seg.') || id.startsWith('geo.')
    case 'burggraben':
      return id.startsWith('moat.') || id.startsWith('km.') || id === 'sc.burggraben'
    case 'zahlen':
      return reihe != null && ZAHLEN_REIHEN.has(reihe)
    case 'inhaber':
      return id.startsWith('own.')
    case 'bewertung':
      return reihe != null && BEWERTUNG_REIHEN.has(reihe)
    case 'risiken':
      return id.startsWith('risk.') || id === 'km.net_debt_ebitda' || id === 'km.aktien_verwaesserung'
    case 'scorecard':
      return id.startsWith('sc.')
    case 'fazit':
      return id.startsWith('sc.') || id.startsWith('risk.') || id === 'val.ev_ebitda_abstand' || id === 'moat.score' || id === 'fazit.urteil'
    default:
      return true
  }
}

function moatFuerKapitel(fb: LongformFaktenblatt, abschnitt?: LongformAbschnittId): string {
  const m = fb.moat
  if (abschnitt === 'chart10k' || abschnitt === 'zahlen' || abschnitt === 'inhaber' || abschnitt === 'bewertung' || abschnitt === 'scorecard') return ''
  if (!m) return abschnitt == null || abschnitt === 'hook' || abschnitt === 'burggraben' ? 'MOAT CHECK: not available.' : ''
  if (abschnitt === 'geschaeft') return m.geschaeftsmodell ? `BUSINESS MODEL:\n${m.geschaeftsmodell}` : ''
  if (abschnitt === 'fazit') return `MOAT SCORE: ${m.score}/10 (${m.urteil}). Use moat.score as written.`
  if (abschnitt === 'risiken') return m.zerstoerung.length ? `WHAT COULD BREAK IT:\n${m.zerstoerung.join(' | ')}` : ''
  const nurMoat = abschnitt === 'burggraben'
  return `MOAT CHECK (pillar shape from app assessment, overall score locked to scorecard):\nOverall moat score: ${m.score}/10 (${m.urteil}). Pillar scores average to this overall score — use moat.score and the pillar scores as written, never invent a different total.\n${nurMoat ? '' : `Business model: ${m.geschaeftsmodell}\n`}${m.pfeiler
    .map((p) => `- ${p.label} ${p.score}/10: ${p.begruendung} Risk: ${p.risiko}`)
    .join('\n')}\nWhat could break it: ${m.zerstoerung.join(' | ')}`
}

function kontext(fb: LongformFaktenblatt, thema: string, opt?: { abschnitt?: LongformAbschnittId }): string {
  const abschnitt = opt?.abschnitt
  const nurMoat = abschnitt === 'burggraben'
  const mitBeschreibung = abschnitt == null || abschnitt === 'hook' || abschnitt === 'geschaeft'
  const mitMix = abschnitt == null || abschnitt === 'hook' || abschnitt === 'geschaeft'
  const blatt = abschnitt ? { ...fb, fakten: fb.fakten.filter((f) => faktPasst(f.id, abschnitt)) } : fb
  return [
    `COMPANY: ${fb.firmenname} (${fb.ticker})${fb.sektor ? `, sector ${fb.sektor}` : ''}${fb.branche ? `, industry ${fb.branche}` : ''}`,
    `VIDEO TOPIC FROM THE CREATOR: ${thema || '(none given, choose the most interesting angle the data supports)'}`,
    mitBeschreibung && fb.beschreibung ? `COMPANY DESCRIPTION (German source — translate into English meaning only, never quote German):\n${fb.beschreibung.slice(0, 2500)}` : '',
    moatFuerKapitel(fb, abschnitt),
    (abschnitt == null || abschnitt === 'burggraben') && fb.burggraben
      ? `SCORECARD MOAT COLUMN (quality ${fb.burggraben.score ?? 'n/a'}/10 — same number as moat.score):\n${fb.burggraben.balken.map((b) => `- ${b.label}: ${b.wertText}`).join('\n')}`
      : '',
    nurMoat
      ? 'REVENUE MIX: forbidden in this chapter. How the company gets paid was the previous chapter. Do not mention customers, products, or segments.'
      : mitMix
        ? fb.segmente
          ? `REVENUE MIX available: product/service (${fb.segmente.art}, seg.* facts)${fb.geografien ? ' AND geographic regions (geo.* facts)' : ''}.`
          : 'REVENUE MIX: not available, do not use scene moat_segmente.'
        : '',
    `FACT SHEET (id | label | allowed text | date):\n${faktenFuerPrompt(blatt)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const SATZ_SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    faktIds: { type: 'array', items: { type: 'string' } },
    szene: { type: 'string', enum: [...LONGFORM_SZENEN] },
    fokus: { type: 'string' },
    betonung: { type: 'string' },
    bildWunsch: { type: 'string' },
    konkurrenten: { type: 'array', items: { type: 'string' } },
  },
  required: ['text', 'faktIds', 'szene'],
}

type SatzRoh = { text: string; faktIds?: string[]; szene?: string; fokus?: string; betonung?: string; bildWunsch?: string; konkurrenten?: string[] }

const SZENEN_JE_ABSCHNITT: Partial<Record<LongformAbschnittId, LongformSzenenTyp[]>> = {
  hook: ['hook_zahl', 'hook_frage', 'hook_bild', 'titel_karte'],
  chart10k: ['chart_linie', 'chart_endwert', 'chart_drawdown', 'chart_vergleich', 'bild'],
  geschaeft: ['moat_geschaeft', 'moat_segmente'],
  burggraben: ['moat_pfeiler', 'moat_scorecard', 'moat_finanzen', 'bild'],
  zahlen: ['zahl_reihe', 'bild'],
  inhaber: ['inhaber_anteile', 'bild'],
  bewertung: ['zahl_reihe', 'bild'],
  risiken: ['risiko_karte', 'bild'],
  scorecard: ['scorecard_spalten', 'bild'],
  fazit: ['risiko_karte', 'scorecard_spalten', 'fazit_antwort', 'bild'],
}

let satzZaehler = 0
function neueSatzId(abschnitt: string): string {
  satzZaehler = (satzZaehler + 1) % 1_000_000
  return `${abschnitt}-${Date.now().toString(36)}-${satzZaehler.toString(36)}`
}

function satzAusRoh(r: SatzRoh, abschnitt: LongformAbschnittId, fb: LongformFaktenblatt): LongformSatz {
  const erlaubt = SZENEN_JE_ABSCHNITT[abschnitt] ?? [...LONGFORM_SZENEN]
  let szene = (LONGFORM_SZENEN as readonly string[]).includes(r.szene ?? '') ? (r.szene as LongformSzenenTyp) : erlaubt[0]!
  const geschaeftImMoat = abschnitt === 'burggraben' && (szene === 'moat_geschaeft' || szene === 'moat_segmente')
  if (!erlaubt.includes(szene) && !geschaeftImMoat) szene = erlaubt[0]!
  if (szene === 'moat_segmente' && !fb.segmente) szene = abschnitt === 'burggraben' ? 'moat_pfeiler' : 'moat_geschaeft'
  if (szene === 'chart_drawdown' && !fb.chart?.drawdown) szene = 'chart_linie'
  if (szene === 'chart_vergleich' && fb.chart?.endwertSpy == null) szene = 'chart_endwert'
  if (abschnitt !== 'burggraben' && (szene === 'moat_pfeiler' || szene === 'moat_scorecard') && !fb.moat && !fb.burggraben) szene = 'moat_geschaeft'
  const text = r.text.replace(/\s+/g, ' ').trim()
  const faktIds = [...new Set(r.faktIds ?? [])].filter((id) => !id.startsWith('hook.'))
  if (abschnitt === 'burggraben' && faktIds.some((id) => id.startsWith('km.'))) szene = 'moat_finanzen'
  const bildSzene = szene === 'bild' || szene === 'hook_bild'
  return {
    id: neueSatzId(abschnitt),
    text,
    faktIds,
    visual: {
      szene,
      fokus: r.fokus?.trim() || null,
      betonung: r.betonung?.trim() || null,
      bildWunsch: abschnitt === 'geschaeft' || !bildSzene ? null : r.bildWunsch?.trim() || null,
      konkurrenten: konkurrentenAusRoh(r.konkurrenten, text),
      konkurrentLogos: [],
    },
  }
}

/** Logos nur für Namen, die der Satz nennt. Ein Fehlschlag lässt den Namen weg. */
export async function logosFuerKonkurrenten(abschnitte: LongformAbschnitt[]) {
  const cache = new Map<string, string | null>()
  for (const a of abschnitte) {
    for (const s of a.saetze) {
      const logos: { name: string; url: string }[] = []
      for (const name of s.visual.konkurrenten ?? []) {
        const key = name.toLowerCase()
        if (!cache.has(key)) {
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '')
          let url: string | null = null
          if (slug) {
            try {
              url = await findeMoatShortLogo({
                ticker: slug.slice(0, 12).toUpperCase(),
                firmenname: name,
                isin: null,
                website: `https://${slug}.com`,
                symbolYahoo: null,
              })
            } catch {
              url = null
            }
          }
          cache.set(key, url)
        }
        const url = cache.get(key)
        if (url) logos.push({ name, url })
      }
      s.visual.konkurrentLogos = logos
    }
  }
}

/** Nur Namen, die im Satz wirklich stehen. Höchstens vier. */
function konkurrentenAusRoh(roh: string[] | undefined, text: string): string[] {
  const low = text.toLowerCase()
  const gesehen = new Set<string>()
  const out: string[] = []
  for (const eintrag of roh ?? []) {
    const name = eintrag.replace(/\s+/g, ' ').trim()
    const key = name.toLowerCase()
    if (name.length < 2 || name.length > 40 || gesehen.has(key) || !low.includes(key)) continue
    gesehen.add(key)
    out.push(name)
    if (out.length >= 4) break
  }
  return out
}

export async function erzeugeHooks(opts: {
  zustand: LongformProjektZustand
  gesperrt: LongformHookTyp[]
  fruehereLeitfragen: string[]
  dokumente: LongformDokument[]
}): Promise<LongformHookVorschlag[]> {
  const fb = opts.zustand.faktenblatt
  const nutzer = [
    kontext(fb, opts.zustand.thema, { abschnitt: 'hook' }),
    `ALLOWED HOOK TYPES (pick three different ones that the data genuinely supports):\n${hookKatalogFuerPrompt(opts.gesperrt)}`,
    opts.fruehereLeitfragen.length ? `GUIDING QUESTIONS OF RECENT VIDEOS (do not reuse their angle or wording):\n${opts.fruehereLeitfragen.map((q) => `- ${q}`).join('\n')}` : '',
    opts.zustand.hookHinweis?.trim()
      ? `CREATOR NOTES FOR THE OPENING (follow these for angle, tone and shape. They do not add facts. If a note asks for a number that is not in the fact sheet, leave that number out):\n${opts.zustand.hookHinweis.trim()}`
      : '',
    `TASK: Propose exactly 3 openings for this video. Each has a guiding question (leitfrage, ENGLISH) that the whole video will answer at the end, and 2 to 4 spoken ENGLISH sentences (about 20 to 30 seconds).
The opening must feel like a cold open / trailer: first line hits hard, create an open loop, never reveal the final verdict. No greeting, no channel name, no "in this video". Spoken text and leitfrage: English only.
begruendung: one German sentence for the creator (studio only) explaining why this angle fits the data.`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const schema = {
    type: 'object',
    properties: {
      hooks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            typ: { type: 'string', enum: [...LONGFORM_HOOK_TYPEN] },
            leitfrage: { type: 'string' },
            begruendung: { type: 'string' },
            saetze: {
              type: 'array',
              items: { type: 'object', properties: { text: { type: 'string' }, faktIds: { type: 'array', items: { type: 'string' } } }, required: ['text', 'faktIds'] },
            },
          },
          required: ['typ', 'leitfrage', 'begruendung', 'saetze'],
        },
      },
    },
    required: ['hooks'],
  }
  const { daten } = await frage<{ hooks: LongformHookVorschlag[] }>({
    rolle: 'schreiben',
    system: STIL,
    nutzer,
    dokumente: opts.dokumente,
    schema,
    denkstufe: opts.zustand.denkstufe ?? 'medium',
    maxTokens: 12_000,
  })
  return (daten.hooks ?? [])
    .filter((h) => h.saetze?.length && !opts.gesperrt.includes(h.typ))
    .slice(0, 3)
    .map((h) => ({ ...h, saetze: h.saetze.map((s) => ({ text: s.text.trim(), faktIds: s.faktIds ?? [] })) }))
}

/** Leitfrage ohne gerenderten Foto-Hook. Das Video startet beim Chart. */
export async function erzeugeLeitfrage(opts: {
  zustand: LongformProjektZustand
  fruehereLeitfragen: string[]
  dokumente: LongformDokument[]
}): Promise<LongformHookVorschlag> {
  const fb = opts.zustand.faktenblatt
  const nutzer = [
    kontext(fb, opts.zustand.thema, { abschnitt: 'chart10k' }),
    opts.fruehereLeitfragen.length
      ? `GUIDING QUESTIONS OF RECENT VIDEOS (do not reuse their angle or wording):\n${opts.fruehereLeitfragen.map((q) => `- ${q}`).join('\n')}`
      : '',
    opts.zustand.hookHinweis?.trim()
      ? `CREATOR NOTES FOR THE ANGLE (shape the guiding question. They do not add facts):\n${opts.zustand.hookHinweis.trim()}`
      : '',
    `TASK: Propose exactly one ENGLISH guiding question (leitfrage) that the whole video will answer in the final chapter. No spoken hook sentences. The video opens on the 10-year chart, not a photo cold open. typ: pick one of ${LONGFORM_HOOK_TYPEN.join(', ')}. begruendung: one German sentence for the creator.`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const schema = {
    type: 'object',
    properties: {
      typ: { type: 'string', enum: [...LONGFORM_HOOK_TYPEN] },
      leitfrage: { type: 'string' },
      begruendung: { type: 'string' },
    },
    required: ['typ', 'leitfrage', 'begruendung'],
  }
  const { daten } = await frage<{ typ: LongformHookTyp; leitfrage: string; begruendung: string }>({
    rolle: 'schreiben',
    system: STIL,
    nutzer,
    dokumente: opts.dokumente,
    schema,
    denkstufe: opts.zustand.denkstufe ?? 'medium',
    maxTokens: 2_048,
  })
  const leitfrage = daten.leitfrage?.trim()
  if (!leitfrage) throw new Error('Gemini hat keine Leitfrage geliefert.')
  return {
    typ: LONGFORM_HOOK_TYPEN.includes(daten.typ) ? daten.typ : 'offene_frage',
    leitfrage,
    begruendung: daten.begruendung?.trim() || '',
    saetze: [],
  }
}

const ZAHLEN_FOKUS = ['marge', 'roic', 'schulden', 'aktien', 'umsatz', 'gewinn', 'fcf', 'capex'] as const

function zahlenFokus(ids: string[]): string | null {
  for (const id of ids) {
    if (!id.startsWith('reihe.')) continue
    const rest = id.slice('reihe.'.length)
    const hit = ZAHLEN_FOKUS.find((f) => rest === f || rest.startsWith(`${f}.`))
    if (hit) return hit
  }
  return null
}

function stelleZahlenFokusSicher(abschnitte: LongformAbschnitt[]) {
  const zahlen = abschnitte.find((a) => a.id === 'zahlen')
  if (!zahlen) return
  for (const s of zahlen.saetze) {
    if (s.visual.szene !== 'zahl_reihe') continue
    const ausFakt = zahlenFokus(s.faktIds)
    if (ausFakt) s.visual.fokus = ausFakt
  }
}

function satzIstSchaetzungOderVerlust(s: LongformSatz, fb: LongformFaktenblatt): boolean {
  for (const id of s.faktIds) {
    if (/\.e\.\d+$/.test(id)) return true
    const f = fb.fakten.find((x) => x.id === id)
    if (f && typeof f.wert === 'number' && f.wert < 0) return true
  }
  return false
}

/** Pro Fokus höchstens zwei zahl_reihe-Sätze. Ein dritter nur für Schätzung oder Verlust. Bildsätze bleiben. */
function kappeZahlenSaetze(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  const zahlen = abschnitte.find((a) => a.id === 'zahlen')
  if (!zahlen) return
  const zaehler = new Map<string, number>()
  zahlen.saetze = zahlen.saetze.filter((s) => {
    if (s.visual.szene !== 'zahl_reihe') return true
    const fokus = s.visual.fokus ?? zahlenFokus(s.faktIds) ?? '_'
    const n = zaehler.get(fokus) ?? 0
    if (n < 2) {
      zaehler.set(fokus, n + 1)
      return true
    }
    if (n === 2 && satzIstSchaetzungOderVerlust(s, fb)) {
      zaehler.set(fokus, n + 1)
      return true
    }
    return false
  })
}

const BEWERTUNG_FOKUS = ['kgv', 'ev_ebitda', 'ev_rev', 'fcf_rendite'] as const

function bewertungFokus(ids: string[]): string | null {
  for (const id of ids) {
    if (!id.startsWith('reihe.')) continue
    const rest = id.slice('reihe.'.length)
    const hit = BEWERTUNG_FOKUS.find((f) => rest === f || rest.startsWith(`${f}.`))
    if (hit) return hit
  }
  return null
}

function stelleBewertungFokusSicher(abschnitte: LongformAbschnitt[]) {
  const bewertung = abschnitte.find((a) => a.id === 'bewertung')
  if (!bewertung) return
  for (const s of bewertung.saetze) {
    if (s.visual.szene !== 'zahl_reihe') continue
    const ausFakt = bewertungFokus(s.faktIds)
    if (ausFakt) s.visual.fokus = ausFakt
  }
}

function hatSchaetzung(fb: LongformFaktenblatt, prefix: string): boolean {
  return fb.fakten.some((f) => new RegExp(`^reihe\\.${prefix}\\.e\\.\\d+$`).test(f.id))
}

function zahlenAuftrag(fb: LongformFaktenblatt): string {
  const ids = new Set((fb.reihen ?? []).map((r) => r.id))
  const hat = (id: (typeof fb.reihen)[number]['id']) => ids.has(id)
  const schritte: string[] = []
  const nr = () => String(schritte.length + 1)
  if (hat('umsatz')) {
    schritte.push(
      `${nr()}. fokus umsatz. At most two sentences. First: the last finished year is the big number reihe.umsatz, and say in that same sentence that these are revenue bars. Second, only if reihe.umsatz.wachstum exists: that average annual growth alone, no other number.${hatSchaetzung(fb, 'umsatz') ? ' A third sentence only for an estimate fact (reihe.umsatz.e.<year>), spoken as an estimate, with no other number.' : ' Do not mention a forecast.'} Do not list the first year, the low, or the high as their own sentences. The chart already shows every year.`,
    )
  }
  if (hat('gewinn')) {
    const hatVerlust = fb.fakten.some((f) => f.id.startsWith('reihe.gewinn') && typeof f.wert === 'number' && f.wert < 0)
    schritte.push(
      `${nr()}. fokus gewinn. At most two sentences. First: the last finished year reihe.gewinn, net income. Second: ${hatVerlust ? 'a loss year if one exists, or ' : ''}reihe.gewinn.wachstum if that fact exists, alone. Negative years are losses. ${hatSchaetzung(fb, 'gewinn') ? 'A third sentence only for an estimate (reihe.gewinn.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'} Do not list first year, low, or high as their own sentences.`,
    )
  }
  if (hat('fcf')) {
    schritte.push(
      `${nr()}. fokus fcf. At most two sentences. First: the last finished year reihe.fcf, and say this is what is left after the factories. Second, only if reihe.fcf.wachstum exists: whether that free cash flow moved with profit, that one number alone. ${hatSchaetzung(fb, 'fcf') ? 'A third sentence only for an estimate (reihe.fcf.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'}`,
    )
  }
  if (hat('marge')) {
    schritte.push(
      `${nr()}. fokus marge. At most two sentences. One chart, up to three lines: gross reihe.marge.brutto, operating reihe.marge.ebit, net reihe.marge.netto. Skip a line that has no fact. First sentence: a margin is the share left after costs, with one of those facts. Second: whether the line held, rose, or fell. Do not list every year.`,
    )
  }
  if (hat('roic')) {
    schritte.push(
      `${nr()}. fokus roic. One sentence. ROIC (reihe.roic) is what the company earns on the capital it uses. WACC (reihe.roic.wacc) is one current cost-of-capital line, not a history. Prefer the gap reihe.roic.spread (or reihe.roic.spread.ltm if that is the published latest). Do not describe a historical cost of capital. Do not list low and high as their own sentences.`,
    )
  }
  if (hat('capex')) {
    schritte.push(
      `${nr()}. fokus capex. At most two sentences. First: the spending amount reihe.capex. Say the bar is capital spending, not a loss. Second only if reihe.capex.wachstum exists, that growth alone. ${hatSchaetzung(fb, 'capex') ? 'A third sentence only for an estimate (reihe.capex.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'}`,
    )
  }
  if (hat('schulden')) {
    schritte.push(
      `${nr()}. fokus schulden. One sentence. Two bars per year: debt (reihe.schulden) and cash and equivalents (reihe.schulden.bargeld). The spoken number is reihe.schulden.deckung: say only whether that cash covers the debt. Do not mention factories or securities.`,
    )
  }
  if (hat('aktien')) {
    schritte.push(
      `${nr()}. fokus aktien. One sentence. Share count in millions. reihe.aktien.aenderung already says whether the count rose, fell, or stayed roughly flat, and what that does to one shareholder's slice. Say that and nothing beyond it. Do not invent a buyback or an issuance.`,
    )
  }
  if (!schritte.length) {
    return 'zahlen: no yearly series is in the fact sheet. Write one sentence that says the yearly figures are not in the filing export. Scene zahl_reihe. Do not invent a chart or a number.'
  }
  return `zahlen (about 3 to 4 minutes, not longer): Scene zahl_reihe. One idea per sentence. Every number needs its fact id. Do not invent a year, a figure, or an estimate. At most two sentences per fokus. A third sentence for a fokus is allowed only for an estimate fact or a loss year, and that sentence carries no other number. The chart shows every year, the low, and the high — do not read those out as separate sentences. The first sentence of a fokus names the big number and what the line means. The second names only the change (growth, decline, loss, coverage, dilution) when that fact exists. The same fokus keeps one chart on screen. The next fokus cuts hard to the next chart. Exactly one scene bild between two different line charts, never on top of a line. ${bildWunschRegel(fb)} No valuation multiples. Order:\n${schritte.join('\n')}`
}

function bewertungAuftrag(fb: LongformFaktenblatt): string {
  const ids = new Set((fb.reihen ?? []).map((r) => r.id))
  const schritte: string[] = []
  const nr = () => String(schritte.length + 1)
  const erklaer: Record<(typeof BEWERTUNG_FOKUS)[number], string> = {
    kgv: 'Say once, in plain English, that P/E is the share price divided by one year of earnings. A higher line means the market pays more for each dollar of profit.',
    ev_ebitda:
      'Say once that EV/EBITDA prices the whole company, debt included, against profit before interest, tax, and depreciation.',
    ev_rev: 'Say once that EV/Sales is that same company price divided by revenue, and that it ignores profit.',
    fcf_rendite:
      'Say once that free-cash-flow yield is the free cash flow divided by the market value. A higher line means more cash per dollar of price.',
  }
  for (const id of BEWERTUNG_FOKUS) {
    if (!ids.has(id)) continue
    const schnitt = fb.fakten.some((f) => f.id === `reihe.${id}.schnitt`)
      ? `The dashed line is the average, reihe.${id}.schnitt. Use the year count from that fact's label. reihe.${id}.abstand says whether the last finished year sits above or below it.`
      : 'There is no average line. Do not invent one.'
    schritte.push(
      `${nr()}. fokus ${id}. One line of the yearly figure. The big number is the last finished year, reihe.${id}. ${schnitt} ${erklaer[id]} A fact whose label says estimate (reihe.${id}.e.<year>) must be spoken as an estimate. If that fact is missing, do not mention a forecast.`,
    )
  }
  if (!schritte.length) {
    return 'bewertung: no yearly multiple series is in the fact sheet. Write one sentence that says the yearly multiples are not in the filing export. Scene zahl_reihe. Do not invent a chart or a number.'
  }
  return `bewertung: this chapter may run past a minute. Scene zahl_reihe. Line charts only. One idea per sentence. Every number needs its fact id. Do not invent a year, a figure, or an average. The same fokus keeps one chart on screen. The next fokus cuts hard to the next chart. Exactly one scene bild between two different line charts, never on top of a line. ${bildWunschRegel(fb)} Do not cite val.ntm_pe, val.ltm_pe, val.ntm_ev_ebitda, val.ev_ebitda_mitte, val.ev_ebitda_abstand, val.ntm_fcf_rendite, or val.peg_ratio. Those are not the lines on screen. Do not call the stock cheap or expensive. Say above or below its own average. Order:\n${schritte.join('\n')}`
}

function abschnittAuftrag(id: LongformAbschnittId, fb: LongformFaktenblatt): string {
  switch (id) {
    case 'hook':
      return `hook: Keep the chosen opening almost word for word. 2 to 3 spoken English sentences. Every sentence is scene hook_bild. ${bildWunschRegel(fb)}. Show a moment from this company's real business, not a headquarters facade and not a logo poster alone. If the sentence cites a fact id, that number may appear on the picture. Do not invent a founding year, a headcount, a CEO or any number that is not in the fact sheet. Do not use hook_zahl or hook_frage. Do not describe an image as if it were already chosen.`
    case 'chart10k':
      return `chart10k (spoken cold open, about 90 seconds, core beats only, one sentence per number): This is the video opening — no photo hook before it. Order: (1) chart_linie while the lines draw — S&P and sector ETF are already on screen; (2) one sentence per core number with matching faktIds: k10.nur_kurs (price only), then k10.dividenden_usd if present, then k10.endwert (total with dividends), then one of k10.rendite or k10.cagr; (3) ${fb.chart?.drawdown ? 'chart_drawdown for the last completed correction before the rise (k10.drawdown, k10.drawdown_wert). Say that holding through it was required and that the rise came afterwards. Never call a price a bottom, and do not describe the unfinished drop after the final high.' : 'Do not describe a correction, a crash, or a bottom. k10.drawdown is not available.'} (4) one chart_vergleich sentence for S&P${fb.chart?.endwertSektor != null ? ' and, if you need a second comparison sentence, the sector ETF (k10.sektor_endwert / k10.sektor_rendite / k10.vs_sektor)' : ''}. ${fb.chart?.endwertSpy != null ? 'Include k10.spy_endwert or k10.spy_rendite or k10.vs_spy in the comparison. ' : ''}Do not add sentences beyond these beats. At most ONE scene bild in the whole chapter (optional, after endwert or after drawdown). Never place bild between two chart_linie sentences. ${bildWunschRegel(fb)} Each chart sentence = exactly one core number; faktIds and betonung must point at that number.`
    case 'geschaeft':
      return `geschaeft (about 85 to 110 seconds): how the company gets paid, in everyday English a non-investor understands. Remotion draws full-frame beats — do NOT use scene bild. No scores, no moat theory, no IR brochure prose.
moat_geschaeft — exactly 2 to 3 short sentences: (1) Cold open: ONE concrete payment moment from the fact sheet or business description (who pays for what in ordinary life). Do not list three customer types in one breath. No invented company names. (2) What ${fb.firmenname} does in the middle and what turns into operating margin/cash.
${fb.segmente ? `moat_segmente — LARGEST product segments first by share. For the biggest segments write concise beats: (a) one everyday EXAMPLE with no number and no faktId (what someone actually buys or uses, e.g. Search, YouTube, Cloud, etc.), grounded only in the fact sheet / business description / segment name; (b) one sentence with exactly one faktId (seg.N or seg.N.marge or seg.N.wachstum), fokus = that id, betonung on the spoken share number. ${fb.fakten.some((f) => f.id === 'seg.other') ? 'seg.other only as the LAST product sentence, one short line, never first.' : ''} Never three numbers in one sentence.${fb.geografien ? `\nThen transition cleanly to GEOGRAPHIC DISTRIBUTION using moat_segmente with fokus = "geo.N" and faktIds = ["geo.N"]: cover the top regions (${fb.geografien.eintraege.map((g, idx) => `geo.${idx} ${g.name}`).join(', ')}) in 1 to 2 clear sentences so the screen smoothly switches to the geographic map/bars.` : ''}` : 'No revenue mix is available — do not use moat_segmente; stay on moat_geschaeft with 2 to 3 clear sentences.'}`
    case 'burggraben':
      return `burggraben (about 100 to 140 seconds): ONLY the moat. The previous chapter already explained how the company gets paid. Do not repeat it. Forbidden here: customers, what they buy, a product tour, revenue mix, segments, seg.* facts, scene moat_geschaeft, scene moat_segmente. Do not open with the business. Start at the first pillar.
Say "moat", never the German word. Overall score is moat.score, said once. One sentence per pillar, scene moat_pfeiler, fokus = exactly one pillar id (preissetzungsmacht, replikationsbarriere, wechselkosten, marktdichte). A pillar sentence names the advantage, not the product line. Between two pillars, write exactly one sentence with scene bild. It is one complete English sentence, about 8 to 16 words, with a subject and a verb. It makes the advantage of the pillar just finished concrete, and it uses only wording from that pillar's reason in the moat check. No new number, no new company, no image caption, and do not restart who pays for what. ${bildWunschRegel(fb)} Then one moat_scorecard sentence for the overall score. If you cite a km.* fact (operating margin, ROIC, net cash, interest coverage), that sentence is scene moat_finanzen with exactly one km.* id, and it must support the moat, not describe a division. Never leave those numbers on moat_scorecard. End on one threat, a single sentence. Do not add a like or subscribe sentence.`
    case 'zahlen':
      return zahlenAuftrag(fb)
    case 'inhaber':
      return `inhaber (about 45 to 75 seconds): who owns the shares. Scene inhaber_anteile. One sentence per fact that exists: own.insider, own.institutionen, then own.inst1, own.inst2, own.inst3, then own.insider_netto. Skip any id that is not in the fact sheet. fokus = that fact id. Exactly one scene bild between two ownership cards. ${bildWunschRegel(fb)} Do not invent a holder.`
    case 'bewertung':
      return bewertungAuftrag(fb)
    case 'risiken':
      return `risiken (about 45 to 75 seconds): scene risiko_karte. One sentence per risk.* fact and, if present, km.net_debt_ebitda and km.aktien_verwaesserung. faktIds is exactly one of those ids. Say only what that fact says. Exactly one scene bild between two risk cards. ${bildWunschRegel(fb)}`
    case 'scorecard':
      return `scorecard (about 45 to 75 seconds): scene scorecard_spalten. One sentence per sc.* fact (dividendenertrag, dividendenwachstum, gewinnwachstum, burggraben). fokus = the id without the sc. prefix. The bars for all columns stay on screen. Exactly one scene bild between two scorecard sentences. ${bildWunschRegel(fb)}`
    case 'fazit':
      return `fazit (about 75 to 110 seconds): unite Risks, Quality Scorecard, and Answer to the guiding question (without repeating the scorecard twice):
1. Briefly highlight the key risks (scene risiko_karte, citing risk.* facts if present).
2. Present the Quality Scorecard columns once (scene scorecard_spalten, citing sc.* facts).
3. Answer the guiding question in scene fazit_antwort citing val.ev_ebitda_abstand and moat.score when present, without stating a buy price target or inventing numbers.`
    default:
      return `${id}: ${LONGFORM_ABSCHNITT_TITEL[id]}`
  }
}

function abschnittSchema(id: LongformAbschnittId) {
  return {
    type: 'object',
    properties: {
      id: { type: 'string', enum: [id] },
      saetze: { type: 'array', items: SATZ_SCHEMA },
    },
    required: ['id', 'saetze'],
  }
}

export async function erzeugeSkript(opts: {
  zustand: LongformProjektZustand
  hook: LongformHookVorschlag
  dokumente: LongformDokument[]
  /** Ein Kapitel. Ohne Angabe nur der Hook. */
  nur?: LongformAbschnittId
}): Promise<LongformSkript> {
  const z = opts.zustand
  const fb = z.faktenblatt
  const nur = opts.nur ?? 'chart10k'
  const nutzer = [
    kontext(fb, z.thema, { abschnitt: nur }),
    `GUIDING QUESTION (type ${opts.hook.typ}, answered only in the final chapter — do not answer it here):\n${opts.hook.leitfrage}`,
    opts.hook.saetze.length
      ? `REFERENCE OPENING LINES (photo hook is not rendered; keep the angle only if useful):\n${opts.hook.saetze.map((s) => `- ${s.text} [${s.faktIds.join(', ')}]`).join('\n')}`
      : 'The video opens on the 10-year chart. There is no spoken photo hook.',
    nur === 'hook' && z.hookHinweis?.trim()
      ? `CREATOR NOTES FOR THIS OPENING (shape the spoken lines to these notes. Every number still needs a fact id. Leave out any number the notes ask for that is not in the fact sheet):\n${z.hookHinweis.trim()}`
      : '',
    `TASK: Write only this section. ${nur !== 'fazit' ? 'Keep the guiding question alive without answering it.' : 'This is the final section. Do not write the verdict sentence.'}\n- ${abschnittAuftrag(nur, fb)}${nur === 'hook' && z.hookHinweis?.trim() ? ' The creator notes outrank keeping the opening word for word: keep its angle, change the lines so the notes are met.' : ''}
For every sentence choose the scene that best shows what is being said. Consecutive sentences may share a scene. For moat: between pillars, exactly one scene bild, one complete English sentence of about 8 to 16 words with a subject and a verb, about the advantage of the pillar just finished, using only that pillar's reason. No new number, no new company, no caption, and do not restart who pays for what. ${bildWunschRegel(fb)} Pillar sentences, the closing threat, and the like line stay as they are. For chart10k: one sentence per core beat; at most one scene bild in the chapter, never between two chart_linie sentences. One core number per chart sentence; faktIds + betonung must match that spoken number so on-screen HUD syncs with the voice. For geschaeft: never use scene bild — only moat_geschaeft and moat_segmente. Every bild / hook_bild sentence MUST include a concrete English bildWunsch for an image generator.
Never cite a hook.* fact in any section. When a sentence names rival companies, set konkurrenten to those exact spoken names, at most four, and repeat that same list on the following sentences while you are still talking about them. Otherwise leave konkurrenten empty. Do not add a company you do not say.
kernphrasen: 5 to 10 distinctive phrases from your script (for repetition checks in later videos).`,
  ].join('\n\n')
  const schema = {
    type: 'object',
    properties: { abschnitte: { type: 'array', items: abschnittSchema(nur) }, kernphrasen: { type: 'array', items: { type: 'string' } } },
    required: ['abschnitte', 'kernphrasen'],
  }
  const { daten } = await frage<{ abschnitte: { id: LongformAbschnittId; saetze: SatzRoh[] }[]; kernphrasen: string[] }>({
    rolle: 'schreiben',
    system: STIL,
    nutzer,
    dokumente: kapitelMitDokumenten(nur) ? opts.dokumente : [],
    schema,
    denkstufe: z.denkstufe,
    maxTokens: 12_000,
  })
  const abschnitte: LongformAbschnitt[] = [nur].map((id) => {
    const roh = daten.abschnitte?.find((a) => a.id === id)
    return { id, titel: LONGFORM_ABSCHNITT_TITEL[id], saetze: (roh?.saetze ?? []).filter((s) => s.text?.trim()).map((s) => satzAusRoh(s, id, fb)) }
  })
  if (abschnitte.every((a) => !a.saetze.length)) throw new Error('Gemini hat kein Skript geliefert.')
  stelleChartVergleichSicher(abschnitte, fb)
  stelleHookBildSicher(abschnitte, fb)
  stelleBrollSicher(abschnitte, fb)
  stelleSegmentFokusSicher(abschnitte)
  stelleGeschaeftSegmenteReihenfolge(abschnitte)
  stellePfeilerFokusSicher(abschnitte)
  stelleZahlenFokusSicher(abschnitte)
  kappeZahlenSaetze(abschnitte, fb)
  stelleBewertungFokusSicher(abschnitte)
  bereinigeBurggraben(abschnitte)
  if (nur === 'fazit') {
    setzeFazit(abschnitte, fb)
    haengeSchlussAn(abschnitte, fb, z.investiert)
  }
  await logosFuerKonkurrenten(abschnitte)
  const deutsch = abschnitte.flatMap((a) => a.saetze).filter((s) => klingtNachDeutsch(s.text))
  if (deutsch.length) {
    throw new Error(
      `Skript enthält noch deutsche Wörter (z. B. „${deutsch[0]!.text.slice(0, 80)}“). Bitte Skript neu erzeugen — nur Englisch erlaubt.`,
    )
  }
  if (klingtNachDeutsch(opts.hook.leitfrage)) {
    throw new Error('Leitfrage ist nicht auf Englisch. Bitte anderen Hook wählen oder neu erzeugen.')
  }
  return { leitfrage: opts.hook.leitfrage, hookTyp: opts.hook.typ, abschnitte, kernphrasen: (daten.kernphrasen ?? []).slice(0, 12) }
}

/** Wenn SPY-Daten da sind, muss mindestens eine chart_vergleich-Szene existieren. */
function stelleChartVergleichSicher(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  if (fb.chart?.endwertSpy == null) return
  const chart = abschnitte.find((a) => a.id === 'chart10k')
  if (!chart?.saetze.length) return
  if (chart.saetze.some((s) => s.visual.szene === 'chart_vergleich')) return
  const kandidat =
    chart.saetze.find((s) => /S&P|SPY|index|benchmark/i.test(s.text) || s.faktIds.some((id) => id.includes('spy') || id === 'k10.vs_spy')) ??
    chart.saetze.find((s) => s.visual.szene === 'chart_endwert') ??
    chart.saetze[chart.saetze.length - 1]
  if (kandidat) kandidat.visual.szene = 'chart_vergleich'
}

function firmaName(fb: LongformFaktenblatt): string {
  return fb.firmenname?.trim() || fb.ticker
}

function brancheZeile(fb: LongformFaktenblatt): string {
  return [fb.branche, fb.sektor].map((t) => t?.trim()).filter(Boolean).join(' / ') || 'its industry from the fact sheet'
}

/** Abschluss jedes Bildprompts: Firma und korrekte Logos, keine Kartenszenen und keine fremden Marken. */
function bildEnde(fb: LongformFaktenblatt): string {
  const firma = firmaName(fb)
  return `Wide frame with margin around the subject. No faces. No readable text except accurate logos of ${firma}. If a logo appears it must match the real ${firma} mark exactly — never invent, distort, or substitute another brand. No fake dashboards, charts with invented numbers, monitor UI, or readable interface text.`
}

/** Regel für Gemini: Prompt gehört zu dieser Firma, nicht zu Mastercard oder einer Branchen-Schablone. */
function bildWunschRegel(fb: LongformFaktenblatt): string {
  const firma = firmaName(fb)
  return `bildWunsch is an English image-generator sentence about ${firma} and its real business (${brancheZeile(fb)}), never a generic payment-card scene and never another company: one action from what this company actually does, one camera, wide frame with margin. Forbidden: fake dashboards, stock tickers, charts with invented numbers, monitor UI text, HUD overlays, spreadsheet screens, or any readable interface text. End with "no faces; no readable text except accurate logos of ${firma}; if a logo appears it must match the real ${firma} mark exactly — never invent, distort, or substitute another brand"`
}

function bildPromptFest(roh: string, fb: LongformFaktenblatt): string {
  const ende = bildEnde(fb)
  let t = roh.trim().replace(/\s+/g, ' ')
  t = t
    .replace(/\bNo logos,?\s*no readable text,?\s*no faces\.?/gi, '')
    .replace(/\bno logos\b/gi, '')
    .replace(/Wide frame with margin around the subject\.[^.]*\./gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (/accurate logos of/i.test(t) && /no faces/i.test(t) && /Wide frame with margin/i.test(t)) return t
  return `${t.replace(/[. ]*$/, '')}. ${ende}`
}

/** Fallback, wenn das Modell keinen Prompt liefert: immer diese Firma und ihre Branche. */
function aktionPrompt(fb: LongformFaktenblatt, index: number): string {
  const firma = firmaName(fb)
  const branche = brancheZeile(fb)
  const pool = [
    `Everyday use of what ${firma} sells in ${branche}: a real product or service moment, medium shot, subject centered`,
    `Wide shot of a workplace or production setting that belongs to ${firma}'s business in ${branche}, subject not touching the edges`,
    `Aerial rise over a place that fits ${firma} in ${branche}, open sky, subject in the lower third`,
  ]
  return bildPromptFest(pool[index % pool.length]!, fb)
}

function hookBildWunsch(fb: LongformFaktenblatt, index: number): string {
  return aktionPrompt(fb, index)
}

function bildSatz(abschnitt: LongformAbschnittId, text: string, fb: LongformFaktenblatt, index: number): LongformSatz {
  return {
    id: neueSatzId(abschnitt),
    text,
    faktIds: [],
    visual: { szene: 'bild', fokus: null, betonung: null, bildWunsch: aktionPrompt(fb, index) },
  }
}

function promptAufSatz(s: LongformSatz, fb: LongformFaktenblatt, index: number) {
  if (s.visual.szene !== 'bild' && s.visual.szene !== 'hook_bild') return
  s.visual.bildWunsch = bildPromptFest(s.visual.bildWunsch?.trim() || aktionPrompt(fb, index), fb)
}

function letzteSzene(a: LongformAbschnitt, szene: string): number {
  let i = -1
  a.saetze.forEach((s, k) => {
    if (s.visual.szene === szene) i = k
  })
  return i
}

/** B-Roll absichern: feste Zwischenschnitte, Prompts zum Einfügen in die Bildgenerierung. */
function stelleBrollSicher(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  let pool = 0
  for (const a of abschnitte) {
    if (a.id === 'hook') {
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
      continue
    }
    if (a.saetze.length < 2) continue

    if (a.id === 'chart10k') {
      for (let i = 1; i < a.saetze.length - 1; i++) {
        const s = a.saetze[i]!
        if (s.visual.szene !== 'bild') continue
        const vor = a.saetze[i - 1]!.visual.szene
        const nach = a.saetze[i + 1]!.visual.szene
        if (vor === 'chart_linie' && nach === 'chart_linie') {
          s.visual.szene = 'chart_linie'
          s.visual.bildWunsch = null
        }
      }
      // Höchstens ein Bildsatz im Chart-Kapitel (Cold Open bleibt auf dem Chart).
      const bilder = a.saetze
        .map((s, i) => ({ s, i }))
        .filter((x) => x.s.visual.szene === 'bild')
      if (bilder.length > 1) {
        for (const extra of bilder.slice(1).reverse()) {
          a.saetze.splice(extra.i, 1)
        }
      } else if (bilder.length === 0) {
        const anker = fb.chart?.drawdown ? letzteSzene(a, 'chart_drawdown') : letzteSzene(a, 'chart_endwert')
        if (anker >= 0 && a.saetze[anker + 1]?.visual.szene !== 'bild') {
          a.saetze.splice(anker + 1, 0, bildSatz(a.id, 'That is the decade, held in one line.', fb, pool++))
        }
      }
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
      continue
    }

    if (a.id === 'geschaeft') {
      // Nur gezeichnete Szenen — KI-Fotos fliegen raus.
      a.saetze = a.saetze.filter((s) => s.visual.szene !== 'bild' && s.visual.szene !== 'hook_bild')
      for (const s of a.saetze) {
        s.visual.bildWunsch = null
      }
      continue
    }

    if (a.id === 'burggraben') {
      for (let i = 0; i < a.saetze.length - 1; i++) {
        if (a.saetze[i]!.visual.szene === 'moat_pfeiler' && a.saetze[i + 1]!.visual.szene === 'moat_pfeiler') {
          a.saetze.splice(i + 1, 0, bildSatz(a.id, 'That advantage shows up in ordinary use.', fb, pool++))
          i += 1
        }
      }
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
      continue
    }

    if (a.id === 'zahlen' || a.id === 'bewertung') {
      if (!a.saetze.some((s) => s.visual.szene === 'bild')) {
        for (let i = 0; i < a.saetze.length - 1; i++) {
          const s = a.saetze[i]!
          const n = a.saetze[i + 1]!
          if (
            s.visual.szene === 'zahl_reihe' &&
            n.visual.szene === 'zahl_reihe' &&
            s.visual.fokus &&
            n.visual.fokus &&
            s.visual.fokus !== n.visual.fokus
          ) {
            a.saetze.splice(i + 1, 0, bildSatz(a.id, 'The next line is a different measure.', fb, pool++))
            break
          }
        }
      }
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
      continue
    }

    if (a.id === 'inhaber' || a.id === 'risiken' || a.id === 'scorecard') {
      if (!a.saetze.some((s) => s.visual.szene === 'bild') && a.saetze.length >= 2) {
        a.saetze.splice(1, 0, bildSatz(a.id, 'Keep that fact in view for a moment.', fb, pool++))
      }
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
    }
  }
}

function stelleHookBildSicher(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  const hook = abschnitte.find((a) => a.id === 'hook')
  if (!hook) return
  let n = 0
  for (const s of hook.saetze) {
    if (s.visual.szene === 'titel_karte') continue
    s.visual.szene = 'hook_bild'
    s.visual.bildWunsch = bildPromptFest(s.visual.bildWunsch?.trim() || hookBildWunsch(fb, n), fb)
    n += 1
  }
}

const PFEILER_IDS = ['preissetzungsmacht', 'replikationsbarriere', 'wechselkosten', 'marktdichte']

function stelleSegmentFokusSicher(abschnitte: LongformAbschnitt[]) {
  for (const a of abschnitte) {
    for (const s of a.saetze) {
      if (s.visual.szene !== 'moat_segmente') continue
      const id = s.faktIds.find((x) => x === 'seg.other' || /^seg\.\d+/.test(x))
      if (id && !s.visual.fokus) s.visual.fokus = id
    }
  }
}

/** Mix: seg.other und Fokus-lose Übersichtssätze ans Ende, nummerierte Segmente nach Index. */
function stelleGeschaeftSegmenteReihenfolge(abschnitte: LongformAbschnitt[]) {
  const a = abschnitte.find((x) => x.id === 'geschaeft')
  if (!a?.saetze.length) return
  const geschaeft = a.saetze.filter((s) => s.visual.szene === 'moat_geschaeft')
  const mix = a.saetze.filter((s) => s.visual.szene === 'moat_segmente')
  const rest = a.saetze.filter((s) => s.visual.szene !== 'moat_geschaeft' && s.visual.szene !== 'moat_segmente')
  if (mix.length < 2) return
  const rang = (s: (typeof mix)[0]) => {
    const id = s.faktIds.find((x) => x === 'seg.other' || /^seg\.\d+/.test(x)) ?? s.visual.fokus ?? ''
    if (id === 'seg.other' || id.startsWith('seg.other.')) return 900
    const m = /^seg\.(\d+)/.exec(id)
    if (m) return Number(m[1])
    return 800
  }
  mix.sort((x, y) => rang(x) - rang(y))
  a.saetze = [...geschaeft, ...mix, ...rest]
}

/** Sätze, die im Moat-Kapitel das Geschäft oder den Umsatzmix erzählen, fliegen raus. */
function bereinigeBurggraben(abschnitte: LongformAbschnitt[]) {
  const moat = abschnitte.find((a) => a.id === 'burggraben')
  if (!moat) return
  moat.saetze = moat.saetze.flatMap((s) => {
    if (s.visual.szene === 'bild') return [s]
    if (s.visual.szene === 'moat_geschaeft' || s.visual.szene === 'moat_segmente') return []
    const faktIds = s.faktIds.filter((id) => !id.startsWith('seg.'))
    if (s.faktIds.some((id) => id.startsWith('seg.')) && faktIds.length === 0) return []
    return [{ ...s, faktIds }]
  })
}

function stellePfeilerFokusSicher(abschnitte: LongformAbschnitt[]) {
  const moat = abschnitte.find((a) => a.id === 'burggraben')
  if (!moat) return
  let n = 0
  for (const s of moat.saetze) {
    if (s.visual.szene !== 'moat_pfeiler') continue
    const ausFakt = s.faktIds.map((id) => id.replace(/^moat\./, '')).find((id) => PFEILER_IDS.includes(id))
    if (!s.visual.fokus || !PFEILER_IDS.includes(s.visual.fokus)) {
      s.visual.fokus = ausFakt ?? PFEILER_IDS[n % PFEILER_IDS.length]!
    }
    n += 1
  }
}

export function setzeFazit(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  const fazit = abschnitte.find((a) => a.id === 'fazit')
  const urteil = fb.fakten.find((f) => f.id === 'fazit.urteil')
  if (!fazit || !urteil) return
  fazit.saetze = fazit.saetze.filter((s) => !s.faktIds.includes('fazit.urteil'))
  fazit.saetze.push({
    id: neueSatzId('fazit'),
    text: urteil.text,
    faktIds: ['fazit.urteil'],
    visual: { szene: 'fazit_antwort', fokus: null, betonung: null, bildWunsch: null },
  })
}

const SCHLUSS_SZENEN = new Set(['abo_karte', 'disclaimer', 'schluss'])

export const LIKE_AM_MOAT = "If you've liked the video so far, I'd appreciate a like and a subscribe."

function istSchlussSatz(abschnittId: LongformAbschnittId, szene: string, fokus: string | null | undefined): boolean {
  if (abschnittId === 'burggraben' && szene === 'abo_karte') return false
  return fokus === 'abo' || SCHLUSS_SZENEN.has(szene)
}

/** Like am Ende vom Moat bleibt. Disclaimer, Cheers und ein Like an anderen Kapiteln fliegen raus. */
export function entferneSchlussVorFazit(abschnitte: LongformAbschnitt[]): boolean {
  let weg = false
  for (const a of abschnitte) {
    if (a.id === 'fazit') continue
    const vorher = a.saetze.length
    a.saetze = a.saetze.filter((s) => !istSchlussSatz(a.id, s.visual.szene, s.visual.fokus))
    if (a.saetze.length !== vorher) weg = true
  }
  return weg
}

/** Gesprochener Like-Hinweis ans Ende vom Moat, auch wenn das Fazit schon existiert. */
export function haengeLikeAnMoat(abschnitte: LongformAbschnitt[]): boolean {
  const moat = abschnitte.find((a) => a.id === 'burggraben')
  if (!moat?.saetze.length) return false
  const alt = moat.saetze.find((s) => s.visual.szene === 'abo_karte' && s.text === LIKE_AM_MOAT)
  const letzte = moat.saetze[moat.saetze.length - 1]
  const nurEiner = moat.saetze.filter((s) => s.visual.szene === 'abo_karte').length === 1
  if (alt && nurEiner && letzte?.id === alt.id) return false
  const satz = alt ?? {
    id: neueSatzId('burggraben'),
    text: LIKE_AM_MOAT,
    faktIds: [],
    visual: { szene: 'abo_karte', fokus: null, betonung: null, bildWunsch: null },
  }
  moat.saetze = [...moat.saetze.filter((s) => s.visual.szene !== 'abo_karte'), satz]
  return true
}

/** Like, gesprochener Disclaimer und Cheers ans Fazit. Solange das Fazit fehlt, nur entfernen. */
export function haengeSchlussAn(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt, investiert: boolean | null) {
  entferneSchlussVorFazit(abschnitte)
  const ziel = abschnitte.find((a) => a.id === 'fazit')
  if (!ziel) return
  const name = fb.firmenname.replace(/[.\s]+$/, '')
  const gewollt: { szene: 'abo_karte' | 'disclaimer' | 'schluss'; text: string }[] = [
    { szene: 'abo_karte', text: 'If this was useful, like and subscribe.' },
  ]
  if (investiert === true || investiert === false) {
    gewollt.push({
      szene: 'disclaimer',
      text: investiert ? `I own shares of ${name}.` : `I do not own shares of ${name}.`,
    })
  }
  gewollt.push({ szene: 'schluss', text: 'Cheers.' })
  const vorhanden = ziel.saetze.filter((s) => SCHLUSS_SZENEN.has(s.visual.szene))
  ziel.saetze = ziel.saetze.filter((s) => s.visual.fokus !== 'abo' && !SCHLUSS_SZENEN.has(s.visual.szene))
  for (const g of gewollt) {
    const alt = vorhanden.find((s) => s.visual.szene === g.szene && s.text === g.text)
    ziel.saetze.push(
      alt ?? {
        id: neueSatzId(ziel.id),
        text: g.text,
        faktIds: [],
        visual: { szene: g.szene, fokus: null, betonung: null, bildWunsch: null },
      },
    )
  }
}

/** Carbon prüft qualitative Aussagen gegen die Quellen. Zahlen prüft der Code. Ein Kapitel prüft nur seine neuen Sätze. */
export async function pruefeBehauptungen(opts: {
  zustand: LongformProjektZustand
  skript: LongformSkript
  dokumente: LongformDokument[]
  /** Fehlt das, prüft der Aufruf das ganze Skript in einer Runde. */
  nur?: LongformAbschnittId
}): Promise<Record<string, string>> {
  const saetze = opts.skript.abschnitte.filter((a) => !opts.nur || a.id === opts.nur).flatMap((a) => a.saetze)
  const nutzer = [
    kontext(opts.zustand.faktenblatt, opts.zustand.thema, opts.nur ? { abschnitt: opts.nur } : undefined),
    `SCRIPT SENTENCES (id: text):\n${saetze.map((s) => `${s.id}: ${s.text}`).join('\n')}`,
    `TASK: You are a strict fact checker. List every sentence that states something the sources above (fact sheet, description, moat check, scorecard, attached documents) do not support, or that overstates them. Ignore style and opinions clearly framed as opinion. Numbers that appear in the fact sheet are fine. Write each problem as one short German sentence for the creator. Return an empty list if everything is supported.`,
  ].join('\n\n')
  const schema = {
    type: 'object',
    properties: {
      probleme: { type: 'array', items: { type: 'object', properties: { satzId: { type: 'string' }, problem: { type: 'string' } }, required: ['satzId', 'problem'] } },
    },
    required: ['probleme'],
  }
  const { daten } = await frage<{ probleme: { satzId: string; problem: string }[] }>({
    rolle: 'pruefen',
    system: 'You verify scripts against sources. You never add information.',
    nutzer,
    dokumente: opts.nur && !kapitelMitDokumenten(opts.nur) ? [] : opts.dokumente,
    schema,
    denkstufe: 'low',
    maxTokens: opts.nur ? 4_096 : 8_000,
  })
  const out: Record<string, string> = {}
  for (const p of daten.probleme ?? []) if (p.satzId && p.problem) out[p.satzId] = p.problem
  return out
}

/** Chat-Anweisung für einen ganzen Abschnitt (Argon) oder einen einzelnen Satz (Hydrogen). */
export async function ueberarbeite(opts: {
  zustand: LongformProjektZustand
  skript: LongformSkript
  abschnittId: LongformAbschnittId
  satzId: string | null
  anweisung: string
  dokumente: LongformDokument[]
}): Promise<LongformSatz[]> {
  const fb = opts.zustand.faktenblatt
  const abschnitt = opts.skript.abschnitte.find((a) => a.id === opts.abschnittId)
  if (!abschnitt) throw new Error('Abschnitt nicht gefunden.')
  const ziel = opts.satzId ? abschnitt.saetze.find((s) => s.id === opts.satzId) : null
  if (opts.satzId && !ziel) throw new Error('Satz nicht gefunden.')

  const aktuell = abschnitt.saetze
    .map((s) => `${s.id === opts.satzId ? '>>> ' : ''}${s.text} [scene ${s.visual.szene}${s.visual.fokus ? ` / ${s.visual.fokus}` : ''}; facts ${s.faktIds.join(', ')}]`)
    .join('\n')
  const nutzer = [
    kontext(fb, opts.zustand.thema, { abschnitt: opts.abschnittId }),
    `GUIDING QUESTION: ${opts.skript.leitfrage}`,
    `CURRENT SECTION "${abschnitt.titel}" (${abschnittAuftrag(opts.abschnittId, fb)}):\n${aktuell}`,
    ziel
      ? `TASK: Rewrite only the sentence marked >>> following the creator's instruction (German): "${opts.anweisung}". You may return 1 to 3 sentences that replace it. Keep the flow with the sentences around it.`
      : `TASK: Rewrite this section following the creator's instruction (German): "${opts.anweisung}". Keep what already works, change what the instruction asks for. Return the complete new section.`,
  ].join('\n\n')
  const schema = { type: 'object', properties: { saetze: { type: 'array', items: SATZ_SCHEMA } }, required: ['saetze'] }
  const { daten } = await frage<{ saetze: SatzRoh[] }>({
    rolle: ziel ? 'klein' : 'schreiben',
    system: STIL,
    nutzer,
    dokumente: ziel || !kapitelMitDokumenten(opts.abschnittId) ? [] : opts.dokumente,
    schema,
    denkstufe: ziel ? 'low' : opts.zustand.denkstufe,
    maxTokens: ziel ? 4_096 : 12_000,
  })
  const neu = (daten.saetze ?? []).filter((s) => s.text?.trim()).map((s) => satzAusRoh(s, opts.abschnittId, fb))
  const fertig = opts.abschnittId === 'burggraben' ? ohneGeschaeftImMoat(neu) : neu
  if (opts.abschnittId === 'zahlen' || opts.abschnittId === 'bewertung') {
    const huelle: LongformAbschnitt[] = [{ id: opts.abschnittId, titel: LONGFORM_ABSCHNITT_TITEL[opts.abschnittId], saetze: fertig }]
    if (opts.abschnittId === 'zahlen') {
      stelleZahlenFokusSicher(huelle)
      kappeZahlenSaetze(huelle, fb)
    } else stelleBewertungFokusSicher(huelle)
    if (!huelle[0]!.saetze.length) throw new Error('Gemini hat keinen Text geliefert.')
    return huelle[0]!.saetze
  }
  if (!fertig.length) throw new Error('Gemini hat keinen Text geliefert.')
  return fertig
}

function ohneGeschaeftImMoat(saetze: LongformSatz[]): LongformSatz[] {
  const huelle: LongformAbschnitt[] = [{ id: 'burggraben', titel: LONGFORM_ABSCHNITT_TITEL.burggraben, saetze }]
  bereinigeBurggraben(huelle)
  return huelle[0]!.saetze
}
