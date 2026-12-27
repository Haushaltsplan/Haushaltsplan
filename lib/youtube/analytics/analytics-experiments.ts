/**
 * Deterministische Vorher/Nachher-Experiment-Engine für YouTube Analytics v3.
 * Berechnet alle 11 Mess-Metriken hart aus echten Snapshots — keine LLM-Mathematik.
 * Bewusst ohne `server-only`, damit UI und Unit-Tests identische Auswertungslogik nutzen.
 */
import { resolveAnalyticsViews } from '@/lib/youtube/analytics/analytics-aggregator'
import { bewerteDatenQualitaet } from '@/lib/youtube/analytics/analytics-config'
import type {
  AnalyticsGuardrailConfig,
  EvaluatedExperiment,
  ExperimentMetricDiff,
  ExperimentMetricKey,
  ExperimentMetricsSnapshot,
  ExperimentVerdict,
  ExperimentVideoMatch,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsExperiment,
} from '@/lib/youtube/analytics/analytics-types'

export const EXPERIMENT_METRIC_META: Record<
  ExperimentMetricKey,
  { label: string; shortLabel: string; unit: string; description: string }
> = {
  intro_retention_30s: {
    label: 'Hook-Retention bei 30 Sek.',
    shortLabel: 'Hook 30s',
    unit: '%',
    description: 'Anteil der Zuschauer, die nach 30 Sekunden noch dabei sind.',
  },
  intro_retention_60s: {
    label: 'Hook-Retention bei 60 Sek.',
    shortLabel: 'Hook 60s',
    unit: '%',
    description: 'Anteil der Zuschauer, die die erste Minute überstehen.',
  },
  chapter1_drop_pp: {
    label: 'Kapitel-1-Verlust (Δ Pp.)',
    shortLabel: 'Kap. 1 Δ',
    unit: 'Pp.',
    description: 'Prozentpunkte-Veränderung in Kapitel 1 (z. B. -41,7 → -28,0 = +13,7 Pp. besser!).',
  },
  avg_view_percentage: {
    label: 'Durchschn. Retention (%)',
    shortLabel: 'Ø Retention',
    unit: '%',
    description: 'Durchschnittlich angesehener Anteil des gesamten Videos.',
  },
  retention_midpoint_pct: {
    label: 'Retention in Video-Mitte (50 %)',
    shortLabel: 'Mitte 50%',
    unit: '%',
    description: 'Zuschauerbindung exakt bei der Hälfte der Laufzeit.',
  },
  engaged_rate_pct: {
    label: 'Engaged-Views-Quote (%)',
    shortLabel: 'Engaged-Rate',
    unit: '%',
    description: 'Anteil echter Engaged Views an allen Impressionen/Aufrufen (inkl. Autoplay).',
  },
  watch_page_share_pct: {
    label: 'Watch-Page-Anteil (%)',
    shortLabel: 'Watch-Page',
    unit: '%',
    description: 'Anteil der Wiedergaben auf der echten Watch-Page (vs. Inline-Autoplay im Feed).',
  },
  desktop_retention_pct: {
    label: 'Desktop-Retention (%)',
    shortLabel: 'Desktop Ret.',
    unit: '%',
    description: 'Durchschnittliche Zuschauerbindung auf Desktop-Geräten.',
  },
  mobile_retention_pct: {
    label: 'Mobile-Retention (%)',
    shortLabel: 'Mobile Ret.',
    unit: '%',
    description: 'Durchschnittliche Zuschauerbindung auf Smartphones.',
  },
  sub_conversion_pct: {
    label: 'Abo-Konversionsrate (%)',
    shortLabel: 'Abo-Konv.',
    unit: '%',
    description: 'Gewonnene Abonnenten geteilt durch Aufrufe.',
  },
  impressions_ctr_pct: {
    label: 'Studio-CTR (%)',
    shortLabel: 'CTR',
    unit: '%',
    description: 'Klickrate der Impressionen (aus YouTube Studio CSV/Eingabe).',
  },
}

const CORE_GUARDRAIL_KEYS: ExperimentMetricKey[] = [
  'intro_retention_30s',
  'intro_retention_60s',
  'chapter1_drop_pp',
  'avg_view_percentage',
  'engaged_rate_pct',
  'watch_page_share_pct',
  'desktop_retention_pct',
  'mobile_retention_pct',
  'sub_conversion_pct',
]

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function avgOrNull(values: Array<number | null | undefined>): number | null {
  const clean = values.filter((v): v is number => v != null && Number.isFinite(v))
  if (clean.length === 0) return null
  return round2(clean.reduce((acc, v) => acc + v, 0) / clean.length)
}

/** Berechnet alle 11 Experiment-Metriken deterministisch aus einer Videomenge. */
export function berechneMetrikSnapshotFuerVideos(
  items: VideoWithLatestSnapshot[],
): ExperimentMetricsSnapshot {
  const valid = items.filter((i) => i.latestSnapshot != null)
  if (valid.length === 0) {
    return {
      sampleSize: 0,
      intro_retention_30s: null,
      intro_retention_60s: null,
      chapter1_drop_pp: null,
      avg_view_percentage: null,
      retention_midpoint_pct: null,
      engaged_rate_pct: null,
      watch_page_share_pct: null,
      desktop_retention_pct: null,
      mobile_retention_pct: null,
      sub_conversion_pct: null,
      impressions_ctr_pct: null,
    }
  }

  return {
    sampleSize: valid.length,
    intro_retention_30s: avgOrNull(valid.map((i) => i.latestSnapshot!.hookMetrics?.retention30sPct ?? null)),
    intro_retention_60s: avgOrNull(valid.map((i) => i.latestSnapshot!.hookMetrics?.retention60sPct ?? null)),
    chapter1_drop_pp: avgOrNull(
      valid.map((i) => {
        const ch1 = i.latestSnapshot!.chaptersAnalysis.find((c) => c.index === 1)
        return ch1 ? ch1.retentionDeltaPctPoints : null
      }),
    ),
    avg_view_percentage: avgOrNull(valid.map((i) => i.latestSnapshot!.averageViewPercentage)),
    retention_midpoint_pct: avgOrNull(valid.map((i) => i.latestSnapshot!.hookMetrics?.retentionMidpointPct ?? null)),
    engaged_rate_pct: avgOrNull(
      valid.map((i) => {
        const s = i.latestSnapshot!
        const av = resolveAnalyticsViews(s)
        return s.engagedViews != null && av > 0 ? (s.engagedViews / av) * 100 : null
      }),
    ),
    watch_page_share_pct: avgOrNull(
      valid.map((i) => {
        const locs = i.latestSnapshot!.playbackLocations
        if (!locs.length) return null
        const watch = locs.find((l) => l.locationType.toUpperCase() === 'WATCH')
        return watch ? watch.sharePct : 0
      }),
    ),
    desktop_retention_pct: avgOrNull(
      valid.map((i) => {
        const dev = i.latestSnapshot!.deviceTypes.find((d) => d.deviceType.toUpperCase() === 'DESKTOP')
        return dev ? dev.avgViewPercentage : null
      }),
    ),
    mobile_retention_pct: avgOrNull(
      valid.map((i) => {
        const dev = i.latestSnapshot!.deviceTypes.find((d) => d.deviceType.toUpperCase() === 'MOBILE')
        return dev ? dev.avgViewPercentage : null
      }),
    ),
    sub_conversion_pct: avgOrNull(
      valid.map((i) => {
        const s = i.latestSnapshot!
        const av = resolveAnalyticsViews(s)
        return av > 0 ? (s.subscribersGained / av) * 100 : null
      }),
    ),
    impressions_ctr_pct: avgOrNull(valid.map((i) => i.latestSnapshot!.impressionsCtr)),
  }
}

/**
 * Bewertet ein Experiment strikt gegen die eingefrorene Baseline und die statistischen Leitplanken.
 * Treatment-Zuordnung:
 *  1. Expliziter `template_version`-Tag (exakt, case-insensitive)
 *  2. ODER ungetaggte Videos desselben Formats, die nach `startedAt` veröffentlicht wurden.
 */
export function bewerteExperiment(
  experiment: YoutubeAnalyticsExperiment,
  allVideos: VideoWithLatestSnapshot[],
  config: AnalyticsGuardrailConfig,
): EvaluatedExperiment {
  const baselineSet = new Set(experiment.baselineVideoIds)
  const targetTag = experiment.templateVersionTag.trim().toLowerCase()
  const startedMs = Date.parse(experiment.startedAt)

  const qualifiedItems: VideoWithLatestSnapshot[] = []
  const qualifiedTreatmentVideos: ExperimentVideoMatch[] = []
  const pendingTreatmentVideos: ExperimentVideoMatch[] = []

  for (const item of allVideos) {
    if (baselineSet.has(item.video.videoId)) continue
    if (experiment.videoType !== 'all' && item.video.videoType !== experiment.videoType) continue

    const videoTag = item.video.templateVersion?.trim().toLowerCase() || ''
    const pubMs = Date.parse(item.video.publishedAt)

    let matchReason: 'template_tag' | 'date_window' | null = null
    if (targetTag && videoTag === targetTag) {
      matchReason = 'template_tag'
    } else if (!videoTag && Number.isFinite(startedMs) && Number.isFinite(pubMs) && pubMs >= startedMs) {
      matchReason = 'date_window'
    }
    if (!matchReason) continue

    const snap = item.latestSnapshot
    const quality = snap
      ? bewerteDatenQualitaet(
          { videoAgeHours: snap.videoAgeHours, views: snap.views, engagedViews: snap.engagedViews },
          config,
        )
      : { analysisStatus: 'insufficient_data' as const, insufficientReason: 'Noch kein Snapshot' }

    const entry: ExperimentVideoMatch = {
      videoId: item.video.videoId,
      title: item.video.title,
      publishedAt: item.video.publishedAt,
      views: snap?.views ?? 0,
      avgViewPercentage: snap?.averageViewPercentage ?? 0,
      templateVersion: item.video.templateVersion,
      matchReason,
      analysisStatus: quality.analysisStatus,
      insufficientReason: quality.insufficientReason,
    }

    if (quality.analysisStatus === 'qualified') {
      qualifiedItems.push(item)
      qualifiedTreatmentVideos.push(entry)
    } else {
      pendingTreatmentVideos.push(entry)
    }
  }

  const treatmentMetrics = berechneMetrikSnapshotFuerVideos(qualifiedItems)
  const pk = experiment.primaryMetric
  const primaryBaseline = experiment.baselineMetrics[pk] ?? null
  const primaryTreatment = treatmentMetrics[pk] ?? null
  const primaryDelta =
    primaryBaseline != null && primaryTreatment != null ? round2(primaryTreatment - primaryBaseline) : null

  const diffKeys = [pk, ...CORE_GUARDRAIL_KEYS.filter((k) => k !== pk)]
  const metricDiffs: ExperimentMetricDiff[] = diffKeys.map((key) => {
    const meta = EXPERIMENT_METRIC_META[key]
    const b = experiment.baselineMetrics[key] ?? null
    const t = treatmentMetrics[key] ?? null
    return {
      key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      unit: meta.unit,
      baseline: b,
      treatment: t,
      delta: b != null && t != null ? round2(t - b) : null,
      isPrimary: key === pk,
    }
  })

  const minReq = Math.max(1, experiment.minTreatmentVideos)
  const progressPct = Math.min(100, Math.round((qualifiedTreatmentVideos.length / minReq) * 100))

  let verdict: ExperimentVerdict = 'waiting_for_data'
  let verdictSummary = ''
  const meta = EXPERIMENT_METRIC_META[pk]

  if (qualifiedTreatmentVideos.length < minReq) {
    const fehlt = minReq - qualifiedTreatmentVideos.length
    verdict = 'waiting_for_data'
    verdictSummary = `${qualifiedTreatmentVideos.length}/${minReq} qualifizierte Test-Videos (noch ${fehlt} nötig; ${pendingTreatmentVideos.length} warten noch auf >=${config.minAgeHours} Std. / >=${config.minViews} Views).`
  } else if (primaryBaseline == null || primaryTreatment == null || primaryDelta == null) {
    verdict = 'waiting_for_data'
    verdictSummary = `Es fehlen Vergleichsdaten für „${meta.label}“ in Baseline oder Treatment.`
  } else if (primaryDelta >= experiment.targetDelta) {
    verdict = 'won'
    verdictSummary = `Verbesserung bestätigt: ${meta.shortLabel} stieg um +${primaryDelta.toFixed(2)} ${meta.unit} (Ziel: +${experiment.targetDelta} ${meta.unit}).`
  } else if (primaryDelta <= -Math.max(1.5, Math.abs(experiment.targetDelta) * 0.5)) {
    verdict = 'regression'
    verdictSummary = `Rückschritt erkannt: ${meta.shortLabel} fiel um ${primaryDelta.toFixed(2)} ${meta.unit}. Änderung prüfen oder zurückrollen.`
  } else {
    verdict = 'inconclusive'
    verdictSummary = `Noch nicht eindeutig: ${meta.shortLabel} liegt bei ${primaryDelta >= 0 ? '+' : ''}${primaryDelta.toFixed(2)} ${meta.unit} (Ziel: +${experiment.targetDelta} ${meta.unit}).`
  }

  return {
    experiment,
    treatmentMetrics,
    qualifiedTreatmentVideos,
    pendingTreatmentVideos,
    primaryBaseline,
    primaryTreatment,
    primaryDelta,
    metricDiffs,
    progressPct,
    verdict,
    verdictSummary,
  }
}
