'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type {
  VidiqAiThumbnailResult,
  VidiqRescueCandidate,
  VidiqRescuePackage,
} from '@/lib/youtube/vidiq/vidiq-types'

type ThumbnailMode = 'keep' | 'ai' | 'upload'

const FORMAT_LABEL: Record<string, string> = {
  aktienanalyse: 'Deep Dive',
  aktienduell: 'Aktienduell',
  quarterly_earnings: 'Quarterly Earnings',
  top5: 'Top 5',
}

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
  const [commentText, setCommentText] = useState('')
  const [applying, setApplying] = useState(false)

  // Thumbnail-Modus: Default = aktuelles YouTube-Thumbnail unangetastet lassen!
  const [thumbMode, setThumbMode] = useState<ThumbnailMode>('keep')
  const [applySeoTags, setApplySeoTags] = useState(true)
  const [creativeDirection, setCreativeDirection] = useState('')
  const [aiThumb, setAiThumb] = useState<VidiqAiThumbnailResult | null>(null)
  const [aiThumbBusy, setAiThumbBusy] = useState(false)
  const [refineText, setRefineText] = useState('')
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null)
  const [uploadFileName, setUploadFileName] = useState<string>('')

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
      setCommentText(j.package.pinnedComment)
      setThumbMode('keep')
      setApplySeoTags((j.package.optimizedTags?.length ?? 0) > 0)
      setCreativeDirection('')
      setAiThumb(null)
      setRefineText('')
      setUploadDataUrl(null)
      setUploadFileName('')
      toast.success('Rescue-Paket bereit — aktuelles Thumbnail bleibt standardmäßig erhalten.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusyId(null)
    }
  }

  async function generateAiThumbnail() {
    if (!pkg) return
    setAiThumbBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_ai_thumbnail',
          videoId: pkg.videoId,
          title: selectedTitle || pkg.currentTitle,
          creativeDirection: creativeDirection.trim() || undefined,
          format: pkg.detectedFormat,
          ticker: pkg.ticker,
          tickerB: pkg.tickerB,
        }),
      })
      const j = (await res.json()) as { thumbnail?: VidiqAiThumbnailResult; error?: string }
      if (!res.ok || !j.thumbnail) throw new Error(j.error || 'KI-Thumbnail fehlgeschlagen.')
      setAiThumb(j.thumbnail)
      setThumbMode('ai')
      toast.success('1 KI-Thumbnail erstellt! Prüfe die Vorschau vor dem Live-Setzen.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler bei Thumbnail-Generierung.')
    } finally {
      setAiThumbBusy(false)
    }
  }

  async function refineAiThumbnail() {
    if (!pkg || !aiThumb?.imageUrl || !refineText.trim()) return
    setAiThumbBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'refine_ai_thumbnail',
          videoId: pkg.videoId,
          title: selectedTitle || pkg.currentTitle,
          sourceThumbnailUrl: aiThumb.imageUrl,
          instructions: refineText.trim(),
        }),
      })
      const j = (await res.json()) as { thumbnail?: VidiqAiThumbnailResult; error?: string }
      if (!res.ok || !j.thumbnail) throw new Error(j.error || 'Nachbessern fehlgeschlagen.')
      setAiThumb(j.thumbnail)
      setRefineText('')
      toast.success('Thumbnail überarbeitet!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setAiThumbBusy(false)
    }
  }

  function onFileSelected(file: File | null) {
    if (!file) return
    if (!/^image\/(png|jpeg|jpg)$/i.test(file.type)) {
      toast.error('Bitte nur PNG oder JPG auswählen.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Datei ist größer als 2 MB (YouTube-Limit).')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadDataUrl(reader.result)
        setUploadFileName(file.name)
        setThumbMode('upload')
      }
    }
    reader.readAsDataURL(file)
  }

  const willUpdateTitle = Boolean(pkg && selectedTitle.trim() && selectedTitle.trim() !== pkg.currentTitle.trim())
  const willUpdateThumbnail =
    (thumbMode === 'ai' && Boolean(aiThumb?.imageUrl)) ||
    (thumbMode === 'upload' && Boolean(uploadDataUrl))
  const willUpdateTags = Boolean(applySeoTags && pkg?.optimizedTags?.length)
  const hasAnyChange = willUpdateTitle || willUpdateThumbnail || willUpdateTags

  const changeParts = [
    ...(willUpdateTitle ? ['Titel'] : []),
    ...(willUpdateThumbnail ? ['neues Thumbnail'] : []),
    ...(willUpdateTags ? ['SEO-Tags'] : []),
  ]
  const buttonLabel = applying
    ? 'Aktualisiert…'
    : !hasAnyChange
      ? 'Keine Änderung gewählt'
      : `${changeParts.join(' & ')} live auf YouTube setzen`

  async function applyRescue() {
    if (!pkg || !hasAnyChange) return
    const confirmMsg = `Folgende Änderungen jetzt live auf YouTube aktualisieren: ${changeParts.join(', ')}?`
    if (!window.confirm(confirmMsg)) return

    setApplying(true)
    try {
      const res = await fetch('/api/youtube/vidiq/rescue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_rescue',
          videoId: pkg.videoId,
          newTitle: willUpdateTitle ? selectedTitle.trim() : null,
          newTags: willUpdateTags ? pkg.optimizedTags : null,
          thumbnailImageUrl: thumbMode === 'ai' ? (aiThumb?.imageUrl ?? null) : null,
          thumbnailDataUrl: thumbMode === 'upload' ? (uploadDataUrl ?? null) : null,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        updatedTitle?: string
        tagsUpdated?: boolean
        thumbnailUpdated?: boolean
        warnings?: string[]
        error?: string
      }
      if (!res.ok || j.ok === false) throw new Error(j.error || j.warnings?.[0] || 'YouTube-Update fehlgeschlagen.')
      toast.success(
        `Live aktualisiert!${j.updatedTitle ? ' Titel ✓' : ''}${j.tagsUpdated ? ' SEO-Tags ✓' : ''}${j.thumbnailUpdated ? ' Thumbnail ✓' : ''}`,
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
            <h3 className="text-sm font-semibold text-[var(--app-text)]">48h Post-Publish Rescue</h3>
            <p className="text-[11px] text-[var(--app-text-muted)]">
              Kanal-Median: <strong className="text-[var(--app-text)]">{fmtNum(medianViews)} Views</strong> — Videos unter 65% oder CTR &lt; 3,5% werden markiert. Dein Thumbnail wird nur geändert, wenn du es ausdrücklich wählst.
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
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">Rescue-Paket für: {pkg.currentTitle}</h3>
              <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                {FORMAT_LABEL[pkg.detectedFormat] ?? pkg.detectedFormat} · {pkg.ticker}
                {pkg.tickerB ? ` vs ${pkg.tickerB}` : ''}
              </span>
            </div>
            <button
              type="button"
              disabled={applying || aiThumbBusy || !hasAnyChange}
              onClick={() => void applyRescue()}
              className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
            >
              {buttonLabel}
            </button>
          </div>
          <div className="space-y-5 p-4 text-xs sm:p-5">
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

            {/* Schritt 2: Optionales Thumbnail — kein A/B/C-Zwang! */}
            <div className="space-y-3 border-t border-[var(--app-border)] pt-3">
              <div>
                <p className="font-semibold text-[var(--app-text)]">2. Thumbnail (optional — kein A/B/C-Test nötig)</p>
                <p className="text-[11px] text-[var(--app-text-muted)]">
                  Standardmäßig bleibt dein aktuelles YouTube-Thumbnail unangetastet. Optional kannst du 1 echtes KI-Thumbnail über vidIQ erstellen oder ein eigenes Bild hochladen.
                </p>
              </div>

              <div className="grid gap-2 md:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setThumbMode('keep')}
                  className={`rounded-xl border p-3 text-left transition ${
                    thumbMode === 'keep'
                      ? 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:bg-[var(--app-surface-muted)]'
                  }`}
                >
                  <div className="font-semibold text-[var(--app-text)]">Aktuelles behalten</div>
                  <div className="mt-0.5 text-[11px] text-[var(--app-text-muted)]">0 Credits · Nur Titel ändern</div>
                </button>
                <button
                  type="button"
                  onClick={() => setThumbMode('ai')}
                  className={`rounded-xl border p-3 text-left transition ${
                    thumbMode === 'ai'
                      ? 'border-indigo-400 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:bg-[var(--app-surface-muted)]'
                  }`}
                >
                  <div className="font-semibold text-[var(--app-text)]">1 KI-Thumbnail (vidIQ)</div>
                  <div className="mt-0.5 text-[11px] text-[var(--app-text-muted)]">~22 Credits · Direkt passend zum Video</div>
                </button>
                <button
                  type="button"
                  onClick={() => setThumbMode('upload')}
                  className={`rounded-xl border p-3 text-left transition ${
                    thumbMode === 'upload'
                      ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-500/40'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:bg-[var(--app-surface-muted)]'
                  }`}
                >
                  <div className="font-semibold text-[var(--app-text)]">Eigenes hochladen</div>
                  <div className="mt-0.5 text-[11px] text-[var(--app-text-muted)]">PNG/JPG (max. 2 MB) · Canva/Photoshop</div>
                </button>
              </div>

              {thumbMode === 'keep' && pkg.currentThumbnailUrl ? (
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pkg.currentThumbnailUrl}
                    alt="Aktuelles YouTube-Thumbnail"
                    className="aspect-video w-64 rounded-lg border border-[var(--app-border)] object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-1 text-[11px] text-[var(--app-text-muted)]">
                    <p className="font-semibold text-emerald-300">Dieses Thumbnail bleibt unverändert live.</p>
                    <p>Beim Speichern wird nur dein neuer Gewinner-Titel auf YouTube aktualisiert.</p>
                  </div>
                </div>
              ) : null}

              {thumbMode === 'ai' ? (
                <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3">
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={creativeDirection}
                      onChange={(e) => setCreativeDirection(e.target.value)}
                      placeholder={
                        pkg.tickerB
                          ? `Optional: Bild-Idee (z. B. ${pkg.companyName} vs ${pkg.companyNameB} Split-Screen, Kreditkarten-Battle, max. 2 Wörter)`
                          : `Optional: Bild-Idee (z. B. dramatisches Editorial-Visual für ${pkg.companyName}, starker Kontrast)`
                      }
                      className="min-w-[240px] flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-text)]"
                    />
                    <button
                      type="button"
                      disabled={aiThumbBusy}
                      onClick={() => void generateAiThumbnail()}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {aiThumbBusy ? 'Generiere (kann ~30s dauern)…' : aiThumb ? 'Neu generieren (~22 Credits)' : '1 Profi-Thumbnail generieren (~22 Credits)'}
                    </button>
                  </div>

                  {aiThumb ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start gap-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={aiThumb.imageUrl}
                          alt="vidIQ KI-Thumbnail Vorschau"
                          className="aspect-video w-full max-w-md rounded-xl border border-indigo-500/40 object-cover"
                        />
                        <div className="min-w-[200px] flex-1 space-y-2 text-[11px]">
                          {aiThumb.score !== null ? (
                            <div className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono font-bold text-emerald-300">
                              vidIQ Score: {aiThumb.score}/100
                            </div>
                          ) : null}
                          {aiThumb.feedback ? (
                            <p className="text-[var(--app-text-muted)]">{aiThumb.feedback}</p>
                          ) : null}
                          <a
                            href={aiThumb.imageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block font-medium text-indigo-300 underline hover:text-indigo-200"
                          >
                            Bild öffnen / speichern →
                          </a>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-[var(--app-border)] pt-2.5">
                        <input
                          value={refineText}
                          onChange={(e) => setRefineText(e.target.value)}
                          placeholder="Nachbessern (z. B. Hintergrund dunkler, Text größer, weniger Unruhe)"
                          className="min-w-[220px] flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-text)]"
                        />
                        <button
                          type="button"
                          disabled={aiThumbBusy || !refineText.trim()}
                          onClick={() => void refineAiThumbnail()}
                          className="rounded-lg border border-indigo-500/40 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/15 disabled:opacity-50"
                        >
                          Nachbessern (~22 Credits)
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {thumbMode === 'upload' ? (
                <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => onFileSelected(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-[var(--app-text-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-amber-600 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-amber-500"
                  />
                  {uploadDataUrl ? (
                    <div className="flex flex-wrap items-center gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={uploadDataUrl}
                        alt="Eigenes Thumbnail Vorschau"
                        className="aspect-video w-64 rounded-lg border border-amber-500/40 object-cover"
                      />
                      <p className="text-[11px] text-amber-200">Bereit zum Upload: {uploadFileName}</p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {pkg.optimizedTags?.length ? (
              <div className="space-y-2 border-t border-[var(--app-border)] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[var(--app-text)]">
                    <input
                      type="checkbox"
                      checked={applySeoTags}
                      onChange={(e) => setApplySeoTags(e.target.checked)}
                    />
                    <span>
                      3. Optimierte vidIQ SEO-Tags ({pkg.optimizedTags.join(',').length}/500 Zeichen · {pkg.optimizedTags.length} Tags)
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(pkg.optimizedTags.join(', '))
                      toast.success('SEO-Tags kopiert.')
                    }}
                    className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-[11px] hover:bg-[var(--app-surface-muted)]"
                  >
                    Tags kopieren
                  </button>
                </div>
                <p className="text-[11px] text-[var(--app-text-muted)]">
                  Kern-Anker → gerankte vidIQ-Keywords (hohes Volumen &amp; niedriger Wettbewerb) → YouTube-Autocomplete. Funktioniert auch bei laufendem Titel-Test!
                </p>
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                  {pkg.optimizedTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] text-indigo-100"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5 border-t border-[var(--app-border)] pt-3">
              <p className="font-semibold text-[var(--app-text)]">{pkg.optimizedTags?.length ? '4.' : '3.'} Smart Pinned Comment</p>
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
