/**
 * KI-Kommentare für „Andi's Investmenthürde“ — Free-Tier Gemini ONLY (kein Billing-Key).
 * Persistiert im Datei-Cache (keine DB-Migration nötig).
 */
import 'server-only'

import { promises as fs } from 'fs'
import path from 'path'
import { dateiCachePfad } from '@/lib/datei-cache-pfad'
import {
  geminiFreeTierFlashModelKandidaten,
  resolveGeminiFreeTierProvider,
  runCoachCompletion,
} from '@/lib/ki-coach-backend'
import type {
  InvestmentHuerdeModell,
  InvestmentHuerdePunktId,
} from '@/lib/portfolio-analyse/investmenthuerde'
import type {
  InvestmentHuerdeKiAntwort,
  InvestmentHuerdeKiPunkt,
  InvestmentHuerdeKiStatusVorschlag,
} from '@/lib/portfolio-analyse/investmenthuerde-ki-types'
import { ladeMoatKiCache } from '@/lib/portfolio-analyse/moat-ki-server'

const DATEIPFAD = dateiCachePfad('portfolio-investmenthuerde-ki.json')
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000
const MAX_CACHE_ENTRIES = 250

const PUNKT_IDS: InvestmentHuerdePunktId[] = [
  'profitabilitaet',
  'wachstum',
  'finanzgesundheit',
  'roic',
  'bewertung',
  'verstaendlichkeit',
  'burggraben',
]

const INVESTMENTHUERDE_KI_JSON_SCHEMA = {
  type: 'object',
  properties: {
    geschaeftsmodell30s: { type: 'string' },
    moatQuellen: { type: 'array', items: { type: 'string' } },
    fazit: { type: 'string' },
    punkte: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            enum: [
              'profitabilitaet',
              'wachstum',
              'finanzgesundheit',
              'roic',
              'bewertung',
              'verstaendlichkeit',
              'burggraben',
            ],
          },
          kommentar: { type: 'string' },
          nichtRelevant: { type: 'boolean' },
          nichtRelevantGrund: { type: 'string' },
          statusVorschlag: {
            type: 'string',
            enum: ['erfuellt', 'teilweise', 'nicht_erfuellt', 'keine'],
          },
        },
        required: ['id', 'kommentar', 'nichtRelevant', 'nichtRelevantGrund', 'statusVorschlag'],
      },
    },
  },
  required: ['geschaeftsmodell30s', 'moatQuellen', 'fazit', 'punkte'],
} as const

type DateiCache = {
  version: 1
  entries: Record<string, InvestmentHuerdeKiAntwort>
}

let memory: DateiCache | null = null

function cacheKey(ticker: string, fingerprint: string): string {
  return `${ticker.trim().toUpperCase()}::${fingerprint.trim()}`
}

async function leseDatei(): Promise<DateiCache> {
  if (memory) return memory
  try {
    const raw = await fs.readFile(DATEIPFAD, 'utf8')
    const parsed = JSON.parse(raw) as DateiCache
    if (parsed?.version === 1 && parsed.entries && typeof parsed.entries === 'object') {
      memory = parsed
      return parsed
    }
  } catch {
    /* neu anlegen */
  }
  memory = { version: 1, entries: {} }
  return memory
}

async function schreibeDatei(data: DateiCache): Promise<void> {
  const keys = Object.keys(data.entries)
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys
      .sort((a, b) => Date.parse(data.entries[a]?.stand ?? '') - Date.parse(data.entries[b]?.stand ?? ''))
      .slice(0, keys.length - MAX_CACHE_ENTRIES)
      .forEach((k) => {
        delete data.entries[k]
      })
  }
  memory = data
  try {
    await fs.mkdir(path.dirname(DATEIPFAD), { recursive: true })
    await fs.writeFile(DATEIPFAD, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  } catch (e) {
    console.warn('[investmenthuerde-ki] Datei-Cache schreiben:', e)
  }
}

export async function ladeInvestmenthuerdeKiCache(
  ticker: string,
  fingerprint: string,
): Promise<InvestmentHuerdeKiAntwort | null> {
  const data = await leseDatei()
  const hit = data.entries[cacheKey(ticker, fingerprint)]
  if (!hit) return null
  const age = Date.now() - Date.parse(hit.stand)
  if (!Number.isFinite(age) || age > CACHE_TTL_MS) return null
  return hit
}

export async function speichereInvestmenthuerdeKiCache(
  antwort: InvestmentHuerdeKiAntwort,
): Promise<void> {
  const data = await leseDatei()
  data.entries[cacheKey(antwort.ticker, antwort.fingerprint)] = antwort
  await schreibeDatei(data)
}

function parseJsonObject(reply: string): Record<string, unknown> | null {
  const t = reply.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  try {
    const j = JSON.parse(t) as unknown
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null
  } catch {
    const m = t.match(/\{[\s\S]*\}/)
    if (!m) return null
    try {
      const j = JSON.parse(m[0]!) as unknown
      return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
}

function baueSystemPrompt(): string {
  return `Du bist ein strenger, nüchterner Quality-Investment-Prüfer für „Andi's Investmenthürde“ (7-Fragen-Checkliste vor jedem Aktienkauf).

## Verbindliche Regeln
1. **Keine eigenen Berechnungen, keine erfundenen Zahlen.** Alle Zahlen stammen aus der übergebenen deterministischen Auswertung.
2. **Strenger Prüfer:** Wenn ein Kriterium schwach oder unsicher ist, benenne es klar. Keine Beschönigungen.
3. **Geschäftsmodell-Relevanz prüfen:** Wenn eine Kennzahl für diese konkrete Unternehmensklasse NICHT wichtig oder verzerrt ist (z. B. Net Debt/EBITDA oder ROIC bei Banken/Versicherern, ROIC bei REITs oder negativem Buch-EK durch Buybacks, GAAP-Gewinn bei REITs, FCF bei Banken), setze \`nichtRelevant: true\` und erkläre in \`nichtRelevantGrund\` klar (1–2 kurze Sätze), *warum* diese Kennzahl hier nicht wichtig ist und was stattdessen zählt. Andernfalls \`nichtRelevant: false\` und \`nichtRelevantGrund: ""\`.
4. **Knapp & übersichtlich:** Jeder Punkt-Kommentar ist **1–2 prägnante deutsche Sätze** (max. ~220 Zeichen) direkt hinter dem Checklisten-Punkt.
5. **Punkt 6 (\`verstaendlichkeit\`):**
   - \`geschaeftsmodell30s\`: 2–3 einfache Sätze, die ein Kind versteht: Was verkauft die Firma, wie verdient sie Geld, was ist das Hauptrisiko bei einem −50-%-Kursrückgang?
   - \`statusVorschlag\`: \`erfuellt\` (sehr klar/verständlich), \`teilweise\` (erhöhte Komplexität/regulierte Nische), \`nicht_erfuellt\` (schwer durchschaubares Modell).
6. **Punkt 7 (\`burggraben\`):**
   - \`moatQuellen\`: 0–4 kurze deutsche Stichworte (z. B. \`Marke\`, \`Netzwerkeffekt\`, \`Wechselkosten\`, \`Preissetzungsmacht\`, \`Skalenvorteile\`, \`Regulierung\`).
   - \`statusVorschlag\`: \`erfuellt\` (klarer dauerhafter Burggraben), \`teilweise\` (moderater/angreifbarer Moat), \`nicht_erfuellt\` (Commodity/kaum Moat).
7. Für Punkte 1–5 setze \`statusVorschlag: "keine"\` (die deterministische Engine hält die numerischen Stati).
8. \`fazit\`: Genau 1 klarer, ehrlicher deutscher Satz zum Gesamtbild.
9. Antworte ausschließlich als JSON gemäß Schema.`
}

function baueUserPrompt(opts: {
  basis: InvestmentHuerdeModell
  beschreibung: string | null
  moatHinweis: string | null
}): string {
  const { basis } = opts
  const punkteText = basis.punkte
    .map((p) => {
      const k = p.kennzahlen.map((c) => `${c.label}: ${c.wert}`).join(' | ') || 'keine Daten'
      const nr = p.nichtRelevantGrund ? ` | Bereits nicht relevant: ${p.nichtRelevantGrund}` : ''
      return `${p.nummer}. [${p.id}] ${p.titel} — Status: ${p.status} | Ziel: ${p.zielText}\n   Kennzahlen: ${k}\n   Basis-Kommentar: ${p.kommentar}${nr}`
    })
    .join('\n')

  return [
    `Ticker: ${basis.ticker}`,
    `Unternehmen: ${basis.firmenname}`,
    basis.sektor ? `Sektor: ${basis.sektor}` : null,
    basis.branche ? `Branche: ${basis.branche}` : null,
    `Modellklasse: ${basis.modellKlasse} (${basis.kapitalProfilLabel})`,
    `Aktuelles Gesamturteil (deterministisch): ${basis.gesamtLabel} — ${basis.gesamtHinweis}`,
    '',
    'Firmenbeschreibung:',
    opts.beschreibung?.trim().slice(0, 1200) || '(keine vorhanden)',
    opts.moatHinweis ? `\nVorhandener Moat-Check-Kontext:\n${opts.moatHinweis}` : null,
    '',
    'Deterministische Checkliste (alle 7 Punkte kommentieren):',
    punkteText,
  ]
    .filter((z) => z != null)
    .join('\n')
}

function normalisiereStatusVorschlag(raw: unknown): InvestmentHuerdeKiStatusVorschlag | null {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === 'erfuellt' || s === 'teilweise' || s === 'nicht_erfuellt') return s
  return null
}

function normalisiereAntwort(
  parsed: Record<string, unknown>,
  basis: InvestmentHuerdeModell,
  kiModell: string | null,
): InvestmentHuerdeKiAntwort {
  const rohPunkte = Array.isArray(parsed.punkte) ? parsed.punkte : []
  const byId = new Map<InvestmentHuerdePunktId, InvestmentHuerdeKiPunkt>()

  for (const row of rohPunkte) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    const id = String(r.id ?? '').trim() as InvestmentHuerdePunktId
    if (!PUNKT_IDS.includes(id)) continue
    const nr = r.nichtRelevant === true
    const nrGrundRoh = String(r.nichtRelevantGrund ?? '').trim().slice(0, 360)
    byId.set(id, {
      id,
      kommentar: String(r.kommentar ?? '').trim().slice(0, 320),
      nichtRelevant: nr && nrGrundRoh.length >= 10,
      nichtRelevantGrund: nr && nrGrundRoh.length >= 10 ? nrGrundRoh : null,
      statusVorschlag: normalisiereStatusVorschlag(r.statusVorschlag),
    })
  }

  const punkte: InvestmentHuerdeKiPunkt[] = PUNKT_IDS.map((id) => {
    const hit = byId.get(id)
    if (hit) return hit
    return {
      id,
      kommentar: '',
      nichtRelevant: false,
      nichtRelevantGrund: null,
      statusVorschlag: null,
    }
  })

  const moatQuellen = Array.isArray(parsed.moatQuellen)
    ? parsed.moatQuellen
        .map((s) => String(s ?? '').trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 4)
    : []

  return {
    ticker: basis.ticker,
    fingerprint: basis.datenFingerprint,
    firmenname: basis.firmenname,
    geschaeftsmodell30s: String(parsed.geschaeftsmodell30s ?? '').trim().slice(0, 500),
    moatQuellen,
    fazit: String(parsed.fazit ?? '').trim().slice(0, 280),
    punkte,
    stand: new Date().toISOString(),
    kiModell,
  }
}

export async function generiereInvestmenthuerdeKi(opts: {
  basis: InvestmentHuerdeModell
  beschreibung?: string | null
}): Promise<InvestmentHuerdeKiAntwort> {
  const freeProvider = resolveGeminiFreeTierProvider()
  if (!freeProvider) {
    throw new Error(
      'GEMINI_API_KEY_FREE fehlt — Investmenthürde-KI nutzt ausschließlich den Free-Tier-Key.',
    )
  }

  let moatHinweis: string | null = null
  try {
    const moatCache = await ladeMoatKiCache(opts.basis.ticker)
    if (moatCache) {
      moatHinweis = `Moat-Score ${moatCache.score}/10 (${moatCache.urteil}) — ${moatCache.kaufHinweis} Modell: ${moatCache.geschaeftsmodell}`
    }
  } catch {
    /* optionaler Kontext */
  }

  const freeModels = geminiFreeTierFlashModelKandidaten({
    primaryEnvKeys: ['MOAT_KI_GEMINI_MODEL', 'FINANCE_COACH_GEMINI_MODEL', 'GEMINI_MODEL'],
  })

  const result = await runCoachCompletion(
    freeProvider.provider,
    freeProvider.apiKey,
    baueSystemPrompt(),
    [
      {
        role: 'user',
        content: baueUserPrompt({
          basis: opts.basis,
          beschreibung: opts.beschreibung ?? null,
          moatHinweis,
        }),
      },
    ],
    {
      temperature: 0.2,
      geminiModels: freeModels,
      geminiForceFreeApiKey: true,
      jsonResponse: { schema: INVESTMENTHUERDE_KI_JSON_SCHEMA },
      maxOutputTokens: 2048,
      thinkingMinimal: true,
      timeoutMs: 60_000,
      geminiTotalBudgetMs: 90_000,
    },
  )

  if (!result.ok) {
    throw new Error(result.hint || 'Investmenthürde-KI fehlgeschlagen')
  }

  const parsed = parseJsonObject(result.reply)
  if (!parsed) {
    throw new Error('Investmenthürde-KI lieferte kein gültiges JSON.')
  }

  const antwort = normalisiereAntwort(parsed, opts.basis, result.model || freeModels[0] || null)
  await speichereInvestmenthuerdeKiCache(antwort)
  return antwort
}
