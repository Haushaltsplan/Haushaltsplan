'use client'

import { Player } from '@remotion/player'
import { useMemo } from 'react'
import {
  EARNINGS_FPS,
  EARNINGS_HEIGHT,
  EARNINGS_WIDTH,
  resolveEarningsTempo,
  type EarningsKapitelId,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import { QuarterlyEarnings } from '@/remotion/earnings/QuarterlyEarnings'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

function normalizeBrowserMediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return src.startsWith('/') ? src : `/${src}`
}

export default function EarningsPreview({
  plan,
  chapterBlobUrls,
  mode = 'chapter',
  activeChapterId,
}: {
  plan: EarningsVideoPlan
  chapterBlobUrls: Record<string, string>
  mode?: 'chapter' | 'full'
  activeChapterId?: EarningsKapitelId
}) {
  const browserPlan = useMemo<EarningsVideoPlan>(() => {
    const chosenId = activeChapterId ?? plan.activeChapterId ?? plan.chapters[0]?.id ?? 'ch01_verdict'
    const selectedChapters =
      mode === 'chapter'
        ? plan.chapters.filter((ch) => ch.id === chosenId)
        : plan.chapters

    const fallbackChapters = selectedChapters.length ? selectedChapters : plan.chapters.slice(0, 1)

    const musicTracks = plan.musicTracks
      ? Object.fromEntries(
          Object.entries(plan.musicTracks).map(([k, entry]) => [
            k,
            entry
              ? { ...entry, url: normalizeBrowserMediaSrc(entry.url) ?? undefined }
              : entry,
          ]),
        )
      : undefined

    return {
      ...plan,
      singleChapterPreview: mode === 'chapter' && chosenId !== 'ch05_guidance_thesis',
      backgroundMusicSrc: normalizeBrowserMediaSrc(plan.backgroundMusicSrc),
      musicTracks,
      kanalLogoUrl: normalizeBrowserMediaSrc(plan.kanalLogoUrl),
      chapters: fallbackChapters.map((ch) => ({
        ...ch,
        audioPath: chapterBlobUrls[ch.id] ?? null,
      })),
    }
  }, [plan, chapterBlobUrls, mode, activeChapterId])

  const timeline = useMemo(() => computeEarningsTimeline(browserPlan), [browserPlan])
  const sek = Math.round(timeline.durationInFrames / EARNINGS_FPS)
  const vertont = plan.chapters.filter((c) => Boolean(chapterBlobUrls[c.id] || c.audioPath)).length
  const aktivesKap = browserPlan.chapters[0]
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)

  return (
    <div>
      <Player
        component={QuarterlyEarnings}
        inputProps={browserPlan}
        durationInFrames={timeline.durationInFrames}
        fps={EARNINGS_FPS}
        compositionWidth={EARNINGS_WIDTH}
        compositionHeight={EARNINGS_HEIGHT}
        controls
        clickToPlay
        initiallyMuted={false}
        showVolumeControls
        numberOfSharedAudioTags={12}
        style={{
          width: '100%',
          aspectRatio: '16 / 9',
          borderRadius: 14,
          overflow: 'hidden',
          border: '1px solid rgba(243,241,236,0.09)',
        }}
      />
      <p className="mt-2 text-xs text-[var(--app-text-muted)]">
        {mode === 'chapter' && aktivesKap
          ? `Aktives Kapitel ${aktivesKap.nummer}/5 (${aktivesKap.titel}) · ${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')} Min. (${tempo === 1.1 ? '1,1×' : '1,0×'}) · ${chapterBlobUrls[aktivesKap.id] ? 'mit Stimme' : 'stumm (noch nicht vertont)'}`
          : `Ganzes Video · ${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')} Min. (${tempo === 1.1 ? '1,1×' : '1,0×'}) · ${vertont}/5 Kapitel vertont`}
      </p>
    </div>
  )
}
