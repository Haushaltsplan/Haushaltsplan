/**
 * Deterministische Export-Funktionen für YouTube Analytics (Daten, KI-Vorschläge, Komplett-Paket,
 * CSV-Tabelle & Einzelvideo-Export) zur Weitergabe an externe KIs (z. B. ChatGPT, Claude, Gemini).
 *
 * Bewusst ohne `server-only`, damit Client-UI und Unit-Tests identische Formatter nutzen.
 * Rechnet nichts neu und erfindet keine Kennzahlen — formatiert ausschließlich vorhandene Aggregate.
 */
import { VIDEO_TYPE_LABELS, formatTimestampSekunden } from '@/lib/youtube/analytics/analytics-config'
import { EXPERIMENT_METRIC_META } from '@/lib/youtube/analytics/analytics-experiments'
import type {
  EvaluatedExperiment,
  FormatAggregation,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsDashboardData,
  YoutubeAnalyticsReport,
  YoutubeAnalyticsSnapshot,
} from '@/lib/youtube/analytics/analytics-types'
import {
  baueAntigravityPrompt,
  formatiereTemplateVersionTag,
  normalisiereExperimentMetricKey,
} from '@/lib/youtube/analytics/codebase-targets'

function mdCell(value: string | null | undefined): string {
  if (value == null) return '—'
  const cleaned = String(value).replace(/\r?\n/g, ' ').replace(/\|/g, '/').trim()
  return cleaned || '—'
}

function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return digits === 0 ? String(Math.round(n)) : n.toFixed(digits)
}

function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n.toFixed(digits)}%`
}

function escapeCsvCell(value: unknown): string {
  if (value == null) return ''
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatExportDateSlug(isoOrDate?: string | Date): string {
  const d =
    isoOrDate instanceof Date
      ? isoOrDate
      : typeof isoOrDate === 'string'
        ? new Date(isoOrDate)
        : new Date()
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10)
  return d.toISOString().slice(0, 10)
}

function fmtSigned(n: number | null | undefined, digits = 1, unit = ''): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(digits)}${unit}`
}

function buildCompactExperimentSummary(exp: EvaluatedExperiment) {
  const pm = EXPERIMENT_METRIC_META[exp.experiment.primaryMetric]
  return {
    id: exp.experiment.id,
    title: exp.experiment.title,
    status: exp.experiment.status,
    verdict: exp.verdict,
    videoType: exp.experiment.videoType,
    templateVersionTag: exp.experiment.templateVersionTag,
    primaryMetric: exp.experiment.primaryMetric,
    primaryMetricLabel: pm.shortLabel,
    unit: pm.unit,
    baseline: exp.primaryBaseline,
    treatment: exp.primaryTreatment,
    delta: exp.primaryDelta,
    targetDelta: exp.experiment.targetDelta,
    qualifiedTreatmentCount: exp.qualifiedTreatmentVideos.length,
    pendingTreatmentCount: exp.pendingTreatmentVideos.length,
    minTreatmentVideos: exp.experiment.minTreatmentVideos,
    verdictSummary: exp.verdictSummary,
  }
}

function renderFormatSectionMarkdown(f: FormatAggregation): string[] {
  const lines: string[] = [
    `### Format: ${f.label} (${f.videoCount} qualifizierte Videos)`,
    '',
  ]

  const funnelParts = [
    f.introRetention15sPct != null ? `15s: **${fmtPct(f.introRetention15sPct)}**` : null,
    f.introRetention30sPct != null ? `30s: **${fmtPct(f.introRetention30sPct)}**` : null,
    f.introRetention60sPct != null ? `60s: **${fmtPct(f.introRetention60sPct)}**` : null,
    f.retentionMidpointPct != null ? `50%: **${fmtPct(f.retentionMidpointPct)}**` : null,
    f.retentionEndPct != null ? `Ende: **${fmtPct(f.retentionEndPct)}**` : null,
  ].filter(Boolean)

  if (funnelParts.length > 0 || f.avgRelativeRetentionPct != null) {
    lines.push(
      `- **Hook-Trichter:** ${funnelParts.length > 0 ? funnelParts.join(' → ') : '—'}${f.avgRelativeRetentionPct != null ? ` · Ø Rel. Performance: **${fmtPct(f.avgRelativeRetentionPct, 0)}**` : ''}`,
      '',
    )
  }

  if (f.chapterHeatmap.length > 0) {
    lines.push('**Kapitel-Heatmap:**', '')
    lines.push('| # | Typisches Kapitel | Videos | Start % | Ende % | Δ Pp. | Rel. % | Rewatches |')
    lines.push('|---:|---|---:|---:|---:|---:|---:|---:|')
    for (const ch of f.chapterHeatmap) {
      lines.push(
        `| K${ch.index} | ${mdCell(ch.typicalTitle)} | ${ch.sampleCount} | ${fmtPct(ch.avgStartWatchPct)} | ${fmtPct(ch.avgEndWatchPct)} | ${fmtSigned(ch.avgDeltaPctPoints, 1)} | ${fmtPct(ch.avgRelativePct, 0)} | ${ch.totalRewatchSpikes} |`,
      )
    }
    lines.push('')
  }

  if (f.recurringDropZones.length > 0) {
    lines.push('**Wiederkehrende Drop-Zonen:**', '')
    for (const dz of f.recurringDropZones) {
      lines.push(
        `- ${dz.startPct}%–${dz.endPct}% (${formatTimestampSekunden(dz.avgStartSec)}–${formatTimestampSekunden(dz.avgEndSec)}): **-${dz.avgDropPctPoints.toFixed(1)} Pp.** (${dz.affectedVideoCount} Videos: ${dz.affectedVideoIds.join(', ')})`,
      )
    }
    lines.push('')
  }

  if (f.recurringSpikes.length > 0) {
    lines.push('**Wiederkehrende Rewatch-Spikes:**', '')
    for (const sp of f.recurringSpikes) {
      lines.push(
        `- ~${sp.pctOfVideo}% (${formatTimestampSekunden(sp.avgTimestampSec)}): **+${sp.avgDeltaPctPoints.toFixed(1)} Pp.** (${sp.affectedVideoCount} Videos: ${sp.affectedVideoIds.join(', ')})`,
      )
    }
    lines.push('')
  }

  if (f.templateVersionComparison.length > 0) {
    lines.push('**Template-Versionen im Vergleich:**', '')
    lines.push('| Template | Midroll-CTA | Videos | Ø Aufrufe | Ø Retention | Ø Abo-Konv. | Ø CTR |')
    lines.push('|---|---|---:|---:|---:|---:|---:|')
    for (const tv of f.templateVersionComparison) {
      const midroll = tv.hasMidrollCta === true ? 'Ja' : tv.hasMidrollCta === false ? 'Nein' : '—'
      lines.push(
        `| ${mdCell(tv.templateVersion)} | ${midroll} | ${tv.videoCount} | ${fmtNum(tv.avgViews)} | ${fmtPct(tv.avgViewPercentage)} | ${fmtPct(tv.avgSubConversionPct, 2)} | ${fmtPct(tv.avgCtrPct, 2)} |`,
      )
    }
    lines.push('')
  }

  if (f.avgRetentionBuckets.length > 0) {
    lines.push('**Ø Retention-Kurve (5%-Schritte):**', '')
    lines.push('| Position | Ø Watch % | Ø Rel. % | n |')
    lines.push('|---:|---:|---:|---:|')
    for (const b of f.avgRetentionBuckets) {
      lines.push(`| ${b.pctOfVideo}% | ${fmtPct(b.avgWatchPct)} | ${fmtPct(b.avgRelativePct, 0)} | ${b.sampleSize} |`)
    }
    lines.push('')
  }

  const compactSplits: string[] = []
  if (f.trafficSourceBreakdown.length > 0) {
    compactSplits.push(
      `- **Traffic:** ${f.trafficSourceBreakdown
        .slice(0, 6)
        .map((t) => `${mdCell(t.label)} (${t.sourceType}) ${fmtPct(t.sharePct)}`)
        .join(' · ')}`,
    )
  }
  if (f.deviceBreakdown.length > 0) {
    compactSplits.push(
      `- **Geräte:** ${f.deviceBreakdown
        .slice(0, 5)
        .map((d) => `${mdCell(d.label)} ${fmtPct(d.sharePct)} (Ret. ${fmtPct(d.avgViewPercentage)})`)
        .join(' · ')}`,
    )
  }
  if (f.subscribedBreakdown.length > 0) {
    compactSplits.push(
      `- **Abo-Status:** ${f.subscribedBreakdown
        .map((s) => `${mdCell(s.label)} ${fmtPct(s.sharePct)} (Ret. ${fmtPct(s.avgViewPercentage)})`)
        .join(' · ')}`,
    )
  }
  if (f.playbackLocationBreakdown.length > 0) {
    compactSplits.push(
      `- **Wiedergabeorte:** ${f.playbackLocationBreakdown
        .slice(0, 5)
        .map((p) => `${mdCell(p.label)} ${fmtPct(p.sharePct)}`)
        .join(' · ')}`,
    )
  }
  if (f.countryBreakdown.length > 0) {
    compactSplits.push(
      `- **Top-Länder:** ${f.countryBreakdown
        .slice(0, 6)
        .map((c) => `${mdCell(c.label)} ${fmtPct(c.sharePct)} (Ret. ${fmtPct(c.avgViewPercentage, 0)})`)
        .join(' · ')}`,
    )
  }
  if (f.topSearchTerms.length > 0) {
    compactSplits.push(
      `- **Top-Suchbegriffe:** ${f.topSearchTerms
        .slice(0, 10)
        .map((st) => `${mdCell(st.term)} (${st.views})`)
        .join(', ')}`,
    )
  }
  if (compactSplits.length > 0) {
    lines.push(...compactSplits, '')
  }

  return lines
}

function renderExperimentsMarkdown(experiments: EvaluatedExperiment[], heading: string): string[] {
  if (experiments.length === 0) return []
  const lines: string[] = [
    heading,
    '',
    '| Experiment | Status | Verdict | Format | Template-Tag | Primärmetrik | Baseline → Treatment | Δ (Ziel) | Qual./Wartend |',
    '|---|---|---|---|---|---|---|---|---|',
  ]
  for (const ev of experiments) {
    const exp = ev.experiment
    const pm = EXPERIMENT_METRIC_META[exp.primaryMetric]
    const bTxt = ev.primaryBaseline != null ? `${ev.primaryBaseline.toFixed(1)}${pm.unit}` : '—'
    const tTxt = ev.primaryTreatment != null ? `${ev.primaryTreatment.toFixed(1)}${pm.unit}` : '—'
    const dTxt =
      ev.primaryDelta != null
        ? `${fmtSigned(ev.primaryDelta, 1, pm.unit)} (Ziel ${fmtSigned(exp.targetDelta, 1, pm.unit)})`
        : `— (Ziel ${fmtSigned(exp.targetDelta, 1, pm.unit)})`
    lines.push(
      `| ${mdCell(exp.title)} | ${exp.status} | ${ev.verdict} | ${exp.videoType} | \`${mdCell(exp.templateVersionTag)}\` | ${mdCell(pm.shortLabel)} | ${bTxt} → ${tTxt} | ${dTxt} | ${ev.qualifiedTreatmentVideos.length}/${exp.minTreatmentVideos} (${ev.pendingTreatmentVideos.length} wartend) |`,
    )
  }
  lines.push('')
  for (const ev of experiments) {
    lines.push(`- **${mdCell(ev.experiment.title)}:** ${ev.verdictSummary}`)
  }
  lines.push('')
  return lines
}

function buildDataBriefingHeader(): string[] {
  return [
    '> **Briefing für externe KI-Analyse (Zweitmeinung):**',
    '> - **Kanal:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> - **YouTube-API-v2-Mapping:** `SUBSCRIBER` umfasst Startseite/Browse-Features & Abo-Feed; `RELATED_VIDEO` entspricht „Vorgeschlagen (Suggested)“.',
    '> - **Deine Aufgabe:** Analysiere die folgenden harten, deterministisch berechneten Kennzahlen. Erfinde keine fehlenden Werte (z. B. CTR, falls `—`). Diagnostiziere die größten Hebel bei Hook, Retention, Kapiteln, Traffic und Packaging, weise auf blinde Flecken hin und empfiehl die **Top 3–5 konkreten Maßnahmen** inkl. klarer Zielmetrik.',
    '',
  ]
}

function buildProposalsBriefingHeader(): string[] {
  return [
    '> **Briefing für externe KI-Beratung (Review der bestehenden KI-Vorschläge):**',
    '> - **Kanal:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> - **Deine Aufgabe:** Prüfe die folgenden KI-generierten Diagnosen und Änderungsvorschläge kritisch:',
    '>   1. Folgen die Schlussfolgerungen sauber aus den genannten Kennzahlen — oder gibt es Fehlschlüsse / Overfitting?',
    '>   2. Ordne die Vorschläge nach echtem YouTube-Hebel (Priorisierung).',
    '>   3. Welche Vorschläge sind riskant, unnötig oder fehlen komplett?',
    '>   4. Schärfe die besten 2–3 Maßnahmen zu konkreten, testbaren Schritten.',
    '',
  ]
}

function buildCombinedBriefingHeader(): string[] {
  return [
    '> **Briefing für externe KI-Zweitmeinung (Komplett-Paket: Daten + KI-Vorschläge):**',
    '> - **Kanal:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> - **YouTube-API-v2-Mapping:** `SUBSCRIBER` umfasst Startseite/Browse-Features & Abo-Feed; `RELATED_VIDEO` entspricht „Vorgeschlagen (Suggested)“.',
    '> - **Deine Aufgabe:**',
    '>   1. Prüfe zuerst Teil A (die harten Analytics-Daten) unabhängig — was sind aus deiner Sicht die wichtigsten Engpässe?',
    '>   2. Bewerte anschließend Teil B (die bestehenden KI-Vorschläge) kritisch: Welche stimmen, welche sind zu schwach/riskant, welche blinden Flecken fehlen?',
    '>   3. Liefere zum Schluss eine priorisierte Top-3-Roadmap mit klarer Zielmetrik und Begründung.',
    '',
  ]
}

/** Exportiert ausschließlich die deterministischen Analytics-Daten (ohne KI-Vorschläge). */
export function baueAnalyticsDatenMarkdown(
  data: YoutubeAnalyticsDashboardData,
  opts?: { includeBriefingHeader?: boolean },
): string {
  const dateSlug = formatExportDateSlug()
  const lines: string[] = [`# YouTube Analytics Daten-Export — ${dateSlug}`, '']

  if (opts?.includeBriefingHeader !== false) {
    lines.push(...buildDataBriefingHeader())
  }

  // 1. Leitplanken & Daten-Überblick
  const byTypeText = (Object.entries(data.stats.byType) as Array<[keyof typeof VIDEO_TYPE_LABELS, number]>)
    .filter(([, count]) => count > 0)
    .map(([k, count]) => `${VIDEO_TYPE_LABELS[k] ?? k}: ${count}`)
    .join(' · ')

  lines.push(
    '## 1. Leitplanken & Daten-Überblick',
    '',
    `- **Min. Video-Alter:** ${data.config.minAgeHours} Std.`,
    `- **Min. Aufrufe:** ${data.config.minViews}`,
    `- **Drop-/Spike-Schwellen:** Drop ≥ ${data.config.dropThresholdPctPoints} Pp. · Spike ≥ ${data.config.spikeThresholdPctPoints} Pp.`,
    `- **Videos gesamt:** ${data.stats.totalVideos} (**${data.stats.qualifiedVideos} qualifiziert**, **${data.stats.insufficientVideos} ausgeschlossen / \`insufficient_data\`**)`,
    `- **Verteilung nach Format:** ${byTypeText || 'Keine Videos'}`,
    '',
  )

  // 2. Kanal-KPIs (28 Tage)
  lines.push('## 2. Kanal-KPIs (28 Tage)', '')
  const ch = data.channelSnapshot
  if (!ch) {
    lines.push('_Noch kein Kanal-Snapshot vorhanden._', '')
  } else {
    const engagedRate = ch.engagedViews != null && ch.views > 0 ? (ch.engagedViews / ch.views) * 100 : null
    const netSubs = ch.subscribersGained - ch.subscribersLost
    lines.push(
      `- **Kanal:** ${mdCell(ch.channelTitle ?? ch.channelId)} · Zeitraum: ${ch.windowDays} Tage · Stand: ${formatExportDateSlug(ch.capturedAt)}`,
      `- **Aufrufe:** ${fmtNum(ch.views)} · **Engaged Views:** ${fmtNum(ch.engagedViews)} (${fmtPct(engagedRate)})`,
      `- **Watchtime:** ${fmtNum(ch.estimatedMinutesWatched / 60, 1)} Std. (${fmtNum(ch.estimatedMinutesWatched)} Min.)`,
      `- **Ø Retention:** ${fmtPct(ch.averageViewPercentage)} · **Ø Wiedergabedauer:** ${formatTimestampSekunden(ch.averageViewDuration)}`,
      `- **Interaktionen:** Likes ${fmtNum(ch.likes)} · Kommentare ${fmtNum(ch.comments)} · Shares ${fmtNum(ch.shares)} · Playlist-Adds ${fmtNum(ch.playlistAdds)}`,
      `- **Abonnenten (Zeitraum):** +${fmtNum(ch.subscribersGained)} / -${fmtNum(ch.subscribersLost)} (Netto: ${netSubs >= 0 ? '+' : ''}${netSubs})`,
      `- **Kanal-Gesamtstand:** ${fmtNum(ch.totalSubscribers)} Abos · ${fmtNum(ch.totalVideos)} Videos`,
      '',
    )

    if (ch.trafficSources.length > 0) {
      lines.push('### Traffic-Quellen (28 T.)', '')
      lines.push('| Quelle | API-Key | Aufrufe | Watchtime (Min.) | Anteil |')
      lines.push('|---|---|---:|---:|---:|')
      for (const t of ch.trafficSources) {
        lines.push(`| ${mdCell(t.label)} | \`${t.sourceType}\` | ${fmtNum(t.views)} | ${fmtNum(t.watchTimeMinutes)} | ${fmtPct(t.sharePct)} |`)
      }
      lines.push('')
    }

    if (ch.deviceTypes.length > 0) {
      lines.push('### Gerätetypen (28 T.)', '')
      lines.push('| Gerät | Aufrufe | Anteil | Ø Dauer | Ø Retention |')
      lines.push('|---|---:|---:|---:|---:|')
      for (const d of ch.deviceTypes) {
        lines.push(
          `| ${mdCell(d.label)} | ${fmtNum(d.views)} | ${fmtPct(d.sharePct)} | ${formatTimestampSekunden(d.avgViewDuration)} | ${fmtPct(d.avgViewPercentage)} |`,
        )
      }
      lines.push('')
    }

    if (ch.subscribedStatus.length > 0) {
      lines.push('### Abonnenten vs. Nicht-Abonnenten (28 T.)', '')
      lines.push('| Status | Aufrufe | Anteil | Ø Dauer | Ø Retention |')
      lines.push('|---|---:|---:|---:|---:|')
      for (const s of ch.subscribedStatus) {
        lines.push(
          `| ${mdCell(s.label)} | ${fmtNum(s.views)} | ${fmtPct(s.sharePct)} | ${formatTimestampSekunden(s.avgViewDuration)} | ${fmtPct(s.avgViewPercentage)} |`,
        )
      }
      lines.push('')
    }

    if (ch.playbackLocations.length > 0) {
      lines.push('### Wiedergabeorte (28 T.)', '')
      lines.push('| Wiedergabeort | Aufrufe | Anteil | Watchtime (Min.) |')
      lines.push('|---|---:|---:|---:|')
      for (const p of ch.playbackLocations) {
        lines.push(`| ${mdCell(p.label)} | ${fmtNum(p.views)} | ${fmtPct(p.sharePct)} | ${fmtNum(p.watchTimeMinutes)} |`)
      }
      lines.push('')
    }

    if (ch.countries.length > 0) {
      lines.push('### Top-Länder (28 T.)', '')
      lines.push('| Land | Aufrufe | Anteil | Ø Retention |')
      lines.push('|---|---:|---:|---:|')
      for (const c of ch.countries.slice(0, 10)) {
        lines.push(`| ${mdCell(c.label)} (${c.countryCode}) | ${fmtNum(c.views)} | ${fmtPct(c.sharePct)} | ${fmtPct(c.avgViewPercentage)} |`)
      }
      lines.push('')
    }

    if (ch.operatingSystems.length > 0 || ch.demographics.length > 0) {
      lines.push('### Betriebssysteme & Demografie (28 T.)', '')
      if (ch.operatingSystems.length > 0) {
        lines.push(
          `- **Betriebssysteme:** ${ch.operatingSystems
            .slice(0, 8)
            .map((o) => `${mdCell(o.label)} ${fmtPct(o.sharePct)}`)
            .join(' · ')}`,
        )
      }
      if (ch.demographics.length > 0) {
        lines.push(
          `- **Demografie:** ${ch.demographics
            .slice(0, 10)
            .map((d) => `${mdCell(d.ageGroup)}/${mdCell(d.gender)} ${fmtPct(d.viewerPercentage)}`)
            .join(' · ')}`,
        )
      }
      lines.push('')
    }

    if (ch.topSearchTerms.length > 0) {
      lines.push('### Top YouTube-Suchbegriffe (28 T.)', '')
      lines.push('| Suchbegriff | Aufrufe | Anteil |')
      lines.push('|---|---:|---:|')
      for (const t of ch.topSearchTerms.slice(0, 15)) {
        lines.push(`| ${mdCell(t.term)} | ${fmtNum(t.views)} | ${fmtPct(t.sharePct)} |`)
      }
      lines.push('')
    }

    if (ch.topSuggestedSources.length > 0) {
      lines.push('### Top Vorschlagende Videos / Suggested (28 T.)', '')
      lines.push('| Video-ID | Titel | Kanal | Aufrufe | Anteil |')
      lines.push('|---|---|---|---:|---:|')
      for (const s of ch.topSuggestedSources.slice(0, 10)) {
        lines.push(
          `| \`${mdCell(s.sourceVideoId)}\` | ${mdCell(s.title)} | ${mdCell(s.channelTitle)} | ${fmtNum(s.views)} | ${fmtPct(s.sharePct)} |`,
        )
      }
      lines.push('')
    }

    if (ch.topExternalSources.length > 0) {
      lines.push('### Externe Referrer (28 T.)', '')
      lines.push('| Quelle | Aufrufe | Anteil |')
      lines.push('|---|---:|---:|')
      for (const e of ch.topExternalSources.slice(0, 10)) {
        lines.push(`| ${mdCell(e.source)} | ${fmtNum(e.views)} | ${fmtPct(e.sharePct)} |`)
      }
      lines.push('')
    }

    if (ch.dailyTrend.length > 0) {
      lines.push('### Tagesverlauf (28 T.)', '')
      lines.push('| Datum | Aufrufe | Engaged | Watchtime (Min.) | Netto-Abos |')
      lines.push('|---|---:|---:|---:|---:|')
      for (const d of ch.dailyTrend) {
        lines.push(
          `| ${d.date} | ${fmtNum(d.views)} | ${fmtNum(d.engagedViews)} | ${fmtNum(d.watchTimeMinutes)} | ${d.netSubscribers >= 0 ? '+' : ''}${d.netSubscribers} |`,
        )
      }
      lines.push('')
    }
  }

  // 3. Kanalübergreifende Format-Aggregate
  lines.push('## 3. Kanalübergreifende Format-Aggregate (qualifizierte Videos)', '')
  if (data.channelAggregation.formats.length === 0) {
    lines.push('_Keine qualifizierten Videos über den statistischen Leitplanken vorhanden._', '')
  } else {
    lines.push(
      '| Format | Videos | Ø Aufrufe | Engaged-Rate | Ø Retention | Ø Dauer | Like-Rate | Share-Rate | Abo-Konv. | Ø CTR (Abdeckung) |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    )
    for (const f of data.channelAggregation.formats) {
      const ctrTxt =
        f.avgCtrPct != null
          ? `${f.avgCtrPct.toFixed(2)}% (${f.ctrCoverageCount}/${f.videoCount})`
          : `— (0/${f.videoCount})`
      lines.push(
        `| ${f.label} | ${f.videoCount} | ${fmtNum(f.avgViews)} | ${fmtPct(f.avgEngagedRatePct)} | ${fmtPct(f.avgViewPercentage)} | ${formatTimestampSekunden(f.avgViewDurationSec)} | ${fmtPct(f.avgLikeRatePct, 2)} | ${fmtPct(f.avgShareRatePct, 2)} | ${fmtPct(f.avgSubConversionPct, 2)} | ${ctrTxt} |`,
      )
    }
    lines.push('')

    for (const f of data.channelAggregation.formats) {
      lines.push(...renderFormatSectionMarkdown(f))
    }
  }

  // 4. Alle Videos (Einzelübersicht)
  lines.push('## 4. Alle Videos (Einzelübersicht)', '')
  if (data.videos.length === 0) {
    lines.push('_Keine Videos gespeichert._', '')
  } else {
    lines.push(
      '| Datum | Format | Status | Titel | Länge | Views | Engaged % | Retention % | 15s / 30s / 60s | Abo-Konv. | CTR | Template | Top-Drop | Notiz |',
      '|---|---|---|---|---:|---:|---:|---:|---|---:|---:|---|---|---|',
    )
    for (const item of data.videos) {
      const { video, latestSnapshot: s } = item
      const engRate = s && s.engagedViews != null && s.views > 0 ? (s.engagedViews / s.views) * 100 : null
      const subConv = s && s.views > 0 ? (s.subscribersGained / s.views) * 100 : null
      const h = s?.hookMetrics ?? null
      const hookStr = h ? `${fmtPct(h.retention15sPct, 0)} / ${fmtPct(h.retention30sPct, 0)} / ${fmtPct(h.retention60sPct, 0)}` : '—'
      const topDrop =
        s && s.detectedDrops.length > 0
          ? s.detectedDrops.slice().sort((a, b) => b.dropPctPoints - a.dropPctPoints)[0]!
          : null
      const dropStr = topDrop
        ? `${formatTimestampSekunden(topDrop.startSec)}–${formatTimestampSekunden(topDrop.endSec)} (-${topDrop.dropPctPoints.toFixed(1)} Pp.)`
        : '—'
      const statusStr = s?.analysisStatus === 'qualified' ? 'qualifiziert' : 'insufficient'
      lines.push(
        `| ${formatExportDateSlug(video.publishedAt)} | ${VIDEO_TYPE_LABELS[video.videoType] ?? video.videoType} | ${statusStr} | ${mdCell(video.title)} | ${formatTimestampSekunden(video.durationSeconds)} | ${fmtNum(s?.views)} | ${fmtPct(engRate)} | ${fmtPct(s?.averageViewPercentage)} | ${hookStr} | ${fmtPct(subConv, 2)} | ${fmtPct(s?.impressionsCtr, 2)} | ${mdCell(video.templateVersion)} | ${dropStr} | ${mdCell(video.customNotes)} |`,
      )
    }
    lines.push('')
  }

  // 5. Experimente
  if (data.experiments.length > 0) {
    lines.push(...renderExperimentsMarkdown(data.experiments, '## 5. Laufende & abgeschlossene Experimente (Vorher vs. Nachher)'))
  }

  return lines.join('\n').trimEnd() + '\n'
}

/** Exportiert ausschließlich die Muster & Änderungsvorschläge eines KI-Reports. */
export function baueVorschlaegeMarkdown(
  report: YoutubeAnalyticsReport,
  opts?: { includeBriefingHeader?: boolean; experiments?: EvaluatedExperiment[] },
): string {
  const lines: string[] = [`# YouTube Analytics KI-Vorschläge — ${report.reportDate}`, '']

  if (opts?.includeBriefingHeader !== false) {
    lines.push(...buildProposalsBriefingHeader())
  }

  lines.push(
    '## Report-Metadaten',
    '',
    `- **Report-Datum:** ${report.reportDate}`,
    `- **Format-Filter:** ${report.videoTypeFilter}`,
    `- **Leitplanken:** Min. Alter ${report.configMinAgeHours} Std. · Min. Aufrufe ${report.configMinViews}`,
    `- **Videos:** ${report.qualifiedVideoCount} qualifiziert · ${report.excludedVideoCount} ausgeschlossen`,
    `- **Modell:** \`${report.modelUsed ?? 'n/a'}\``,
    '',
    '## Datenbasis & KI-Diagnose',
    '',
    report.summaryJson.datenbasis || '_Keine Datenbasis angegeben._',
    '',
  )

  if (report.summaryJson.kapitelUndHookDiagnose) {
    lines.push('### Kapitel- & Hook-Diagnose', '', report.summaryJson.kapitelUndHookDiagnose, '')
  }
  if (report.summaryJson.geraeteUndTrafficKontext) {
    lines.push('### Geräte- & Traffic-Kontext', '', report.summaryJson.geraeteUndTrafficKontext, '')
  }
  if (report.summaryJson.seoUndZielgruppenInsights) {
    lines.push('### SEO-, Länder- & Zielgruppen-Insights', '', report.summaryJson.seoUndZielgruppenInsights, '')
  }

  lines.push('## Erkannte Muster', '')
  if (report.summaryJson.topMuster.length === 0) {
    lines.push('_Keine Muster enthalten (zu wenig qualifizierte Daten)._', '')
  } else {
    report.summaryJson.topMuster.forEach((m, idx) => {
      lines.push(`### Muster ${idx + 1}: ${m.titel}`)
      lines.push(`- **Format:** ${m.format}`)
      lines.push(`- **Zeitfenster:** ${m.zeitfenster}`)
      lines.push(`- **Kennzahl:** ${m.kennzahl}`)
      if (m.betroffeneVideos.length > 0) {
        lines.push(`- **Betroffene Videos:** ${m.betroffeneVideos.join(', ')}`)
      }
      lines.push(`- **Ursachen-Hypothese:** ${m.ursacheHypothese}`, '')
    })
  }

  lines.push('## Änderungsvorschläge', '')
  if (report.summaryJson.aenderungsvorschlaege.length === 0) {
    lines.push('_Keine Änderungsvorschläge vorhanden._', '')
  } else {
    report.summaryJson.aenderungsvorschlaege.forEach((v, idx) => {
      const tplTag = v.vorgeschlageneTemplateVersion?.trim() || formatiereTemplateVersionTag(v.format, v.titel)
      const metricKey = normalisiereExperimentMetricKey(v.primaerMetrik, v.messMetrik)
      const metricMeta = EXPERIMENT_METRIC_META[metricKey]
      const promptText = baueAntigravityPrompt(v)

      lines.push(`### Vorschlag ${idx + 1}: ${v.titel}`)
      lines.push(`- **Priorität:** ${v.prioritaet} · **Ziel:** \`${v.ziel}\` · **Format:** ${v.format}`)
      lines.push(`- **Template-Tag:** \`${tplTag}\``)
      if (v.ausfuehrungshinweis) {
        lines.push(`- **Ausführungshinweis:** ${v.ausfuehrungshinweis}`)
      }
      if (v.zielDateien?.length) {
        lines.push(`- **Zieldateien:** ${v.zielDateien.map((f) => `\`${f}\``).join(', ')}`)
      }
      lines.push(`- **Problem:** ${v.problem}`)
      if (v.istZustand) lines.push(`- **Ist:** ${v.istZustand}`)
      if (v.sollZustand) lines.push(`- **Soll:** ${v.sollZustand}`)
      lines.push(`- **Konkreter Vorschlag:** ${v.konkreterVorschlag}`)
      lines.push(`- **Erwarteter Effekt:** ${v.erwarteterEffekt}`)
      lines.push(
        `- **Primärmetrik:** ${metricMeta.label} (\`${metricKey}\`)${v.zielDelta != null ? ` · Ziel-Delta: ${fmtSigned(v.zielDelta, 1, metricMeta.unit)}` : ''}`,
      )
      lines.push('', '```markdown', promptText, '```', '')
    })
  }

  if (opts?.experiments && opts.experiments.length > 0) {
    lines.push(...renderExperimentsMarkdown(opts.experiments, '## Aktive & bisherige Experimente'))
  }

  return lines.join('\n').trimEnd() + '\n'
}

/** Kombiniert rohe Analytics-Daten und den aktiven KI-Report in einem einzigen Markdown-Dokument. */
export function baueKomplettExportMarkdown(
  data: YoutubeAnalyticsDashboardData,
  activeReport: YoutubeAnalyticsReport | null,
  opts?: { includeBriefingHeader?: boolean },
): string {
  const dateSlug = formatExportDateSlug()
  const lines: string[] = [`# YouTube Analytics Komplett-Export (Daten + KI-Vorschläge) — ${dateSlug}`, '']

  if (opts?.includeBriefingHeader !== false) {
    lines.push(...buildCombinedBriefingHeader())
  }

  lines.push('---', '', '## TEIL A — Rohe Analytics-Daten', '')
  lines.push(baueAnalyticsDatenMarkdown(data, { includeBriefingHeader: false }).trimEnd(), '')
  lines.push('---', '', '## TEIL B — Aktuelle KI-Analyse & Änderungsvorschläge', '')

  if (activeReport) {
    lines.push(baueVorschlaegeMarkdown(activeReport, { includeBriefingHeader: false }).trimEnd(), '')
  } else {
    lines.push('_Noch kein KI-Analyse-Report vorhanden. Bitte zuerst eine KI-Analyse starten._', '')
  }

  return lines.join('\n').trimEnd() + '\n'
}

/** Maschinenlesbarer JSON-Export ausschließlich mit Analytics-Daten (ohne Reports). */
export function baueAnalyticsDatenJson(
  data: YoutubeAnalyticsDashboardData,
  opts?: { includeRetentionCurves?: boolean },
): string {
  const keepCurves = opts?.includeRetentionCurves !== false
  const videos = keepCurves
    ? data.videos
    : data.videos.map((item) => {
        if (!item.latestSnapshot) return item
        const { retentionCurve: _stripped, ...restSnapshot } = item.latestSnapshot
        void _stripped
        return {
          ...item,
          latestSnapshot: restSnapshot,
        }
      })

  return JSON.stringify(
    {
      schemaVersion: 'youtube-analytics-data-v1',
      exportType: 'data_only',
      exportedAt: new Date().toISOString(),
      config: data.config,
      stats: data.stats,
      channelSnapshot: data.channelSnapshot,
      channelAggregation: data.channelAggregation,
      experiments: data.experiments,
      videos,
    },
    null,
    2,
  )
}

function enrichReportForJson(report: YoutubeAnalyticsReport) {
  return {
    reportMeta: {
      id: report.id,
      createdAt: report.createdAt,
      reportDate: report.reportDate,
      videoTypeFilter: report.videoTypeFilter,
      configMinViews: report.configMinViews,
      configMinAgeHours: report.configMinAgeHours,
      qualifiedVideoCount: report.qualifiedVideoCount,
      excludedVideoCount: report.excludedVideoCount,
      modelUsed: report.modelUsed,
      reportFilePath: report.reportFilePath,
    },
    summary: {
      ...report.summaryJson,
      aenderungsvorschlaege: report.summaryJson.aenderungsvorschlaege.map((p) => ({
        ...p,
        antigravityPrompt: baueAntigravityPrompt(p),
      })),
    },
  }
}

/** Maschinenlesbarer JSON-Export ausschließlich mit den KI-Vorschlägen eines Reports. */
export function baueVorschlaegeJson(
  report: YoutubeAnalyticsReport,
  experiments?: EvaluatedExperiment[],
): string {
  const enriched = enrichReportForJson(report)
  return JSON.stringify(
    {
      schemaVersion: 'youtube-analytics-proposals-v1',
      exportType: 'proposals_only',
      exportedAt: new Date().toISOString(),
      ...enriched,
      ...(experiments ? { experiments: experiments.map(buildCompactExperimentSummary) } : {}),
    },
    null,
    2,
  )
}

/** Kombinierter JSON-Export mit allen Analytics-Daten, dem aktiven Report & einer Report-Übersicht. */
export function baueKomplettExportJson(
  data: YoutubeAnalyticsDashboardData,
  activeReport: YoutubeAnalyticsReport | null,
): string {
  return JSON.stringify(
    {
      schemaVersion: 'youtube-analytics-complete-v1',
      exportType: 'complete',
      exportedAt: new Date().toISOString(),
      config: data.config,
      stats: data.stats,
      channelSnapshot: data.channelSnapshot,
      channelAggregation: data.channelAggregation,
      experiments: data.experiments,
      videos: data.videos,
      activeReport: activeReport ? enrichReportForJson(activeReport) : null,
      allReportsOverview: data.reports.map((r) => ({
        id: r.id,
        reportDate: r.reportDate,
        videoTypeFilter: r.videoTypeFilter,
        qualifiedVideoCount: r.qualifiedVideoCount,
        modelUsed: r.modelUsed,
        proposalCount: r.summaryJson.aenderungsvorschlaege.length,
      })),
    },
    null,
    2,
  )
}

const VIDEO_CSV_HEADERS = [
  'video_id',
  'title',
  'video_type',
  'published_at',
  'duration_sec',
  'analysis_status',
  'insufficient_reason',
  'views',
  'engaged_views',
  'engaged_rate_pct',
  'watch_time_min',
  'avg_view_duration_sec',
  'avg_view_pct',
  'likes',
  'comments',
  'shares',
  'playlist_adds',
  'subscribers_gained',
  'subscribers_lost',
  'sub_conversion_pct',
  'impressions',
  'impressions_ctr_pct',
  'hook_15s_pct',
  'hook_30s_pct',
  'hook_60s_pct',
  'retention_midpoint_pct',
  'retention_end_pct',
  'avg_relative_retention_pct',
  'velocity_type',
  'first_72h_share_pct',
  'top_drop_window',
  'top_drop_pp',
  'template_version',
  'prompt_version',
  'has_midroll_cta',
  'custom_notes',
] as const

/** UTF-8-BOM CSV-Export aller übergebenen Videos (Excel- und Pandas-tauglich). */
export function baueVideosCsv(videos: VideoWithLatestSnapshot[]): string {
  const rows: string[] = [VIDEO_CSV_HEADERS.map(escapeCsvCell).join(',')]

  for (const item of videos) {
    const { video, latestSnapshot: s } = item
    const engRate =
      s && s.engagedViews != null && s.views > 0 ? ((s.engagedViews / s.views) * 100).toFixed(1) : ''
    const subConv = s && s.views > 0 ? ((s.subscribersGained / s.views) * 100).toFixed(3) : ''
    const h = s?.hookMetrics ?? null
    const topDrop =
      s && s.detectedDrops.length > 0
        ? s.detectedDrops.slice().sort((a, b) => b.dropPctPoints - a.dropPctPoints)[0]!
        : null
    const dropWindow = topDrop
      ? `${formatTimestampSekunden(topDrop.startSec)}-${formatTimestampSekunden(topDrop.endSec)}`
      : ''

    const values: unknown[] = [
      video.videoId,
      video.title,
      video.videoType,
      video.publishedAt,
      video.durationSeconds,
      s?.analysisStatus ?? 'insufficient_data',
      s?.insufficientReason ?? '',
      s?.views ?? '',
      s?.engagedViews ?? '',
      engRate,
      s?.estimatedMinutesWatched ?? '',
      s?.averageViewDuration ?? '',
      s?.averageViewPercentage ?? '',
      s?.likes ?? '',
      s?.comments ?? '',
      s?.shares ?? '',
      s?.playlistAdds ?? '',
      s?.subscribersGained ?? '',
      s?.subscribersLost ?? '',
      subConv,
      s?.impressions ?? '',
      s?.impressionsCtr ?? '',
      h?.retention15sPct ?? '',
      h?.retention30sPct ?? '',
      h?.retention60sPct ?? '',
      h?.retentionMidpointPct ?? '',
      h?.retentionEndPct ?? '',
      h?.avgRelativeRetentionPct ?? '',
      h?.velocityType ?? '',
      h?.first72hSharePct ?? '',
      dropWindow,
      topDrop ? topDrop.dropPctPoints : '',
      video.templateVersion ?? '',
      video.promptVersion ?? '',
      video.hasMidrollCta === true ? 'true' : video.hasMidrollCta === false ? 'false' : '',
      video.customNotes ?? '',
    ]
    rows.push(values.map(escapeCsvCell).join(','))
  }

  return '\uFEFF' + rows.join('\n')
}

/** Detaillierter Markdown-Export eines einzelnen Videos (inkl. Retention-Kurve & Snapshot-Historie). */
export function baueEinzelvideoExportMarkdown(
  item: VideoWithLatestSnapshot,
  history?: YoutubeAnalyticsSnapshot[],
): string {
  const { video, latestSnapshot: s } = item
  const lines: string[] = [
    `# YouTube Video Analytics Export — ${video.title}`,
    '',
    `- **Video-ID:** \`${video.videoId}\``,
    `- **URL:** https://www.youtube.com/watch?v=${video.videoId}`,
    `- **Format:** ${VIDEO_TYPE_LABELS[video.videoType] ?? video.videoType} (\`${video.videoType}\`)`,
    `- **Veröffentlicht:** ${video.publishedAt}`,
    `- **Dauer:** ${formatTimestampSekunden(video.durationSeconds)} (${video.durationSeconds}s)`,
    `- **Template / Prompt:** \`${video.templateVersion ?? '—'}\` / \`${video.promptVersion ?? '—'}\``,
    `- **Midroll-CTA:** ${video.hasMidrollCta === true ? 'Ja' : video.hasMidrollCta === false ? 'Nein' : '—'}`,
    `- **Notizen:** ${video.customNotes?.trim() || '—'}`,
    '',
  ]

  if (!s) {
    lines.push('_Noch kein Performance-Snapshot vorhanden._', '')
    return lines.join('\n')
  }

  const engRate = s.engagedViews != null && s.views > 0 ? (s.engagedViews / s.views) * 100 : null
  const subConv = s.views > 0 ? (s.subscribersGained / s.views) * 100 : 0
  const h = s.hookMetrics

  lines.push(
    '## KPIs & Hook-Trichter',
    '',
    `- **Status:** \`${s.analysisStatus}\`${s.insufficientReason ? ` (${s.insufficientReason})` : ''}`,
    `- **Alter beim Snapshot:** ${Math.floor(s.videoAgeHours)} Std. · Fenster: \`${s.snapshotWindow}\``,
    `- **Aufrufe:** ${fmtNum(s.views)} · **Engaged Views:** ${fmtNum(s.engagedViews)} (${fmtPct(engRate)})`,
    `- **Watchtime:** ${fmtNum(s.estimatedMinutesWatched)} Min. · **Ø Dauer:** ${formatTimestampSekunden(s.averageViewDuration)} · **Ø Retention:** ${fmtPct(s.averageViewPercentage)}`,
    `- **Interaktionen:** Likes ${fmtNum(s.likes)} · Kommentare ${fmtNum(s.comments)} · Shares ${fmtNum(s.shares)} · Playlist-Adds ${fmtNum(s.playlistAdds)}`,
    `- **Abos:** +${fmtNum(s.subscribersGained)} / -${fmtNum(s.subscribersLost)} (Konversion: ${fmtPct(subConv, 2)})`,
    `- **Studio-CTR:** ${fmtPct(s.impressionsCtr, 2)} (Impressionen: ${fmtNum(s.impressions)})`,
    '',
  )

  if (h) {
    lines.push(
      `- **Hook-Verlauf:** 15s ${fmtPct(h.retention15sPct)} → 30s ${fmtPct(h.retention30sPct)} → 60s ${fmtPct(h.retention60sPct)} → 50% ${fmtPct(h.retentionMidpointPct)} → Ende ${fmtPct(h.retentionEndPct)}`,
      `- **Rel. Benchmark:** ${fmtPct(h.avgRelativeRetentionPct, 0)} · **Velocity:** \`${h.velocityType}\`${h.first72hSharePct != null ? ` (erste 72h: ${fmtPct(h.first72hSharePct, 0)})` : ''}`,
      '',
    )
  }

  if (s.chaptersAnalysis.length > 0) {
    lines.push('## Kapitel-Retention-Audit', '')
    lines.push('| # | Kapitel | Zeit | Start % | Ende % | Δ Pp. | Rel. % | Rewatches |')
    lines.push('|---:|---|---|---:|---:|---:|---:|---:|')
    for (const ch of s.chaptersAnalysis) {
      lines.push(
        `| K${ch.index} | ${mdCell(ch.title)} | ${formatTimestampSekunden(ch.startSec)}–${formatTimestampSekunden(ch.endSec)} | ${fmtPct(ch.startWatchPct)} | ${fmtPct(ch.endWatchPct)} | ${fmtSigned(ch.retentionDeltaPctPoints, 1)} | ${fmtPct(ch.avgRelativePct, 0)} | ${ch.rewatchSpikeCount} |`,
      )
    }
    lines.push('')
  }

  if (s.detectedDrops.length > 0 || s.detectedSpikes.length > 0) {
    lines.push('## Erkannte Drops & Rewatch-Spikes', '')
    for (const d of s.detectedDrops) {
      lines.push(
        `- **Drop:** ${formatTimestampSekunden(d.startSec)}–${formatTimestampSekunden(d.endSec)} (${Math.round(d.startRatio * 100)}%–${Math.round(d.endRatio * 100)}%): **-${d.dropPctPoints.toFixed(1)} Pp.**`,
      )
    }
    for (const sp of s.detectedSpikes) {
      lines.push(
        `- **Rewatch-Spike:** ${formatTimestampSekunden(sp.timestampSec)} (${Math.round(sp.ratio * 100)}%): **+${sp.deltaPctPoints.toFixed(1)} Pp.**`,
      )
    }
    lines.push('')
  }

  if (s.trafficSources.length > 0) {
    lines.push('## Traffic-Quellen', '')
    lines.push('| Quelle | API-Key | Aufrufe | Anteil |')
    lines.push('|---|---|---:|---:|')
    for (const t of s.trafficSources) {
      lines.push(`| ${mdCell(t.label)} | \`${t.sourceType}\` | ${fmtNum(t.views)} | ${fmtPct(t.sharePct)} |`)
    }
    lines.push('')
  }

  if (s.deviceTypes.length > 0) {
    lines.push('## Gerätetypen', '')
    lines.push('| Gerät | Aufrufe | Anteil | Ø Retention |')
    lines.push('|---|---:|---:|---:|')
    for (const d of s.deviceTypes) {
      lines.push(`| ${mdCell(d.label)} | ${fmtNum(d.views)} | ${fmtPct(d.sharePct)} | ${fmtPct(d.avgViewPercentage)} |`)
    }
    lines.push('')
  }

  if (s.subscribedStatus.length > 0) {
    lines.push('## Abonnenten vs. Neue', '')
    for (const sub of s.subscribedStatus) {
      lines.push(`- ${mdCell(sub.label)}: ${fmtPct(sub.sharePct)} (${fmtNum(sub.views)} Views, Ø Ret. ${fmtPct(sub.avgViewPercentage)})`)
    }
    lines.push('')
  }

  if (s.playbackLocations.length > 0) {
    lines.push('## Wiedergabeorte', '')
    for (const p of s.playbackLocations) {
      lines.push(`- ${mdCell(p.label)}: ${fmtPct(p.sharePct)} (${fmtNum(p.views)} Views)`)
    }
    lines.push('')
  }

  if (s.countries.length > 0) {
    lines.push('## Top-Länder', '')
    for (const c of s.countries.slice(0, 10)) {
      lines.push(`- ${mdCell(c.label)}: ${fmtPct(c.sharePct)} (Ø Ret. ${fmtPct(c.avgViewPercentage, 0)})`)
    }
    lines.push('')
  }

  if (s.searchTerms.length > 0) {
    lines.push('## Top-Suchbegriffe', '')
    for (const t of s.searchTerms.slice(0, 10)) {
      lines.push(`- ${mdCell(t.term)}: ${fmtNum(t.views)} Views (${fmtPct(t.sharePct)})`)
    }
    lines.push('')
  }

  if (s.dailyVelocity.length > 0) {
    lines.push('## Daily Velocity', '')
    lines.push('| Datum | Aufrufe | Engaged | Netto-Abos |')
    lines.push('|---|---:|---:|---:|')
    for (const d of s.dailyVelocity) {
      lines.push(`| ${d.date} | ${fmtNum(d.views)} | ${fmtNum(d.engagedViews)} | ${d.netSubscribers >= 0 ? '+' : ''}${d.netSubscribers} |`)
    }
    lines.push('')
  }

  if (s.retentionCurve.length > 0) {
    const step = s.retentionCurve.length > 25 ? Math.ceil(s.retentionCurve.length / 20) : 1
    const sampled = s.retentionCurve.filter((_, idx) => idx === 0 || idx === s.retentionCurve.length - 1 || idx % step === 0)
    lines.push('## Retention-Kurve (gesampelt)', '')
    lines.push('| Zeit | Fortschritt | Watch % | Rel. % |')
    lines.push('|---|---:|---:|---:|')
    for (const pt of sampled) {
      const sec = Math.round(pt.elapsedSeconds || pt.elapsedRatio * video.durationSeconds)
      lines.push(
        `| ${formatTimestampSekunden(sec)} | ${Math.round(pt.elapsedRatio * 100)}% | ${(pt.audienceWatchRatio * 100).toFixed(1)}% | ${pt.relativeRetentionPerformance != null ? `${(pt.relativeRetentionPerformance * 100).toFixed(0)}%` : '—'} |`,
      )
    }
    lines.push('')
  }

  if (history && history.length > 0) {
    lines.push('## Snapshot-Historie', '')
    lines.push('| Zeitpunkt | Fenster | Alter (Std.) | Views | Retention % | CTR % |')
    lines.push('|---|---|---:|---:|---:|---:|')
    for (const hs of history) {
      lines.push(
        `| ${formatExportDateSlug(hs.capturedAt)} | \`${hs.snapshotWindow}\` | ${Math.floor(hs.videoAgeHours)} | ${fmtNum(hs.views)} | ${fmtPct(hs.averageViewPercentage)} | ${fmtPct(hs.impressionsCtr, 2)} |`,
      )
    }
    lines.push('')
  }

  return lines.join('\n').trimEnd() + '\n'
}

/** Vollständiger JSON-Export eines einzelnen Videos inkl. Snapshot-Historie. */
export function baueEinzelvideoExportJson(
  item: VideoWithLatestSnapshot,
  history?: YoutubeAnalyticsSnapshot[],
): string {
  return JSON.stringify(
    {
      schemaVersion: 'youtube-analytics-video-v1',
      exportedAt: new Date().toISOString(),
      video: item.video,
      latestSnapshot: item.latestSnapshot,
      snapshotHistory: history ?? [],
    },
    null,
    2,
  )
}
