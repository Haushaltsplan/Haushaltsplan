'use client'

import { Player } from '@remotion/player'
import { useMemo } from 'react'
import {
  DUEL_FPS,
  DUEL_HEIGHT,
  DUEL_WIDTH,
  type DuelKapitelId,
  type DuelVideoPlan,
} from '@/lib/youtube/duel/duel-types'
import { StockDuel } from '@/remotion/duel/StockDuel'
import { computeDuelTimeline } from '@/remotion/duel/duel-timeline'

function normalizeBrowserMediaSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  return src.startsWith('/') ? src : `/${src}`
}

export default function DuelPreview({
  plan,
  chapterBlobUrls,
  mode = 'chapter',
  activeChapterId,
}: {
  plan: DuelVideoPlan
  chapterBlobUrls: Record<string, string>
  mode?: 'chapter' | 'full'
  activeChapterId?: DuelKapitelId
}) {
  const browserPlan = useMemo<DuelVideoPlan>(() => {
    const chosenId = activeChapterId ?? plan.activeChapterId ?? plan.chapters[0]?.id ?? 'ch01_reality_check'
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
      singleChapterPreview: mode === 'chapter' && chosenId !== 'ch07_scorecard_verdict',
      backgroundMusicSrc: normalizeBrowserMediaSrc(plan.backgroundMusicSrc),
      musicTracks,
      kanalLogoUrl: normalizeBrowserMediaSrc(plan.kanalLogoUrl),
      chapters: fallbackChapters.map((ch) => ({
        ...ch,
        audioPath: chapterBlobUrls[ch.id] ?? null,
      })),
    }
  }, [plan, chapterBlobUrls, mode, activeChapterId])

  const timeline = useMemo(() => computeDuelTimeline(browserPlan), [browserPlan])
  const sek = Math.round(timeline.durationInFrames / DUEL_FPS)
  const vertont = plan.chapters.filter((c) => Boolean(chapterBlobUrls[c.id] || c.audioPath)).length
  const aktivesKap = browserPlan.chapters[0]

  return (
    <div>
      <Player
        component={StockDuel}
        inputProps={browserPlan}
        durationInFrames={timeline.durationInFrames}
        fps={DUEL_FPS}
        compositionWidth={DUEL_WIDTH}
        compositionHeight={DUEL_HEIGHT}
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
          ? `Aktives Kapitel ${aktivesKap.nummer}/7 (${aktivesKap.titel}) · ${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')} Min. · ${chapterBlobUrls[aktivesKap.id] ? 'mit Stimme' : 'stumm (noch nicht vertont)'}`
          : `Ganzes Video · ${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')} Min. · ${vertont}/7 Kapitel vertont`}
      </p>
    </div>
  )
}
