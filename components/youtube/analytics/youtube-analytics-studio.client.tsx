'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { YoutubeKanalStatus } from '@/components/youtube/youtube-hub.client'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import {
  VIDEO_TYPE_LABELS,
  formatTimestampSekunden,
} from '@/lib/youtube/analytics/analytics-config'
import type {
  VideoWithLatestSnapshot,
  YoutubeAnalyticsDashboardData,
  YoutubeAnalyticsReport,
  YoutubeAnalyticsSnapshot,
  YoutubeVideoType,
  YoutubeVideoTypeFilter,
} from '@/lib/youtube/analytics/analytics-types'

const TYPE_BADGE: Record<YoutubeVideoType, string> = {
  deep_dive: 'border-red-500/40 bg-red-500/10 text-red-200',
  duel: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
  earnings: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  short: 'border-violet-500/40 bg-violet-500/10 text-violet-200',
  other: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-200',
  unknown: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400',
}

const ZIEL_BADGE: Record<string, { label: string; klasse: string }> = {
  skript_prompt: { label: 'Skript-Prompt', klasse: 'border-sky-500/40 bg-sky-500/10 text-sky-200' },
  remotion_visual: { label: 'Remotion-Visual', klasse: 'border-violet-500/40 bg-violet-500/10 text-violet-200' },
  packaging_traffic: { label: 'Packaging / Traffic', klasse: 'border-amber-500/40 bg-amber-500/10 text-amber-200' },
}

const PRIO_BADGE: Record<string, string> = {
  hoch: 'border-red-500/50 bg-red-500/15 text-red-200',
  mittel: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  niedrig: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300',
}

function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('de-DE', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${fmtNum(n, digits)} %`
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function VideoInspector({
  item,
  onSaved,
}: {
  item: VideoWithLatestSnapshot
  onSaved: () => Promise<void>
}) {
  const { video, latestSnapshot } = item
  const [videoType, setVideoType] = useState<YoutubeVideoType>(video.videoType)
  const [templateVersion, setTemplateVersion] = useState(video.templateVersion ?? '')
  const [promptVersion, setPromptVersion] = useState(video.promptVersion ?? '')
  const [hasMidrollCta, setHasMidrollCta] = useState<'unset' | 'yes' | 'no'>(
    video.hasMidrollCta === true ? 'yes' : video.hasMidrollCta === false ? 'no' : 'unset',
  )
  const [impressions, setImpressions] = useState(
    latestSnapshot?.impressions != null ? String(latestSnapshot.impressions) : '',
  )
  const [impressionsCtr, setImpressionsCtr] = useState(
    latestSnapshot?.impressionsCtr != null ? String(latestSnapshot.impressionsCtr) : '',
  )
  const [customNotes, setCustomNotes] = useState(video.customNotes ?? '')
  const [speichert, setSpeichert] = useState(false)
  const [history, setHistory] = useState<YoutubeAnalyticsSnapshot[]>([])
  const [historyLaedt, setHistoryLaedt] = useState(true)

  useEffect(() => {
    let aktiv = true
    lfApi<{ ok: true; snapshots: YoutubeAnalyticsSnapshot[] }>(
      `/api/youtube/analytics/videos/${encodeURIComponent(video.videoId)}`,
    )
      .then((res) => {
        if (aktiv) setHistory(res.snapshots ?? [])
      })
      .catch(() => {
        if (aktiv) setHistory([])
      })
      .finally(() => {
        if (aktiv) setHistoryLaedt(false)
      })
    return () => {
      aktiv = false
    }
  }, [video.videoId])

  const retentionData = useMemo(() => {
    const curve = latestSnapshot?.retentionCurve ?? []
    return curve.map((p) => ({
      time: formatTimestampSekunden(p.elapsedSeconds || p.elapsedRatio * video.durationSeconds),
      pct: Math.round(p.elapsedRatio * 100),
      watchPct: Math.round(p.audienceWatchRatio * 1000) / 10,
      relativePct:
        p.relativeRetentionPerformance != null
          ? Math.round(p.relativeRetentionPerformance * 1000) / 10
          : null,
    }))
  }, [latestSnapshot?.retentionCurve, video.durationSeconds])

  async function speichern() {
    setSpeichert(true)
    try {
      const impNum = impressions.trim() === '' ? null : Number(impressions.replace(/\./g, '').replace(',', '.'))
      const ctrNum = impressionsCtr.trim() === '' ? null : Number(impressionsCtr.replace('%', '').replace(',', '.'))
      await lfApi(`/api/youtube/analytics/videos/${encodeURIComponent(video.videoId)}`, {
        method: 'PATCH',
        json: {
          videoType,
          templateVersion: templateVersion.trim() || null,
          promptVersion: promptVersion.trim() || null,
          hasMidrollCta: hasMidrollCta === 'yes' ? true : hasMidrollCta === 'no' ? false : null,
          customNotes: customNotes.trim() || null,
          impressions: impNum != null && Number.isFinite(impNum) ? Math.round(impNum) : null,
          impressionsCtr: ctrNum != null && Number.isFinite(ctrNum) ? ctrNum : null,
        },
      })
      toast.success('Template- & CTR-Metadaten gespeichert.')
      await onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <div className="mt-3 space-y-4 border-t border-[var(--app-border)] pt-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[var(--app-text)]">
              Zuschauerbindungs-Kurve (Retention)
            </h4>
            <span className="text-xs text-[var(--app-text-muted)]">
              Länge {formatTimestampSekunden(video.durationSeconds)} · Ø {fmtPct(latestSnapshot?.averageViewPercentage)} (
              {formatTimestampSekunden(latestSnapshot?.averageViewDuration ?? 0)})
            </span>
          </div>
          {retentionData.length >= 2 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={retentionData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="time" tick={{ fill: '#a1a1aa', fontSize: 11 }} minTickGap={24} />
                  <YAxis
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 'auto']}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                    formatter={(value: unknown, name: unknown) => {
                      const num = typeof value === 'number' ? value : Number(value ?? 0)
                      const label = name === 'watchPct' ? 'Zuschauerbindung' : 'Rel. Performance'
                      return [`${num.toFixed(1)} %`, label]
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="watchPct"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="relativePct"
                    stroke="#38bdf8"
                    strokeWidth={1.5}
                    dot={false}
                    strokeDasharray="4 3"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-[var(--app-text-muted)]">
              Noch keine Retention-Kurve von der YouTube Analytics API verfügbar (bei frischen Videos oft erst nach 48–72 Std.).
            </p>
          )}

          {(latestSnapshot?.detectedDrops?.length ?? 0) > 0 || (latestSnapshot?.detectedSpikes?.length ?? 0) > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {(latestSnapshot?.detectedDrops ?? []).map((d, idx) => (
                <span
                  key={`drop-${idx}`}
                  className="rounded-lg border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-200"
                >
                  Drop {formatTimestampSekunden(d.startSec)}–{formatTimestampSekunden(d.endSec)}: -{d.dropPctPoints.toFixed(1)} Pp.
                </span>
              ))}
              {(latestSnapshot?.detectedSpikes ?? []).map((sp, idx) => (
                <span
                  key={`spike-${idx}`}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-200"
                >
                  Rewatch {formatTimestampSekunden(sp.timestampSec)}: +{sp.deltaPctPoints.toFixed(1)} Pp.
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Traffic-Quellen
            </h4>
            {(latestSnapshot?.trafficSources ?? []).length > 0 ? (
              <div className="space-y-1.5 text-xs">
                {latestSnapshot!.trafficSources.slice(0, 6).map((t) => (
                  <div key={t.sourceType} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[var(--app-text)]">{t.label}</span>
                    <span className="shrink-0 font-mono text-[var(--app-text-muted)]">
                      {fmtNum(t.views)} ({t.sharePct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--app-text-muted)]">Keine Traffic-Daten.</p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Gerätetypen (Retention-Check)
            </h4>
            {(latestSnapshot?.deviceTypes ?? []).length > 0 ? (
              <div className="space-y-1.5 text-xs">
                {latestSnapshot!.deviceTypes.slice(0, 5).map((d) => (
                  <div key={d.deviceType} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--app-text)]">{d.label}</span>
                    <span className="font-mono text-[var(--app-text-muted)]">
                      {d.sharePct.toFixed(0)}% · Ø {d.avgViewPercentage.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--app-text-muted)]">Keine Gerätedaten.</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 lg:col-span-2">
          <h4 className="mb-3 text-sm font-semibold text-[var(--app-text)]">
            Template-Versionierung & Studio-CTR
          </h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Format (`video_type`)</span>
              <select
                value={videoType}
                onChange={(e) => setVideoType(e.target.value as YoutubeVideoType)}
                className={LF_FELD}
              >
                <option value="deep_dive">Deep Dive</option>
                <option value="duel">Duel</option>
                <option value="earnings">Earnings</option>
                <option value="short">Short</option>
                <option value="other">Sonstige</option>
                <option value="unknown">Unbekannt</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Template-Version</span>
              <input
                type="text"
                placeholder="z. B. v2.4-dark"
                value={templateVersion}
                onChange={(e) => setTemplateVersion(e.target.value)}
                className={LF_FELD}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Prompt-Version</span>
              <input
                type="text"
                placeholder="z. B. p3.1"
                value={promptVersion}
                onChange={(e) => setPromptVersion(e.target.value)}
                className={LF_FELD}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Midroll-CTA (`has_midroll_cta`)</span>
              <select
                value={hasMidrollCta}
                onChange={(e) => setHasMidrollCta(e.target.value as 'unset' | 'yes' | 'no')}
                className={LF_FELD}
              >
                <option value="unset">Nicht angegeben</option>
                <option value="yes">Ja (eingeblendet)</option>
                <option value="no">Nein</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Impressionen (Studio)</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="z. B. 4500"
                value={impressions}
                onChange={(e) => setImpressions(e.target.value)}
                className={LF_FELD}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">CTR % (Studio)</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="z. B. 4.8"
                value={impressionsCtr}
                onChange={(e) => setImpressionsCtr(e.target.value)}
                className={LF_FELD}
              />
            </label>
          </div>
          <label className="mt-3 block space-y-1 text-xs">
            <span className="text-[var(--app-text-muted)]">Notiz (Experiment / Änderung)</span>
            <input
              type="text"
              placeholder="z. B. Neuer Hook ohne Begrüßung getestet, Thumbnail-Variante B"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              className={LF_FELD}
            />
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={speichert} onClick={() => void speichern()} className={LF_KNOPF_PRIMAER}>
              {speichert ? 'Speichert…' : 'Speichern'}
            </button>
            <a
              href={`https://studio.youtube.com/video/${video.videoId}/analytics/tab-overview/period-default`}
              target="_blank"
              rel="noreferrer"
              className={LF_KNOPF}
            >
              In YouTube Studio öffnen
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
            Snapshot-Historie ({history.length})
          </h4>
          {historyLaedt ? (
            <p className="text-xs text-[var(--app-text-muted)]">Lädt…</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-[var(--app-text-muted)]">Noch keine Snapshots.</p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {history.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)]/70 px-2 py-1"
                >
                  <div>
                    <span className="font-semibold text-[var(--app-text)]">{s.snapshotWindow}</span>{' '}
                    <span className="text-[var(--app-text-muted)]">{fmtDate(s.capturedAt)}</span>
                  </div>
                  <div className="font-mono text-[var(--app-text-muted)]">
                    {fmtNum(s.views)} · {s.averageViewPercentage.toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function YoutubeAnalyticsStudio({ ytStatus }: { ytStatus: YoutubeKanalStatus }) {
  const [data, setData] = useState<YoutubeAnalyticsDashboardData | null>(null)
  const [laedt, setLaedt] = useState(true)
  const [synct, setSynct] = useState(false)
  const [analysiert, setAnalysiert] = useState(false)
  const [scopeFehler, setScopeFehler] = useState<string | null>(null)
  const [syncHinweis, setSyncHinweis] = useState<string[]>([])

  const [minAgeHours, setMinAgeHours] = useState(72)
  const [minViews, setMinViews] = useState(150)
  const [analyzeType, setAnalyzeType] = useState<YoutubeVideoTypeFilter>('all')

  const [videoFilterType, setVideoFilterType] = useState<YoutubeVideoTypeFilter>('all')
  const [videoFilterStatus, setVideoFilterStatus] = useState<'all' | 'qualified' | 'insufficient_data'>('all')
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(null)

  const [showCtrImport, setShowCtrImport] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [importiert, setImportiert] = useState(false)
  const [showSetup, setShowSetup] = useState(false)

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [reportView, setReportView] = useState<'structured' | 'markdown'>('structured')

  const ladeDashboard = useCallback(async (age = minAgeHours, views = minViews) => {
    setLaedt(true)
    try {
      const res = await lfApi<YoutubeAnalyticsDashboardData>(
        `/api/youtube/analytics?minAgeHours=${encodeURIComponent(age)}&minViews=${encodeURIComponent(views)}`,
      )
      setData(res)
      if (res.reports.length > 0) {
        setSelectedReportId((prev) => prev ?? res.reports[0]!.id)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Analytics-Daten konnten nicht geladen werden.')
    } finally {
      setLaedt(false)
    }
  }, [minAgeHours, minViews])

  useEffect(() => {
    let aktiv = true
    lfApi<YoutubeAnalyticsDashboardData>('/api/youtube/analytics?minAgeHours=72&minViews=150')
      .then((res) => {
        if (!aktiv) return
        setData(res)
        if (res.reports.length > 0) {
          setSelectedReportId((prev) => prev ?? res.reports[0]!.id)
        }
      })
      .catch((e) => {
        if (!aktiv) return
        toast.error(e instanceof Error ? e.message : 'Analytics-Daten konnten nicht geladen werden.')
      })
      .finally(() => {
        if (aktiv) setLaedt(false)
      })
    return () => {
      aktiv = false
    }
  }, [])

  async function syncStarten() {
    setSynct(true)
    setScopeFehler(null)
    setSyncHinweis([])
    try {
      const res = await fetch('/api/youtube/analytics/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxVideos: 40, minAgeHours, minViews }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        code?: string
        error?: string
        syncedVideos?: number
        qualifiedCount?: number
        insufficientCount?: number
        warnings?: string[]
      }
      if (!res.ok || body.ok === false) {
        if (body.code === 'SCOPE_ERROR') {
          setScopeFehler(body.error ?? 'Fehlende YouTube-Analytics-Berechtigung.')
        }
        toast.error(body.error ?? 'Synchronisation fehlgeschlagen.')
        return
      }
      toast.success(
        `Sync fertig: ${body.syncedVideos ?? 0} Videos (${body.qualifiedCount ?? 0} qualifiziert, ${body.insufficientCount ?? 0} zu wenig Daten).`,
      )
      if (Array.isArray(body.warnings) && body.warnings.length > 0) {
        setSyncHinweis(body.warnings)
      }
      await ladeDashboard(minAgeHours, minViews)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Synchronisation fehlgeschlagen.')
    } finally {
      setSynct(false)
    }
  }

  async function analyseStarten() {
    setAnalysiert(true)
    try {
      const res = await lfApi<{ ok: true; report: YoutubeAnalyticsReport }>('/api/youtube/analytics/analyze', {
        method: 'POST',
        json: { minAgeHours, minViews, videoType: analyzeType },
      })
      toast.success('KI-Analytics-Report erstellt.')
      setSelectedReportId(res.report.id)
      await ladeDashboard(minAgeHours, minViews)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'KI-Analyse fehlgeschlagen.')
    } finally {
      setAnalysiert(false)
    }
  }

  async function csvImportieren() {
    if (!csvText.trim()) {
      toast.error('Bitte CSV-Daten einfügen oder Datei wählen.')
      return
    }
    setImportiert(true)
    try {
      const res = await lfApi<{ ok: true; parsed: number; updated: number; unmatched: string[] }>(
        '/api/youtube/analytics/import-ctr',
        { method: 'POST', json: { csvText } },
      )
      toast.success(`${res.updated} von ${res.parsed} Videos mit Studio-CTR aktualisiert.`)
      setCsvText('')
      setShowCtrImport(false)
      await ladeDashboard(minAgeHours, minViews)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'CSV-Import fehlgeschlagen.')
    } finally {
      setImportiert(false)
    }
  }

  function csvDateiWahlen(file: File | null) {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result)
    }
    reader.readAsText(file, 'utf-8')
  }

  function markdownDownload(report: YoutubeAnalyticsReport) {
    const blob = new Blob([report.markdownContent], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `weekly-analytics-${report.reportDate}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const gefilterteVideos = useMemo(() => {
    const list = data?.videos ?? []
    return list.filter((it) => {
      if (videoFilterType !== 'all' && it.video.videoType !== videoFilterType) return false
      const st = it.latestSnapshot?.analysisStatus ?? 'insufficient_data'
      if (videoFilterStatus !== 'all' && st !== videoFilterStatus) return false
      return true
    })
  }, [data?.videos, videoFilterType, videoFilterStatus])

  const aktiverReport = useMemo(() => {
    const reports = data?.reports ?? []
    if (reports.length === 0) return null
    return reports.find((r) => r.id === selectedReportId) ?? reports[0]!
  }, [data?.reports, selectedReportId])

  const ch = data?.channelSnapshot ?? null

  return (
    <div className="space-y-4">
      {data?.schemaFehlt ? (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <p className="font-semibold">Datenbank-Tabellen für YouTube Analytics fehlen noch</p>
          <p className="mt-1 text-amber-200/90">
            Bitte führe einmalig <code className="rounded bg-black/30 px-1.5 py-0.5">npm run db:youtube-analytics</code> aus
            (oder führe <code>supabase/migrations/20261225120000_youtube_analytics.sql</code> im Supabase SQL-Editor aus) und lade danach neu.
          </p>
        </section>
      ) : null}

      {scopeFehler ? (
        <section className="rounded-2xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-100">
          <p className="font-semibold">YouTube Analytics Berechtigung fehlt</p>
          <p className="mt-1 text-red-200/90">{scopeFehler}</p>
        </section>
      ) : null}

      {!ytStatus.connected && !data?.schemaFehlt ? (
        <section className="rounded-2xl border border-sky-500/35 bg-sky-500/10 p-4 text-sm text-sky-100">
          <p>
            Verbinde oben deinen YouTube-Kanal, um Daten über die <strong>YouTube Data API v3</strong> und{' '}
            <strong>YouTube Analytics API v2</strong> abzurufen (Scopes: <code>youtube.readonly</code> &amp;{' '}
            <code>yt-analytics.readonly</code>).
          </p>
        </section>
      ) : null}

      {/* Steuerleiste & Statistische Leitplanken */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            Analytics-Pipeline &amp; Leitplanken
          </h2>
          {ch ? (
            <span className="text-xs text-[var(--app-text-muted)]">
              Letzter Kanal-Snapshot: {fmtDate(ch.capturedAt)}
            </span>
          ) : null}
        </div>
        <div className="space-y-3 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={synct || Boolean(data?.schemaFehlt)}
              onClick={() => void syncStarten()}
              className={LF_KNOPF_PRIMAER}
            >
              {synct ? 'Synchronisiert…' : 'Daten synchronisieren'}
            </button>
            <button
              type="button"
              disabled={analysiert || Boolean(data?.schemaFehlt)}
              onClick={() => void analyseStarten()}
              className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {analysiert ? 'KI analysiert…' : 'KI-Analyse starten'}
            </button>
            <button type="button" onClick={() => setShowCtrImport((s) => !s)} className={LF_KNOPF}>
              Studio-CTR CSV importieren
            </button>
            <button type="button" onClick={() => setShowSetup((s) => !s)} className={LF_KNOPF}>
              Setup-Guide
            </button>
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-4">
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Min. Alter (Std.)</span>
              <input
                type="number"
                min={0}
                value={minAgeHours}
                onChange={(e) => setMinAgeHours(Math.max(0, Number(e.target.value) || 0))}
                className={LF_FELD}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Min. Aufrufe (Leitplanke)</span>
              <input
                type="number"
                min={0}
                value={minViews}
                onChange={(e) => setMinViews(Math.max(0, Number(e.target.value) || 0))}
                className={LF_FELD}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Analyse-Format</span>
              <select
                value={analyzeType}
                onChange={(e) => setAnalyzeType(e.target.value as YoutubeVideoTypeFilter)}
                className={LF_FELD}
              >
                <option value="all">Alle Formate (getrennt)</option>
                <option value="deep_dive">Nur Deep Dive</option>
                <option value="duel">Nur Duel</option>
                <option value="earnings">Nur Earnings</option>
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={laedt}
                onClick={() => void ladeDashboard(minAgeHours, minViews)}
                className={`${LF_KNOPF} w-full py-2`}
              >
                Filter anwenden
              </button>
            </div>
          </div>

          {syncHinweis.length > 0 ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <p className="font-semibold">Hinweise beim Sync:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {syncHinweis.slice(0, 6).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {showSetup ? (
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-xs text-[var(--app-text-muted)]">
              <p className="font-semibold text-[var(--app-text)]">Kurzanleitung OAuth 2.0 &amp; APIs</p>
              <ol className="mt-2 list-decimal space-y-1 pl-4">
                <li>
                  In der Google Cloud Console <strong>YouTube Data API v3</strong> und <strong>YouTube Analytics API</strong> aktivieren.
                </li>
                <li>
                  OAuth-Zustimmungsbildschirm: Scopes <code>youtube.readonly</code>, <code>yt-analytics.readonly</code> (und{' '}
                  <code>youtube.upload</code>) hinzufügen.
                </li>
                <li>
                  Im YouTube-Studio oben einmal <strong>Trennen</strong> &amp; neu <strong>YouTube verbinden</strong>, damit das neue Refresh-Token die Analytics-Scopes enthält.
                </li>
                <li>
                  Alternativ per CLI: <code>npm run youtube:analytics:auth</code> für ein separates <code>YOUTUBE_REFRESH_TOKEN</code> in <code>.env.local</code>.
                </li>
                <li>
                  Ausführliche Doku: <code>docs/YOUTUBE-ANALYTICS-SETUP.md</code> · Migration: <code>npm run db:youtube-analytics</code>.
                </li>
              </ol>
            </div>
          ) : null}

          {showCtrImport ? (
            <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
              <p className="text-xs text-[var(--app-text-muted)]">
                Die YouTube Analytics API liefert für normale Kanäle keine Impressionen/CTR. Exportiere in YouTube Studio unter{' '}
                <em>Analytics → Tabelle</em> die CSV-Datei und lade sie hier hoch:
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => csvDateiWahlen(e.target.files?.[0] ?? null)}
                className="text-xs text-[var(--app-text-muted)]"
              />
              <textarea
                rows={4}
                placeholder="Content,Video title,Impressions,Impressions click-through rate (%)"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className={LF_FELD}
              />
              <div className="flex gap-2">
                <button type="button" disabled={importiert} onClick={() => void csvImportieren()} className={LF_KNOPF_PRIMAER}>
                  {importiert ? 'Importiert…' : 'CSV importieren'}
                </button>
                <button type="button" onClick={() => setShowCtrImport(false)} className={LF_KNOPF}>
                  Abbrechen
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Kanal-KPI-Strip (28 Tage) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Aufrufe (28 T.)</p>
          <p className="mt-1 text-xl font-semibold text-[var(--app-text)]">{fmtNum(ch?.views)}</p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Watchtime (Std.)</p>
          <p className="mt-1 text-xl font-semibold text-[var(--app-text)]">
            {ch ? fmtNum(ch.estimatedMinutesWatched / 60, 1) : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Ø Retention</p>
          <p className="mt-1 text-xl font-semibold text-emerald-300">{fmtPct(ch?.averageViewPercentage)}</p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Netto-Abos (28 T.)</p>
          <p className="mt-1 text-xl font-semibold text-[var(--app-text)]">
            {ch ? `${ch.subscribersGained - ch.subscribersLost >= 0 ? '+' : ''}${ch.subscribersGained - ch.subscribersLost}` : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Qualifizierte Videos</p>
          <p className="mt-1 text-xl font-semibold text-emerald-300">
            {data?.stats.qualifiedVideos ?? 0}
            <span className="text-xs font-normal text-[var(--app-text-muted)]"> / {data?.stats.totalVideos ?? 0}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
          <p className="text-[11px] text-[var(--app-text-muted)]">Zu wenig Daten</p>
          <p className="mt-1 text-xl font-semibold text-amber-300">{data?.stats.insufficientVideos ?? 0}</p>
        </div>
      </div>

      {/* Kanal-Reichweiten-Kontext: Traffic & Geräte */}
      {ch && (ch.trafficSources.length > 0 || ch.deviceTypes.length > 0) ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">
                Traffic-Quellen (28 Tage · Browse vs. Search)
              </h3>
            </div>
            <div className="h-56 px-3 py-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ch.trafficSources.slice(0, 6)}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#a1a1aa', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                  <YAxis type="category" dataKey="label" width={140} tick={{ fill: '#e4e4e7', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                    formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)} %`, 'Anteil']}
                  />
                  <Bar dataKey="sharePct" fill="#ef4444" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">
                Gerätetypen (28 Tage · Mobile vs. TV vs. Desktop)
              </h3>
            </div>
            <div className="h-56 px-3 py-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ch.deviceTypes.slice(0, 5)}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#a1a1aa', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                  <YAxis type="category" dataKey="label" width={110} tick={{ fill: '#e4e4e7', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                    formatter={(value: unknown, name: unknown) => [
                      `${Number(value ?? 0).toFixed(1)} %`,
                      name === 'sharePct' ? 'Aufruf-Anteil' : 'Ø Retention',
                    ]}
                  />
                  <Bar dataKey="sharePct" fill="#38bdf8" radius={[0, 6, 6, 0]} />
                  <Bar dataKey="avgViewPercentage" fill="#10b981" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      ) : null}

      {/* KI-Analyse-Reports */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            KI-Analyse-Reports (Human-in-the-Loop)
          </h2>
          {(data?.reports.length ?? 0) > 0 && aktiverReport ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={aktiverReport.id}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs text-[var(--app-text)]"
              >
                {data!.reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reportDate} · {r.videoTypeFilter} ({r.qualifiedVideoCount} qual.)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setReportView((v) => (v === 'structured' ? 'markdown' : 'structured'))}
                className={LF_KNOPF}
              >
                {reportView === 'structured' ? 'Markdown' : 'Karten'}
              </button>
              <button type="button" onClick={() => markdownDownload(aktiverReport)} className={LF_KNOPF}>
                .md laden
              </button>
            </div>
          ) : null}
        </div>
        <div className="px-4 py-3.5 sm:px-5">
          {!aktiverReport ? (
            <p className="text-sm text-[var(--app-text-muted)]">
              Noch kein Analyse-Report vorhanden. Synchronisiere zuerst deine Kanaldaten und klicke auf{' '}
              <strong>„KI-Analyse starten“</strong>.
            </p>
          ) : reportView === 'markdown' ? (
            <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--app-border)] bg-black/30 p-3.5 font-mono text-xs text-zinc-200">
              {aktiverReport.markdownContent}
            </pre>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-sm">
                <p className="font-semibold text-[var(--app-text)]">1. Datenbasis &amp; Leitplanken</p>
                <p className="mt-1 text-xs text-[var(--app-text-muted)]">{aktiverReport.summaryJson.datenbasis}</p>
                <p className="mt-1.5 text-[11px] text-[var(--app-text-muted)]">
                  Qualifiziert: <strong className="text-emerald-300">{aktiverReport.qualifiedVideoCount}</strong> · Ausgeschlossen:{' '}
                  <strong className="text-amber-300">{aktiverReport.excludedVideoCount}</strong> · Modell:{' '}
                  <code>{aktiverReport.modelUsed ?? 'n/a'}</code>
                  {aktiverReport.reportFilePath ? (
                    <>
                      {' '}
                      · Datei: <code>{aktiverReport.reportFilePath}</code>
                    </>
                  ) : null}
                </p>
              </div>

              <div>
                <h4 className="mb-2 text-sm font-semibold text-[var(--app-text)]">
                  2. Stärkste kanalübergreifende Muster
                </h4>
                {aktiverReport.summaryJson.topMuster.length === 0 ? (
                  <p className="text-xs text-[var(--app-text-muted)]">
                    Keine Muster ausgegeben (zu wenig qualifizierte Daten).
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-3">
                    {aktiverReport.summaryJson.topMuster.map((m, i) => (
                      <div key={i} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-red-300">{m.format}</span>
                          <span className="font-mono text-[var(--app-text-muted)]">{m.zeitfenster}</span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[var(--app-text)]">{m.titel}</p>
                        <p className="mt-1 font-mono text-xs text-amber-200">{m.kennzahl}</p>
                        <p className="mt-1.5 text-xs text-[var(--app-text-muted)]">{m.ursacheHypothese}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {aktiverReport.summaryJson.geraeteUndTrafficKontext ? (
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text-muted)]">
                  <span className="font-semibold text-[var(--app-text)]">Geräte- &amp; Traffic-Kontext: </span>
                  {aktiverReport.summaryJson.geraeteUndTrafficKontext}
                </div>
              ) : null}

              <div>
                <h4 className="mb-2 text-sm font-semibold text-[var(--app-text)]">
                  3. Konkrete Änderungsvorschläge (keine automatischen Änderungen)
                </h4>
                <div className="space-y-2.5">
                  {aktiverReport.summaryJson.aenderungsvorschlaege.map((v, i) => {
                    const z = ZIEL_BADGE[v.ziel] ?? { label: v.ziel, klasse: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-200' }
                    return (
                      <div key={i} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${z.klasse}`}>{z.label}</span>
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${PRIO_BADGE[v.prioritaet] ?? PRIO_BADGE.mittel}`}>
                            Prio: {v.prioritaet}
                          </span>
                          <span className="text-[var(--app-text-muted)]">{v.format}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--app-text)]">{v.titel}</p>
                        <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                          <strong>Problem:</strong> {v.problem}
                        </p>
                        <p className="mt-1 text-xs text-[var(--app-text)]">
                          <strong>Vorschlag:</strong> {v.konkreterVorschlag}
                        </p>
                        <p className="mt-1 text-[11px] text-emerald-300">
                          Erwartung: {v.erwarteterEffekt} · Messung: {v.messMetrik}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Video-Liste mit Template-Versionierung & Retention-Inspektor */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            Videos &amp; Retention-Inspektor ({gefilterteVideos.length})
          </h2>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['all', 'deep_dive', 'duel', 'earnings'] as YoutubeVideoTypeFilter[]).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setVideoFilterType(ft)}
                className={`rounded-lg px-2.5 py-1 ${
                  videoFilterType === ft
                    ? 'bg-red-600 text-white'
                    : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
                }`}
              >
                {ft === 'all' ? 'Alle' : VIDEO_TYPE_LABELS[ft]}
              </button>
            ))}
            <select
              value={videoFilterStatus}
              onChange={(e) => setVideoFilterStatus(e.target.value as 'all' | 'qualified' | 'insufficient_data')}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-xs text-[var(--app-text)]"
            >
              <option value="all">Alle Status</option>
              <option value="qualified">Nur Qualifiziert</option>
              <option value="insufficient_data">Nur Zu wenig Daten</option>
            </select>
          </div>
        </div>
        <div className="divide-y divide-[var(--app-border)] px-4 sm:px-5">
          {laedt ? (
            <p className="py-8 text-center text-sm text-[var(--app-text-muted)]">Lade Videos…</p>
          ) : gefilterteVideos.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--app-text-muted)]">
              Noch keine Videos gespeichert. Klicke oben auf <strong>„Daten synchronisieren“</strong>.
            </p>
          ) : (
            gefilterteVideos.map((item) => {
              const { video, latestSnapshot } = item
              const offen = expandedVideoId === video.videoId
              const qualifiziert = latestSnapshot?.analysisStatus === 'qualified'
              const subConvPct =
                latestSnapshot && latestSnapshot.views > 0
                  ? (latestSnapshot.subscribersGained / latestSnapshot.views) * 100
                  : 0
              return (
                <div key={video.videoId} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {video.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={video.thumbnailUrl}
                        alt=""
                        className="h-12 w-20 shrink-0 rounded-lg border border-[var(--app-border)] object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TYPE_BADGE[video.videoType]}`}>
                          {VIDEO_TYPE_LABELS[video.videoType]}
                        </span>
                        <span
                          title={latestSnapshot?.insufficientReason ?? 'Erfüllt statistische Leitplanken'}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            qualifiziert
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                          }`}
                        >
                          {qualifiziert ? 'Qualifiziert' : 'Zu wenig Daten'}
                        </span>
                        {video.templateVersion ? (
                          <span className="rounded-full border border-zinc-600/60 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200">
                            Tpl: {video.templateVersion}
                          </span>
                        ) : null}
                        {video.hasMidrollCta != null ? (
                          <span className="rounded-full border border-zinc-600/60 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                            Midroll: {video.hasMidrollCta ? 'Ja' : 'Nein'}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[var(--app-text)]">{video.title}</p>
                      <p className="text-[11px] text-[var(--app-text-muted)]">
                        {fmtDate(video.publishedAt)} · {formatTimestampSekunden(video.durationSeconds)} · {item.snapshotCount} Snapshot
                        {item.snapshotCount === 1 ? '' : 's'}
                        {!qualifiziert && latestSnapshot?.insufficientReason ? ` · ${latestSnapshot.insufficientReason}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-4 text-right text-xs">
                      <div>
                        <p className="font-mono font-semibold text-[var(--app-text)]">{fmtNum(latestSnapshot?.views)}</p>
                        <p className="text-[10px] text-[var(--app-text-muted)]">Aufrufe</p>
                      </div>
                      <div>
                        <p className="font-mono font-semibold text-emerald-300">
                          {fmtPct(latestSnapshot?.averageViewPercentage)}
                        </p>
                        <p className="text-[10px] text-[var(--app-text-muted)]">Retention</p>
                      </div>
                      <div>
                        <p className="font-mono font-semibold text-[var(--app-text)]">{fmtPct(subConvPct, 2)}</p>
                        <p className="text-[10px] text-[var(--app-text-muted)]">Abo-Konv.</p>
                      </div>
                      <div>
                        <p className="font-mono font-semibold text-sky-300">
                          {latestSnapshot?.impressionsCtr != null ? fmtPct(latestSnapshot.impressionsCtr, 2) : '—'}
                        </p>
                        <p className="text-[10px] text-[var(--app-text-muted)]">CTR</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedVideoId(offen ? null : video.videoId)}
                        className={LF_KNOPF}
                      >
                        {offen ? 'Schließen' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {offen ? (
                    <VideoInspector item={item} onSaved={() => ladeDashboard(minAgeHours, minViews)} />
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </section>
    </div>
  )
}
