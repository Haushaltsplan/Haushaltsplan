/**
 * YouTube-Packaging-Export (`youtube_meta.txt`) für Quarterly Earnings.
 * Browser- & Server-kompatibel (kein `server-only`).
 * - Erzeugt 3 sachlich-neugierige Titel-Vorschläge
 * - Berechnet exakte Kapitel-Zeitstempel direkt aus der Remotion-Timeline
 * - Erstellt einen kurzen Pinned-Comment-Text als Verweis auf das passende 15-Minuten-Deep-Dive-Video
 */
import { EARNINGS_FPS, type EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Berechnet exakte YouTube-Kapitel-Zeitstempel direkt aus den Frame-Starts der Remotion-Composition.
 */
export function computeRemotionYoutubeChapters(plan: EarningsVideoPlan): { timestamp: string; title: string }[] {
  const timeline = computeEarningsTimeline(plan)
  return timeline.chapters.map((ch, idx) => ({
    timestamp: idx === 0 ? '00:00' : formatTs(ch.bumperFrom / EARNINGS_FPS),
    title: ch.titel,
  }))
}

/**
 * Erzeugt 3 sachlich-neugierige englische Titel-Vorschläge (<= 95 Zeichen).
 */
export function buildEarningsTitleOptions(plan: EarningsVideoPlan): [string, string, string] {
  const ex = plan.extraction
  const verdict = ex.guidance.guidanceVerdict ?? ex.guidance.direction
  const topKpi = ex.focusKpis[0]?.name ?? 'Key Metrics'
  const reaction =
    ex.stockReactionPct != null
      ? `${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct.toFixed(1)}%`
      : null
  const reactionVerb =
    ex.stockReactionPct != null
      ? ex.stockReactionPct > 0.2
        ? 'Jumped'
        : ex.stockReactionPct < -0.2
          ? 'Dropped'
          : 'Moved'
      : null

  const t1 =
    reaction && reactionVerb
      ? `Why ${ex.companyName} (${ex.ticker}) ${reactionVerb} ${reaction} After Hours — ${ex.quarterLabel} Earnings`
      : `${ex.companyName} (${ex.ticker}) ${ex.quarterLabel} Earnings: ${plan.verdictHeadline}`
  const t2 = reaction
    ? `${ex.ticker} ${ex.quarterLabel} (${reaction}): Why ${topKpi} Moved the Stock`
    : `${ex.ticker} ${ex.quarterLabel}: What Wall Street Missed Behind the Headline`
  const t3 = `${ex.companyName} ${ex.quarterLabel} Breakdown: ${verdict} & What Comes Next`

  const clamp = (s: string) => (s.length <= 95 ? s : `${s.slice(0, 92).trim()}…`)
  return [clamp(t1), clamp(t2), clamp(t3)]
}

/**
 * Kurzer Pinned-Comment-Text mit Verweis auf das passende 15-Minuten-Deep-Dive-Video.
 */
export function buildEarningsPinnedComment(plan: EarningsVideoPlan): string {
  return [
    `Want the full 10-year competitive moat, ROIC & fair-value corridor on ${plan.companyName} (${plan.ticker})?`,
    `Watch our complete 15-minute ${plan.ticker} Deep Dive here: [LINK_TO_15_MIN_DEEP_DIVE]`,
    ``,
    `Do you think the after-hours reaction is justified or an overreaction? Which ${plan.quarterLabel} metric mattered most to you — ${plan.extraction.focusKpis[0]?.name ?? 'core growth'} or guidance?`,
  ].join('\n')
}

/**
 * Formatiert die exportierbare `youtube_meta.txt` inkl. 3 Titel-Vorschlägen,
 * exakten Remotion-Kapitel-Zeitstempeln, Beschreibung, Tags und Pinned Comment.
 */
export function formatYoutubeMetaTxt(plan: EarningsVideoPlan): string {
  const titles = plan.youtubeMeta.titleOptions?.length
    ? plan.youtubeMeta.titleOptions
    : buildEarningsTitleOptions(plan)
  const chapters = computeRemotionYoutubeChapters(plan)
  const pinned = plan.youtubeMeta.pinnedComment?.trim() || buildEarningsPinnedComment(plan)

  const chapterLines = chapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')

  return [
    `# YOUTUBE PACKAGING — ${plan.companyName} (${plan.ticker}) ${plan.quarterLabel}`,
    `Generated: ${plan.updatedAt || plan.generatedAt}`,
    ``,
    `=== 3 TITLE OPTIONS ===`,
    ...titles.map((t, i) => `${i + 1}. ${t}`),
    ``,
    `=== EXACT REMOTION CHAPTER TIMESTAMPS ===`,
    chapterLines,
    ``,
    `=== PINNED COMMENT (15-MIN DEEP DIVE CTA) ===`,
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
