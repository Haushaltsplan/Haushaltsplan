/**
 * YouTube-Packaging-Export (`youtube_meta.txt`) für Head-to-Head Stock Duels.
 * Browser- & Server-kompatibel (kein `server-only`).
 */
import { DUEL_FPS, type DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { computeDuelTimeline } from '@/remotion/duel/duel-timeline'

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function computeDuelRemotionYoutubeChapters(plan: DuelVideoPlan): { timestamp: string; title: string }[] {
  const timeline = computeDuelTimeline(plan)
  return timeline.chapters.map((ch, idx) => ({
    timestamp: idx === 0 ? '00:00' : formatTs(ch.bumperFrom / DUEL_FPS),
    title: ch.titel,
  }))
}

export function buildDuelTitleOptions(plan: DuelVideoPlan): [string, string, string] {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const winner =
    plan.comparison.winnerTicker === 'TIE'
      ? `${a.ticker} vs ${b.ticker}: Dead Heat at ${a.scorecard100.total}/100`
      : `${a.ticker} vs ${b.ticker}: Why ${plan.comparison.winnerTicker} Wins on ROIC & Value`

  const t1 = `${a.companyName} (${a.ticker}) vs ${b.companyName} (${b.ticker}): Which Stock Wins Today?`
  const t2 = winner
  const t3 = `${a.ticker} vs ${b.ticker} Stock Duel: 10-Year Returns, Moat & 5-Year Valuation`

  const clamp = (s: string) => (s.length <= 95 ? s : `${s.slice(0, 92).trim()}…`)
  return [clamp(t1), clamp(t2), clamp(t3)]
}

export function buildDuelPinnedComment(plan: DuelVideoPlan): string {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  return [
    `${a.ticker} (${a.scorecard100.total}/100) vs. ${b.ticker} (${b.scorecard100.total}/100) — which business fits your portfolio over the next 5 years?`,
    ``,
    `Let us know whether you favor ${a.companyName}'s setup or ${b.companyName}'s valuation in the comments below.`,
  ].join('\n')
}

export function formatDuelYoutubeMetaTxt(plan: DuelVideoPlan): string {
  const titles = plan.youtubeMeta.titleOptions?.length
    ? plan.youtubeMeta.titleOptions
    : buildDuelTitleOptions(plan)
  const chapters = computeDuelRemotionYoutubeChapters(plan)
  const pinned = plan.youtubeMeta.pinnedComment?.trim() || buildDuelPinnedComment(plan)

  const chapterLines = chapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')

  return [
    `# YOUTUBE PACKAGING — ${plan.tickerA} vs ${plan.tickerB} STOCK DUEL`,
    `Generated: ${plan.updatedAt || plan.generatedAt}`,
    ``,
    `=== 3 TITLE OPTIONS ===`,
    ...titles.map((t, i) => `${i + 1}. ${t}`),
    ``,
    `=== EXACT REMOTION CHAPTER TIMESTAMPS ===`,
    chapterLines,
    ``,
    `=== PINNED COMMENT ===`,
    pinned,
    ``,
    `=== YOUTUBE DESCRIPTION ===`,
    plan.youtubeMeta.description,
    ``,
    `=== TAGS ===`,
    plan.youtubeMeta.tags.join(', '),
    ``,
  ].join('\n')
}
