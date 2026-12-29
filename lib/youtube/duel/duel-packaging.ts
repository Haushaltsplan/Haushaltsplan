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

import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

function clampBrowseTitle(s: string, max = 66): string {
  const clean = s
    .replace(/\(\s*\$?[A-Z0-9.]{1,8}\s*\)/g, '')
    .replace(/\bstock\s+analysis\b/gi, '')
    .replace(/\bstock\s+duel\b\s*:?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (clean.length <= max) return clean
  const slice = clean.slice(0, max)
  const lastSpace = slice.lastIndexOf(' ')
  return (lastSpace > Math.floor(max * 0.65) ? slice.slice(0, lastSpace) : slice).trim()
}

export function buildDuelBrowseTitleCandidates(plan: DuelVideoPlan): string[] {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const nameA = bereinigeFirmenname(a.companyName) || a.ticker
  const nameB = bereinigeFirmenname(b.companyName) || b.ticker
  const raw = [
    `${nameA} vs ${nameB} Stock: Which One Wins Next?`,
    `${nameA} vs ${nameB} Stock: Only One Is Worth Buying`,
    `${nameA} vs ${nameB} Stock: The Hidden Valuation Trap`,
    `${nameA} vs ${nameB}: Don't Buy Until You See This`,
    plan.comparison.winnerTicker === 'TIE'
      ? `${nameA} vs ${nameB} Stock: Dead Heat or Clear Trap?`
      : `${nameA} vs ${nameB} Stock: Why One Has the Better Edge`,
  ]
  const out: string[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    const clean = clampBrowseTitle(r, 66)
    const key = clean.toLowerCase()
    if (!clean || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

export function buildDuelTitleOptions(plan: DuelVideoPlan): [string, string, string] {
  const cands = buildDuelBrowseTitleCandidates(plan)
  const fallback = clampBrowseTitle(`${plan.tickerA} vs ${plan.tickerB} Stock: Which One Wins?`, 62)
  return [cands[0] ?? fallback, cands[1] ?? fallback, cands[2] ?? fallback]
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
