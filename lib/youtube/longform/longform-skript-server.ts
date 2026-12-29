/**
 * Skript-Pipeline (Billing-Key, Gemini 4):
 * Argon schreibt Hooks und Abschnitte, Carbon prüft Behauptungen, Hydrogen formuliert einzelne Sätze um.
 * Zahlen kommen nur aus dem Faktenblatt; `longform-pruefung` kontrolliert das danach ohne KI.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion, type CoachMessage } from '@/lib/ki-coach-backend'
import {
  erfasseGeminiPipelineUsage,
  pipelineDeepModelle,
  pipelineFastModelle,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { baueTtsUndDisplayText, bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { hookKatalogFuerPrompt } from '@/lib/youtube/longform/longform-abwechslung'
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { faktenFuerPrompt, haengeRisikoUndFazit } from '@/lib/youtube/longform/longform-fakten'
import {
  baueDeterministischeGuardrails,
  berechneRenditeSpanne5J,
  formatiereForensicFuerPrompt,
} from '@/lib/youtube/longform/longform-forensic-logik'
import {
  LONGFORM_KAPITEL_WORT_BUDGET,
  LONGFORM_STORYTELLING_REGELN,
  enthaeltAboAufruf,
  formatiereBranchenFokusFuerPrompt,
  waehleBranchenFokus,
  waehleEinstiegsPerspektive,
  waehleMidrollAboUebergang,
  waehleVariiertenDisclaimerHinweis,
  waehleVariiertenSchlussSatz,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel, bereinigeFirmenname, korrigiereFazitSzenen } from '@/lib/youtube/longform/longform-sync'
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
  schreiben: () => pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN'),
  pruefen: () => pipelineFastModelle('LONGFORM_GEMINI_PRUEFEN'),
  klein: () => pipelineFastModelle('LONGFORM_GEMINI_KLEIN'),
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
  timeoutMs?: number
  totalBudgetMs?: number
  maxVersuche?: number
}): Promise<{ daten: T; modell: string }> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') throw new Error('GEMINI_API_KEY fehlt (Long-Form nutzt den Billing-Key).')

  const isFast = opts.rolle === 'pruefen' || opts.rolle === 'klein'
  const timeoutMs = opts.timeoutMs ?? (isFast ? 35_000 : 95_000)
  const totalBudgetMs = opts.totalBudgetMs ?? (isFast ? 60_000 : 200_000)
  const maxVersuche = opts.maxVersuche ?? (isFast ? 1 : 2)

  let letzterFehler = 'Unbekannter Gemini-Fehler'
  for (let versuch = 1; versuch <= maxVersuche; versuch++) {
    const text =
      versuch === 1
        ? opts.nutzer
        : `${opts.nutzer}\n\nIMPORTANT: Return compact, strictly valid, complete JSON only.`
    const nachricht: CoachMessage = {
      role: 'user',
      content: text,
      ...(opts.dokumente?.length ? { images: opts.dokumente.map((d) => ({ mimeType: d.mime, base64: d.base64 })) } : {}),
    }
    const thinkingLevel: Stufe = versuch >= 2 ? 'low' : opts.denkstufe
    const r = await runCoachCompletion(provider.provider, provider.apiKey, opts.system, [nachricht], {
      geminiModels: MODELLE[opts.rolle](),
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      jsonResponse: { schema: opts.schema },
      skipMessageTrim: true,
      thinkingLevel,
      timeoutMs,
      geminiTotalBudgetMs: totalBudgetMs,
      maxOutputTokens: opts.maxTokens ?? (isFast ? 8_192 : 16_384),
    })
    if (!r.ok) {
      letzterFehler = r.hint
      if (versuch < maxVersuche && /429|500|502|503|504|timeout|aborted|zeitlimit|zeitbudget|fetch|network|quota|rate|abgeschnitten/i.test(r.hint)) {
        continue
      }
      throw new Error(r.hint)
    }
    try {
      const usedModel = r.model ?? MODELLE[opts.rolle]()[0]!
      if (r.usage) {
        erfasseGeminiPipelineUsage({
          schritt:
            opts.rolle === 'klein'
              ? 'Longform Satz-Feinschliff'
              : opts.rolle === 'pruefen'
                ? 'Longform Behauptungs-Prüfung'
                : 'Longform Haupt-Skript',
          modell: usedModel,
          rolle: opts.rolle === 'schreiben' ? 'deep' : 'fast',
          ...r.usage,
        })
      }
      return { daten: parseLlmJsonRobust<T>(r.reply), modell: usedModel }
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : 'Gemini lieferte kein gültiges JSON.'
    }
  }
  throw new Error(letzterFehler)
}

const STIL = `You write long-form YouTube stock analyses in ENGLISH ONLY for a calm, sharp, independent investor who narrates with his own cloned voice.
LANGUAGE LOCK: Every spoken word must be English. Sources may be German (company description, moat reasons) — translate meaning, never paste German words (no "Burggraben", "Technologie", "Halbleiter", "Umsatz", "Aktie", umlauts, etc.). On-screen fokus/titles: English only.
Voice: seasoned equity analyst explaining a stock to a friend across a table — direct, calm, matter-of-fact, slightly dry humour, zero hype, zero marketing fluff, zero filler words. Talk to one viewer ("you"). Use contractions.
Cold open: the first sentence must land like a trailer beat (a shocking number, a sharp claim, or a dilemma). No throat-clearing.
Sentences are spoken by text-to-speech: mix short punchy 4–6 word sentences between 8–22 word explanatory sentences, one idea each, use em-dashes ("—") for natural breathing pauses, no parenthetical (...) brackets, no emojis, no SSML XML tags, and optionally at most 1 subtle Eleven v4 inline audio tag per paragraph ([calm, measured] or [pause] — NEVER theatrical tags like [curious], [serious], or [leaning in]). Write "percent" only via the % sign attached to a number.
Every number you write must be copied exactly from the FACT SHEET text column and its fact id listed in faktIds. Never compute, round differently, convert or invent numbers, dates, names or events. If a fact is missing, say it qualitatively or leave it out.
Qualitative claims must come from the company description, the moat check texts or the attached documents. No outside knowledge about recent news, products or people unless it is in the sources.
Banned phrases: "let's dive in", "in today's video", "without further ado", "game changer", "buckle up", "at the end of the day", "it's worth noting", "delve", "testament to", "stay tuned", "no-brainer", "smash that like button", "now let's look at", "as you can see".
Transitions grow out of the content (a number, a tension, a question).

${LONGFORM_STORYTELLING_REGELN}`

const KAPITEL_MIT_DOKUMENTEN = new Set<LongformAbschnittId>(['hook', 'geschaeft', 'burggraben', 'risiken', 'fazit'])
const ZAHLEN_REIHEN = new Set(['umsatz', 'gewinn', 'fcf', 'capex', 'marge', 'roic'])
const INHABER_REIHEN = new Set(['aktien', 'schulden'])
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

function faktPasst(id: string, abschnitt: LongformAbschnittId, hatForwardFazit = false): boolean {
  const reihe = reiheBasis(id)
  switch (abschnitt) {
    case 'hook':
      return reihe == null
    case 'chart10k':
      return id.startsWith('k10.')
    case 'geschaeft':
      return id.startsWith('seg.') || id.startsWith('geo.') || id.startsWith('kpi.seg.') || id.startsWith('kpi.op.')
    case 'burggraben':
      return id.startsWith('moat.') || id.startsWith('km.') || id === 'sc.burggraben' || id.startsWith('kpi.seg.') || id.startsWith('kpi.op.')
    case 'zahlen':
      return (reihe != null && ZAHLEN_REIHEN.has(reihe)) || id.startsWith('kpi.seg.') || id.startsWith('kpi.op.')
    case 'inhaber':
      return (
        id.startsWith('own.') ||
        (reihe != null && INHABER_REIHEN.has(reihe)) ||
        id === 'km.net_debt_ebitda' ||
        id === 'km.zinsdeckung' ||
        id === 'km.aktien_verwaesserung'
      )
    case 'bewertung':
      return reihe != null && BEWERTUNG_REIHEN.has(reihe)
    case 'risiken':
      return id.startsWith('risk.') || id === 'km.net_debt_ebitda' || id === 'km.aktien_verwaesserung'
    case 'scorecard':
      return id.startsWith('sc.')
    case 'fazit':
      return (
        id.startsWith('sc.') ||
        id.startsWith('risk.') ||
        id.startsWith('kpi.op.') ||
        id === 'val.fwd_ev_ebitda' ||
        id === 'val.fwd_ev_ebitda_abstand' ||
        (!hatForwardFazit && (id === 'val.ev_ebitda_abstand' || id === 'val.ev_ebitda_mitte')) ||
        id === 'reihe.ev_ebitda.schnitt' ||
        /^reihe\.ev_ebitda\.e\.\d{4}$/.test(id) ||
        id === 'val.cagr5y_base' ||
        id === 'val.cagr5y_bull' ||
        id === 'val.cagr5y_range' ||
        id === 'moat.score' ||
        id === 'fazit.urteil'
      )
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

function kontext(fb: LongformFaktenblatt, thema: string, opt?: { abschnitt?: LongformAbschnittId; quellenDigest?: string | null }): string {
  const abschnitt = opt?.abschnitt
  const nurMoat = abschnitt === 'burggraben'
  const mitBeschreibung = abschnitt == null || abschnitt === 'hook' || abschnitt === 'geschaeft'
  const mitMix = abschnitt == null || abschnitt === 'hook' || abschnitt === 'geschaeft'
  const hatForwardFazit = fb.fakten.some((f) => f.id === 'val.fwd_ev_ebitda_abstand')
  const blatt = abschnitt ? { ...fb, fakten: fb.fakten.filter((f) => faktPasst(f.id, abschnitt, hatForwardFazit)) } : fb
  const branchenFokus = waehleBranchenFokus({
    sektor: fb.sektor,
    branche: fb.branche,
    beschreibung: fb.beschreibung,
  })
  return [
    `COMPANY: ${firmaName(fb)} (${fb.ticker})${fb.sektor ? `, sector ${fb.sektor}` : ''}${fb.branche ? `, industry ${fb.branche}` : ''}`,
    `VIDEO TOPIC FROM THE CREATOR: ${thema || '(none given, choose the most interesting angle the data supports)'}`,
    formatiereBranchenFokusFuerPrompt(branchenFokus),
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
    opt?.abschnitt
      ? formatiereForensicFuerPrompt(fb.forensicInsights, opt.abschnitt, {
          renditeSpanne5J: fb.renditeSpanne5J ?? berechneRenditeSpanne5J(fb),
          fallbackGuardrails: baueDeterministischeGuardrails(fb),
        })
      : '',
    opt?.quellenDigest?.trim() && (!abschnitt || kapitelMitDokumenten(abschnitt))
      ? `UPLOADED SOURCE DOCUMENTS DIGEST (ground qualitative claims & quotes strictly here — never invent outside this digest):\n${opt.quellenDigest.trim().slice(0, 12_000)}`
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
  chart10k: ['chart_linie', 'chart_endwert', 'chart_drawdown', 'chart_vergleich'],
  geschaeft: ['moat_geschaeft', 'moat_segmente'],
  burggraben: ['moat_pfeiler', 'moat_scorecard', 'moat_finanzen'],
  zahlen: ['zahl_reihe'],
  inhaber: ['zahl_reihe', 'inhaber_anteile'],
  bewertung: ['zahl_reihe'],
  risiken: ['risiko_karte'],
  scorecard: ['scorecard_spalten'],
  fazit: ['risiko_karte', 'scorecard_spalten', 'fazit_antwort', 'disclaimer', 'schluss'],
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
  const { display_text, tts_text } = baueTtsUndDisplayText(r.text.replace(/\s+/g, ' ').trim(), {
    ticker: fb.ticker,
    companyName: bereinigeFirmenname(fb.firmenname),
  })
  const text = display_text || bereinigeDoppelteArtikel(bereinigeAktienklassenImText(r.text.replace(/\s+/g, ' ').trim()))
  const faktIds = [...new Set(r.faktIds ?? [])].filter((id) => !id.startsWith('hook.'))
  if (abschnitt === 'burggraben' && faktIds.some((id) => id.startsWith('km.'))) szene = 'moat_finanzen'
  const bildSzene = szene === 'bild' || szene === 'hook_bild'
  return {
    id: neueSatzId(abschnitt),
    text,
    displayText: text,
    ttsText: tts_text || text,
    faktIds,
    visual: {
      szene,
      fokus: r.fokus?.trim() || null,
      betonung: r.betonung?.trim() || null,
      bildWunsch: abschnitt === 'geschaeft' || !bildSzene ? null : r.bildWunsch?.trim() || null,
      konkurrenten: [],
      konkurrentLogos: [],
    },
  }
}

/** Logos sind gemäß Design-Vorgabe deaktiviert (100 % typografisches Design). */
export async function logosFuerKonkurrenten(abschnitte: LongformAbschnitt[]) {
  for (const a of abschnitte) {
    for (const s of a.saetze) {
      s.visual.konkurrentLogos = []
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
    denkstufe: opts.zustand.denkstufe ?? 'low',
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
    kontext(fb, opts.zustand.thema, { abschnitt: 'chart10k', quellenDigest: opts.zustand.quellenDigest?.text }),
    opts.fruehereLeitfragen.length
      ? `GUIDING QUESTIONS OF RECENT VIDEOS (do not reuse their angle or wording):\n${opts.fruehereLeitfragen.map((q) => `- ${q}`).join('\n')}`
      : '',
    opts.zustand.hookHinweis?.trim()
      ? `CREATOR NOTES FOR THE ANGLE (shape the guiding question. They do not add facts):\n${opts.zustand.hookHinweis.trim()}`
      : '',
    `TASK: Propose exactly one ENGLISH guiding question (leitfrage, strictly max 14 words / ~72 characters so it reads cleanly on muted mobile Browse Autoplay) that captures today's high-stakes Buy-or-Trap tension and that the whole video answers in the final chapter. No spoken hook sentences. The video opens directly on the animated 10-year chart with this question on screen. typ: pick one of ${LONGFORM_HOOK_TYPEN.join(', ')}. begruendung: one German sentence for the creator.`,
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
    rolle: 'klein',
    system: STIL,
    nutzer,
    dokumente: opts.zustand.quellenDigest?.text ? [] : opts.dokumente,
    schema,
    denkstufe: 'low',
    maxTokens: 1_536,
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
  for (const a of abschnitte) {
    if (a.id !== 'zahlen' && a.id !== 'inhaber') continue
    for (const s of a.saetze) {
      if (s.visual.szene !== 'zahl_reihe') continue
      const ausFakt = zahlenFokus(s.faktIds)
      if (ausFakt) s.visual.fokus = ausFakt
    }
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

function satzTraegtAccountingInsight(s: LongformSatz, fokus: string, fb: LongformFaktenblatt): boolean {
  const acct = fb.forensicInsights?.accountingInsight
  if (!acct || acct.kapitel !== 'zahlen') return false
  const passtReihe = acct.targetReihe === fokus || (acct.targetReihe === 'fcf' && fokus === 'umsatz')
  if (!passtReihe) return false
  const low = s.text.toLowerCase()
  return acct.triggerKeywords.some((kw) => kw.length >= 3 && low.includes(kw.toLowerCase()))
}

/** Pro Fokus höchstens zwei zahl_reihe-Sätze. Ein dritter für Schätzung/Verlust; verifizierte Accounting-Insights bleiben immer erhalten. */
function kappeZahlenSaetze(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  const zahlen = abschnitte.find((a) => a.id === 'zahlen')
  if (!zahlen) return
  const zaehler = new Map<string, number>()
  zahlen.saetze = zahlen.saetze.filter((s) => {
    if (s.visual.szene !== 'zahl_reihe') return true
    const fokus = s.visual.fokus ?? zahlenFokus(s.faktIds) ?? '_'
    if (satzTraegtAccountingInsight(s, fokus, fb)) {
      zaehler.set(fokus, (zaehler.get(fokus) ?? 0) + 1)
      return true
    }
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
  bewertung.saetze = bewertung.saetze.filter((s) => !/^valuation[.!?]?$/i.test(s.text.trim()))
  for (const s of bewertung.saetze) {
    if (s.visual.szene !== 'zahl_reihe') continue
    const ausFakt = bewertungFokus(s.faktIds)
    if (ausFakt) s.visual.fokus = ausFakt
  }
}

function hatSchaetzung(fb: LongformFaktenblatt, prefix: string): boolean {
  return fb.fakten.some((f) => new RegExp(`^reihe\\.${prefix}\\.e\\.\\d+$`).test(f.id))
}

function ersterSchaetzRueckgang(fb: LongformFaktenblatt, reiheId: 'umsatz' | 'fcf'): { lastJahr: number; firstEstJahr: number; pct: number } | null {
  const punkte = fb.reihen.find((r) => r.id === reiheId)?.linien[0]?.punkte.slice().sort((a, b) => a.jahr - b.jahr) ?? []
  const ists = punkte.filter((p) => !p.schaetzung && p.wert > 0)
  const ests = punkte.filter((p) => p.schaetzung && p.wert > 0)
  const lastIst = ists[ists.length - 1]
  const firstEst = ests[0]
  if (!lastIst || !firstEst || firstEst.jahr <= lastIst.jahr) return null
  const pct = ((firstEst.wert - lastIst.wert) / lastIst.wert) * 100
  if (pct > -2.0) return null
  return { lastJahr: lastIst.jahr, firstEstJahr: firstEst.jahr, pct: Math.round(pct * 10) / 10 }
}

function zahlenAuftrag(fb: LongformFaktenblatt): string {
  const ids = new Set((fb.reihen ?? []).map((r) => r.id))
  const hat = (id: (typeof fb.reihen)[number]['id']) => ids.has(id)
  const schritte: string[] = []
  const nr = () => String(schritte.length + 1)
  if (hat('umsatz')) {
    const dip = ersterSchaetzRueckgang(fb, 'umsatz')
    const dipHinweis = dip
      ? ` CRITICAL: The earliest consensus estimate (reihe.umsatz.e.${dip.firstEstJahr}) steps DOWN (${dip.pct}%) versus ${dip.lastJahr}. Do NOT skip ${dip.firstEstJahr}e to jump straight to a later year — state ${dip.firstEstJahr}e directly and explain the verified structural reason (such as a spin-off or discontinued operation from the Forensic Insight) so viewers understand why the bar dips.`
      : ''
    schritte.push(
      `${nr()}. fokus umsatz. At most two sentences${dip ? ' (plus one sentence if explaining the estimate step-down)' : ''}. First: the last finished year is the big number reihe.umsatz, and say in that same sentence that these are revenue bars. Second, only if reihe.umsatz.wachstum exists: that average annual growth alone, no other number.${hatSchaetzung(fb, 'umsatz') ? ' A third sentence only for an estimate fact (reihe.umsatz.e.<year>), spoken as an estimate, with no other number.' : ' Do not mention a forecast.'}${dipHinweis} Do not list the first year, the low, or the high as their own sentences. The chart already shows every year.`,
    )
  }
  if (hat('gewinn')) {
    const hatVerlust = fb.fakten.some((f) => f.id.startsWith('reihe.gewinn') && typeof f.wert === 'number' && f.wert < 0)
    schritte.push(
      `${nr()}. fokus gewinn. At most two sentences. First: the last finished year reihe.gewinn, net income. Second: ${hatVerlust ? 'a loss year if one exists, or ' : ''}reihe.gewinn.wachstum if that fact exists, alone. Negative years are losses. ${hatSchaetzung(fb, 'gewinn') ? 'A third sentence only for an estimate (reihe.gewinn.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'} Do not list first year, low, or high as their own sentences.`,
    )
  }
  if (hat('fcf')) {
    const fcfDip = ersterSchaetzRueckgang(fb, 'fcf')
    const fcfDipHinweis = fcfDip
      ? ` CRITICAL: The earliest consensus FCF estimate (reihe.fcf.e.${fcfDip.firstEstJahr}) dips (${fcfDip.pct}%) vs. ${fcfDip.lastJahr} — address ${fcfDip.firstEstJahr}e directly instead of skipping over it.`
      : ''
    schritte.push(
      `${nr()}. fokus fcf. At most two sentences. First: the last finished year reihe.fcf, and say this is what is left after the factories. Second, only if reihe.fcf.wachstum exists: whether that free cash flow moved with profit, that one number alone. ${hatSchaetzung(fb, 'fcf') ? 'A third sentence only for an estimate (reihe.fcf.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'}${fcfDipHinweis}`,
    )
  }
  if (hat('marge')) {
    schritte.push(
      `${nr()}. fokus marge. At most two sentences. One chart, up to three lines: gross reihe.marge.brutto, operating reihe.marge.ebit, net reihe.marge.netto. Skip a line that has no fact. First sentence: a margin is the share left after costs, with one of those facts. Second: whether the line held, rose, or fell. Do not list every year.`,
    )
  }
  if (hat('roic')) {
    schritte.push(
      `${nr()}. fokus roic. One sentence. ROIC (reihe.roic) is what the company earns on the capital it uses. WACC (reihe.roic.wacc) is one current cost-of-capital line, not a history. Use ONE single consistent value spread figure (reihe.roic.spread, matching latest FY ROIC minus WACC on screen — or reihe.roic.spread.ltm only if reihe.roic.spread is absent) and NEVER switch between two different spread numbers across sentences. Do not describe a historical cost of capital. Do not list low and high as their own sentences.`,
    )
  }
  if (hat('capex')) {
    schritte.push(
      `${nr()}. fokus capex. At most two sentences. First: the spending amount reihe.capex. Say the bar is capital spending, not a loss, and state in plain English what shareholders gain if it succeeds vs. lose if it drags free cash flow. Second only if reihe.capex.wachstum exists, that growth alone. ${hatSchaetzung(fb, 'capex') ? 'A third sentence only for an estimate (reihe.capex.e.<year>), spoken as an estimate.' : 'Do not mention a forecast.'}`,
    )
  }
  if (!schritte.length) {
    return 'zahlen: no yearly series is in the fact sheet. Write one sentence that says the yearly figures are not in the filing export. Scene zahl_reihe. Do not invent a chart or a number.'
  }
  return `zahlen (STRICTLY TIGHTENED TARGET: ${LONGFORM_KAPITEL_WORT_BUDGET.zahlen[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.zahlen[1]} spoken words — compact Cash Machine check, Chart-vs.-Voice discipline, ZERO mid-video drag): Scene zahl_reihe only (NO scene bild). CHART-VS.-VOICE RULE: State at most 1 to 2 anchor numbers per chart (the key trend or sharpest outlier — NEVER read out every historical year or every sub-line). Every spoken number needs its fact id, a crisp "betonung" word/number for Remotion visual callout sync, and an immediate plain-English "So What?" sentence explaining whether accounting profits actually arrive as real free cash flow for shareholders (CapEx burden, FCF conversion, margin durability, ROIC vs. WACC value spread). Do not invent a year, a figure, or an estimate. DYNAMIC EDITORIAL WEIGHTING: keep unremarkable metrics to one crisp sentence and invest depth into whatever genuinely drives debate for ${firmaName(fb)} (e.g., CapEx vs. FCF conversion, margin trajectory, or ROIC vs. WACC spread), including AT LEAST ONE explicit analytical trade-off ("On one hand... on the other hand...", "While..., the catch is...", or "at the expense of..."). Explain any major cash-flow quirk ONCE cleanly here so later chapters never repeat it. At most two sentences per fokus (a third only for an estimate fact, loss year, or verified filing insight). When umsatz is active, free cash flow appears as an overlay line on the same chart so mention cash conversion naturally. Same fokus keeps one chart; next fokus cuts straight to the next chart. No valuation multiples, no debt/share-count charts here (those belong in Capital Allocation). End the final sentence with one unique, content-driven contrast bridge (zero new numbers) pulling into Capital Allocation & Balance Sheet. Order:\n${schritte.join('\n')}`
}

function bewertungAuftrag(fb: LongformFaktenblatt): string {
  const ids = new Set((fb.reihen ?? []).map((r) => r.id))
  const schritte: string[] = []
  const nr = () => String(schritte.length + 1)
  const erklaer: Record<(typeof BEWERTUNG_FOKUS)[number], string> = {
    kgv: 'Say once, in plain English, that P/E is the share price divided by one year of earnings. A higher line means the market pays more for each unit of profit.',
    ev_ebitda:
      'Say once, in one complete flowing sentence, that EV/EBITDA prices the whole company, debt included, against profit before interest, tax, and depreciation — never append a dangling single-word fragment like "valuation.".',
    ev_rev: 'Say once that EV/Sales is that same company price divided by revenue, and that it ignores profit.',
    fcf_rendite:
      'Say once that free-cash-flow yield is the free cash flow divided by the market value, so viewers immediately see how much cash the business yields per unit of share price.',
  }
  for (const id of BEWERTUNG_FOKUS) {
    if (!ids.has(id)) continue
    const schnitt = fb.fakten.some((f) => f.id === `reihe.${id}.schnitt`)
      ? `The dashed line is the average, reihe.${id}.schnitt (green discount zone vs red premium zone). Use the year count from that fact's label. reihe.${id}.abstand says whether the last finished year sits above or below it.`
      : 'There is no average line. Do not invent one.'
    schritte.push(
      `${nr()}. fokus ${id}. One line of the yearly figure. The big number is the last finished year, reihe.${id}. ${schnitt} ${erklaer[id]} A fact whose label says estimate (reihe.${id}.e.<year>) must be spoken as an estimate. If that fact is missing, do not mention a forecast.`,
    )
  }
  if (!schritte.length) {
    return 'bewertung: no yearly multiple series is in the fact sheet. Write one sentence that says the yearly multiples are not in the filing export. Scene zahl_reihe. Do not invent a chart or a number.'
  }
  const branchenFokus = waehleBranchenFokus({ sektor: fb.sektor, branche: fb.branche, beschreibung: fb.beschreibung })
  return `bewertung (TARGET: ${LONGFORM_KAPITEL_WORT_BUDGET.bewertung[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.bewertung[1]} spoken words, ~2:30 minutes — Valuation Corridor): Scene zahl_reihe only (NO scene bild). Focus analytical weight on the 2 to 3 most meaningful multiples for this sector (${branchenFokus.bewertungsMultiples}). CHART-VS.-VOICE RULE: State at most 1 to 2 anchor numbers per chart (current vs. own historical average) — NEVER recite every historical multiple sequentially. Immediately follow every number with its "So What?" interrogation: was the historical average distorted by a boom or low-rate era, or has growth genuinely cooled? Most importantly, answer clearly: WHAT MUST HAPPEN OPERATIONALLY for today's share price to work? Every number needs its fact id. Do not invent a year, a figure, or an average. Weigh one explicit trade-off between valuation level and fundamental quality. Every sentence must be a complete spoken clause; never output isolated one-word fragments such as "valuation.". Do not cite val.ntm_pe, val.ltm_pe, val.ntm_ev_ebitda, val.ev_ebitda_mitte, val.ev_ebitda_abstand, val.ntm_fcf_rendite, or val.peg_ratio. Those are not the lines on screen. End with one unique contrast-bridge sentence (zero new numbers) leading into Risks, Scorecard & Buy Zone (never "Now let's look at risks"). Order:\n${schritte.join('\n')}`
}

function abschnittAuftrag(id: LongformAbschnittId, fb: LongformFaktenblatt, investiert: boolean | null = null): string {
  const firma = firmaName(fb)
  switch (id) {
    case 'hook':
      return `hook: Keep the chosen opening almost word for word. 2 to 3 spoken English sentences. Every sentence is scene hook_bild. ${bildWunschRegel(fb)}. Show a moment from this company's real business, not a headquarters facade and not a logo poster alone. If the sentence cites a fact id, that number may appear on the picture. Do not invent a founding year, a headcount, a CEO or any number that is not in the fact sheet. Do not use hook_zahl or hook_frage. Do not describe an image as if it were already chosen.`
    case 'chart10k': {
      const jahre = Math.round(fb.chart?.jahre ?? 10)
      const perspektive = waehleEinstiegsPerspektive('deepdive', fb.ticker)
      const branchenFokus = waehleBranchenFokus({ sektor: fb.sektor, branche: fb.branche, beschreibung: fb.beschreibung })
      return `chart10k (3-BEAT COLD OPEN — HARD TARGET: strictly ${LONGFORM_KAPITEL_WORT_BUDGET.chart10k[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.chart10k[1]} words, 00:00–00:35, ZERO separate intro): OPENING PERSPECTIVE (${perspektive.titel}): ${perspektive.promptAnweisung}
- Beat A (0s–12s, Sentence 1): Confront TODAY'S current catalyst/conflict head-on (${branchenFokus.hookKonfliktBeispiel} — real opportunity or value trap?) with ONE hard deterministic metric + betonung. Do NOT start with "Imagine investing $10,000 into ${firma}..." or any greeting.
- Beat B (12s–24s, Sentence 2): Ultra-compressed ${jahre}-year $10,000 reality check (NO scene bild): chart_linie with k10.endwert (dividends reinvested) + k10.cagr (skip granular k10.nur_kurs / k10.dividenden_usd unless essential); ${fb.chart?.drawdown ? 'optional chart_drawdown (k10.drawdown, k10.drawdown_hoch_wert, k10.drawdown_wert) ONLY if it intensifies the conflict — ALWAYS name prior peak BEFORE trough;' : 'skip drawdown;'} chart_vergleich vs. S&P 500 (${fb.chart?.endwertSpy != null ? 'k10.spy_endwert / k10.vs_spy' : 'qualitatively'}).
- Beat C (24s–35s, Final Sentence): End with EXACTLY ONE sharp open valuation question promising the Fair-Value Corridor & Buy Zone check in Chapters 6–7 (ending with "?"). Visual rhythm hint: ${perspektive.visualFokusHinweis} Every spoken number matches faktIds + betonung.`
    }
    case 'geschaeft': {
      const branchenFokus = waehleBranchenFokus({ sektor: fb.sektor, branche: fb.branche, beschreibung: fb.beschreibung })
      return `geschaeft (TARGET: strictly ${LONGFORM_KAPITEL_WORT_BUDGET.geschaeft[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.geschaeft[1]} spoken words, ~90 seconds — How They Make Money): Explain clearly in everyday English — zero corporate fluff, zero dry segment or country checklists! Focus strictly on 3 things tailored to ${branchenFokus.label}: (1) where the money actually comes from, (2) how predictable/resilient it is, and (3) the single decisive growth engine for this sector (${branchenFokus.kernHebel}). Never add share-class suffixes like 'C' or 'B' to ${firma}. Remotion draws full-frame beats — do NOT use scene bild.
moat_geschaeft — 2 to 3 crisp sentences (~55 to 70 words): concrete everyday payment moment (who pays for what), how ${firma} turns it into margin/cash, and how resilient that demand is across cycles.
${fb.segmente ? `moat_segmente (CHART-VS.-VOICE — ~110 to 130 words, NO table readout!): Viewers already see every segment bar and country slice on screen. Highlight ONLY the 1 to 2 anchor product segments (${fb.segmente.eintraege.slice(0, 3).map((e, idx) => `${e.name === 'Other' ? 'seg.other' : `seg.${idx}`} ${e.name} ${e.anteilPct}%`).join(', ')}) that actually drive the core engine and margin/growth story — merge name + share % + immediate "So What?" significance in one tight sentence (fokus = "seg.N", faktIds = ["seg.N"]). Skip listing minor sub-segments or reciting every percentage sequentially.${fb.geografien ? `\nAdd 1 to 2 brief sentences (~25 to 35 words, still scene moat_segmente, fokus = "geo.0") capturing geographic resilience/exposure using at most 1 anchor region fact (e.g. ${fb.geografien.eintraege[0]?.name ?? 'core region'} ${fb.geografien.eintraege[0]?.anteilPct ?? ''}%). Never mix seg.* and geo.* in the same sentence.` : ''}` : 'No revenue mix is available — stay on moat_geschaeft with 3 to 4 crisp sentences.'}
End the final sentence with one crisp contrast bridge (zero new numbers) questioning how defensible these revenue engines truly are — pulling directly into the 4-pillar Moat chapter.`
    }
    case 'burggraben': {
      const branchenFokus = waehleBranchenFokus({ sektor: fb.sektor, branche: fb.branche, beschreibung: fb.beschreibung })
      const aboUebergang = waehleMidrollAboUebergang({
        modus: 'longform',
        seedKey: fb.ticker,
        companyName: firma,
      })
      return `burggraben (TARGET: ${LONGFORM_KAPITEL_WORT_BUDGET.burggraben[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.burggraben[1]} spoken words, ~2 minutes — The Moat: strongest defense line & most vulnerable point, NO scene bild and NO repetition of Chapter 2 business mechanics): Start directly on the moat (forbidden here: customer walkthroughs, revenue mix, seg.* facts, scene moat_geschaeft, scene moat_segmente).
Say "moat", never the German word. Evaluate the 4 pillars with scene moat_pfeiler (fokus = exact pillar id: preissetzungsmacht, replikationsbarriere, wechselkosten, marktdichte), grounded strictly in the moat check reasons and ${branchenFokus.label} realities (${branchenFokus.kernHebel}). EDITORIAL WEIGHTING: Spend the deepest analytical punch on (a) the SINGLE strongest defense line and (b) the SINGLE most vulnerable chink in the armor — explaining cause -> plain-English positive/negative shareholder impact (regulation, competition, cycle, patent cliff, or tech shift); keep unremarkable pillars to 1–2 crisp sentences. Close with 1–2 sentences of scene moat_scorecard giving the overall moat verdict (Wide Moat >= 7.0, Narrow Moat 5.0–6.9, No Moat < 5.0, citing moat.score ONCE) and optional km.* evidence (scene moat_finanzen).
${aboUebergang.promptAnweisung}
Tag that single closing transition sentence with scene "abo_karte" and faktIds: [].`
    }
    case 'zahlen':
      return zahlenAuftrag(fb)
    case 'inhaber': {
      const netDebtFakt = fb.fakten.find((f) => f.id === 'km.net_debt_ebitda')
      const cleanBalance = netDebtFakt?.wert != null && netDebtFakt.wert < 1.0
      const weightCue = cleanBalance
        ? 'DYNAMIC EDITORIAL WEIGHTING: Leverage is benign (<1x Net Debt/EBITDA) — cover debt in 1 crisp sentence and invest the remaining words into buybacks vs. real SBC dilution.'
        : 'DYNAMIC EDITORIAL WEIGHTING: Weigh debt load and interest coverage carefully against buyback capacity and SBC dilution.'
      return `inhaber (STRICTLY TIGHTENED TARGET: ${LONGFORM_KAPITEL_WORT_BUDGET.inhaber[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.inhaber[1]} spoken words — tight Capital Allocation, Balance Sheet & Ownership check, NO scene bild, ZERO repetition of Cash Machine points already explained): ${weightCue} Keep at most 1–2 anchor numbers per chart, set a crisp "betonung" word/number on every zahl_reihe sentence for visual sync, pair every figure with a plain-English "So What?" shareholder takeaway, and include at least one explicit trade-off:
1. Share Count (buybacks vs. SBC dilution): if reihe.aktien.* exists, write 2 crisp sentences with scene zahl_reihe and fokus = "aktien" answering whether cash returns actually shrink share count or merely mask stock-based compensation.
2. Balance Sheet Stability: if reihe.schulden.* or km.net_debt_ebitda exists, write 1 to 2 crisp sentences with scene zahl_reihe and fokus = "schulden" (cite reihe.schulden.deckung / km.net_debt_ebitda / km.zinsdeckung).
3. Ownership Reality Check: 1 to 2 short sentences with scene inhaber_anteile covering who owns the shares (own.institutionen, own.insider, optionally own.insider_netto — skip missing facts, never invent holders). When own.insider_netto shows insider selling at large-cap or Big Tech firms, clarify briefly that routine sales are typically pre-scheduled Rule 10b5-1 plans tied to SBC rather than panic. End with one unique contrast bridge (zero new numbers) pivoting straight to whether today's share price works.`
    }
    case 'bewertung':
      return bewertungAuftrag(fb)
    case 'risiken':
      return `risiken (about 45 to 75 seconds): scene risiko_karte. One sentence per risk.* fact and, if present, km.net_debt_ebitda and km.aktien_verwaesserung. faktIds is exactly one of those ids. Say only what that fact says.`
    case 'scorecard':
      return `scorecard (about 45 to 75 seconds): scene scorecard_spalten. One sentence per sc.* fact (dividendenertrag, dividendenwachstum, gewinnwachstum, burggraben). fokus = the id without the sc. prefix.`
    case 'fazit': {
      const hat5Y = fb.fakten.some((f) => f.id === 'val.cagr5y_range')
      const abstand = fb.fakten.find((f) => f.id === 'val.fwd_ev_ebitda_abstand')?.wert
      const leadBear = abstand != null && abstand > 10
      const disclosureCue = waehleVariiertenDisclaimerHinweis(firma, investiert, fb.ticker)
      return `fazit (TARGET: ${LONGFORM_KAPITEL_WORT_BUDGET.fazit[0]} to ${LONGFORM_KAPITEL_WORT_BUDGET.fazit[1]} spoken words, ~2 minutes — Risks, Quality Scorecard, Honest Verdict & Action Zone; NO scene bild, NO spoken like/subscribe, ZERO cross-chapter repetition):
1. Briefly contrast the 3 biggest risks against the strongest bull-case strengths (scene risiko_karte, citing risk.* facts when present; ${leadBear ? 'lead with the biggest Bear valuation/execution risks first given the premium multiple, then test against bull strengths' : 'contrast bull strengths and bear risks with an explicit analytical trade-off'}). For the #1 risk/catalyst, state plainly: WHAT is happening, the POSITIVE upside if it succeeds, and the NEGATIVE downside for shareholders if it stalls. Open directly on Bull Case vs. Key Risks — NEVER tease "buy zone" or "valuation" in the opening risiko_karte sentence. Reference core risks ALREADY unpacked earlier briefly — NEVER re-explain them from scratch!
2. Present the Quality Scorecard step-by-step cleanly ONCE without repeating it: write 2 to 4 crisp sentences with scene scorecard_spalten walking LEFT-TO-RIGHT across all 4 columns (Dividend Yield + Dividend Growth first, then Earnings Growth + Moat; cite sc.dividendenertrag, sc.dividendenwachstum, sc.gewinnwachstum, sc.burggraben, and optionally sc.gesamt for the total out of 40) so each card reveals one by one alongside the running total score. Use exact moat verdict thresholds consistent with Chapter 3: Wide Moat >= 7.0, Narrow Moat 5.0–6.9, No Moat < 5.0 (never call a 7/10 moat "narrow moat").
3. Honest, Contradiction-Free Verdict, 5-Year Return Range & Guardrails (scene fazit_antwort strictly — NEVER jump back to risiko_karte or scorecard_spalten once valuation starts): Anchor your valuation call strictly on val.fwd_ev_ebitda and val.fwd_ev_ebitda_abstand vs. reihe.ev_ebitda.schnitt (10Y average). If val.fwd_ev_ebitda_abstand is negative, state clearly that on a forward basis the stock trades below its historical average; if conservative modeling leaves little margin of safety, say so bluntly (e.g., "First-class business, yet today's price leaves little cushion — compelling closer to X"). ${hat5Y ? 'State the pre-computed implied 5-year return range using val.cagr5y_range (never invent your own return math).' : ''} Cite moat.score, then add the two Thesis Guardrail sentences (fokus = "guardrails_hold" followed by fokus = "guardrails_exit") as complete natural English sentences with proper verbs (NEVER read raw ">" or "<" operators verbatim, and keep WACC identical to Chapter 4).
4. End cleanly with ONE natural, company-specific disclaimer sentence (scene "disclaimer") and ONE brief varied closing line (scene "schluss") — NO duplicate ownership disclaimer, NO like-and-subscribe pitch, NO copy-paste boilerplate: ${disclosureCue}`
    }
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
  const hasDigest = Boolean(z.quellenDigest?.text?.trim())
  const nutzer = [
    kontext(fb, z.thema, { abschnitt: nur, quellenDigest: z.quellenDigest?.text }),
    `GUIDING QUESTION (type ${opts.hook.typ}, answered only in the final chapter — do not answer it here):\n${opts.hook.leitfrage}`,
    opts.hook.saetze.length
      ? `REFERENCE OPENING LINES (photo hook is not rendered; keep the angle only if useful):\n${opts.hook.saetze.map((s) => `- ${s.text} [${s.faktIds.join(', ')}]`).join('\n')}`
      : 'The video opens on the 10-year chart. There is no spoken photo hook.',
    nur === 'hook' && z.hookHinweis?.trim()
      ? `CREATOR NOTES FOR THIS OPENING (shape the spoken lines to these notes. Every number still needs a fact id. Leave out any number the notes ask for that is not in the fact sheet):\n${z.hookHinweis.trim()}`
      : '',
    `TASK: Write only this section. ${nur !== 'fazit' ? 'Keep the guiding question alive without answering it.' : 'This is the final section. Do not write the verdict sentence.'}\n- ${abschnittAuftrag(nur, fb, z.investiert)}${nur === 'hook' && z.hookHinweis?.trim() ? ' The creator notes outrank keeping the opening word for word: keep its angle, change the lines so the notes are met.' : ''}
For every sentence choose the scene that best shows what is being said. Consecutive sentences may share a scene. NO AI-generated images (never use scene bild or hook_bild — leave bildWunsch null); use clean Dark-UI vector charts and typography only. For chart10k: one sentence per core beat; one core number per chart sentence so faktIds + betonung sync cleanly with the HUD. For geschaeft: use only moat_geschaeft and moat_segmente.
Never cite a hook.* fact in any section. Leave konkurrenten empty (visuals are 100% typographic without company logos).
kernphrasen: 5 to 10 distinctive phrases from your script (for repetition checks in later videos).`,
  ].join('\n\n')
  const schema = {
    type: 'object',
    properties: { abschnitte: { type: 'array', items: abschnittSchema(nur) }, kernphrasen: { type: 'array', items: { type: 'string' } } },
    required: ['abschnitte', 'kernphrasen'],
  }
  const effectiveThinking: Stufe = z.denkstufe === 'high' ? 'medium' : z.denkstufe ?? 'low'
  const { daten } = await frage<{ abschnitte: { id: LongformAbschnittId; saetze: SatzRoh[] }[]; kernphrasen: string[] }>({
    rolle: 'schreiben',
    system: STIL,
    nutzer,
    dokumente: !hasDigest && kapitelMitDokumenten(nur) ? opts.dokumente : [],
    schema,
    denkstufe: effectiveThinking,
    maxTokens: 6_144,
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
  begrenzeKapitelAudioTags(abschnitte)
  if (nur === 'fazit') {
    haengeRisikoUndFazit(fb)
    const fazitAbs = abschnitte.find((a) => a.id === 'fazit')
    if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
    setzeFazit(abschnitte, fb)
    haengeSchlussAn(abschnitte, fb, z.investiert)
  }
  const deutsch = abschnitte.flatMap((a) => a.saetze).filter((s) => klingtNachDeutsch(bereinigeDisplayText(s.text)))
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

/** Begrenzt Inline-Audio-Tags pro Absatz (~4–5 Sätze) strikt auf höchstens 2 Stück. */
function begrenzeKapitelAudioTags(abschnitte: LongformAbschnitt[]) {
  for (const a of abschnitte) {
    let tagsInAbsatz = 0
    a.saetze.forEach((s, idx) => {
      if (idx > 0 && idx % 4 === 0) tagsInAbsatz = 0
      const srcTts = s.ttsText ?? s.text
      const matches = srcTts.match(/\[[^\]]{1,48}\]/g) ?? []
      if (!matches.length) return
      if (tagsInAbsatz >= 2) {
        s.ttsText = srcTts.replace(/\[[^\]]{1,48}\]\s*/g, '').replace(/\s{2,}/g, ' ').trim()
      } else {
        const erlaubt = Math.max(0, 2 - tagsInAbsatz)
        let seen = 0
        s.ttsText = srcTts
          .replace(/\[[^\]]{1,48}\]/g, (m) => {
            seen += 1
            return seen <= erlaubt ? m : ''
          })
          .replace(/\s{2,}/g, ' ')
          .trim()
        tagsInAbsatz += Math.min(erlaubt, matches.length)
      }
    })
  }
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
  return bereinigeFirmenname(fb.firmenname?.trim() || fb.ticker)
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

/** High-End Design (GEMINI.md): Clean Dark Motion Graphics ohne KI-Foto-Unterbrechungen (nur optionaler Legacy-Hook behält hook_bild). */
function stelleBrollSicher(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt) {
  let pool = 0
  for (const a of abschnitte) {
    if (a.id === 'hook') {
      for (const s of a.saetze) promptAufSatz(s, fb, pool++)
      continue
    }
    a.saetze = a.saetze.filter((s) => s.visual.szene !== 'bild' && s.visual.szene !== 'hook_bild')
    for (const s of a.saetze) {
      s.visual.bildWunsch = null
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
      const segId = s.faktIds.find((x) => x === 'seg.other' || /^seg\.\d+/.test(x))
      const geoId = s.faktIds.find((x) => /^geo\.\d+/.test(x))
      if (segId && !s.visual.fokus) s.visual.fokus = segId
      else if (geoId && !s.visual.fokus) s.visual.fokus = geoId
    }
  }
}

/** Produktsegmente bleiben vor Geografie, ohne gepaarte Erklärsätze auseinanderzureißen. */
function stelleGeschaeftSegmenteReihenfolge(abschnitte: LongformAbschnitt[]) {
  const a = abschnitte.find((x) => x.id === 'geschaeft')
  if (!a?.saetze.length) return
  const geschaeft = a.saetze.filter((s) => s.visual.szene === 'moat_geschaeft')
  const mix = a.saetze.filter((s) => s.visual.szene === 'moat_segmente')
  const rest = a.saetze.filter((s) => s.visual.szene !== 'moat_geschaeft' && s.visual.szene !== 'moat_segmente')
  if (mix.length < 2) return
  const istGeo = (s: (typeof mix)[0]) =>
    s.faktIds.some((id) => /^geo\.\d+/.test(id)) || (s.visual.fokus ?? '').startsWith('geo.')
  const produktSaetze = mix.filter((s) => !istGeo(s))
  const geoSaetze = mix.filter((s) => istGeo(s))
  a.saetze = [...geschaeft, ...produktSaetze, ...geoSaetze, ...rest]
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
  const urteilSatz: LongformSatz = {
    id: neueSatzId('fazit'),
    text: urteil.text,
    faktIds: ['fazit.urteil'],
    visual: { szene: 'fazit_antwort', fokus: null, betonung: null, bildWunsch: null },
  }
  const guardIdx = fazit.saetze.findIndex(
    (s) => s.visual.fokus === 'guardrails_hold' || s.visual.fokus === 'guardrails_exit',
  )
  if (guardIdx >= 0) {
    fazit.saetze.splice(guardIdx, 0, urteilSatz)
  } else {
    fazit.saetze.push(urteilSatz)
  }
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

/**
 * Sichert exakt EINEN organischen, wertorientierten Mid-Roll Like-&-Subscribe-Übergang
 * am Ende von Kapitel 3 (`burggraben` → Cash Machine) und entfernt verirrte Abo-Sätze in allen anderen Kapiteln.
 */
export function haengeLikeAnMoat(
  abschnitte: LongformAbschnitt[],
  opts?: { companyName?: string; ticker?: string },
): boolean {
  let geaendert = false
  for (const a of abschnitte) {
    if (a.id === 'burggraben') continue
    const vorher = a.saetze.length
    a.saetze = a.saetze.filter((s) => s.visual.szene !== 'abo_karte' && s.visual.fokus !== 'abo' && !enthaeltAboAufruf(s.displayText ?? s.text))
    if (a.saetze.length !== vorher) geaendert = true
  }

  const moat = abschnitte.find((a) => a.id === 'burggraben')
  if (!moat || moat.saetze.length === 0) return geaendert

  const aboIndices = moat.saetze
    .map((s, idx) => (s.visual.szene === 'abo_karte' || s.visual.fokus === 'abo' || enthaeltAboAufruf(s.displayText ?? s.text) ? idx : -1))
    .filter((idx) => idx >= 0)

  if (aboIndices.length > 0) {
    // Behalte nur den letzten Abo-Übergangssatz und setze ihn sauber als Schlussbrücke mit `abo_karte`
    const keepIdx = aboIndices[aboIndices.length - 1]!
    const target = moat.saetze[keepIdx]!
    const bereinigt = moat.saetze.filter((_, idx) => !aboIndices.includes(idx))
    const neu: LongformSatz = {
      ...target,
      visual: { ...target.visual, szene: 'abo_karte', fokus: 'abo' },
    }
    const warSchonAmEnde = keepIdx === moat.saetze.length - 1 && aboIndices.length === 1 && target.visual.szene === 'abo_karte'
    if (!warSchonAmEnde) {
      moat.saetze = [...bereinigt, neu]
      geaendert = true
    }
    return geaendert
  }

  const companyName = opts?.companyName || 'this company'
  const seedKey = opts?.ticker || companyName
  const uebergang = waehleMidrollAboUebergang({ modus: 'longform', seedKey, companyName })
  const { display_text, tts_text } = baueTtsUndDisplayText(uebergang.beispielSatz)
  moat.saetze.push({
    id: `burggraben-abo-${Date.now().toString(36)}`,
    text: display_text,
    displayText: display_text,
    ttsText: tts_text,
    faktIds: [],
    visual: { szene: 'abo_karte', fokus: 'abo' },
    hinweise: [],
  })
  return true
}

function istNatuerlicherDisclaimerPassend(text: string, investiert: boolean): boolean {
  const clean = text.trim()
  if (!clean || /\beducational purposes only and is not financial advice\b/i.test(clean)) return false
  if (investiert) {
    const hatBesitz = /\b(?:own|hold|shareholder|invested|position)\b/i.test(clean)
    const hatNegation = /\b(?:do not|don't|no shares|no position|not own|not invested|zero shares)\b/i.test(clean)
    return hatBesitz && !hatNegation
  }
  return /\b(?:do not|don't|no shares|no position|not own|not invested|zero shares|sidelines|not a shareholder)\b/i.test(clean)
}

/** Gesprochenes Disclaimer + Schlusswort ans Fazit anhängen — variiert pro Ticker statt starrer Schablone, ohne Like & Subscribe im Audio und ohne doppelten Disclaimer. */
export function haengeSchlussAn(abschnitte: LongformAbschnitt[], fb: LongformFaktenblatt, investiert: boolean | null) {
  entferneSchlussVorFazit(abschnitte)
  const ziel = abschnitte.find((a) => a.id === 'fazit')
  if (!ziel) return
  const name = firmaName(fb).replace(/[.\s]+$/, '')
  const fallback = waehleVariiertenSchlussSatz(name, investiert, fb.ticker)

  // Abo-Sätze immer entfernen
  ziel.saetze = ziel.saetze.filter((s) => s.visual.szene !== 'abo_karte' && s.visual.fokus !== 'abo')

  // Falls die KI bereits einen natürlichen Disclaimer im letzten Drittel (z. B. als fazit_antwort) geschrieben hat,
  // diesen hochstufen und keinen zweiten "Note on positioning"-Disclaimer anhängen.
  if (investiert === true || investiert === false) {
    const startSuche = Math.max(0, ziel.saetze.length - 5)
    for (let i = startSuche; i < ziel.saetze.length; i++) {
      const s = ziel.saetze[i]!
      if (s.visual.szene !== 'disclaimer' && s.visual.szene !== 'schluss' && istNatuerlicherDisclaimerPassend(s.text, investiert)) {
        s.visual = { ...s.visual, szene: 'disclaimer' }
        const nachher = ziel.saetze[i + 1]
        if (nachher && nachher.visual.szene !== 'disclaimer' && nachher.visual.szene !== 'schluss') {
          nachher.visual = { ...nachher.visual, szene: 'schluss' }
        }
        break
      }
    }
  }

  const vorhanden = ziel.saetze.filter((s) => SCHLUSS_SZENEN.has(s.visual.szene))
  ziel.saetze = ziel.saetze.filter((s) => !SCHLUSS_SZENEN.has(s.visual.szene))

  if (investiert === true || investiert === false) {
    const bestehend = vorhanden.find((s) => s.visual.szene === 'disclaimer' && istNatuerlicherDisclaimerPassend(s.text, investiert))
    ziel.saetze.push(
      bestehend ?? {
        id: neueSatzId(ziel.id),
        text: fallback.disclaimerText!,
        faktIds: [],
        visual: { szene: 'disclaimer', fokus: null, betonung: null, bildWunsch: null },
      },
    )
  }

  const schlussAlt = vorhanden.find(
    (s) =>
      s.visual.szene === 'schluss' &&
      s.text.trim().length > 4 &&
      s.text.trim() !== 'Cheers.' &&
      !/\beducational purposes only and is not financial advice\b/i.test(s.text),
  )
  ziel.saetze.push(
    schlussAlt ?? {
      id: neueSatzId(ziel.id),
      text: fallback.schlussText,
      faktIds: [],
      visual: { szene: 'schluss', fokus: null, betonung: null, bildWunsch: null },
    },
  )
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
  const hasDigest = Boolean(opts.zustand.quellenDigest?.text?.trim())
  const nutzer = [
    kontext(opts.zustand.faktenblatt, opts.zustand.thema, {
      ...(opts.nur ? { abschnitt: opts.nur } : {}),
      quellenDigest: opts.zustand.quellenDigest?.text,
    }),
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
    dokumente: hasDigest || (opts.nur && !kapitelMitDokumenten(opts.nur)) ? [] : opts.dokumente,
    schema,
    denkstufe: 'low',
    maxTokens: opts.nur ? 2_048 : 4_096,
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
  useFastModel?: boolean
}): Promise<LongformSatz[]> {
  const fb = opts.zustand.faktenblatt
  const abschnitt = opts.skript.abschnitte.find((a) => a.id === opts.abschnittId)
  if (!abschnitt) throw new Error('Abschnitt nicht gefunden.')
  const ziel = opts.satzId ? abschnitt.saetze.find((s) => s.id === opts.satzId) : null
  if (opts.satzId && !ziel) throw new Error('Satz nicht gefunden.')

  const aktuell = abschnitt.saetze
    .map((s) => `${s.id === opts.satzId ? '>>> ' : ''}${s.text} [scene ${s.visual.szene}${s.visual.fokus ? ` / ${s.visual.fokus}` : ''}; facts ${s.faktIds.join(', ')}]`)
    .join('\n')
  const hasDigest = Boolean(opts.zustand.quellenDigest?.text?.trim())
  const nutzer = [
    kontext(fb, opts.zustand.thema, { abschnitt: opts.abschnittId, quellenDigest: opts.zustand.quellenDigest?.text }),
    `GUIDING QUESTION: ${opts.skript.leitfrage}`,
    `CURRENT SECTION "${abschnitt.titel}" (${abschnittAuftrag(opts.abschnittId, fb, opts.zustand.investiert)}):\n${aktuell}`,
    ziel
      ? `TASK: Rewrite only the sentence marked >>> following the creator's instruction (German): "${opts.anweisung}". You may return 1 to 3 sentences that replace it. Keep the flow with the sentences around it.`
      : `TASK: Rewrite this section following the creator's instruction (German): "${opts.anweisung}". Keep what already works, change what the instruction asks for. Return the complete new section.${opts.abschnittId === 'fazit' ? ' Preserve the exact visual scene sequence: risiko_karte -> scorecard_spalten (2 to 4 sentences walking left-to-right across all 4 pillars: Dividend Yield, Dividend Growth, Earnings Growth, Moat) -> fazit_antwort -> disclaimer -> schluss.' : ''}`,
  ].join('\n\n')
  const schema = { type: 'object', properties: { saetze: { type: 'array', items: SATZ_SCHEMA } }, required: ['saetze'] }
  const { daten } = await frage<{ saetze: SatzRoh[] }>({
    rolle: ziel || opts.useFastModel ? 'klein' : 'schreiben',
    system: STIL,
    nutzer,
    dokumente: hasDigest || ziel || !kapitelMitDokumenten(opts.abschnittId) ? [] : opts.dokumente,
    schema,
    denkstufe: 'low',
    maxTokens: ziel ? 2_048 : 6_144,
  })
  const neu = (daten.saetze ?? []).filter((s) => s.text?.trim()).map((s) => satzAusRoh(s, opts.abschnittId, fb))
  const fertig = opts.abschnittId === 'burggraben' ? ohneGeschaeftImMoat(neu) : opts.abschnittId === 'fazit' ? korrigiereFazitSzenen(neu) : neu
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
