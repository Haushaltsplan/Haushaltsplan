'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { VidiqRescueCandidate, VidiqRescuePackage } from '@/lib/youtube/vidiq/vidiq-types'

function fmtNum(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

export function VidiqRescueTab() {
  const [medianViews, setMedianViews] = useState(0)
  const [candidates, setCandidates] = useState<VidiqRescueCandidate[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pkg, setPkg] = useState<VidiqRescuePackage | null>(null)
  const [selectedTitle, setSelectedTitle] = useState('')
  const [selectedThumbPath, setSelectedThumbPath] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
  const [applying, setApplying] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as {
        channelMedianViews?: number
        candidates?: VidiqRescueCandidate[]
      }
      setMedianViews(j.channelMedianViews ?? 0)
      setCandidates(j.candidates ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function generateRescue(videoId: string) {
    setBusyId(videoId)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_rescue', videoId }),
      })
      const j = (await res.json()) as { package?: VidiqRescuePackage; error?: string }
      if (!res.ok || !j.package) throw new Error(j.error || 'Rescue-Paket fehlgeschlagen.')
      setPkg(j.package)
      setSelectedTitle(j.package.titleCandidates[0]?.title ?? j.package.currentTitle)
      const winner = j.package.thumbnailPack?.variants.find(
        (v) => v.variant === j.package!.thumbnailPack!.winnerVariant,
      )
      setSelectedThumbPath(winner?.storagePath ?? null)
      setCommentText(j.package.pinnedComment)
      toast.success('Rescue-Paket bereit (3 Titel + 3 Brand-Thumbnails).')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusyId(null)
    }
  }

  async function applyRescue() {
    if (!pkg) return
    if (!window.confirm(`Titel${selectedThumbPath ? ' und Brand-Thumbnail' : ''} jetzt live auf YouTube aktualisieren?`)) {
      return
    }
    setApplying(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_rescue',
          videoId: pkg.videoId,
          newTitle: selectedTitle,
          thumbnailStoragePath: selectedThumbPath,
        }),
      })
      const j = (await res.json()) as { updatedTitle?: string; thumbnailUpdated?: boolean; warnings?: string[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'YouTube-Update fehlgeschlagen.')
      toast.success(
        `Live aktualisiert!${j.updatedTitle ? ' Titel ✓' : ''}${j.thumbnailUpdated ? ' Thumbnail ✓' : ''}`,
      )
      if (j.warnings?.length) toast(j.warnings[0])
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setApplying(false)
    }
  }

  async function postComment() {
    if (!pkg || !commentText.trim()) return
    setApplying(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post_comment',
          videoId: pkg.videoId,
          pinnedCommentText: commentText,
        }),
      })
      const j = (await res.json()) as { commentPosted?: boolean; warnings?: string[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'Kommentar fehlgeschlagen.')
      if (j.commentPosted) toast.success('Kommentar auf YouTube gepostet (jetzt nur noch im Studio anpinnen).')
      else toast.error(j.warnings?.[0] || 'Kommentar konnte nicht gepostet werden.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <div>
            <h3 className="text-sm font-semibold text-[var(--app-text)]">48h Post-Publish Rescue &amp; Brand-Thumbnails</h3>
            <p className="text-[11px] text-[var(--app-text-muted)]">
              Kanal-Median: <strong className="text-[var(--app-text)]">{fmtNum(medianViews)} Views</strong> — Videos unter 65% oder CTR &lt; 3,5% werden automatisch markiert.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
          >
            {loading ? 'Prüft…' : 'Neu prüfen'}
          </button>
        </div>

        <div className="space-y-2 p-4 text-xs sm:p-5">
          {candidates.length === 0 ? (
            <p className="text-[var(--app-text-muted)]">Keine Longform-Videos in deinen Analytics gefunden.</p>
          ) : (
            candidates.map((c) => (
              <div
                key={c.videoId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        c.severity === 'rescue'
                          ? 'border-red-500/40 bg-red-500/15 text-red-300'
                          : c.severity === 'watch'
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {c.severity === 'rescue' ? 'Rescue empfohlen' : c.severity === 'watch' ? 'Beobachten' : 'Läuft stark'}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--app-text-muted)]">
                      {fmtNum(c.views)} Views ({c.performanceRatioPct}% Median) · {c.ageHours}h alt
                    </span>
                    {c.impressionsCtr !== null ? (
                      <span className="text-[11px] text-[var(--app-text-muted)]">CTR {c.impressionsCtr.toFixed(1)}%</span>
                    ) : null}
                  </div>
                  <p className="mt-1 font-semibold text-[var(--app-text)]">{c.title}</p>
                  <p className="text-[11px] text-[var(--app-text-muted)]">{c.reason}</p>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void generateRescue(c.videoId)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {busyId === c.videoId ? 'Erstelle Paket…' : 'Rescue-Paket erstellen'}
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {pkg ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <h3 className="text-sm font-semibold text-[var(--app-text)]">Rescue-Paket für: {pkg.currentTitle}</h3>
            <button
              type="button"
              disabled={applying}
              onClick={() => void applyRescue()}
              className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
            >
              {applying ? 'Aktualisiert…' : 'Titel & Thumbnail live auf YouTube setzen'}
            </button>
          </div>
          <div className="space-y-4 p-4 text-xs sm:p-5">
            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--app-text)]">1. Gewinner-Titel wählen</p>
              {pkg.titleCandidates.map((tc, i) => (
                <label
                  key={i}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 ${
                    selectedTitle === tc.title ? 'border-indigo-500 bg-indigo-500/10' : 'border-[var(--app-border)] bg-[var(--app-surface)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={selectedTitle === tc.title}
                      onChange={() => setSelectedTitle(tc.title)}
                    />
                    <span className="text-[var(--app-text)]">{tc.title}</span>
                  </div>
                  <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                    {tc.score !== null ? `${tc.score}/100` : '—'}
                  </span>
                </label>
              ))}
            </div>

            {pkg.topTitleForecast && (pkg.topTitleForecast.medianViews !== null || pkg.topTitleForecast.summary) ? (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
                <div className="font-semibold text-sky-200">
                  Forecast für Top-Titel: {fmtNum(pkg.topTitleForecast.medianViews)} Median Views
                  {pkg.topTitleForecast.lowViews !== null && pkg.topTitleForecast.highViews !== null
                    ? ` (${fmtNum(pkg.topTitleForecast.lowViews)}–${fmtNum(pkg.topTitleForecast.highViews)})`
                    : ''}
                </div>
                {pkg.topTitleForecast.recommendations.length > 0 ? (
                  <p className="mt-0.5 text-sky-100/80">{pkg.topTitleForecast.recommendations[0]}</p>
                ) : null}
              </div>
            ) : null}

            {pkg.thumbnailPack ? (
              <div className="space-y-2">
                <p className="font-semibold text-[var(--app-text)]">2. Brand-Thumbnail Variante wählen (1280×720 PNG)</p>
                <div className="grid gap-3 md:grid-cols-3">
                  {pkg.thumbnailPack.variants.map((v) => (
                    <button
                      key={v.variant}
                      type="button"
                      onClick={() => setSelectedThumbPath(v.storagePath)}
                      className={`overflow-hidden rounded-xl border text-left transition ${
                        selectedThumbPath === v.storagePath
                          ? 'border-emerald-400 ring-2 ring-emerald-500/40'
                          : 'border-[var(--app-border)]'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.storageUrl ?? v.previewUrl} alt={v.label} className="aspect-video w-full object-cover" />
                      <div className="flex items-center justify-between bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px]">
                        <span className="font-medium text-[var(--app-text)]">{v.label}</span>
                        <span className="font-mono font-bold text-emerald-300">
                          {v.score !== null ? `${v.score}/100` : 'Vorschau'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5 border-t border-[var(--app-border)] pt-3">
              <p className="font-semibold text-[var(--app-text)]">3. Smart Pinned Comment</p>
              <textarea
                rows={2}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2 text-xs text-[var(--app-text)]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(commentText)
                    toast.success('Pinned Comment kopiert.')
                  }}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  Kopieren
                </button>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void postComment()}
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Auf YouTube posten
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  )
}
