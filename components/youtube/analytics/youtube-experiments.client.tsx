'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import { EXPERIMENT_METRIC_META } from '@/lib/youtube/analytics/analytics-experiments'
import type {
  AnalyticsProposal,
  EvaluatedExperiment,
  ExperimentMetricKey,
  ExperimentStatus,
  ExperimentVerdict,
  ExperimentVideoScope,
  ExperimentZiel,
} from '@/lib/youtube/analytics/analytics-types'
import {
  ALLOWED_EXPERIMENT_METRIC_KEYS,
  baueAntigravityPrompt,
  formatiereTemplateVersionTag,
} from '@/lib/youtube/analytics/codebase-targets'

const VERDICT_META: Record<ExperimentVerdict, { label: string; klasse: string }> = {
  waiting_for_data: {
    label: 'Wartet auf Daten',
    klasse: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  },
  won: {
    label: 'Verbesserung bestätigt',
    klasse: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
  },
  inconclusive: {
    label: 'Neutral / Unklar',
    klasse: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-200',
  },
  regression: {
    label: 'Rückschritt erkannt',
    klasse: 'border-red-500/50 bg-red-500/15 text-red-200',
  },
}

const STATUS_LABEL: Record<ExperimentStatus, string> = {
  planned: 'Geplant',
  running: 'Läuft',
  won: 'Gewonnen',
  inconclusive: 'Unklar',
  reverted: 'Zurückgerollt',
}

const SCOPE_LABEL: Record<ExperimentVideoScope, string> = {
  all: 'Alle Formate',
  deep_dive: 'Deep Dive',
  duel: 'Duel',
  earnings: 'Earnings',
  short: 'Short',
  other: 'Sonstige',
}

export async function kopiereAntigravityPrompt(proposalOrPrompt: AnalyticsProposal | string): Promise<void> {
  const text = typeof proposalOrPrompt === 'string' ? proposalOrPrompt : baueAntigravityPrompt(proposalOrPrompt)
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Antigravity-Auftrag in die Zwischenablage kopiert!')
  } catch {
    toast.error('Kopieren fehlgeschlagen — bitte Prompt aufklappen und manuell kopieren.')
  }
}

export function YoutubeExperimentsSection({
  experiments,
  schemaFehlt,
  onChanged,
}: {
  experiments: EvaluatedExperiment[]
  schemaFehlt: boolean
  onChanged: () => Promise<void>
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [videoType, setVideoType] = useState<ExperimentVideoScope>('deep_dive')
  const [ziel, setZiel] = useState<ExperimentZiel>('skript_prompt')
  const [templateVersionTag, setTemplateVersionTag] = useState('')
  const [primaryMetric, setPrimaryMetric] = useState<ExperimentMetricKey>('intro_retention_60s')
  const [targetDelta, setTargetDelta] = useState(5)
  const [minTreatmentVideos, setMinTreatmentVideos] = useState(3)
  const [hypothesis, setHypothesis] = useState('')
  const [creating, setCreating] = useState(false)

  async function eigenesExperimentAnlegen() {
    if (!title.trim()) {
      toast.error('Bitte einen Titel angeben.')
      return
    }
    setCreating(true)
    try {
      const tag = templateVersionTag.trim() || formatiereTemplateVersionTag(videoType, title)
      await lfApi('/api/youtube/analytics/experiments', {
        method: 'POST',
        json: {
          title: title.trim(),
          videoType,
          ziel,
          templateVersionTag: tag,
          primaryMetric,
          targetDelta,
          minTreatmentVideos,
          hypothesis,
          status: 'running',
        },
      })
      toast.success(`Experiment gestartet (Baseline eingefroren · Tag: ${tag}).`)
      setTitle('')
      setTemplateVersionTag('')
      setHypothesis('')
      setShowCreate(false)
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Experiment konnte nicht angelegt werden.')
    } finally {
      setCreating(false)
    }
  }

  async function statusSetzen(id: string, status: ExperimentStatus) {
    setBusyId(id)
    try {
      await lfApi(`/api/youtube/analytics/experiments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        json: { status },
      })
      toast.success(`Status aktualisiert: ${STATUS_LABEL[status]}`)
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Aktualisieren fehlgeschlagen.')
    } finally {
      setBusyId(null)
    }
  }

  async function experimentLoeschen(id: string) {
    setBusyId(id)
    try {
      await lfApi(`/api/youtube/analytics/experiments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      toast.success('Experiment gelöscht.')
      if (expandedId === id) setExpandedId(null)
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Löschen fehlgeschlagen.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="app-section-shell">
      <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            Experimente &amp; Vorher/Nachher-Auswertung ({experiments.length})
          </h2>
        </div>
        <button
          type="button"
          disabled={schemaFehlt}
          onClick={() => setShowCreate((v) => !v)}
          className={LF_KNOPF}
        >
          {showCreate ? 'Schließen' : '+ Eigenes Experiment'}
        </button>
      </div>

      <div className="space-y-3 px-4 py-3.5 sm:px-5">
        {schemaFehlt ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100">
            <p className="font-semibold">Experiment-Tabelle fehlt noch in Supabase</p>
            <p className="mt-0.5 text-amber-200/90">
              Bitte einmalig <code className="rounded bg-black/30 px-1 py-0.5">npm run db:youtube-analytics</code> ausführen
              (Migration <code>20261225190000_youtube_analytics_experiments.sql</code>).
            </p>
          </div>
        ) : null}

        {showCreate ? (
          <div className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
            <p className="text-xs text-[var(--app-text-muted)]">
              Beim Start wird automatisch die aktuelle <strong>Baseline</strong> aller qualifizierten Videos desselben Formats eingefroren.
              Neue Videos nach dem Start werden beim Sync automatisch per <code>template_version</code> zugeordnet.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block space-y-1 text-xs sm:col-span-2">
                <span className="text-[var(--app-text-muted)]">Experiment-Titel</span>
                <input
                  type="text"
                  placeholder="z. B. Hook-Kürzung Kapitel 1 auf 15 Sek."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={LF_FELD}
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Template-Version Tag</span>
                <input
                  type="text"
                  placeholder="auto (z. B. dd-hook-15s)"
                  value={templateVersionTag}
                  onChange={(e) => setTemplateVersionTag(e.target.value)}
                  className={LF_FELD}
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Format</span>
                <select
                  value={videoType}
                  onChange={(e) => setVideoType(e.target.value as ExperimentVideoScope)}
                  className={LF_FELD}
                >
                  <option value="deep_dive">Deep Dive</option>
                  <option value="duel">Duel</option>
                  <option value="earnings">Earnings</option>
                  <option value="all">Alle Formate</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Bereich</span>
                <select
                  value={ziel}
                  onChange={(e) => setZiel(e.target.value as ExperimentZiel)}
                  className={LF_FELD}
                >
                  <option value="skript_prompt">Skript-Prompt</option>
                  <option value="remotion_visual">Remotion-Visual</option>
                  <option value="packaging_traffic">Packaging / Traffic</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Primäre Mess-Metrik</span>
                <select
                  value={primaryMetric}
                  onChange={(e) => setPrimaryMetric(e.target.value as ExperimentMetricKey)}
                  className={LF_FELD}
                >
                  {ALLOWED_EXPERIMENT_METRIC_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {EXPERIMENT_METRIC_META[k].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Ziel-Delta (Verbesserung)</span>
                <input
                  type="number"
                  step="0.5"
                  value={targetDelta}
                  onChange={(e) => setTargetDelta(Number(e.target.value) || 0)}
                  className={LF_FELD}
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Min. Test-Videos (Qualifiziert)</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={minTreatmentVideos}
                  onChange={(e) => setMinTreatmentVideos(Math.max(1, Number(e.target.value) || 3))}
                  className={LF_FELD}
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--app-text-muted)]">Hypothese (optional)</span>
                <input
                  type="text"
                  placeholder="Warum wird sich die Metrik verbessern?"
                  value={hypothesis}
                  onChange={(e) => setHypothesis(e.target.value)}
                  className={LF_FELD}
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => void eigenesExperimentAnlegen()}
                className={LF_KNOPF_PRIMAER}
              >
                {creating ? 'Speichert…' : 'Experiment starten & Baseline einfrieren'}
              </button>
              <button type="button" onClick={() => setShowCreate(false)} className={LF_KNOPF}>
                Abbrechen
              </button>
            </div>
          </div>
        ) : null}

        {experiments.length === 0 ? (
          <p className="text-sm text-[var(--app-text-muted)]">
            Noch keine Experimente angelegt. Klicke bei einem KI-Vorschlag unten auf{' '}
            <strong>„Als Experiment tracken“</strong>, um die aktuelle Baseline einzufrieren und spätere Videos objektiv Vorher vs. Nachher zu messen.
          </p>
        ) : (
          <div className="space-y-3">
            {experiments.map((ev) => {
              const exp = ev.experiment
              const vm = VERDICT_META[ev.verdict]
              const pm = EXPERIMENT_METRIC_META[exp.primaryMetric]
              const offen = expandedId === exp.id
              const chartData = ev.metricDiffs
                .filter((d) => d.baseline != null || d.treatment != null)
                .slice(0, 6)
                .map((d) => ({
                  metric: d.shortLabel,
                  Baseline: d.baseline ?? 0,
                  Treatment: d.treatment ?? 0,
                }))

              return (
                <div
                  key={exp.id}
                  className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className={`rounded-full border px-2 py-0.5 font-semibold ${vm.klasse}`}>
                          {vm.label}
                        </span>
                        <span className="rounded-full border border-zinc-600/60 bg-zinc-800 px-2 py-0.5 text-zinc-200">
                          Status: {STATUS_LABEL[exp.status]}
                        </span>
                        <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-sky-200">
                          {SCOPE_LABEL[exp.videoType]}
                        </span>
                        <code className="rounded border border-zinc-600/60 bg-black/30 px-1.5 py-0.5 text-amber-200">
                          {exp.templateVersionTag}
                        </code>
                      </div>
                      <p className="text-sm font-semibold text-[var(--app-text)]">{exp.title}</p>
                      <p className="text-xs text-[var(--app-text-muted)]">{ev.verdictSummary}</p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-3">
                      <div className="rounded-lg border border-[var(--app-border)] bg-black/20 px-3 py-1.5 text-right text-xs">
                        <p className="text-[10px] text-[var(--app-text-muted)]">{pm.shortLabel}</p>
                        <p className="font-mono font-semibold text-[var(--app-text)]">
                          {ev.primaryBaseline != null ? `${ev.primaryBaseline.toFixed(1)}${pm.unit}` : '—'} →{' '}
                          {ev.primaryTreatment != null ? `${ev.primaryTreatment.toFixed(1)}${pm.unit}` : '—'}
                        </p>
                        <p
                          className={`font-mono text-[11px] font-semibold ${
                            ev.primaryDelta == null
                              ? 'text-[var(--app-text-muted)]'
                              : ev.primaryDelta >= exp.targetDelta
                                ? 'text-emerald-300'
                                : ev.primaryDelta < 0
                                  ? 'text-red-300'
                                  : 'text-amber-200'
                          }`}
                        >
                          {ev.primaryDelta != null
                            ? `${ev.primaryDelta >= 0 ? '+' : ''}${ev.primaryDelta.toFixed(1)} ${pm.unit}`
                            : `Ziel: +${exp.targetDelta} ${pm.unit}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedId(offen ? null : exp.id)}
                        className={LF_KNOPF}
                      >
                        {offen ? 'Schließen' : 'Auswertung'}
                      </button>
                    </div>
                  </div>

                  {/* Fortschrittsbalken bis statistische Mindestanzahl erreicht ist */}
                  <div className="mt-2.5 flex items-center gap-2 text-[11px] text-[var(--app-text-muted)]">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className={`h-full transition-all ${
                          ev.verdict === 'won'
                            ? 'bg-emerald-500'
                            : ev.verdict === 'regression'
                              ? 'bg-red-500'
                              : 'bg-sky-500'
                        }`}
                        style={{ width: `${ev.progressPct}%` }}
                      />
                    </div>
                    <span className="shrink-0 font-mono">
                      {ev.qualifiedTreatmentVideos.length}/{exp.minTreatmentVideos} qual. · {ev.pendingTreatmentVideos.length} wartend
                    </span>
                  </div>

                  {offen ? (
                    <div className="mt-3 space-y-4 border-t border-[var(--app-border)] pt-3">
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="overflow-x-auto rounded-lg border border-[var(--app-border)] bg-black/20 p-2.5">
                          <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                            Vorher vs. Nachher (Baseline n={exp.baselineMetrics.sampleSize} vs. Treatment n={ev.qualifiedTreatmentVideos.length})
                          </h4>
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[var(--app-border)] text-[10px] uppercase text-[var(--app-text-muted)]">
                              <tr>
                                <th className="py-1 pr-2">Metrik</th>
                                <th className="py-1 pr-2 text-right">Vorher</th>
                                <th className="py-1 pr-2 text-right">Nachher</th>
                                <th className="py-1 text-right">Delta</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--app-border)]/40">
                              {ev.metricDiffs.map((d) => (
                                <tr key={d.key} className={d.isPrimary ? 'bg-sky-500/10' : ''}>
                                  <td className="py-1 pr-2 font-medium text-[var(--app-text)]">
                                    {d.shortLabel}
                                    {d.isPrimary ? <span className="ml-1 text-[10px] text-sky-300">★</span> : null}
                                  </td>
                                  <td className="py-1 pr-2 text-right font-mono text-[var(--app-text-muted)]">
                                    {d.baseline != null ? `${d.baseline.toFixed(1)} ${d.unit}` : '—'}
                                  </td>
                                  <td className="py-1 pr-2 text-right font-mono text-[var(--app-text)]">
                                    {d.treatment != null ? `${d.treatment.toFixed(1)} ${d.unit}` : '—'}
                                  </td>
                                  <td
                                    className={`py-1 text-right font-mono font-semibold ${
                                      d.delta == null
                                        ? 'text-[var(--app-text-muted)]'
                                        : d.delta > 0
                                          ? 'text-emerald-300'
                                          : d.delta < 0
                                            ? 'text-red-300'
                                            : 'text-zinc-300'
                                    }`}
                                  >
                                    {d.delta != null ? `${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(1)} ${d.unit}` : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="rounded-lg border border-[var(--app-border)] bg-black/20 p-2.5">
                          <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                            Vergleichs-Chart (Baseline vs. Treatment)
                          </h4>
                          {chartData.length > 0 ? (
                            <div className="h-52 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                                  <XAxis dataKey="metric" tick={{ fill: '#a1a1aa', fontSize: 10 }} />
                                  <YAxis tick={{ fill: '#a1a1aa', fontSize: 10 }} />
                                  <Tooltip
                                    contentStyle={{
                                      backgroundColor: '#18181b',
                                      border: '1px solid rgba(255,255,255,0.12)',
                                      borderRadius: 10,
                                      fontSize: 12,
                                    }}
                                  />
                                  <Bar dataKey="Baseline" fill="#71717a" radius={[4, 4, 0, 0]} />
                                  <Bar dataKey="Treatment" fill="#10b981" radius={[4, 4, 0, 0]} />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <p className="py-10 text-center text-xs text-[var(--app-text-muted)]">Noch keine Vergleichsdaten.</p>
                          )}
                        </div>
                      </div>

                      {ev.qualifiedTreatmentVideos.length > 0 || ev.pendingTreatmentVideos.length > 0 ? (
                        <div className="rounded-lg border border-[var(--app-border)] bg-black/20 p-2.5 text-xs">
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                            Zugeordnete Test-Videos ({ev.qualifiedTreatmentVideos.length + ev.pendingTreatmentVideos.length})
                          </p>
                          <div className="space-y-1">
                            {[...ev.qualifiedTreatmentVideos, ...ev.pendingTreatmentVideos].map((v) => (
                              <div key={v.videoId} className="flex flex-wrap items-center justify-between gap-2">
                                <span className="truncate text-[var(--app-text)]">{v.title}</span>
                                <span className="shrink-0 font-mono text-[11px] text-[var(--app-text-muted)]">
                                  {v.views} Views · {v.avgViewPercentage.toFixed(1)}% ·{' '}
                                  <span
                                    className={
                                      v.analysisStatus === 'qualified' ? 'text-emerald-300' : 'text-amber-200'
                                    }
                                  >
                                    {v.analysisStatus === 'qualified' ? 'Qualifiziert' : 'Wartet'}
                                  </span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap gap-2">
                        {exp.antigravityPrompt ? (
                          <button
                            type="button"
                            onClick={() => void kopiereAntigravityPrompt(exp.antigravityPrompt)}
                            className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                          >
                            Antigravity-Prompt kopieren
                          </button>
                        ) : null}
                        {exp.status === 'planned' ? (
                          <button
                            type="button"
                            disabled={busyId === exp.id}
                            onClick={() => void statusSetzen(exp.id, 'running')}
                            className={LF_KNOPF}
                          >
                            Starten
                          </button>
                        ) : null}
                        {exp.status === 'running' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === exp.id}
                              onClick={() => void statusSetzen(exp.id, 'won')}
                              className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              Als Gewinn abschließen
                            </button>
                            <button
                              type="button"
                              disabled={busyId === exp.id}
                              onClick={() => void statusSetzen(exp.id, 'reverted')}
                              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                            >
                              Als Rückbau markieren
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          disabled={busyId === exp.id}
                          onClick={() => void experimentLoeschen(exp.id)}
                          className="ml-auto rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          Löschen
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
