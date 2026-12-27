/**
 * Deterministische Export-Funktionen für YouTube Analytics (Daten, KI-Vorschläge, Komplett-Paket,
 * CSV-Tabelle & Einzelvideo-Export) zur Weitergabe an externe KIs (z. B. ChatGPT, Claude, Gemini).
 *
 * Bewusst ohne `server-only`, damit Client-UI und Unit-Tests identische Formatter nutzen.
 * Rechnet nichts neu und erfindet keine Kennzahlen — formatiert ausschließlich vorhandene Aggregate.
 */
import {
  berechneKanalLongformSplit,
  ermittleLetztenAnalyticsTag,
  klassifiziereVideosFuerPackaging,
  resolveAnalyticsViews,
  resolveSnapshotHook,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  VIDEO_TYPE_LABELS,
  formatiereUtcUndEst,
  formatTimestampSekunden,
} from '@/lib/youtube/analytics/analytics-config'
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
    '> **SYSTEM-AUFTRAG — YouTube-Strategist, Algorithmus-Analyst & Growth-Director (Zweitmeinung):**',
    '>',
    '> Du bist ein erfahrener YouTube-Strategist, Algorithmus-Analyst und Growth-Director, der in den letzten 10 Jahren hunderte Kanäle — insbesondere im hochkompetitiven US-Finance-/Aktienanalyse-Segment — von 0 auf sechs- bis siebenstellige Abonnentenzahlen skaliert hat. Du hast alles gesehen: virale One-Hit-Wonder, tote Kanäle und extrem profitable Nischen-Kanäle.',
    '>',
    '> **Kanal-Kontext:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> **Methodik-Hinweis (YouTube API v2):** `SUBSCRIBER` umfasst Startseite/Browse-Features & Abo-Feed; `RELATED_VIDEO` entspricht „Vorgeschlagen (Suggested)“. Die Data API v3 (Live-Views) läuft 24–48 Std. vor der Analytics API v2 — deshalb werden alle Quoten (`Engaged %`, `Abo-Konv.`) gegen `Analytics-Views` gerechnet. `BROWSE` Inline-Autoplay drückt die Ø Dauer/View massiv gegenüber der echten `WATCH`-Page.',
    '>',
    '> **Deine Rolle & Tonalität (verbindlich):**',
    '> - **100 % ungeschönt und direkt:** Keine Floskeln, kein künstliches Lob, kein „Weiter so, du bist auf einem guten Weg!“. Wenn eine Metrik schlecht ist, sagst du klar, dass sie schlecht ist und warum.',
    '> - **Datengetrieben, nicht gefühlsbasiert:** Trenne gnadenlos zwischen statistisch relevanten Mustern und bloßem Zufall (Outlier vs. Baseline, Longform vs. Shorts, Median vs. Ø, Watch-Page vs. Inline-Autoplay).',
    '> - **Fokus auf Hebelwirkung:** Keine 10 generischen Standard-Tipps („Lade regelmäßig hoch“, „Schreibe bessere Titel“), sondern die **exakt 2–3 konkreten Engpässe**, die den Kanal aktuell am stärksten ausbremsen.',
    '>',
    '> **Arbeite meine Daten exakt in dieser Reihenfolge durch:**',
    '> 1. **Brutale Diagnose (Status Quo):** Wo stehe ich wirklich? Unterscheide klar zwischen Videos, die das Thema/der Zufall getragen hat (Outlier), und meiner echten Kanal-Baseline (Longform only, ohne Shorts).',
    '> 2. **Packaging-Audit (Impressions & CTR):** Stimmt der Product-Market-Fit zwischen Thema, Titel und Thumbnail? Wo verliere ich Klicks, bevor das Video überhaupt startet? Prüfe auch Traffic-Quellen-CTR (`SUBSCRIBER`/Browse vs. `YT_SEARCH` vs. `RELATED_VIDEO`/Suggested) und A/B-Test-Hinweise.',
    '> 3. **Retention- & Content-Audit (AVD, APV & Einzelkurven):** Wo steigen Zuschauer konkret aus (`0s → 15s → 30s → 60s → 25% → 50% → 75% → 100%`)? Scheitert das Video am stummen Inline-Autoplay (`BROWSE`) oder an der echten `WATCH`-Page? Was sagt das über Hook, Pacing, Struktur oder Mehrwert aus?',
    '> 4. **Algorithmus- & Distributions-Check:** Versteht YouTube überhaupt schon, für wen mein Kanal ist? Analysiere den Traffic-Mix (Browse, Search, Suggested inkl. der Top-5-`RELATED_VIDEO`-Quellen auf Video-Ebene) und leite ab, was das konkret für meine nächsten Themenwahl-Entscheidungen bedeutet.',
    '> 5. **Die Top-3-Hebel (Priorisiert):** Gib mir **exakt drei** konkrete, sofort umsetzbare Änderungen für mein nächstes Video — sortiert nach dem größten Impact. Für jeden Punkt zwingend: *(a) Was ist das Problem (mit exakter Zahl)? (b) Was genau muss ich ändern? (c) Woran messe ich, ob es funktioniert hat (Kennzahl + Ziel-Delta)?*',
    '>',
    '> **Harte Regeln:**',
    '> - Spekuliere **niemals** blind. Wenn Daten fehlen (z. B. Studio-CTR = `—` / `0/3`, fehlende Thumbnail-Screenshots oder zu wenig Views für Retention-Detail), fordere sie **gezielt** von mir an, bevor du rätst.',
    '> - Rechne nichts neu, was schon dasteht, und erfinde keine Prozentwerte.',
    '> - Antworte strukturiert, präzise und ohne um den heißen Brei herumzureden.',
    '',
  ]
}

function buildProposalsBriefingHeader(): string[] {
  return [
    '> **SYSTEM-AUFTRAG — Brutales Review der bestehenden KI-Vorschläge (Growth-Director-Audit):**',
    '>',
    '> Du bist ein erfahrener YouTube-Strategist, Algorithmus-Analyst und Growth-Director (10+ Jahre, 0 → 6-/7-stellige Kanäle). Keine Floskeln, kein Schönreden, keine generischen Standard-Tipps.',
    '> **Kanal:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> **Prüfe die folgenden KI-Diagnosen und Änderungsvorschläge gnadenlos:**',
    '> 1. **Kausalitäts- & Overfitting-Check:** Folgen die Schlussfolgerungen sauber aus den Zahlen — oder basieren sie auf Outliern, API-Lag-Fehlern, Shorts-Verzerrung oder n=1-Rauschen?',
    '> 2. **Hebel-Ranking:** Welche Vorschläge lösen den *größten* echten Engpass (Packaging/CTR vs. Hook/Autoplay vs. Mid-Video-Retention vs. Themenwahl)? Welche sind Kosmetik?',
    '> 3. **Blinde Flecken & fehlende Daten:** Was haben die Vorschläge komplett übersehen oder spekulativ behauptet (z. B. fehlende CTR oder ungesehene Thumbnails)?',
    '> 4. **Geschärfte Top-3-Aktionen:** Formuliere die besten maximal 3 Maßnahmen so konkret um, dass jede direkt testbar ist: *Problem (Zahl) → exakte Änderung → Messmetrik + Ziel-Delta*.',
    '',
  ]
}

function buildCombinedBriefingHeader(): string[] {
  return [
    '> **SYSTEM-AUFTRAG — Komplett-Audit als YouTube-Strategist & Growth-Director (Teil A + B):**',
    '>',
    '> Du bist ein erfahrener YouTube-Strategist, Algorithmus-Analyst und Growth-Director (10+ Jahre, hunderte Kanäle von 0 auf 6–7-stellige Abos skaliert). Arbeite **100 % ungeschönt, direkt, datengetrieben** und **ohne Floskeln oder künstliches Lob**.',
    '> **Kanal:** Englischsprachiger Aktienanalyse-Kanal „Daily Moat“ (Formate: `Deep Dive`, `Duel`, `Earnings`).',
    '> **YouTube-API-v2-Mapping:** `SUBSCRIBER` = Browse/Startseite/Abo-Feed; `RELATED_VIDEO` = Suggested. Alle Quoten sind gegen `Analytics-Views` (ohne Live-API-Lag) gerechnet.',
    '>',
    '> **Ablauf (strikt einhalten):**',
    '> 1. **Erst Teil A unabhängig prüfen** (ohne dich von Teil B beeinflussen zu lassen): (1) Brutale Diagnose (Outlier vs. Longform-Baseline), (2) Packaging-Audit (Impressions & CTR), (3) Retention- & Content-Audit (Einzelkurven & Watch-Page vs. Autoplay), (4) Algorithmus- & Distributions-Check (inkl. Video-Suggested), (5) Top-3-Hebel.',
    '> 2. **Dann Teil B zerlegen:** Welche KI-Vorschläge aus dem bestehenden Report sind durch harte Zahlen gedeckt, welche sind Overfitting/Kosmetik/falsch, und was fehlt komplett?',
    '> 3. **Abschluss-Verdict:** Exakt **drei priorisierte Hebel** für das nächste Video — jeweils mit *Problem (Zahl) → exakte Änderung → Messmetrik + Ziel-Delta*. Fehlende Daten (z. B. CTR, Thumbnails) explizit einfordern statt zu raten.',
    '',
  ]
}

function fmtDurationPerView(watchTimeMinutes: number, views: number): string {
  if (!Number.isFinite(watchTimeMinutes) || !Number.isFinite(views) || views <= 0) return '—'
  return formatTimestampSekunden((watchTimeMinutes * 60) / views)
}

function recalcSharePct(views: number, denominator: number): number {
  if (!Number.isFinite(views) || !Number.isFinite(denominator) || denominator <= 0) return 0
  return Math.round((views / denominator) * 1000) / 10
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

  // Packaging-Fallback, falls Datenobjekt direkt ohne Store-Enrichment übergeben wurde (z. B. Unit-Tests)
  const fallbackPackaging = klassifiziereVideosFuerPackaging(data.videos)
  const getPackaging = (item: VideoWithLatestSnapshot) =>
    item.packaging ?? fallbackPackaging.get(item.video.videoId)!

  const privateDraftCount = data.videos.filter((it) => (it.video.privacyStatus ?? '').toLowerCase() === 'private').length
  const unlistedCount = data.videos.filter((it) => (it.video.privacyStatus ?? '').toLowerCase() === 'unlisted').length
  const publicCount = data.videos.length - privateDraftCount - unlistedCount
  const totalWithCtr = data.videos.filter((it) => it.latestSnapshot?.impressionsCtr != null).length
  const qualifiedWithCtr = data.videos.filter(
    (it) => it.latestSnapshot?.analysisStatus === 'qualified' && it.latestSnapshot?.impressionsCtr != null,
  ).length
  const lastApiDate = ermittleLetztenAnalyticsTag(data.channelSnapshot, data.videos)
  const studioOverrideCount = data.videos.filter((it) => Boolean(it.latestSnapshot?.studioOverrideAt)).length

  // 1. Leitplanken & Daten-Überblick
  const byTypeText = (Object.entries(data.stats.byType) as Array<[keyof typeof VIDEO_TYPE_LABELS, number]>)
    .filter(([, count]) => count > 0)
    .map(([k, count]) => `${VIDEO_TYPE_LABELS[k] ?? k}: ${count}`)
    .join(' · ')

  lines.push(
    '## 1. Leitplanken & Daten-Überblick',
    '',
    `- **Min. Video-Alter:** ${data.config.minAgeHours} Std.`,
    `- **Min. Aufrufe (Analytics-Views):** ${data.config.minViews}`,
    `- **Drop-/Spike-Schwellen:** Drop ≥ ${data.config.dropThresholdPctPoints} Pp. · Spike ≥ ${data.config.spikeThresholdPctPoints} Pp.`,
    `- **Videos gesamt:** ${data.stats.totalVideos} (**${publicCount} öffentlich**, **${privateDraftCount} private Entwürfe**, **${unlistedCount} unlisted**)`,
    `- **Qualifizierungs-Status:** **${data.stats.qualifiedVideos} qualifiziert**, **${data.stats.insufficientVideos} ausgeschlossen / \`insufficient_data\`**`,
    `- **Analytics-API-Datenstand:** ${lastApiDate ? `bis **${lastApiDate}**` : 'unbekannt'} _(YouTube Analytics API v2 hinkt 48–72 Std. in US-PT; frische Werte der letzten 2–3 Tage via Studio-CSV-Vollimporter ergänzbar)_`,
    `- **Aktive Studio-CSV-Overrides:** ${studioOverrideCount}/${data.stats.totalVideos} Videos`,
    `- **Studio-CTR-Abdeckung:** **${qualifiedWithCtr}/${data.stats.qualifiedVideos}** qualifizierte Videos · **${totalWithCtr}/${data.stats.totalVideos}** gesamt${qualifiedWithCtr === 0 ? ' _(CSV-Import aus YouTube Studio → Erweiterter Modus erforderlich!)_' : ''}`,
    `- **Verteilung nach Format:** ${byTypeText || 'Keine Videos'}`,
    `- **Methodik-Hinweis (Daten-Integrität):**`,
    `  - \`Engaged %\`, \`Abo-Konv.\` und Qualifizierung nutzen **Analytics-API-v2-Views** (nicht Data-API-v3-Live-Views), damit 24–48 Std. API-Lag keine Quoten verzerren.`,
    `  - \`Ø Dauer (YT AVD)\` misst qualifizierte Wiedergabesessions (inkl. Watch-Page), während \`Eff. Ø Dauer / View\` = \`Watchtime ÷ Views\` inklusive kurzer Inline-Autoplay-Abrufe (\`BROWSE\`) ist.`,
    `  - Retention-Punkte (\`0s → 15s → 30s → 60s → 25% → 50% → 75% → 100%\`) werden **linear interpoliert** (Startpunkt \`0s = 100%\`).`,
    '',
  )

  // 2. Kanal-KPIs (Longform only vs. Gesamt inkl. Shorts)
  lines.push('## 2. Kanal-KPIs (28 Tage — Longform only vs. Gesamt inkl. Shorts)', '')
  const ch = data.channelSnapshot
  const split = berechneKanalLongformSplit(ch, data.videos)
  const lf = split.longform
  const sh = split.shortsInfo

  if (!ch) {
    lines.push('_Noch kein Kanal-Snapshot vorhanden._', '')
  } else {
    const chEngagedRate = ch.engagedViews != null && ch.views > 0 ? (ch.engagedViews / ch.views) * 100 : null
    const chNetSubs = ch.subscribersGained - ch.subscribersLost
    const chEffSecPerView = ch.views > 0 ? (ch.estimatedMinutesWatched * 60) / ch.views : 0

    lines.push(
      `- **Kanal:** ${mdCell(ch.channelTitle ?? ch.channelId)} · Zeitraum: ${ch.windowDays} Tage · Stand: ${formatExportDateSlug(ch.capturedAt)}`,
      `- **Kanal-Gesamtstand:** ${fmtNum(ch.totalSubscribers)} Abos · ${fmtNum(ch.totalVideos)} öffentliche Videos`,
      '',
      '| Kennzahl | Longform only (ohne Shorts)¹ | Gesamt inkl. Shorts (28 T.) | Verzerrung / Differenz |',
      '|---|---:|---:|---|',
      `| Basis | ${lf.videoCount} öffentl. Longform-Videos | Alle Kanal-Formate (inkl. Shorts) | Shorts-Feed: ${fmtNum(sh.shortsFeedViews)} Views (${fmtNum(sh.shortsFeedMinutes)} Min.) |`,
      `| Aufrufe (Analytics) | ${fmtNum(lf.views)}${lf.liveViews > lf.views ? ` (Live: ${fmtNum(lf.liveViews)})` : ''} | ${fmtNum(ch.views)} | ${sh.shortsFeedViews > 0 ? `${fmtPct(recalcSharePct(sh.shortsFeedViews, ch.views))} im Shorts-Feed` : '—'} |`,
      `| Engaged Views (Rate) | ${fmtNum(lf.engagedViews)} (${fmtPct(lf.engagedRatePct)}) | ${fmtNum(ch.engagedViews)} (${fmtPct(chEngagedRate)}) | ${sh.shortsTrafficViews > 0 ? `Shorts-Traffic: ~${sh.shortsTrafficSecPerView.toFixed(1)}s/View` : '—'} |`,
      `| Watchtime | ${fmtNum(lf.watchTimeMinutes / 60, 1)} Std. (${fmtNum(lf.watchTimeMinutes)} Min.) | ${fmtNum(ch.estimatedMinutesWatched / 60, 1)} Std. (${fmtNum(ch.estimatedMinutesWatched)} Min.) | Shorts-Feed nur ${fmtPct(recalcSharePct(sh.shortsFeedMinutes, ch.estimatedMinutesWatched))} der Watchtime |`,
      `| Ø Dauer (YT AVD) | ${formatTimestampSekunden(lf.weightedAvgViewDurationSec)} | ${formatTimestampSekunden(ch.averageViewDuration)} | Shorts ziehen AVD nach unten |`,
      `| Eff. Ø Dauer / View | ${formatTimestampSekunden(lf.effectiveSecPerView)} | ${formatTimestampSekunden(chEffSecPerView)} | Watchtime ÷ Total-Views (inkl. Autoplay) |`,
      `| Ø Retention (APV) | ${fmtPct(lf.weightedAvgViewPercentage)} | ${fmtPct(ch.averageViewPercentage)} | Gewichtet nach Analytics-Views |`,
      `| Interaktionen | ${fmtNum(lf.likes)} Likes · ${fmtNum(lf.comments)} Komm. · ${fmtNum(lf.shares)} Shares | ${fmtNum(ch.likes)} Likes · ${fmtNum(ch.comments)} Komm. · ${fmtNum(ch.shares)} Shares | Playlist-Adds (Kanal): ${fmtNum(ch.playlistAdds)} |`,
      `| Abonnenten (Netto) | +${fmtNum(lf.subscribersGained)} / -${fmtNum(lf.subscribersLost)} (${lf.netSubscribers >= 0 ? '+' : ''}${lf.netSubscribers}) | +${fmtNum(ch.subscribersGained)} / -${fmtNum(ch.subscribersLost)} (${chNetSubs >= 0 ? '+' : ''}${chNetSubs}) | Abo-Konv. Longform: ${fmtPct(lf.views > 0 ? (lf.subscribersGained / lf.views) * 100 : null, 2)} |`,
      '',
      `_¹ **Hinweis zu \`Longform only\`:** Deterministisch aggregiert über alle ${lf.videoCount} öffentlichen Nicht-Short-Videos (Lifetime-Snapshots, ohne \`private\`-Entwürfe und ohne Shorts). Deshalb kann die Summe ältere Longform-Tage außerhalb des 28T-Fensters enthalten. Im 28T-Kanal-Snapshot selbst entfallen **${fmtNum(sh.shortsFeedViews)} Views / ${fmtNum(sh.shortsFeedMinutes)} Min.** (≈ ${sh.shortsFeedSecPerView.toFixed(1)}s/View) auf \`SHORTS_FEED\` (davon \`SHORTS\`-Traffic: **${fmtNum(sh.shortsTrafficViews)} Views / ${fmtNum(sh.shortsTrafficMinutes)} Min.** ≈ ${sh.shortsTrafficSecPerView.toFixed(1)}s/View)._`,
      '',
    )

    // Traffic-Quellen: Longform vs. Kanal
    if (lf.trafficSources.length > 0 || ch.trafficSources.length > 0) {
      lines.push('### Traffic-Quellen (Longform only vs. Kanal 28 T.)', '')
      lines.push('| Quelle | API-Key | Longform Views (Anteil) | Longform Watchtime | Kanal 28 T. (Anteil) |')
      lines.push('|---|---|---:|---:|---:|')
      const allSrcKeys = new Set<string>([
        ...lf.trafficSources.map((t) => t.sourceType.toUpperCase()),
        ...ch.trafficSources.map((t) => t.sourceType.toUpperCase()),
      ])
      const rows = [...allSrcKeys].map((key) => {
        const l = lf.trafficSources.find((t) => t.sourceType.toUpperCase() === key)
        const c = ch.trafficSources.find((t) => t.sourceType.toUpperCase() === key)
        return {
          key,
          label: l?.label ?? c?.label ?? key,
          lfViews: l?.views ?? 0,
          lfShare: l?.sharePct ?? 0,
          lfMin: l?.watchTimeMinutes ?? 0,
          chViews: c?.views ?? 0,
          chShare: c?.sharePct ?? 0,
        }
      }).sort((a, b) => b.chViews - a.chViews || b.lfViews - a.lfViews)

      for (const r of rows) {
        lines.push(
          `| ${mdCell(r.label)} | \`${r.key}\` | ${r.lfViews > 0 ? `${fmtNum(r.lfViews)} (${fmtPct(r.lfShare)})` : '—'} | ${r.lfViews > 0 ? `${fmtNum(r.lfMin)} Min.` : '—'} | ${r.chViews > 0 ? `${fmtNum(r.chViews)} (${fmtPct(r.chShare)})` : '—'} |`,
        )
      }
      lines.push('')
    }

    if (lf.playbackLocations.length > 0 || ch.playbackLocations.length > 0) {
      lines.push('### Wiedergabeorte (Longform only vs. Kanal 28 T. — inkl. Ø Dauer/View)', '')
      lines.push('| Wiedergabeort | Longform Views (Anteil) | LF Ø Dauer/View | Kanal 28 T. (Anteil) | Kanal Watchtime | Kanal Ø Dauer/View |')
      lines.push('|---|---:|---:|---:|---:|---:|')
      const allLocKeys = new Set<string>([
        ...lf.playbackLocations.map((p) => p.locationType.toUpperCase()),
        ...ch.playbackLocations.map((p) => p.locationType.toUpperCase()),
      ])
      const locRows = [...allLocKeys].map((key) => {
        const l = lf.playbackLocations.find((p) => p.locationType.toUpperCase() === key)
        const c = ch.playbackLocations.find((p) => p.locationType.toUpperCase() === key)
        return { key, label: l?.label ?? c?.label ?? key, l, c }
      }).sort((a, b) => (b.c?.views ?? 0) - (a.c?.views ?? 0) || (b.l?.views ?? 0) - (a.l?.views ?? 0))

      for (const r of locRows) {
        lines.push(
          `| ${mdCell(r.label)} (\`${r.key}\`) | ${r.l ? `${fmtNum(r.l.views)} (${fmtPct(r.l.sharePct)})` : '—'} | ${r.l ? fmtDurationPerView(r.l.watchTimeMinutes, r.l.views) : '—'} | ${r.c ? `${fmtNum(r.c.views)} (${fmtPct(r.c.sharePct)})` : '—'} | ${r.c ? `${fmtNum(r.c.watchTimeMinutes)} Min.` : '—'} | ${r.c ? fmtDurationPerView(r.c.watchTimeMinutes, r.c.views) : '—'} |`,
        )
      }
      lines.push('')
    }

    if (lf.deviceTypes.length > 0 || ch.deviceTypes.length > 0) {
      lines.push('### Gerätetypen (Longform only vs. Kanal 28 T.)', '')
      lines.push('| Gerät | LF Views (Anteil) | LF Ø Dauer | LF Ø Ret. | Kanal 28 T. (Anteil) | Kanal Ø Ret. |')
      lines.push('|---|---:|---:|---:|---:|---:|')
      const devKeys = new Set<string>([
        ...lf.deviceTypes.map((d) => d.deviceType.toUpperCase()),
        ...ch.deviceTypes.map((d) => d.deviceType.toUpperCase()),
      ])
      const devRows = [...devKeys].map((key) => {
        const l = lf.deviceTypes.find((d) => d.deviceType.toUpperCase() === key)
        const c = ch.deviceTypes.find((d) => d.deviceType.toUpperCase() === key)
        return { key, label: l?.label ?? c?.label ?? key, l, c }
      }).sort((a, b) => (b.l?.views ?? 0) - (a.l?.views ?? 0) || (b.c?.views ?? 0) - (a.c?.views ?? 0))

      for (const r of devRows) {
        lines.push(
          `| ${mdCell(r.label)} | ${r.l ? `${fmtNum(r.l.views)} (${fmtPct(r.l.sharePct)})` : '—'} | ${r.l ? formatTimestampSekunden(r.l.avgViewDuration) : '—'} | ${r.l ? fmtPct(r.l.avgViewPercentage) : '—'} | ${r.c ? `${fmtNum(r.c.views)} (${fmtPct(r.c.sharePct)})` : '—'} | ${r.c ? fmtPct(r.c.avgViewPercentage) : '—'} |`,
        )
      }
      lines.push('')
    }

    if (ch.subscribedStatus.length > 0) {
      lines.push('### Abonnenten vs. Nicht-Abonnenten (Kanal 28 T.)', '')
      lines.push('| Status | Aufrufe | Anteil | Ø Dauer | Ø Retention |')
      lines.push('|---|---:|---:|---:|---:|')
      for (const s of ch.subscribedStatus) {
        lines.push(
          `| ${mdCell(s.label)} | ${fmtNum(s.views)} | ${fmtPct(s.sharePct)} | ${formatTimestampSekunden(s.avgViewDuration)} | ${fmtPct(s.avgViewPercentage)} |`,
        )
      }
      lines.push('')
    }

    if (lf.countries.length > 0) {
      lines.push('### Top-Länder — Longform only (unverzerrt, ohne Shorts)', '')
      lines.push('| Land | Aufrufe | Anteil (an LF Top-10) | Ø Dauer | Ø Retention |')
      lines.push('|---|---:|---:|---:|---:|')
      for (const c of lf.countries.slice(0, 10)) {
        lines.push(
          `| ${mdCell(c.label)} (${c.countryCode}) | ${fmtNum(c.views)} | ${fmtPct(c.sharePct)} | ${formatTimestampSekunden(c.avgViewDuration)} | ${fmtPct(c.avgViewPercentage)} |`,
        )
      }
      lines.push('')
    } else if (ch.countries.length > 0) {
      lines.push('### Top-Länder (28 T., inkl. Shorts — Anteil bezogen auf Kanal-Gesamtviews)', '')
      lines.push('| Land | Aufrufe | Anteil an Kanal-Views | Ø Dauer | Ø Retention | Hinweis |')
      lines.push('|---|---:|---:|---:|---:|---|')
      for (const c of ch.countries.slice(0, 10)) {
        const trueShare = recalcSharePct(c.views, ch.views)
        const shortSuspect = c.avgViewDuration > 0 && c.avgViewDuration <= 45 && c.avgViewPercentage >= 50
        lines.push(
          `| ${mdCell(c.label)} (${c.countryCode}) | ${fmtNum(c.views)} | ${fmtPct(trueShare)} | ${formatTimestampSekunden(c.avgViewDuration)} | ${fmtPct(c.avgViewPercentage)} | ${shortSuspect ? '⚠ Shorts-verzerrt' : '—'} |`,
        )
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
      const searchTotal = ch.trafficSources.find((t) => t.sourceType.toUpperCase() === 'YT_SEARCH')?.views ?? 0
      lines.push(
        `### Top YouTube-Suchbegriffe (28 T. — Anteil bezogen auf ${searchTotal > 0 ? `${fmtNum(searchTotal)} YT_SEARCH-Views` : 'Top-N'})`,
        '',
      )
      lines.push('| Suchbegriff | Aufrufe | Watchtime (Min.) | Anteil an Suche |')
      lines.push('|---|---:|---:|---:|')
      for (const t of ch.topSearchTerms.slice(0, 15)) {
        const trueShare = searchTotal > 0 ? recalcSharePct(t.views, searchTotal) : t.sharePct
        lines.push(`| ${mdCell(t.term)} | ${fmtNum(t.views)} | ${fmtNum(t.watchTimeMinutes)} | ${fmtPct(trueShare)} |`)
      }
      lines.push('')
    }

    if (ch.topSuggestedSources.length > 0) {
      const sugTotal = ch.trafficSources.find((t) => t.sourceType.toUpperCase() === 'RELATED_VIDEO')?.views ?? 0
      lines.push(
        `### Top Vorschlagende Videos / Suggested — Kanalweit (28 T. — Anteil bezogen auf ${sugTotal > 0 ? `${fmtNum(sugTotal)} RELATED_VIDEO-Views` : 'Top-N'})`,
        '',
      )
      lines.push('| Video-ID | Titel | Kanal | Aufrufe | Watchtime (Min.) | Anteil an Suggested |')
      lines.push('|---|---|---|---:|---:|---:|')
      for (const s of ch.topSuggestedSources.slice(0, 10)) {
        const trueShare = sugTotal > 0 ? recalcSharePct(s.views, sugTotal) : s.sharePct
        lines.push(
          `| \`${mdCell(s.sourceVideoId)}\` | ${mdCell(s.title)} | ${mdCell(s.channelTitle)} | ${fmtNum(s.views)} | ${fmtNum(s.watchTimeMinutes)} | ${fmtPct(trueShare)} |`,
        )
      }
      lines.push('')
    }

    if (ch.topExternalSources.length > 0) {
      const extTotal = ch.trafficSources.find((t) => t.sourceType.toUpperCase() === 'EXT_URL')?.views ?? 0
      lines.push('### Externe Referrer (28 T.)', '')
      lines.push('| Quelle | Aufrufe | Anteil an Extern |')
      lines.push('|---|---:|---:|')
      for (const e of ch.topExternalSources.slice(0, 10)) {
        const trueShare = extTotal > 0 ? recalcSharePct(e.source ? e.views : 0, extTotal) : e.sharePct
        lines.push(`| ${mdCell(e.source)} | ${fmtNum(e.views)} | ${fmtPct(trueShare)} |`)
      }
      lines.push('')
    }

    if (ch.dailyTrend.length > 0) {
      lines.push('### Tagesverlauf (28 T., inkl. Shorts)', '')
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
      '| Format | Videos | Ø Aufrufe (Median) | Engaged-Rate | Ø Retention (gew.) | Ø Dauer | Like-Rate | Share-Rate | Abo-Konv. Ø (Ges.) | Ø CTR (Abdeckung) |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    )
    for (const f of data.channelAggregation.formats) {
      const ctrTxt =
        f.avgCtrPct != null
          ? `${f.avgCtrPct.toFixed(2)}% (${f.ctrCoverageCount}/${f.videoCount})`
          : `— (0/${f.videoCount})`
      lines.push(
        `| ${f.label} | ${f.videoCount} | ${fmtNum(f.avgViews)} (${fmtNum(f.medianViews)}) | ${fmtPct(f.avgEngagedRatePct)} | ${fmtPct(f.avgViewPercentage)} (${fmtPct(f.weightedAvgViewPercentage)}) | ${formatTimestampSekunden(f.avgViewDurationSec)} | ${fmtPct(f.avgLikeRatePct, 2)} | ${fmtPct(f.avgShareRatePct, 2)} | ${fmtPct(f.avgSubConversionPct, 2)} (${fmtPct(f.weightedSubConversionPct, 2)}) | ${ctrTxt} |`,
      )
    }
    lines.push('')

    for (const f of data.channelAggregation.formats) {
      lines.push(...renderFormatSectionMarkdown(f))
    }
  }

  // 4. Alle Videos (Einzelübersicht + Erweiterungen 1, 2, 4, 5)
  lines.push('## 4. Alle Videos (Einzelübersicht)', '')
  if (data.videos.length === 0) {
    lines.push('_Keine Videos gespeichert._', '')
  } else {
    lines.push(
      '| Datum | Video-ID | Format | Status | Sichtbarkeit | Titel | Länge | Views (Analytics) | Engaged % | Retention % | Ø YT AVD | Eff./View | 15s / 30s / 60s | Abo-Konv. | Impressions | CTR % | Top-Drop | Notiz |',
      '|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---|---|',
    )
    for (const item of data.videos) {
      const { video, latestSnapshot: s } = item
      const pkg = getPackaging(item)
      const aViews = s ? resolveAnalyticsViews(s) : 0
      const hasLag = s != null && aViews > 0 && Math.abs(s.views - aViews) > 10 && Math.abs(s.views - aViews) / Math.max(1, s.views) > 0.05
      const studioTag = s?.studioOverrideAt ? ' [Studio]' : ''
      const viewsTxt = s ? (hasLag ? `${fmtNum(s.views)} (${fmtNum(aViews)})${studioTag}` : `${fmtNum(s.views)}${studioTag}`) : '—'
      const engRate = s && s.engagedViews != null && aViews > 0 ? (s.engagedViews / aViews) * 100 : null
      const subConv = s && aViews > 0 ? (s.subscribersGained / aViews) * 100 : null
      const h = resolveSnapshotHook(item)
      const hookStr = h ? `${fmtPct(h.retention15sPct, 0)} / ${fmtPct(h.retention30sPct, 0)} / ${fmtPct(h.retention60sPct, 0)}` : '—'
      const topDrop =
        s && s.detectedDrops.length > 0
          ? s.detectedDrops.slice().sort((a, b) => b.dropPctPoints - a.dropPctPoints)[0]!
          : null
      const dropStr = topDrop
        ? `${formatTimestampSekunden(topDrop.startSec)}–${formatTimestampSekunden(topDrop.endSec)} (-${topDrop.dropPctPoints.toFixed(1)} Pp.)`
        : '—'
      const statusStr = s?.analysisStatus === 'qualified' ? 'qualifiziert' : 'insufficient'
      const effDur = s ? fmtDurationPerView(s.estimatedMinutesWatched, aViews) : '—'
      lines.push(
        `| ${formatExportDateSlug(video.publishedAt)} | \`${video.videoId}\` | ${VIDEO_TYPE_LABELS[video.videoType] ?? video.videoType} | ${statusStr} | ${mdCell(pkg.publicationClassification)} | ${mdCell(video.title)} | ${formatTimestampSekunden(video.durationSeconds)} | ${viewsTxt} | ${fmtPct(engRate)} | ${fmtPct(s?.averageViewPercentage)} | ${s ? formatTimestampSekunden(s.averageViewDuration) : '—'} | ${effDur} | ${hookStr} | ${fmtPct(subConv, 2)} | ${fmtNum(s?.impressions)} | ${fmtPct(s?.impressionsCtr, 2)} | ${dropStr} | ${mdCell(video.customNotes)} |`,
      )
    }
    lines.push('')

    // Punkt 1b: Impressions & CTR getrennt nach Traffic-Quelle (sofern im CSV importiert)
    const videosWithSrcCtr = data.videos.filter((it) =>
      (it.latestSnapshot?.trafficSources ?? []).some((t) => t.impressions != null || t.impressionsCtr != null),
    )
    if (videosWithSrcCtr.length > 0) {
      lines.push('### Impressions & CTR nach Traffic-Quelle (aus Studio-CSV)', '')
      lines.push('| Video-ID | Titel | Quelle (`API-Key`) | Impressions | CTR % | Views | Watchtime (Min.) |')
      lines.push('|---|---|---|---:|---:|---:|---:|')
      const prioritySources = ['SUBSCRIBER', 'YT_SEARCH', 'RELATED_VIDEO']
      for (const item of videosWithSrcCtr) {
        const srcs = (item.latestSnapshot?.trafficSources ?? []).filter(
          (t) =>
            prioritySources.includes(t.sourceType.toUpperCase()) ||
            t.impressions != null ||
            t.impressionsCtr != null,
        )
        for (const t of srcs) {
          lines.push(
            `| \`${item.video.videoId}\` | ${mdCell(item.video.title)} | ${mdCell(t.label)} (\`${t.sourceType}\`) | ${fmtNum(t.impressions)} | ${fmtPct(t.impressionsCtr, 2)} | ${fmtNum(t.views)} | ${fmtNum(t.watchTimeMinutes)} |`,
          )
        }
      }
      lines.push('')
    }

    // Punkt 2: Einzel-Retention-Kurven & Watch-Page-Split für JEDES Video mit >= 30 Views
    const videos30Plus = data.videos
      .filter((it) => {
        const s = it.latestSnapshot
        if (!s) return false
        return Math.max(s.views, resolveAnalyticsViews(s)) >= 30
      })
      .sort((a, b) => (b.latestSnapshot?.views ?? 0) - (a.latestSnapshot?.views ?? 0))

    lines.push('### Einzel-Retention-Kurven & Watch-Page-Split (alle Videos mit ≥ 30 Views)', '')
    if (videos30Plus.length === 0) {
      lines.push('_Noch keine Videos mit ≥ 30 Views vorhanden._', '')
    } else {
      lines.push(
        '| Video-ID | Titel | Status | Analytics-Views (Engaged %) | 0s | 15s | 30s | 60s | 25% | 50% | 75% | 100% | `WATCH` (Watch-Page) | `BROWSE` (Inline-Autoplay) |',
      )
      lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|')
      for (const item of videos30Plus) {
        const s = item.latestSnapshot!
        const aViews = resolveAnalyticsViews(s)
        const engRate = s.engagedViews != null && aViews > 0 ? (s.engagedViews / aViews) * 100 : null
        const h = resolveSnapshotHook(item)
        const w = s.playbackLocations.find((p) => p.locationType.toUpperCase() === 'WATCH')
        const b = s.playbackLocations.find((p) => p.locationType.toUpperCase() === 'BROWSE')
        const wTxt = w
          ? `${fmtNum(w.views)} (${fmtPct(w.sharePct)}) · ${fmtNum(w.watchTimeMinutes)}m · Ø ${fmtDurationPerView(w.watchTimeMinutes, w.views)}`
          : '—'
        const bTxt = b
          ? `${fmtNum(b.views)} (${fmtPct(b.sharePct)}) · ${fmtNum(b.watchTimeMinutes)}m · Ø ${fmtDurationPerView(b.watchTimeMinutes, b.views)}`
          : '—'
        const statusStr = s.analysisStatus === 'qualified' ? 'qual.' : 'insuff.'
        lines.push(
          `| \`${item.video.videoId}\` | ${mdCell(item.video.title)} | ${statusStr} | ${fmtNum(aViews)} (${fmtPct(engRate)}) | ${fmtPct(h?.retention0sPct)} | ${fmtPct(h?.retention15sPct)} | ${fmtPct(h?.retention30sPct)} | ${fmtPct(h?.retention60sPct)} | ${fmtPct(h?.retention25Pct)} | ${fmtPct(h?.retentionMidpointPct)} | ${fmtPct(h?.retention75Pct)} | ${fmtPct(h?.retention100Pct)} | ${wTxt} | ${bTxt} |`,
        )
      }
      lines.push('')
    }

    // Punkt 4: Packaging-Block für alle qualifizierten + aktuellen Videos (Top 6 nach Datum inkl. private/unlisted Duplikate)
    const recentCutoffMs = Date.now() - 21 * 86_400_000
    const packagingVideos = data.videos.filter((it) => {
      if (it.latestSnapshot?.analysisStatus === 'qualified') return true
      const pubMs = Date.parse(it.video.publishedAt)
      if (Number.isFinite(pubMs) && pubMs >= recentCutoffMs) return true
      const pkg = getPackaging(it)
      return pkg.isPrivateOrDraft
    })
    lines.push('### Packaging-Audit-Blöcke (qualifizierte & aktuelle Videos)', '')
    if (packagingVideos.length === 0) {
      lines.push('_Keine Videos für den Packaging-Block vorhanden._', '')
    } else {
      for (const item of packagingVideos) {
        const { video, latestSnapshot: s } = item
        const pkg = getPackaging(item)
        const ctrSummary = s?.impressionsCtr != null
          ? `${fmtPct(s.impressionsCtr, 2)} (${fmtNum(s.impressions)} Impressions)`
          : '— (keine Studio-CTR vorhanden)'
        const titleLine = pkg.titleCandidates.length > 0
          ? `${video.title} _(A/B-Hinweis: ${pkg.abTestInfo} · Alternativen: ${pkg.titleCandidates.slice(0, 3).map((t) => `„${t}“`).join(' | ')})_`
          : `${video.title} _(${pkg.abTestInfo})_`
        lines.push(
          `#### \`${video.videoId}\` — ${mdCell(video.title)}`,
          `- **Status / Klassifikation:** ${pkg.publicationClassification}`,
          `- **Titel & A/B-Test:** ${titleLine}`,
          `- **Impressions & CTR:** ${ctrSummary}`,
          `- **Thumbnail:** ${pkg.thumbnailLocalPath ? `\`${pkg.thumbnailLocalPath}\` · ` : ''}${pkg.thumbnailUrl ?? '—'} · ${pkg.thumbnailVisualSummary ?? '—'}`,
          `- **Veröffentlichung:** ${pkg.publishedAtUtc} / ${pkg.publishedAtEst}`,
          '',
        )
      }
    }

    // Punkt 5: Suggested-Traffic auf Video-Ebene (mindestens Top-3-Longform-Videos)
    const topLongform = data.videos
      .filter((it) => it.video.videoType !== 'short' && (it.video.privacyStatus ?? '').toLowerCase() !== 'private')
      .sort((a, b) => (b.latestSnapshot?.views ?? 0) - (a.latestSnapshot?.views ?? 0))
    const suggestedTargets = topLongform.filter((it, idx) => idx < 3 || (it.latestSnapshot?.suggestedSources?.length ?? 0) > 0)

    lines.push('### Suggested-Traffic auf Video-Ebene (Top-5 `RELATED_VIDEO`-Quellen)', '')
    if (suggestedTargets.length === 0) {
      lines.push('_Keine öffentlichen Longform-Videos vorhanden._', '')
    } else {
      for (const item of suggestedTargets) {
        const s = item.latestSnapshot
        const sugTotal =
          s?.trafficSources.find((t) => t.sourceType.toUpperCase() === 'RELATED_VIDEO')?.views ?? 0
        const sugSources = s?.suggestedSources ?? []
        lines.push(
          `#### \`${item.video.videoId}\` — ${mdCell(item.video.title)} (Suggested gesamt: ${fmtNum(sugTotal)} Views)`,
          '',
        )
        if (sugSources.length === 0) {
          lines.push(
            sugTotal > 0
              ? `_API lieferte keine Detail-Video-IDs (unter YouTube-Datenschutz-Schwelle oder noch nicht neu synchronisiert)._`
              : `_0 Suggested-Views für dieses Video im Snapshot._`,
            '',
          )
        } else {
          lines.push('| # | Quell-Video-ID | Titel | Kanal | Views | Watchtime (Min.) | Anteil an Video-Suggested |')
          lines.push('|---:|---|---|---|---:|---:|---:|')
          sugSources.slice(0, 5).forEach((src, idx) => {
            const share = sugTotal > 0 ? recalcSharePct(src.views, sugTotal) : src.sharePct
            lines.push(
              `| ${idx + 1} | \`${mdCell(src.sourceVideoId)}\` | ${mdCell(src.title)} | ${mdCell(src.channelTitle)} | ${fmtNum(src.views)} | ${fmtNum(src.watchTimeMinutes)} | ${fmtPct(share)} |`,
            )
          })
          lines.push('')
        }
      }
    }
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
  'privacy_status',
  'published_at',
  'published_at_est',
  'duration_sec',
  'analysis_status',
  'insufficient_reason',
  'views',
  'analytics_views',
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
  'hook_0s_pct',
  'hook_15s_pct',
  'hook_30s_pct',
  'hook_60s_pct',
  'ret_25_pct',
  'retention_midpoint_pct',
  'ret_75_pct',
  'ret_100_pct',
  'retention_end_pct',
  'avg_relative_retention_pct',
  'watch_views',
  'watch_share_pct',
  'browse_autoplay_views',
  'browse_autoplay_share_pct',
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
    const aViews = s ? resolveAnalyticsViews(s) : 0
    const engRate =
      s && s.engagedViews != null && aViews > 0 ? ((s.engagedViews / aViews) * 100).toFixed(1) : ''
    const subConv = s && aViews > 0 ? ((s.subscribersGained / aViews) * 100).toFixed(3) : ''
    const h = resolveSnapshotHook(item)
    const wLoc = s?.playbackLocations.find((p) => p.locationType.toUpperCase() === 'WATCH')
    const bLoc = s?.playbackLocations.find((p) => p.locationType.toUpperCase() === 'BROWSE')
    const { est } = formatiereUtcUndEst(video.publishedAt)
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
      video.privacyStatus ?? '',
      video.publishedAt,
      est,
      video.durationSeconds,
      s?.analysisStatus ?? 'insufficient_data',
      s?.insufficientReason ?? '',
      s?.views ?? '',
      s ? aViews : '',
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
      h?.retention0sPct ?? '',
      h?.retention15sPct ?? '',
      h?.retention30sPct ?? '',
      h?.retention60sPct ?? '',
      h?.retention25Pct ?? '',
      h?.retentionMidpointPct ?? '',
      h?.retention75Pct ?? '',
      h?.retention100Pct ?? '',
      h?.retentionEndPct ?? '',
      h?.avgRelativeRetentionPct ?? '',
      wLoc?.views ?? '',
      wLoc?.sharePct ?? '',
      bLoc?.views ?? '',
      bLoc?.sharePct ?? '',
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
