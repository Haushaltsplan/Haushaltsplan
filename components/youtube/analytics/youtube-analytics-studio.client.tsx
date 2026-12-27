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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { YoutubeKanalStatus } from '@/components/youtube/youtube-hub.client'
import {
  YoutubeExperimentsSection,
  kopiereAntigravityPrompt,
} from '@/components/youtube/analytics/youtube-experiments.client'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import {
  ermittleLetztenAnalyticsTag,
  resolveAnalyticsViews,
  resolveSnapshotHook,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  VIDEO_TYPE_LABELS,
  formatTimestampSekunden,
} from '@/lib/youtube/analytics/analytics-config'
import { EXPERIMENT_METRIC_META } from '@/lib/youtube/analytics/analytics-experiments'
import {
  baueAnalyticsDatenJson,
  baueAnalyticsDatenMarkdown,
  baueEinzelvideoExportJson,
  baueEinzelvideoExportMarkdown,
  baueKomplettExportJson,
  baueKomplettExportMarkdown,
  baueVideosCsv,
  baueVorschlaegeJson,
  baueVorschlaegeMarkdown,
  formatExportDateSlug,
} from '@/lib/youtube/analytics/analytics-export'
import {
  baueAntigravityPrompt,
  formatiereTemplateVersionTag,
  mapFormatLabelToScope,
  normalisiereExperimentMetricKey,
} from '@/lib/youtube/analytics/codebase-targets'
import type {
  AnalyticsProposal,
  VelocityType,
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

const VELOCITY_META: Record<VelocityType, { label: string; klasse: string }> = {
  evergreen: { label: 'Evergreen', klasse: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' },
  stable: { label: 'Stabil', klasse: 'border-sky-500/40 bg-sky-500/10 text-sky-200' },
  front_loaded: { label: 'Front-Loaded', klasse: 'border-amber-500/40 bg-amber-500/10 text-amber-200' },
  unknown: { label: '—', klasse: 'border-zinc-600/40 bg-zinc-700/20 text-zinc-400' },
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

function fmtDateShort(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(5)
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
}

function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
  successMessage?: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
  if (successMessage) toast.success(successMessage)
}

async function copyTextToClipboard(content: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(content)
    toast.success(successMessage)
  } catch {
    toast.error('Kopieren fehlgeschlagen — bitte stattdessen als Datei herunterladen.')
  }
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
    return curve.map((p) => {
      const sec = Math.round(p.elapsedSeconds || p.elapsedRatio * video.durationSeconds)
      return {
        time: formatTimestampSekunden(sec),
        sec,
        pct: Math.round(p.elapsedRatio * 100),
        watchPct: Math.round(p.audienceWatchRatio * 1000) / 10,
        relativePct:
          p.relativeRetentionPerformance != null
            ? Math.round(p.relativeRetentionPerformance * 1000) / 10
            : null,
      }
    })
  }, [latestSnapshot?.retentionCurve, video.durationSeconds])

  const chapterMarkers = useMemo(() => {
    const chs = latestSnapshot?.chaptersAnalysis ?? []
    if (!chs.length || !retentionData.length) return []
    return chs
      .filter((c) => c.index > 1)
      .map((c) => {
        // Nächstliegenden Kurvenpunkt für den XAxis-Category-Match finden
        let best = retentionData[0]!
        let bestDiff = Math.abs(best.sec - c.startSec)
        for (const pt of retentionData) {
          const diff = Math.abs(pt.sec - c.startSec)
          if (diff < bestDiff) {
            best = pt
            bestDiff = diff
          }
        }
        return { x: best.time, label: `K${c.index}`, title: c.title }
      })
  }, [latestSnapshot?.chaptersAnalysis, retentionData])

  const hook = resolveSnapshotHook(item)
  const velMeta = hook ? VELOCITY_META[hook.velocityType] : VELOCITY_META.unknown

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
      {/* Hook-Trichter & Engagement Strip */}
      {hook || latestSnapshot ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Hook 15s</p>
            <p className="font-mono text-sm font-semibold text-[var(--app-text)]">{fmtPct(hook?.retention15sPct)}</p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Hook 30s</p>
            <p className="font-mono text-sm font-semibold text-emerald-300">{fmtPct(hook?.retention30sPct)}</p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Hook 60s</p>
            <p className="font-mono text-sm font-semibold text-[var(--app-text)]">{fmtPct(hook?.retention60sPct)}</p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Mitte / Ende</p>
            <p className="font-mono text-xs font-semibold text-[var(--app-text)]">
              {fmtPct(hook?.retentionMidpointPct, 0)} / {fmtPct(hook?.retentionEndPct, 0)}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Engaged-Rate</p>
            <p className="font-mono text-sm font-semibold text-sky-300">{fmtPct(hook?.engagedRatePct)}</p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Rel. Benchmark</p>
            <p className="font-mono text-sm font-semibold text-[var(--app-text)]">
              {fmtPct(hook?.avgRelativeRetentionPct, 0)}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Shares / Playlist</p>
            <p className="font-mono text-sm font-semibold text-[var(--app-text)]">
              {fmtNum(latestSnapshot?.shares)} / {fmtNum(latestSnapshot?.playlistAdds)}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2">
            <p className="text-[10px] text-[var(--app-text-muted)]">Velocity</p>
            <span className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${velMeta.klasse}`}>
              {velMeta.label}
              {hook?.first72hSharePct != null ? ` (${hook.first72hSharePct.toFixed(0)}%)` : ''}
            </span>
          </div>
        </div>
      ) : null}

      {/* Retention-Kurve mit Kapitel-Markern + Traffic/Geräte/Abo-Status */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[var(--app-text)]">
              Zuschauerbindungs-Kurve {chapterMarkers.length > 0 ? '(mit Kapitel-Markern)' : '(Retention)'}
            </h4>
            <span className="text-xs text-[var(--app-text-muted)]">
              Länge {formatTimestampSekunden(video.durationSeconds)} · Ø {fmtPct(latestSnapshot?.averageViewPercentage)} (
              {formatTimestampSekunden(latestSnapshot?.averageViewDuration ?? 0)})
            </span>
          </div>
          {retentionData.length >= 2 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={retentionData} margin={{ top: 14, right: 12, left: -12, bottom: 0 }}>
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
                  {chapterMarkers.map((cm) => (
                    <ReferenceLine
                      key={cm.label}
                      x={cm.x}
                      stroke="rgba(251,191,36,0.45)"
                      strokeDasharray="3 3"
                      label={{ value: cm.label, position: 'top', fill: '#fcd34d', fontSize: 10 }}
                    />
                  ))}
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

          {(latestSnapshot?.subscribedStatus?.length ?? 0) > 0 ? (
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                Abonnenten vs. Neue
              </h4>
              <div className="space-y-1.5 text-xs">
                {latestSnapshot!.subscribedStatus.map((s) => (
                  <div key={s.status} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--app-text)]">{s.label}</span>
                    <span className="font-mono text-[var(--app-text-muted)]">
                      {s.sharePct.toFixed(0)}% · Ø {s.avgViewPercentage.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Kapitel-Retention-Tabelle + Daily Velocity */}
      {(latestSnapshot?.chaptersAnalysis?.length ?? 0) > 0 || (latestSnapshot?.dailyVelocity?.length ?? 0) > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {(latestSnapshot?.chaptersAnalysis?.length ?? 0) > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                Kapitel-Retention-Audit ({latestSnapshot!.chaptersAnalysis.length} Kapitel)
              </h4>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--app-border)] text-[10px] uppercase text-[var(--app-text-muted)]">
                  <tr>
                    <th className="py-1.5 pr-2">Kapitel</th>
                    <th className="py-1.5 pr-2 text-right">Start</th>
                    <th className="py-1.5 pr-2 text-right">Ende</th>
                    <th className="py-1.5 pr-2 text-right">Δ Pp.</th>
                    <th className="py-1.5 text-right">Rel.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]/50">
                  {latestSnapshot!.chaptersAnalysis.map((ch) => (
                    <tr key={ch.index}>
                      <td className="py-1.5 pr-2">
                        <span className="mr-1 font-mono text-[10px] text-amber-300">K{ch.index}</span>
                        <span className="text-[var(--app-text)]">{ch.title}</span>
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--app-text-muted)]">
                          {formatTimestampSekunden(ch.startSec)}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono text-[var(--app-text-muted)]">
                        {ch.startWatchPct.toFixed(1)}%
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono text-[var(--app-text-muted)]">
                        {ch.endWatchPct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-1.5 pr-2 text-right font-mono font-semibold ${
                          ch.retentionDeltaPctPoints <= -10
                            ? 'text-red-300'
                            : ch.retentionDeltaPctPoints >= 0
                              ? 'text-emerald-300'
                              : 'text-amber-200'
                        }`}
                      >
                        {ch.retentionDeltaPctPoints > 0 ? '+' : ''}
                        {ch.retentionDeltaPctPoints.toFixed(1)}
                      </td>
                      <td
                        className={`py-1.5 text-right font-mono ${
                          (ch.avgRelativePct ?? 50) >= 60
                            ? 'text-emerald-300'
                            : (ch.avgRelativePct ?? 50) < 45
                              ? 'text-red-300'
                              : 'text-[var(--app-text-muted)]'
                        }`}
                      >
                        {ch.avgRelativePct != null ? `${ch.avgRelativePct.toFixed(0)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {(latestSnapshot?.dailyVelocity?.length ?? 0) > 0 ? (
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                Daily Velocity (Aufrufe pro Tag)
              </h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={latestSnapshot!.dailyVelocity.map((d) => ({
                      ...d,
                      dayLabel: fmtDateShort(d.date),
                    }))}
                    margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="dayLabel" tick={{ fill: '#a1a1aa', fontSize: 10 }} minTickGap={16} />
                    <YAxis tick={{ fill: '#a1a1aa', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="views" name="Aufrufe" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="engagedViews" name="Engaged" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Video-spezifische Länder, Wiedergabeorte & Suchbegriffe */}
      {(latestSnapshot?.countries?.length ?? 0) > 0 ||
      (latestSnapshot?.playbackLocations?.length ?? 0) > 0 ||
      (latestSnapshot?.searchTerms?.length ?? 0) > 0 ||
      (latestSnapshot?.suggestedSources?.length ?? 0) > 0 ||
      item.packaging ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Top Länder
            </h4>
            {(latestSnapshot?.countries ?? []).slice(0, 6).map((c) => (
              <div key={c.countryCode} className="flex items-center justify-between gap-2 py-0.5">
                <span className="text-[var(--app-text)]">{c.label}</span>
                <span className="font-mono text-[var(--app-text-muted)]">
                  {c.sharePct.toFixed(0)}% · Ø {c.avgViewPercentage.toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Wiedergabeorte (Watch vs. Autoplay)
            </h4>
            {(latestSnapshot?.playbackLocations ?? []).slice(0, 6).map((p) => (
              <div key={p.locationType} className="flex items-center justify-between gap-2 py-0.5">
                <span className="truncate text-[var(--app-text)]">{p.label}</span>
                <span className="font-mono text-[var(--app-text-muted)]">{p.sharePct.toFixed(1)}%</span>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Top Suchbegriffe
            </h4>
            {(latestSnapshot?.searchTerms ?? []).length > 0 ? (
              latestSnapshot!.searchTerms.slice(0, 6).map((t) => (
                <div key={t.term} className="flex items-center justify-between gap-2 py-0.5">
                  <span className="truncate text-[var(--app-text)]">{t.term}</span>
                  <span className="shrink-0 font-mono text-[var(--app-text-muted)]">{t.views}</span>
                </div>
              ))
            ) : (
              <p className="text-[var(--app-text-muted)]">Keine Suchbegriffe über Schwelle.</p>
            )}
          </div>
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Suggested &amp; Packaging
            </h4>
            {(latestSnapshot?.suggestedSources ?? []).slice(0, 5).map((sg) => (
              <div key={sg.sourceVideoId} className="flex items-center justify-between gap-2 py-0.5">
                <span className="truncate text-[var(--app-text)]">{sg.title ?? sg.sourceVideoId}</span>
                <span className="shrink-0 font-mono text-[var(--app-text-muted)]">{sg.views}</span>
              </div>
            ))}
            {item.packaging ? (
              <div className="mt-2 space-y-0.5 border-t border-[var(--app-border)]/70 pt-2 text-[11px] text-[var(--app-text-muted)]">
                <p className="text-[var(--app-text)]">{item.packaging.publicationClassification}</p>
                <p>{item.packaging.publishedAtUtc} / {item.packaging.publishedAtEst}</p>
                <p className="line-clamp-2">{item.packaging.abTestInfo}</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Template-Versionierung & Snapshot-Historie */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 lg:col-span-2">
          <h4 className="mb-3 text-sm font-semibold text-[var(--app-text)]">
            Template-Versionierung &amp; Studio-CTR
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
            <button
              type="button"
              onClick={() =>
                void copyTextToClipboard(
                  baueEinzelvideoExportMarkdown(item, history),
                  'Video-Daten (Markdown) kopiert.',
                )
              }
              className={LF_KNOPF}
            >
              Video kopieren (MD)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  baueEinzelvideoExportJson(item, history),
                  `youtube-video-${video.videoId}-${formatExportDateSlug()}.json`,
                  'application/json;charset=utf-8',
                  'Video-JSON heruntergeladen.',
                )
              }
              className={LF_KNOPF}
            >
              Video .json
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
  const [showExport, setShowExport] = useState(false)
  const [includeBriefingHeader, setIncludeBriefingHeader] = useState(true)

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [reportView, setReportView] = useState<'structured' | 'markdown'>('structured')
  const [expandedPromptIdx, setExpandedPromptIdx] = useState<number | null>(null)
  const [trackingProposalIdx, setTrackingProposalIdx] = useState<number | null>(null)

  const ladeDashboard = useCallback(
    async (age = minAgeHours, views = minViews) => {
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
    },
    [minAgeHours, minViews],
  )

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
      const res = await lfApi<{
        ok: true
        parsed: number
        updated: number
        refreshedMetrics?: number
        unmatched: string[]
      }>('/api/youtube/analytics/import-ctr', { method: 'POST', json: { csvText } })
      const refreshNote =
        res.refreshedMetrics && res.refreshedMetrics > 0
          ? ` (${res.refreshedMetrics} mit frischen Studio-Views/Engaged-Views aktualisiert)`
          : ''
      toast.success(`${res.updated} von ${res.parsed} Videos importiert${refreshNote}.`)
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

  async function vorschlagAlsExperimentTracken(proposal: AnalyticsProposal, idx: number, reportId: string) {
    setTrackingProposalIdx(idx)
    try {
      const videoType = mapFormatLabelToScope(proposal.format)
      const templateVersionTag =
        proposal.vorgeschlageneTemplateVersion?.trim() ||
        formatiereTemplateVersionTag(proposal.format, proposal.titel)
      const primaryMetric = normalisiereExperimentMetricKey(proposal.primaerMetrik, proposal.messMetrik)
      const prompt = baueAntigravityPrompt(proposal)
      await lfApi('/api/youtube/analytics/experiments', {
        method: 'POST',
        json: {
          reportId,
          title: proposal.titel,
          videoType,
          ziel: proposal.ziel,
          templateVersionTag,
          hypothesis: proposal.erwarteterEffekt || proposal.problem,
          antigravityPrompt: prompt,
          targetFiles: proposal.zielDateien ?? [],
          primaryMetric,
          targetDelta: proposal.zielDelta ?? 5,
          minTreatmentVideos: 3,
          status: 'running',
        },
      })
      toast.success(`Experiment gestartet (Baseline eingefroren · Tag: ${templateVersionTag}).`)
      await ladeDashboard(minAgeHours, minViews)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Experiment konnte nicht gestartet werden.')
    } finally {
      setTrackingProposalIdx(null)
    }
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
  const lastApiDate = useMemo(
    () => ermittleLetztenAnalyticsTag(ch, data?.videos ?? []),
    [ch, data?.videos],
  )
  const primaryFormatAgg = data?.channelAggregation?.formats?.[0] ?? null
  const engagedRate28d =
    ch && ch.engagedViews != null && ch.views > 0 ? (ch.engagedViews / ch.views) * 100 : null

  return (
    <div className="space-y-4">
      {data?.schemaFehlt ? (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <p className="font-semibold">Datenbank-Tabellen für YouTube Analytics fehlen noch</p>
          <p className="mt-1 text-amber-200/90">
            Bitte führe einmalig <code className="rounded bg-black/30 px-1.5 py-0.5">npm run db:youtube-analytics</code> aus
            und lade danach neu.
          </p>
        </section>
      ) : null}

      {data?.erweiterteSpaltenFehlen && !data?.schemaFehlt ? (
        <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
          <p className="font-semibold">Analytics v2 (Max-Data) Migration ausstehend</p>
          <p className="mt-0.5 text-amber-200/90">
            Kapitel-Heatmap, Hook-Trichter &amp; das korrigierte Browse-/Suggested-Mapping laufen bereits. Für Tagesverläufe, Länder,
            Abonnenten-Status, Wiedergabeorte, Suchbegriffe, Shares &amp; Demografie einmalig{' '}
            <code className="rounded bg-black/30 px-1 py-0.5">npm run db:youtube-analytics</code> ausführen und neu synchronisieren.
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
            Analytics-Pipeline v2 &amp; Leitplanken
          </h2>
          {ch ? (
            <span className="text-xs text-[var(--app-text-muted)]">
              Letzter Sync: {fmtDate(ch.capturedAt)}
              {lastApiDate ? ` · Analytics-API-Stand: bis ${lastApiDate}` : ''}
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
            <button
              type="button"
              disabled={!data || Boolean(data?.schemaFehlt)}
              onClick={() => setShowExport((s) => !s)}
              className={`rounded-xl border px-4 py-2 text-sm font-medium disabled:opacity-50 ${
                showExport
                  ? 'border-sky-400/70 bg-sky-500/25 text-sky-100'
                  : 'border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
              }`}
            >
              Exportieren (KI-Zweitmeinung)
            </button>
            <button type="button" onClick={() => setShowCtrImport((s) => !s)} className={LF_KNOPF}>
              Studio-CSV importieren (CTR + letzte 3 T.)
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

          {showExport && data && !data.schemaFehlt ? (
            <div className="space-y-3 rounded-xl border border-sky-500/35 bg-[var(--app-surface)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--app-text-muted)]">
                  Exportiere deine harten Analytics-Daten und/oder KI-Vorschläge direkt für eine Zweitmeinung in{' '}
                  <strong className="text-[var(--app-text)]">ChatGPT, Claude oder Gemini</strong>.
                </p>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={includeBriefingHeader}
                    onChange={(e) => setIncludeBriefingHeader(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[var(--app-border)] accent-sky-500"
                  />
                  KI-Briefing-Prompt im Markdown einbinden
                </label>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-sky-500/35 bg-sky-500/5 p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-semibold text-[var(--app-text)]">
                        Komplett-Paket (Daten + Vorschläge)
                      </h4>
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Empfohlen
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--app-text-muted)]">
                      {data.stats.totalVideos} Videos ·{' '}
                      {aktiverReport
                        ? `${aktiverReport.summaryJson.aenderungsvorschlaege.length} Vorschläge (${aktiverReport.reportDate})`
                        : 'noch kein Report'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void copyTextToClipboard(
                          baueKomplettExportMarkdown(data, aktiverReport, { includeBriefingHeader }),
                          'Komplett-Paket (Markdown) kopiert.',
                        )
                      }
                      className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/25"
                    >
                      Kopieren (MD)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          baueKomplettExportMarkdown(data, aktiverReport, { includeBriefingHeader }),
                          `youtube-analytics-komplett-${formatExportDateSlug()}.md`,
                          'text/markdown;charset=utf-8',
                          'Komplett-Markdown heruntergeladen.',
                        )
                      }
                      className={LF_KNOPF}
                    >
                      .md laden
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          baueKomplettExportJson(data, aktiverReport),
                          `youtube-analytics-komplett-${formatExportDateSlug()}.json`,
                          'application/json;charset=utf-8',
                          'Komplett-JSON heruntergeladen.',
                        )
                      }
                      className={LF_KNOPF}
                    >
                      .json laden
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--app-border)] bg-black/15 p-3">
                  <div>
                    <h4 className="text-xs font-semibold text-[var(--app-text)]">Nur Analytics-Daten</h4>
                    <p className="mt-0.5 text-[11px] text-[var(--app-text-muted)]">
                      Für unvoreingenommene Zweitmeinung
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--app-text-muted)]">
                      Kanal 28T · Formate · Heatmap · {data.stats.totalVideos} Videos · {data.experiments.length} Exp.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void copyTextToClipboard(
                          baueAnalyticsDatenMarkdown(data, { includeBriefingHeader }),
                          'Analytics-Daten (Markdown) kopiert.',
                        )
                      }
                      className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/25"
                    >
                      Kopieren (MD)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          baueAnalyticsDatenMarkdown(data, { includeBriefingHeader }),
                          `youtube-analytics-daten-${formatExportDateSlug()}.md`,
                          'text/markdown;charset=utf-8',
                          'Daten-Markdown heruntergeladen.',
                        )
                      }
                      className={LF_KNOPF}
                    >
                      .md laden
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          baueAnalyticsDatenJson(data),
                          `youtube-analytics-daten-${formatExportDateSlug()}.json`,
                          'application/json;charset=utf-8',
                          'Daten-JSON heruntergeladen.',
                        )
                      }
                      className={LF_KNOPF}
                    >
                      .json laden
                    </button>
                    <button
                      type="button"
                      disabled={data.videos.length === 0}
                      onClick={() =>
                        downloadTextFile(
                          baueVideosCsv(data.videos),
                          `youtube-analytics-videos-${formatExportDateSlug()}.csv`,
                          'text/csv;charset=utf-8',
                          'Video-CSV heruntergeladen.',
                        )
                      }
                      className={LF_KNOPF}
                    >
                      Videos .csv
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--app-border)] bg-black/15 p-3">
                  <div>
                    <h4 className="text-xs font-semibold text-[var(--app-text)]">Nur KI-Vorschläge</h4>
                    <p className="mt-1 text-[11px] text-[var(--app-text-muted)]">
                      {aktiverReport
                        ? `Report ${aktiverReport.reportDate} · Modell: ${aktiverReport.modelUsed ?? 'n/a'} · ${aktiverReport.summaryJson.aenderungsvorschlaege.length} Vorschläge`
                        : 'Noch kein KI-Analyse-Report vorhanden — erst „KI-Analyse starten“.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={!aktiverReport}
                      onClick={() =>
                        aktiverReport
                          ? void copyTextToClipboard(
                              baueVorschlaegeMarkdown(aktiverReport, {
                                includeBriefingHeader,
                                experiments: data.experiments,
                              }),
                              'KI-Vorschläge (Markdown) kopiert.',
                            )
                          : undefined
                      }
                      className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/25 disabled:opacity-50"
                    >
                      Kopieren (MD)
                    </button>
                    <button
                      type="button"
                      disabled={!aktiverReport}
                      onClick={() =>
                        aktiverReport
                          ? downloadTextFile(
                              baueVorschlaegeMarkdown(aktiverReport, {
                                includeBriefingHeader,
                                experiments: data.experiments,
                              }),
                              `youtube-analytics-vorschlaege-${aktiverReport.reportDate}.md`,
                              'text/markdown;charset=utf-8',
                              'Vorschläge-Markdown heruntergeladen.',
                            )
                          : undefined
                      }
                      className={LF_KNOPF}
                    >
                      .md laden
                    </button>
                    <button
                      type="button"
                      disabled={!aktiverReport}
                      onClick={() =>
                        aktiverReport
                          ? downloadTextFile(
                              baueVorschlaegeJson(aktiverReport, data.experiments),
                              `youtube-analytics-vorschlaege-${aktiverReport.reportDate}.json`,
                              'application/json;charset=utf-8',
                              'Vorschläge-JSON heruntergeladen.',
                            )
                          : undefined
                      }
                      className={LF_KNOPF}
                    >
                      .json laden
                    </button>
                  </div>
                </div>
              </div>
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
                  OAuth-Scopes: <code>youtube.readonly</code>, <code>yt-analytics.readonly</code>, <code>youtube.upload</code>.
                </li>
                <li>
                  Datenbank-Migration (v1 + v2 Max-Data): <code>npm run db:youtube-analytics</code>.
                </li>
                <li>
                  Ausführliche Doku: <code>docs/YOUTUBE-ANALYTICS-SETUP.md</code>.
                </li>
              </ol>
            </div>
          ) : null}

          {showCtrImport ? (
            <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
              <p className="text-xs text-[var(--app-text-muted)]">
                Die YouTube Analytics API v2 hinkt 48–72 Std. hinterher und liefert keine Impressionen/CTR. Exportiere in YouTube Studio unter{' '}
                <em>Analytics → Erweiterter Modus</em> die CSV-Datei (Impressionen, CTR, Aufrufe, Aufrufe mit Interaktion / Engaged Views,
                Wiedergabezeit, Ø Dauer &amp; optional <em>Zugriffsquelle</em>) — frische Werte der letzten 2–3 Tage werden automatisch übernommen:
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

      {/* Erweiterter Kanal-KPI-Strip (28 Tage) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Aufrufe (28 T.)</p>
          <p className="mt-1 text-lg font-semibold text-[var(--app-text)]">{fmtNum(ch?.views)}</p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Engaged-Rate</p>
          <p className="mt-1 text-lg font-semibold text-sky-300">{fmtPct(engagedRate28d)}</p>
          <p className="text-[10px] text-[var(--app-text-muted)]">{fmtNum(ch?.engagedViews)} engaged</p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Watchtime (Std.)</p>
          <p className="mt-1 text-lg font-semibold text-[var(--app-text)]">
            {ch ? fmtNum(ch.estimatedMinutesWatched / 60, 1) : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Ø Retention</p>
          <p className="mt-1 text-lg font-semibold text-emerald-300">{fmtPct(ch?.averageViewPercentage)}</p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">30s-Hook Ø</p>
          <p className="mt-1 text-lg font-semibold text-amber-200">
            {fmtPct(primaryFormatAgg?.introRetention30sPct)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Netto-Abos (28 T.)</p>
          <p className="mt-1 text-lg font-semibold text-[var(--app-text)]">
            {ch ? `${ch.subscribersGained - ch.subscribersLost >= 0 ? '+' : ''}${ch.subscribersGained - ch.subscribersLost}` : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Shares / Playlists</p>
          <p className="mt-1 text-lg font-semibold text-[var(--app-text)]">
            {fmtNum(ch?.shares)} / {fmtNum(ch?.playlistAdds)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <p className="text-[11px] text-[var(--app-text-muted)]">Qualifiziert</p>
          <p className="mt-1 text-lg font-semibold text-emerald-300">
            {data?.stats.qualifiedVideos ?? 0}
            <span className="text-xs font-normal text-[var(--app-text-muted)]"> / {data?.stats.totalVideos ?? 0}</span>
          </p>
        </div>
      </div>

      {/* 28-Tage Tagesverlauf (Kanal-Wachstum & Velocity) */}
      {ch && ch.dailyTrend.length > 0 ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h3 className="text-sm font-semibold text-[var(--app-text)]">
              28-Tage-Kanalverlauf (Aufrufe, Engaged Views &amp; Netto-Abos)
            </h3>
          </div>
          <div className="h-60 px-3 py-3">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={ch.dailyTrend.map((d) => ({ ...d, dayLabel: fmtDateShort(d.date) }))}
                margin={{ top: 8, right: 16, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="dayLabel" tick={{ fill: '#a1a1aa', fontSize: 11 }} minTickGap={16} />
                <YAxis yAxisId="left" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: '#10b981', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar yAxisId="left" dataKey="views" name="Aufrufe" fill="#ef4444" fillOpacity={0.7} radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="engagedViews" name="Engaged Views" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="netSubscribers"
                  name="Netto-Abos"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      ) : null}

      {/* Kanal-Reichweiten-Kontext: Traffic & Geräte */}
      {ch && (ch.trafficSources.length > 0 || ch.deviceTypes.length > 0) ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">
                Traffic-Quellen (28 Tage · Browse vs. Suggested vs. Search)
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
                  <YAxis type="category" dataKey="label" width={165} tick={{ fill: '#e4e4e7', fontSize: 11 }} />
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

      {/* Zielgruppen-, Wiedergabeorte- & Länder-Cockpit (v2) */}
      {ch &&
      (ch.subscribedStatus.length > 0 ||
        ch.playbackLocations.length > 0 ||
        ch.countries.length > 0 ||
        ch.operatingSystems.length > 0) ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Abonnenten vs. Neu
            </h4>
            <div className="space-y-2 text-xs">
              {ch.subscribedStatus.map((s) => (
                <div key={s.status} className="rounded-lg border border-[var(--app-border)]/70 p-2">
                  <div className="flex justify-between font-medium text-[var(--app-text)]">
                    <span>{s.label}</span>
                    <span>{s.sharePct.toFixed(1)}%</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--app-text-muted)]">
                    {fmtNum(s.views)} Views · Ø {s.avgViewPercentage.toFixed(1)}% Retention
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Wiedergabeorte (Autoplay)
            </h4>
            <div className="space-y-1.5 text-xs">
              {ch.playbackLocations.slice(0, 6).map((p) => (
                <div key={p.locationType} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--app-text)]">{p.label}</span>
                  <span className="shrink-0 font-mono text-[var(--app-text-muted)]">
                    {fmtNum(p.views)} ({p.sharePct.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Top Länder (28 T.)
            </h4>
            <div className="space-y-1.5 text-xs">
              {ch.countries.slice(0, 7).map((c) => (
                <div key={c.countryCode} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--app-text)]">{c.label}</span>
                  <span className="shrink-0 font-mono text-[var(--app-text-muted)]">
                    {c.sharePct.toFixed(0)}% · Ø {c.avgViewPercentage.toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Betriebssysteme &amp; Demografie
            </h4>
            <div className="space-y-1 text-xs">
              {ch.operatingSystems.slice(0, 5).map((o) => (
                <div key={o.os} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--app-text)]">{o.label}</span>
                  <span className="font-mono text-[var(--app-text-muted)]">{o.sharePct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
            {ch.demographics.length > 0 ? (
              <div className="mt-2.5 border-t border-[var(--app-border)] pt-2 text-[11px] text-[var(--app-text-muted)]">
                Top-Zielgruppe:{' '}
                <strong className="text-[var(--app-text)]">
                  {ch.demographics[0]!.ageGroup} ({ch.demographics[0]!.gender}) · {ch.demographics[0]!.viewerPercentage.toFixed(1)}%
                </strong>
              </div>
            ) : (
              <p className="mt-2.5 border-t border-[var(--app-border)] pt-2 text-[11px] text-[var(--app-text-muted)]">
                Demografie erscheint automatisch, sobald YouTubes Datenschutz-Schwelle erreicht ist.
              </p>
            )}
          </section>
        </div>
      ) : null}

      {/* SEO & Discovery: Suchbegriffe, Vorschlagende Videos & Externe Quellen */}
      {ch &&
      (ch.topSearchTerms.length > 0 ||
        ch.topSuggestedSources.length > 0 ||
        ch.topExternalSources.length > 0) ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Top YouTube-Suchbegriffe (28 T.)
            </h4>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {ch.topSearchTerms.slice(0, 15).map((t) => (
                <div key={t.term} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--app-text)]">{t.term}</span>
                  <span className="shrink-0 font-mono text-[var(--app-text-muted)]">
                    {fmtNum(t.views)} ({t.sharePct.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Top Vorschlagende Videos (Suggested)
            </h4>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
              {ch.topSuggestedSources.slice(0, 10).map((s) => (
                <div key={s.sourceVideoId} className="rounded-lg border border-[var(--app-border)]/60 p-2">
                  <p className="line-clamp-1 font-medium text-[var(--app-text)]">
                    {s.title ?? s.sourceVideoId}
                  </p>
                  <div className="mt-0.5 flex justify-between text-[11px] text-[var(--app-text-muted)]">
                    <span className="truncate">{s.channelTitle ?? 'YouTube'}</span>
                    <span className="shrink-0 font-mono">{fmtNum(s.views)} Views</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="app-section-shell p-3.5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              Externe Referrer
            </h4>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {ch.topExternalSources.length > 0 ? (
                ch.topExternalSources.slice(0, 10).map((e) => (
                  <div key={e.source} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[var(--app-text)]">{e.source}</span>
                    <span className="shrink-0 font-mono text-[var(--app-text-muted)]">{fmtNum(e.views)}</span>
                  </div>
                ))
              ) : (
                <p className="text-[var(--app-text-muted)]">Noch keine externen Referrer.</p>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* Kanalübergreifende Kapitel-Heatmap & Hook-Trichter */}
      {data?.channelAggregation?.formats?.some((f) => f.chapterHeatmap.length > 0) ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h3 className="text-sm font-semibold text-[var(--app-text)]">
              Kanalübergreifende Kapitel-Heatmap &amp; Hook-Trichter (qualifizierte Videos)
            </h3>
          </div>
          <div className="space-y-4 px-4 py-3.5 sm:px-5">
            {data.channelAggregation.formats
              .filter((f) => f.chapterHeatmap.length > 0)
              .map((f) => (
                <div key={f.videoType} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TYPE_BADGE[f.videoType]}`}>
                      {f.label} ({f.videoCount} qual. Videos)
                    </span>
                    <span className="font-mono text-xs text-[var(--app-text-muted)]">
                      15s: <strong className="text-[var(--app-text)]">{fmtPct(f.introRetention15sPct)}</strong> → 30s:{' '}
                      <strong className="text-emerald-300">{fmtPct(f.introRetention30sPct)}</strong> → 60s:{' '}
                      <strong className="text-[var(--app-text)]">{fmtPct(f.introRetention60sPct)}</strong> → 50%:{' '}
                      <strong className="text-[var(--app-text)]">{fmtPct(f.retentionMidpointPct)}</strong> → Ende:{' '}
                      <strong className="text-[var(--app-text)]">{fmtPct(f.retentionEndPct)}</strong>
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--app-border)] text-[10px] uppercase text-[var(--app-text-muted)]">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Typisches Kapitel</th>
                          <th className="px-3 py-2 text-right">Videos</th>
                          <th className="px-3 py-2 text-right">Start %</th>
                          <th className="px-3 py-2 text-right">Ende %</th>
                          <th className="px-3 py-2 text-right">Δ Pp.</th>
                          <th className="px-3 py-2 text-right">Rel. Benchmark</th>
                          <th className="px-3 py-2 text-right">Rewatches</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--app-border)]/50">
                        {f.chapterHeatmap.map((row) => (
                          <tr key={row.index}>
                            <td className="px-3 py-1.5 font-mono text-amber-300">K{row.index}</td>
                            <td className="px-3 py-1.5 font-medium text-[var(--app-text)]">{row.typicalTitle}</td>
                            <td className="px-3 py-1.5 text-right font-mono text-[var(--app-text-muted)]">
                              {row.sampleCount}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-[var(--app-text-muted)]">
                              {row.avgStartWatchPct.toFixed(1)}%
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-[var(--app-text-muted)]">
                              {row.avgEndWatchPct.toFixed(1)}%
                            </td>
                            <td
                              className={`px-3 py-1.5 text-right font-mono font-semibold ${
                                row.avgDeltaPctPoints <= -12
                                  ? 'text-red-300'
                                  : row.avgDeltaPctPoints >= -3
                                    ? 'text-emerald-300'
                                    : 'text-amber-200'
                              }`}
                            >
                              {row.avgDeltaPctPoints > 0 ? '+' : ''}
                              {row.avgDeltaPctPoints.toFixed(1)}
                            </td>
                            <td
                              className={`px-3 py-1.5 text-right font-mono font-semibold ${
                                (row.avgRelativePct ?? 50) >= 60
                                  ? 'text-emerald-300'
                                  : (row.avgRelativePct ?? 50) < 48
                                    ? 'text-red-300'
                                    : 'text-[var(--app-text-muted)]'
                              }`}
                            >
                              {row.avgRelativePct != null ? `${row.avgRelativePct.toFixed(0)}%` : '—'}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-emerald-300">
                              {row.totalRewatchSpikes}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
          </div>
        </section>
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
              <button
                type="button"
                onClick={() =>
                  void copyTextToClipboard(
                    baueVorschlaegeMarkdown(aktiverReport, {
                      includeBriefingHeader,
                      experiments: data?.experiments,
                    }),
                    'KI-Vorschläge (Markdown) kopiert.',
                  )
                }
                className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-sm font-medium text-sky-100 hover:bg-sky-500/25"
              >
                Vorschläge kopieren
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    baueVorschlaegeJson(aktiverReport, data?.experiments),
                    `youtube-analytics-vorschlaege-${aktiverReport.reportDate}.json`,
                    'application/json;charset=utf-8',
                    'Vorschläge-JSON heruntergeladen.',
                  )
                }
                className={LF_KNOPF}
              >
                Vorschläge .json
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

              {aktiverReport.summaryJson.brutaleDiagnose ? (
                <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-100">
                  <span className="font-semibold text-red-200">Brutale Diagnose (Outlier vs. Baseline): </span>
                  {aktiverReport.summaryJson.brutaleDiagnose}
                </div>
              ) : null}

              {aktiverReport.summaryJson.packagingAudit ? (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                  <span className="font-semibold text-amber-200">Packaging-Audit (Impressions &amp; CTR): </span>
                  {aktiverReport.summaryJson.packagingAudit}
                </div>
              ) : null}

              {aktiverReport.summaryJson.kapitelUndHookDiagnose ? (
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text-muted)]">
                  <span className="font-semibold text-[var(--app-text)]">Kapitel- &amp; Hook-Diagnose: </span>
                  {aktiverReport.summaryJson.kapitelUndHookDiagnose}
                </div>
              ) : null}

              {aktiverReport.summaryJson.geraeteUndTrafficKontext ? (
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text-muted)]">
                  <span className="font-semibold text-[var(--app-text)]">Geräte- &amp; Traffic-Kontext: </span>
                  {aktiverReport.summaryJson.geraeteUndTrafficKontext}
                </div>
              ) : null}

              {aktiverReport.summaryJson.seoUndZielgruppenInsights ? (
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text-muted)]">
                  <span className="font-semibold text-[var(--app-text)]">SEO-, Länder- &amp; Zielgruppen-Insights: </span>
                  {aktiverReport.summaryJson.seoUndZielgruppenInsights}
                </div>
              ) : null}

              {aktiverReport.summaryJson.fehlendeDaten && aktiverReport.summaryJson.fehlendeDaten.length > 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-black/20 p-3 text-xs text-amber-100">
                  <p className="font-semibold text-amber-200">Fehlende Daten (nicht spekuliert):</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-200/90">
                    {aktiverReport.summaryJson.fehlendeDaten.map((fd, idx) => (
                      <li key={idx}>{fd}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div>
                <h4 className="mb-2 text-sm font-semibold text-[var(--app-text)]">
                  3. Konkrete Änderungsvorschläge &amp; Antigravity-Aufträge (Human-in-the-Loop)
                </h4>
                <div className="space-y-3">
                  {aktiverReport.summaryJson.aenderungsvorschlaege.map((v, i) => {
                    const z = ZIEL_BADGE[v.ziel] ?? { label: v.ziel, klasse: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-200' }
                    const tplTag = v.vorgeschlageneTemplateVersion?.trim() || formatiereTemplateVersionTag(v.format, v.titel)
                    const metricKey = normalisiereExperimentMetricKey(v.primaerMetrik, v.messMetrik)
                    const promptText = baueAntigravityPrompt(v)
                    const promptOpen = expandedPromptIdx === i
                    return (
                      <div key={i} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${z.klasse}`}>{z.label}</span>
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${PRIO_BADGE[v.prioritaet] ?? PRIO_BADGE.mittel}`}>
                            Prio: {v.prioritaet}
                          </span>
                          <span className="text-[var(--app-text-muted)]">{v.format}</span>
                          <code className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200">
                            {tplTag}
                          </code>
                          {v.ausfuehrungshinweis ? (
                            <span className="rounded-full border border-zinc-600/60 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200">
                              {v.ausfuehrungshinweis}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--app-text)]">{v.titel}</p>
                        {v.zielDateien?.length ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {v.zielDateien.map((f) => (
                              <code
                                key={f}
                                className="rounded border border-[var(--app-border)] bg-black/30 px-1.5 py-0.5 text-[10px] text-sky-200"
                              >
                                {f}
                              </code>
                            ))}
                          </div>
                        ) : null}
                        <p className="mt-1.5 text-xs text-[var(--app-text-muted)]">
                          <strong>Problem:</strong> {v.problem}
                        </p>
                        {v.istZustand || v.sollZustand ? (
                          <div className="mt-1.5 grid gap-1.5 rounded-lg border border-[var(--app-border)]/70 bg-black/20 p-2 text-xs sm:grid-cols-2">
                            {v.istZustand ? (
                              <p className="text-red-200/90">
                                <strong>Ist:</strong> {v.istZustand}
                              </p>
                            ) : null}
                            {v.sollZustand ? (
                              <p className="text-emerald-200/90">
                                <strong>Soll:</strong> {v.sollZustand}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                        <p className="mt-1.5 text-xs text-[var(--app-text)]">
                          <strong>Vorschlag:</strong> {v.konkreterVorschlag}
                        </p>
                        <p className="mt-1 text-[11px] text-emerald-300">
                          Messung: <strong>{EXPERIMENT_METRIC_META[metricKey].shortLabel}</strong>
                          {v.zielDelta != null ? ` (Ziel: +${v.zielDelta} ${EXPERIMENT_METRIC_META[metricKey].unit})` : ''} · {v.erwarteterEffekt}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void kopiereAntigravityPrompt(promptText)}
                            className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/25"
                          >
                            Für Antigravity kopieren
                          </button>
                          <button
                            type="button"
                            disabled={trackingProposalIdx === i || Boolean(data?.experimenteSchemaFehlt)}
                            onClick={() => void vorschlagAlsExperimentTracken(v, i, aktiverReport.id)}
                            className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            {trackingProposalIdx === i ? 'Startet…' : 'Als Experiment tracken'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedPromptIdx(promptOpen ? null : i)}
                            className={LF_KNOPF}
                          >
                            {promptOpen ? 'Prompt ausblenden' : 'Prompt anzeigen'}
                          </button>
                        </div>

                        {promptOpen ? (
                          <pre className="mt-2.5 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--app-border)] bg-black/40 p-3 font-mono text-[11px] text-zinc-200">
                            {promptText}
                          </pre>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Experimente & Vorher/Nachher-Auswertung */}
      <YoutubeExperimentsSection
        experiments={data?.experiments ?? []}
        schemaFehlt={Boolean(data?.experimenteSchemaFehlt)}
        onChanged={() => ladeDashboard(minAgeHours, minViews)}
      />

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
            <button
              type="button"
              disabled={gefilterteVideos.length === 0}
              onClick={() =>
                downloadTextFile(
                  baueVideosCsv(gefilterteVideos),
                  `youtube-analytics-videos-${formatExportDateSlug()}.csv`,
                  'text/csv;charset=utf-8',
                  `${gefilterteVideos.length} Videos als CSV exportiert.`,
                )
              }
              className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)] disabled:opacity-50"
            >
              CSV ({gefilterteVideos.length})
            </button>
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
              const aViews = latestSnapshot ? resolveAnalyticsViews(latestSnapshot) : 0
              const subConvPct =
                latestSnapshot && aViews > 0
                  ? (latestSnapshot.subscribersGained / aViews) * 100
                  : 0
              const engRate =
                latestSnapshot?.engagedViews != null && aViews > 0
                  ? (latestSnapshot.engagedViews / aViews) * 100
                  : null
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
                        {(latestSnapshot?.chaptersAnalysis?.length ?? 0) > 0 ? (
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                            {latestSnapshot!.chaptersAnalysis.length} Kap.
                          </span>
                        ) : null}
                        {latestSnapshot?.studioOverrideAt ? (
                          <span
                            title={`Studio-CSV-Override aktiv (${fmtDate(latestSnapshot.studioOverrideAt)})`}
                            className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-200"
                          >
                            Studio-CSV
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
                        <p className="font-mono font-semibold text-sky-300">{fmtPct(engRate, 0)}</p>
                        <p className="text-[10px] text-[var(--app-text-muted)]">Engaged</p>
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
