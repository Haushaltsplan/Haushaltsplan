/**
 * YouTube-Packaging (Titel-Varianten, exakte Kapitel-Zeitstempel, Pinned Comment, Meta-Export)
 * für „Top 5 Buy Zone“. Browser- & Remotion-sicher.
 */
import { computeTop5Timeline } from '@/remotion/top5/top5-timeline'
import { TOP5_FPS, type Top5VideoPlan } from '@/lib/youtube/top5/top5-types'

function fmtChapterTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

export function computeTop5YoutubeChapters(plan: Top5VideoPlan): { timestamp: string; title: string }[] {
  const tl = computeTop5Timeline(plan)
  return tl.chapters.map((ch, idx) => {
    const startFrame = idx === 0 ? ch.from : ch.bumperFrom
    return {
      timestamp: fmtChapterTime(startFrame / TOP5_FPS),
      title: ch.titel,
    }
  })
}

export function buildTop5TitleOptions(plan: Top5VideoPlan): string[] {
  const stocks = plan.comparison.stocks
  const minAbs = Math.abs(Math.round(plan.comparison.minDrawdownPct))
  const maxAbs = Math.abs(Math.round(plan.comparison.maxDrawdownPct))
  const featured = stocks
    .filter((s) => s.rank !== 1)
    .slice(0, 2)
    .map((s) => s.ticker)
    .join(', ')
  const monthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  return [
    `5 Wide-Moat Stocks in the Buy Zone Right Now (Down ${minAbs}%–${maxAbs}%)`,
    `${featured} & 3 More: 5 Wide-Moat Stocks On Sale (${monthYear})`,
    `5 Quality Compounders the Market Is Discounting (Moat & Valuation Audit)`,
    `Top 5 Wide-Moat Stocks Under Valuation Median (${monthYear})`,
  ].map((t) => t.slice(0, 100))
}

export function buildTop5PinnedComment(plan: Top5VideoPlan): string {
  const tickers = plan.comparison.stocks.map((s) => `$${s.ticker}`).join(', ')
  return `Which of these 5 wide-moat stocks (${tickers}) is highest on your watchlist right now — and which company should I audit next? Let me know below!`
}

export function formatTop5YoutubeMetaTxt(plan: Top5VideoPlan): string {
  return [
    '=== TITLE ===',
    plan.youtubeMeta.title,
    '',
    '=== DESCRIPTION ===',
    plan.youtubeMeta.description,
    '',
    '=== TAGS ===',
    plan.youtubeMeta.tags.join(', '),
    '',
    '=== PINNED COMMENT ===',
    plan.youtubeMeta.pinnedComment ?? buildTop5PinnedComment(plan),
  ].join('\n')
}
