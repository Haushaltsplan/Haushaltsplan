/**
 * Lokale Video-Historie (`out/longform/video_history.json`) für:
 * - Rotierenden Hook-Typ (Typ A = Risk/Pain, Typ B = Valuation Paradox, Typ C = Industry Disruption),
 *   damit zwei aufeinanderfolgende Videos NIEMALS denselben Einstieg nutzen.
 * - Dezent variierende Marken-/Branchen-Akzentfarbe im konsistenten Dark-Mode-Stil.
 *
 * Kein `server-only`, damit CLI, Remotion-Preview und Unit-Tests sie direkt importieren können.
 */
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { hashTickerSeed, waehleBranchenFokus } from '@/lib/youtube/longform/longform-storytelling-regeln'
import type { HookVariant } from '@/lib/youtube/longform-v2/types'

export const DEFAULT_VIDEO_HISTORY_PATH = path.join(process.cwd(), 'out', 'longform', 'video_history.json')

export type VideoHistoryEntry = {
  ticker: string
  companyName: string
  hookType: HookVariant
  accentColor: string
  generatedAt: string
  verdict?: string
  wordCount?: number
}

export type VideoHistoryFile = {
  schemaVersion: 1
  entries: VideoHistoryEntry[]
}

const HOOK_ORDER: readonly HookVariant[] = ['A', 'B', 'C']

export const HOOK_VARIANT_META: Record<
  HookVariant,
  {
    id: HookVariant
    name: string
    scriptInstruction: string
    remotionBehavior: string
  }
> = {
  A: {
    id: 'A',
    name: 'Risk / Pain Entry',
    scriptInstruction:
      'Open straight into the single sharpest structural threat, risk, or historical drawdown shareholders faced — tension first, zero slow warmup. Keep the $10,000 track record to 1–2 crisp sentences after the conflict lands.',
    remotionBehavior:
      'Lead immediately with a "drawdown_pause" visual beat highlighting the worst historical drop in red before transitioning back into the full 10-year "split_race_10y" curve and closing open_loop question.',
  },
  B: {
    id: 'B',
    name: 'Valuation Paradox Entry',
    scriptInstruction:
      'Open immediately with the contradiction between elite business quality and today’s valuation or cash-flow reality. Start on one crisp anchor number that frames the paradox, then tie in the $10,000 outcome in 1–2 sentences.',
    remotionBehavior:
      'Lead with a brief "metric_spotlight" beat isolating the single shock/anchor number (e.g., max drawdown % or CAGR/ending value) before cutting to "split_race_10y" and the closing open_loop question.',
  },
  C: {
    id: 'C',
    name: 'Industry Disruption / Bottleneck Entry',
    scriptInstruction:
      'Open with the concrete sector shift, competitive disruption, or bottleneck reshaping this entire industry today, immediately linking it to how this company sits on the winning or losing side. Keep the $10,000 comparison to 1–2 crisp sentences.',
    remotionBehavior:
      'Lead with "split_race_10y" comparing the stock against the S&P 500 with the central video question clearly framed alongside the race, then drop briefly into "drawdown_pause" before the closing open_loop beat.',
  },
}

const SECTOR_ACCENTS = {
  software_saas: ['#38BDF8', '#22D3EE'],
  gesundheit_medtech_pharma: ['#22D3EE', '#34D399'],
  finanzdaten_ratings_zahlung: ['#E9B44C', '#60A5FA'],
  konsum_luxus_retail: ['#E9B44C', '#34D399'],
  halbleiter_hardware_industrie: ['#60A5FA', '#22D3EE'],
  energie_rohstoffe_versorger: ['#34D399', '#E9B44C'],
  allgemein: ['#E9B44C', '#38BDF8'],
} as const

export async function leseVideoHistory(filePath = DEFAULT_VIDEO_HISTORY_PATH): Promise<VideoHistoryFile> {
  if (!existsSync(filePath)) return { schemaVersion: 1, entries: [] }
  try {
    const raw = JSON.parse(await fs.readFile(filePath, 'utf8')) as Partial<VideoHistoryFile>
    const entries = Array.isArray(raw.entries)
      ? raw.entries.filter(
          (e): e is VideoHistoryEntry =>
            Boolean(e) &&
            typeof e.ticker === 'string' &&
            (e.hookType === 'A' || e.hookType === 'B' || e.hookType === 'C') &&
            typeof e.generatedAt === 'string',
        )
      : []
    return { schemaVersion: 1, entries }
  } catch {
    return { schemaVersion: 1, entries: [] }
  }
}

/**
 * Wählt einen Hook-Typ (`A`, `B`, `C`), der GARANTIERT nicht mit dem letzten Eintrag
 * in `video_history.json` übereinstimmt.
 */
export function waehleRotierendenHookTyp(history: VideoHistoryFile, ticker: string): HookVariant {
  const lastHook = history.entries.length > 0 ? history.entries[history.entries.length - 1]!.hookType : null
  const startIdx = hashTickerSeed(ticker) % HOOK_ORDER.length
  const candidate = HOOK_ORDER[startIdx]!
  if (lastHook && candidate === lastHook) {
    return HOOK_ORDER[(startIdx + 1) % HOOK_ORDER.length]!
  }
  return candidate
}

/**
 * Speichert einen Video-Eintrag in `video_history.json` (max. 100 Einträge).
 * Dedupliziert denselben Ticker am selben Kalendertag am Listenende,
 * damit `--draft` gefolgt von `--auto` keinen doppelten Eintrag erzeugt.
 */
export async function speichereVideoHistoryEintrag(
  entry: VideoHistoryEntry,
  filePath = DEFAULT_VIDEO_HISTORY_PATH,
): Promise<VideoHistoryFile> {
  const history = await leseVideoHistory(filePath)
  const day = entry.generatedAt.slice(0, 10)
  const normTicker = entry.ticker.trim().toUpperCase()
  const entries = [...history.entries]
  const last = entries[entries.length - 1]
  if (last && last.ticker.trim().toUpperCase() === normTicker && last.generatedAt.slice(0, 10) === day) {
    entries[entries.length - 1] = { ...entry, ticker: normTicker }
  } else {
    entries.push({ ...entry, ticker: normTicker })
  }
  const next: VideoHistoryFile = {
    schemaVersion: 1,
    entries: entries.slice(-100),
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(next, null, 2), 'utf8')
  return next
}

/**
 * Wählt eine dezente, institutionelle Sekundär-Akzentfarbe im Dark-Mode-Stil
 * passend zu Branche/Unternehmen (Blau, Cyan, Emerald-Grün oder Warm-Amber).
 */
export function loeseMarkenAkzentFarbe(input: {
  ticker: string
  sector?: string | null
  industry?: string | null
  businessSummary?: string | null
}): string {
  const fokus = waehleBranchenFokus({
    sektor: input.sector,
    branche: input.industry,
    beschreibung: input.businessSummary,
  })
  const palette = SECTOR_ACCENTS[fokus.id] ?? SECTOR_ACCENTS.allgemein
  const idx = hashTickerSeed(`${input.ticker}:${fokus.id}`) % palette.length
  return palette[idx]!
}
