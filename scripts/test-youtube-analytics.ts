/**
 * Deterministische Unit-Tests für die YouTube Analytics Pipeline v2 (ohne DB-/Netzwerk-Abhängigkeit).
 * Aufruf: npm run test:youtube-analytics
 */
import assert from 'node:assert/strict'
import {
  aggregiereKanalMuster,
  baueInsufficientDataReport,
  berechneHookUndVelocityMetriken,
  berechneKanalLongformSplit,
  berechneKapitelRetention,
  erkenneRetentionDropsUndSpikes,
  ermittleLetztenAnalyticsTag,
  interpoliereRetentionBeiRatio,
  klassifiziereVideosFuerPackaging,
  parseStudioCtrCsv,
  parseStudioDurationSeconds,
  resolveAnalyticsViews,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  bewerteDatenQualitaet,
  erkenneVideoFormat,
  formatiereUtcUndEst,
  formatTimestampSekunden,
  klassifiziereSnapshotWindow,
  leseAnalyticsConfig,
  normalisiereStudioTrafficSource,
  parseIso8601Duration,
  parseVideoChapters,
  trafficSourceLabel,
} from '@/lib/youtube/analytics/analytics-config'
import {
  berechneMetrikSnapshotFuerVideos,
  bewerteExperiment,
} from '@/lib/youtube/analytics/analytics-experiments'
import {
  baueAntigravityPrompt,
  bereinigeZielDateien,
  formatiereTemplateVersionTag,
} from '@/lib/youtube/analytics/codebase-targets'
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
} from '@/lib/youtube/analytics/analytics-export'
import type {
  EvaluatedExperiment,
  RetentionPoint,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsDashboardData,
  YoutubeAnalyticsExperiment,
  YoutubeAnalyticsReport,
} from '@/lib/youtube/analytics/analytics-types'

function run(name: string, fn: () => void): void {
  fn()
  console.log(`  PASS  ${name}`)
}

console.log('Running YouTube Analytics v2 unit tests...')

const config = leseAnalyticsConfig({
  minAgeHours: 72,
  minViews: 150,
  dropThresholdPctPoints: 4.0,
  spikeThresholdPctPoints: 2.5,
})

run('parseIso8601Duration parses hours, minutes, seconds', () => {
  assert.equal(parseIso8601Duration('PT1H14M23S'), 4463)
  assert.equal(parseIso8601Duration('PT6M45S'), 405)
  assert.equal(parseIso8601Duration('PT58S'), 58)
  assert.equal(parseIso8601Duration('invalid'), 0)
  assert.equal(formatTimestampSekunden(405), '06:45')
  assert.equal(formatTimestampSekunden(4463), '1:14:23')
})

run('klassifiziereSnapshotWindow buckets video age accurately', () => {
  assert.equal(klassifiziereSnapshotWindow(48), '48h')
  assert.equal(klassifiziereSnapshotWindow(168), '7d')
  assert.equal(klassifiziereSnapshotWindow(672), '28d')
  assert.equal(klassifiziereSnapshotWindow(2000), '90d')
  assert.equal(klassifiziereSnapshotWindow(5000), 'lifetime')
})

run('trafficSourceLabel maps SUBSCRIBER to Browse and RELATED_VIDEO to Suggested', () => {
  assert.match(trafficSourceLabel('SUBSCRIBER'), /Browse/i)
  assert.match(trafficSourceLabel('RELATED_VIDEO'), /Suggested|Vorgeschlagen/i)
})

run('bewerteDatenQualitaet enforces strict 72h & 150 views guardrails', () => {
  const young = bewerteDatenQualitaet({ videoAgeHours: 48, views: 500 }, config)
  assert.equal(young.analysisStatus, 'insufficient_data')
  assert.match(young.insufficientReason ?? '', /48 Std/)

  const lowViews = bewerteDatenQualitaet({ videoAgeHours: 200, views: 95, engagedViews: 80 }, config)
  assert.equal(lowViews.analysisStatus, 'insufficient_data')
  assert.match(lowViews.insufficientReason ?? '', /95 Aufrufe/)

  const bothFail = bewerteDatenQualitaet({ videoAgeHours: 12, views: 40 }, config)
  assert.equal(bothFail.analysisStatus, 'insufficient_data')
  assert.match(bothFail.insufficientReason ?? '', /·/)

  const qualified = bewerteDatenQualitaet({ videoAgeHours: 120, views: 160 }, config)
  assert.equal(qualified.analysisStatus, 'qualified')
  assert.equal(qualified.insufficientReason, null)
})

run('erkenneVideoFormat classifies deep_dive, duel, earnings, short', () => {
  assert.equal(erkenneVideoFormat({ title: 'Anything', durationSeconds: 800, agentTyp: 'aktienanalyse' }), 'deep_dive')
  assert.equal(erkenneVideoFormat({ title: 'Anything', durationSeconds: 800, agentTyp: 'aktienduell' }), 'duel')
  assert.equal(erkenneVideoFormat({ title: 'Anything', durationSeconds: 420, agentTyp: 'quarterly_earnings' }), 'earnings')
  assert.equal(erkenneVideoFormat({ title: 'MSFT vs GOOGL', durationSeconds: 840 }), 'duel')
  assert.equal(erkenneVideoFormat({ title: 'ASML Q4 2025 Earnings Breakdown', durationSeconds: 420 }), 'earnings')
  assert.equal(erkenneVideoFormat({ title: 'Quick tip', durationSeconds: 45 }), 'short')
})

run('parseVideoChapters parses real Daily Moat chapter timestamps', () => {
  const desc = [
    'Deep dive analysis.',
    'Chapters:',
    '00:00 10 years, $10,000',
    '00:50 How they make money',
    '02:21 The moat',
    '04:24 The cash machine',
    '08:20 Valuation corridor',
    '10:51 Risks, scorecard & buy zone',
  ].join('\n')
  const chapters = parseVideoChapters(desc, 802)
  assert.equal(chapters.length, 6)
  assert.equal(chapters[0]!.startSec, 0)
  assert.equal(chapters[0]!.endSec, 50)
  assert.equal(chapters[5]!.title, 'Risks, scorecard & buy zone')
  assert.equal(chapters[5]!.endSec, 802)
})

run('erkenneRetentionDropsUndSpikes detects intro drop, gradual mid-video drop and rewatch spike', () => {
  // 50-Punkte-Kurve mit steilem Intro-Drop + schleichendem Mid-Video-Verlust (-5.5 Pp. über 4 Schritte)
  const curve: RetentionPoint[] = []
  for (let i = 1; i <= 50; i++) {
    const ratio = i * 0.02
    let watch = 0.5
    if (i === 1) watch = 0.95
    else if (i === 2) watch = 0.75
    else if (i === 3) watch = 0.62
    else if (i >= 4 && i <= 20) watch = 0.55 - (i - 4) * 0.002
    else if (i >= 21 && i <= 25) watch = 0.518 - (i - 20) * 0.015 // -7.5 Pp. über 5 Schritte
    else if (i === 35) watch = 0.48 // +3.7 Pp. Rewatch-Spike
    else watch = 0.443
    curve.push({
      elapsedRatio: ratio,
      elapsedSeconds: Math.round(ratio * 800),
      audienceWatchRatio: watch,
      relativeRetentionPerformance: i >= 21 && i <= 25 ? 0.35 : 0.62,
    })
  }
  const { drops, spikes } = erkenneRetentionDropsUndSpikes(curve, 800, config)
  assert.ok(drops.length >= 2, `Expected intro + mid-video drop, got ${drops.length}`)
  assert.ok(drops.some((d) => d.startRatio <= 0.08), 'Expected intro drop')
  assert.ok(drops.some((d) => d.startRatio >= 0.35 && d.startRatio <= 0.55), 'Expected gradual mid-video drop')
  assert.ok(spikes.length >= 1, 'Expected rewatch spike')
  assert.equal(spikes[0]!.timestampSec, 560)
})

run('berechneKapitelRetention & berechneHookUndVelocityMetriken compute exact values', () => {
  const chapters = parseVideoChapters('00:00 Hook\n01:00 Moat\n03:00 Fazit', 300)
  const curve: RetentionPoint[] = [
    { elapsedRatio: 0.05, elapsedSeconds: 15, audienceWatchRatio: 0.8, relativeRetentionPerformance: 0.6 },
    { elapsedRatio: 0.1, elapsedSeconds: 30, audienceWatchRatio: 0.7, relativeRetentionPerformance: 0.65 },
    { elapsedRatio: 0.2, elapsedSeconds: 60, audienceWatchRatio: 0.55, relativeRetentionPerformance: 0.5 },
    { elapsedRatio: 0.5, elapsedSeconds: 150, audienceWatchRatio: 0.42, relativeRetentionPerformance: 0.48 },
    { elapsedRatio: 0.6, elapsedSeconds: 180, audienceWatchRatio: 0.4, relativeRetentionPerformance: 0.7 },
    { elapsedRatio: 0.96, elapsedSeconds: 288, audienceWatchRatio: 0.25, relativeRetentionPerformance: 0.55 },
  ]
  const chRet = berechneKapitelRetention(
    chapters,
    curve,
    [{ ratio: 0.6, timestampSec: 180, deltaPctPoints: 4, watchRatio: 0.4 }],
    300,
  )
  assert.equal(chRet.length, 3)
  assert.equal(chRet[2]!.rewatchSpikeCount, 1)
  assert.equal(chRet[0]!.startWatchPct, 100)
  assert.equal(chRet[0]!.endWatchPct, 55)

  const evergreen = berechneHookUndVelocityMetriken({
    curve,
    durationSeconds: 300,
    views: 1000,
    engagedViews: 350,
    dailyVelocity: Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      views: 100,
      engagedViews: 35,
      watchTimeMinutes: 200,
      subscribersGained: 1,
      subscribersLost: 0,
      netSubscribers: 1,
    })),
  })
  assert.equal(evergreen.retention15sPct, 80)
  assert.equal(evergreen.retention30sPct, 70)
  assert.equal(evergreen.retention60sPct, 55)
  assert.equal(evergreen.engagedRatePct, 35)
  assert.equal(evergreen.velocityType, 'evergreen')

  const frontLoaded = berechneHookUndVelocityMetriken({
    curve,
    durationSeconds: 300,
    views: 1000,
    engagedViews: 300,
    dailyVelocity: [
      { date: '2026-12-01', views: 500, engagedViews: 150, watchTimeMinutes: 500, subscribersGained: 2, subscribersLost: 0, netSubscribers: 2 },
      { date: '2026-12-02', views: 250, engagedViews: 75, watchTimeMinutes: 250, subscribersGained: 1, subscribersLost: 0, netSubscribers: 1 },
      { date: '2026-12-03', views: 100, engagedViews: 30, watchTimeMinutes: 100, subscribersGained: 0, subscribersLost: 0, netSubscribers: 0 },
      { date: '2026-12-04', views: 50, engagedViews: 15, watchTimeMinutes: 50, subscribersGained: 0, subscribersLost: 0, netSubscribers: 0 },
    ],
  })
  assert.equal(frontLoaded.velocityType, 'front_loaded')
})

run('parseStudioCtrCsv parses both English and German Studio exports', () => {
  const enCsv = [
    'Content,Video title,Impressions,Impressions click-through rate (%)',
    'Total,,12000,4.5',
    'dQw4w9WgXcQ,Sample Video A,5400,5.2',
    'abcDEF12345,"Sample, Video B",3100,3.8',
  ].join('\n')
  const enRows = parseStudioCtrCsv(enCsv)
  assert.equal(enRows.length, 2)
  assert.deepEqual(enRows[0], { videoId: 'dQw4w9WgXcQ', impressions: 5400, impressionsCtr: 5.2 })
  assert.deepEqual(enRows[1], { videoId: 'abcDEF12345', impressions: 3100, impressionsCtr: 3.8 })

  const deCsv = [
    'Inhalt;Videotitel;Impressionen;Klickrate der Impressionen (%)',
    'Gesamt;;8000;4,1%',
    'xyzXYZ98765;Analyse Aktie;2.450;4,75%',
  ].join('\n')
  const deRows = parseStudioCtrCsv(deCsv)
  assert.equal(deRows.length, 1)
  assert.deepEqual(deRows[0], { videoId: 'xyzXYZ98765', impressions: 2450, impressionsCtr: 4.75 })
})

run('aggregiereKanalMuster computes SUBSCRIBER=Browse, RELATED_VIDEO=Suggested and chapterHeatmap', () => {
  const makeItem = (
    id: string,
    type: VideoWithLatestSnapshot['video']['videoType'],
    views: number,
    ageHours: number,
    avgPct: number,
    tpl: string | null,
    midroll: boolean | null,
    dropStartRatio: number,
  ): VideoWithLatestSnapshot => ({
    video: {
      videoId: id,
      channelId: 'ch1',
      title: `Video ${id}`,
      description: '00:00 10 years, $10,000\n01:30 How they make money\n05:00 The moat',
      publishedAt: '2026-10-01T12:00:00Z',
      durationSeconds: 600,
      tags: [],
      thumbnailUrl: null,
      privacyStatus: 'public',
      videoType: type,
      templateVersion: tpl,
      promptVersion: 'p1',
      hasMidrollCta: midroll,
      customNotes: null,
      agentAuftragId: null,
      firstSeenAt: '2026-10-01T12:00:00Z',
      updatedAt: '2026-10-01T12:00:00Z',
    },
    snapshotCount: 2,
    latestSnapshot: {
      id: `snap-${id}`,
      videoId: id,
      capturedAt: '2026-10-15T12:00:00Z',
      snapshotWindow: '7d',
      videoAgeHours: ageHours,
      views,
      engagedViews: Math.round(views * 0.35),
      estimatedMinutesWatched: views * 4,
      averageViewDuration: 240,
      averageViewPercentage: avgPct,
      likes: 20,
      dislikes: 1,
      comments: 4,
      shares: 5,
      playlistAdds: 3,
      cardClickRate: null,
      subscribersGained: Math.round(views * 0.02),
      subscribersLost: 1,
      impressions: 3000,
      impressionsCtr: 4.5,
      subConversionRate: 0.02,
      trafficSources: [
        { sourceType: 'SUBSCRIBER', label: 'Startseite & Browse (Home/Abos)', views: Math.round(views * 0.6), watchTimeMinutes: 100, sharePct: 60 },
        { sourceType: 'YT_SEARCH', label: 'YouTube-Suche', views: Math.round(views * 0.3), watchTimeMinutes: 80, sharePct: 30 },
        { sourceType: 'RELATED_VIDEO', label: 'Vorgeschlagen (Suggested)', views: Math.round(views * 0.1), watchTimeMinutes: 20, sharePct: 10 },
      ],
      deviceTypes: [
        { deviceType: 'MOBILE', label: 'Mobile', views: Math.round(views * 0.5), watchTimeMinutes: 90, avgViewDuration: 210, avgViewPercentage: 35, sharePct: 50 },
        { deviceType: 'TV', label: 'TV / Smart-TV', views: Math.round(views * 0.5), watchTimeMinutes: 140, avgViewDuration: 300, avgViewPercentage: 50, sharePct: 50 },
      ],
      subscribedStatus: [],
      playbackLocations: [],
      countries: [],
      searchTerms: [],
      chaptersAnalysis: [],
      dailyVelocity: [],
      hookMetrics: null,
      retentionCurve: [
        { elapsedRatio: 0.05, elapsedSeconds: 30, audienceWatchRatio: 0.78, relativeRetentionPerformance: 0.55 },
        { elapsedRatio: 0.15, elapsedSeconds: 90, audienceWatchRatio: 0.6, relativeRetentionPerformance: 0.48 },
        { elapsedRatio: 0.5, elapsedSeconds: 300, audienceWatchRatio: 0.45, relativeRetentionPerformance: 0.52 },
        { elapsedRatio: 0.96, elapsedSeconds: 576, audienceWatchRatio: 0.22, relativeRetentionPerformance: 0.45 },
      ],
      detectedDrops: [
        {
          startRatio: dropStartRatio,
          endRatio: dropStartRatio + 0.05,
          startSec: Math.round(dropStartRatio * 600),
          endSec: Math.round((dropStartRatio + 0.05) * 600),
          dropPctPoints: 10,
          watchRatioBefore: 0.78,
          watchRatioAfter: 0.68,
        },
      ],
      detectedSpikes: [],
      analysisStatus: 'qualified',
      insufficientReason: null,
    },
  })

  const items: VideoWithLatestSnapshot[] = [
    makeItem('dd1', 'deep_dive', 400, 150, 42, 'v1', false, 0.06),
    makeItem('dd2', 'deep_dive', 520, 200, 48, 'v2', true, 0.07),
    makeItem('du1', 'duel', 300, 180, 45, 'v2', true, 0.12),
    makeItem('low1', 'deep_dive', 50, 200, 35, 'v2', true, 0.05),
    makeItem('new1', 'earnings', 800, 24, 50, 'v2', true, 0.05),
  ]

  const agg = aggregiereKanalMuster(items, config, 'all')
  assert.equal(agg.qualifiedCount, 3)
  assert.equal(agg.excludedCount, 2)
  assert.equal(agg.formats.length, 2)

  const dd = agg.formats.find((f) => f.videoType === 'deep_dive')!
  assert.equal(dd.videoCount, 2)
  assert.equal(dd.avgEngagedRatePct, 35)
  assert.equal(dd.videoCorrelations[0]!.browseSharePct, 60)
  assert.equal(dd.videoCorrelations[0]!.suggestedSharePct, 10)
  assert.equal(dd.chapterHeatmap.length, 3)
  assert.equal(dd.recurringDropZones.length, 1)
  assert.equal(dd.recurringDropZones[0]!.affectedVideoCount, 2)
  assert.equal(dd.templateVersionComparison.length, 2)
  assert.equal(dd.avgCtrPct, 4.5)
})

run('baueInsufficientDataReport builds complete 3-section markdown when 0 videos qualify', () => {
  const agg = aggregiereKanalMuster([], config, 'all')
  const { summaryJson, markdownContent } = baueInsufficientDataReport(agg, config)
  assert.equal(summaryJson.topMuster.length, 0)
  assert.ok(markdownContent.includes('## 1. Datenbasis & ausgeschlossene Videos'))
  assert.ok(markdownContent.includes('## 2. Die 1–3 stärksten kanalübergreifenden Muster'))
  assert.ok(markdownContent.includes('## 3. Konkrete Änderungsvorschläge'))
  assert.ok(markdownContent.includes('Human-in-the-Loop'))
})

run('bereinigeZielDateien rejects hallucinated paths and baueAntigravityPrompt includes verification', () => {
  const cleaned = bereinigeZielDateien(
    [
      'src/fake/does-not-exist.ts',
      'remotion/longform/AktienAnalyseLegacy.tsx',
      'remotion/longform/LongChart.tsx',
      'remotion/longform/LongJahresChart.tsx',
      'remotion/longform/v2/scenes/Ch01RealityCheck.tsx',
    ],
    'Deep Dive',
    'remotion_visual',
  )
  assert.deepEqual(cleaned, [
    'remotion/longform/AktienAnalyseLegacy.tsx',
    'remotion/longform/LongChart.tsx',
    'remotion/longform/LongJahresChart.tsx',
    'remotion/longform/v2/scenes/Ch01RealityCheck.tsx',
  ])

  const fallback = bereinigeZielDateien(['foo/bar.ts'], 'Duel', 'skript_prompt')
  assert.ok(fallback.includes('lib/youtube/duel/duel-script-server.ts'))

  const tag = formatiereTemplateVersionTag('Deep Dive', 'Hook Kürzung 15s!')
  assert.match(tag, /^dd-hook-kuerzung-15s/)

  const prompt = baueAntigravityPrompt({
    ziel: 'remotion_visual',
    format: 'Deep Dive',
    titel: 'Hook 15s Test',
    problem: '-41 Pp. Drop in Kapitel 1',
    konkreterVorschlag: 'Kürze 10k-Intro auf 15s',
    erwarteterEffekt: 'Höhere 60s-Retention',
    messMetrik: 'intro_retention_60s',
    prioritaet: 'hoch',
    zielDateien: cleaned,
    vorgeschlageneTemplateVersion: tag,
    primaerMetrik: 'intro_retention_60s',
    zielDelta: 6,
  })
  assert.ok(prompt.includes('remotion/longform/v2/scenes/Ch01RealityCheck.tsx'))
  assert.ok(prompt.includes(tag))
  assert.ok(prompt.includes('npx tsc --noEmit'))
})

run('berechneMetrikSnapshotFuerVideos & bewerteExperiment handle waiting, won, regression, inconclusive', () => {
  const makeExpVideo = (
    id: string,
    publishedAt: string,
    ageHours: number,
    views: number,
    ret60: number,
    ch1Delta: number,
    tpl: string | null,
  ): VideoWithLatestSnapshot => ({
    video: {
      videoId: id,
      channelId: 'ch1',
      title: `Video ${id}`,
      description: '',
      publishedAt,
      durationSeconds: 600,
      tags: [],
      thumbnailUrl: null,
      privacyStatus: 'public',
      videoType: 'deep_dive',
      templateVersion: tpl,
      promptVersion: null,
      hasMidrollCta: null,
      customNotes: null,
      agentAuftragId: null,
      firstSeenAt: publishedAt,
      updatedAt: publishedAt,
    },
    snapshotCount: 1,
    latestSnapshot: {
      id: `s-${id}`,
      videoId: id,
      capturedAt: '2026-12-25T00:00:00Z',
      snapshotWindow: '7d',
      videoAgeHours: ageHours,
      views,
      engagedViews: Math.round(views * 0.4),
      estimatedMinutesWatched: views * 4,
      averageViewDuration: 240,
      averageViewPercentage: 32,
      likes: 10,
      dislikes: 0,
      comments: 2,
      shares: 1,
      playlistAdds: 1,
      cardClickRate: null,
      subscribersGained: 2,
      subscribersLost: 0,
      impressions: null,
      impressionsCtr: null,
      subConversionRate: 0.01,
      trafficSources: [],
      deviceTypes: [{ deviceType: 'DESKTOP', label: 'Desktop', views, watchTimeMinutes: 100, avgViewDuration: 200, avgViewPercentage: 28, sharePct: 100 }],
      subscribedStatus: [],
      playbackLocations: [{ locationType: 'WATCH', label: 'Wiedergabeseite', views: Math.round(views * 0.55), watchTimeMinutes: 80, sharePct: 55 }],
      countries: [],
      searchTerms: [],
      chaptersAnalysis: [
        {
          index: 1,
          title: '10 years, $10,000',
          startSec: 0,
          endSec: 60,
          durationSec: 60,
          startWatchPct: 95,
          endWatchPct: 95 + ch1Delta,
          retentionDeltaPctPoints: ch1Delta,
          avgRelativePct: 60,
          rewatchSpikeCount: 0,
        },
      ],
      dailyVelocity: [],
      hookMetrics: {
        retention15sPct: 85,
        retention30sPct: 72,
        retention60sPct: ret60,
        retentionMidpointPct: 35,
        retentionEndPct: 24,
        avgRelativeRetentionPct: 58,
        engagedRatePct: 40,
        velocityType: 'stable',
        first72hSharePct: 60,
      },
      retentionCurve: [],
      detectedDrops: [],
      detectedSpikes: [],
      analysisStatus: ageHours >= 72 && views >= 150 ? 'qualified' : 'insufficient_data',
      insufficientReason: null,
    },
  })

  const baseSnap = berechneMetrikSnapshotFuerVideos([
    makeExpVideo('b1', '2026-12-01T00:00:00Z', 300, 500, 55, -40, null),
  ])
  assert.equal(baseSnap.intro_retention_60s, 55)
  assert.equal(baseSnap.chapter1_drop_pp, -40)
  assert.equal(baseSnap.watch_page_share_pct, 55)

  const exp: YoutubeAnalyticsExperiment = {
    id: 'exp-1',
    reportId: null,
    title: 'Hook 15s',
    videoType: 'deep_dive',
    ziel: 'skript_prompt',
    templateVersionTag: 'dd-hook-15s',
    hypothesis: 'Test',
    antigravityPrompt: 'Test prompt',
    targetFiles: [],
    primaryMetric: 'intro_retention_60s',
    targetDelta: 5,
    minTreatmentVideos: 2,
    status: 'running',
    startedAt: '2026-12-10T00:00:00Z',
    completedAt: null,
    baselineVideoIds: ['b1'],
    baselineMetrics: baseSnap,
    notes: null,
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  }

  // 1) Waiting (< 2 qualified)
  const wRes = bewerteExperiment(
    exp,
    [
      makeExpVideo('t1', '2026-12-15T00:00:00Z', 120, 300, 63, -30, 'dd-hook-15s'),
      makeExpVideo('t2', '2026-12-24T00:00:00Z', 24, 50, 65, -28, null), // pending
    ],
    config,
  )
  assert.equal(wRes.verdict, 'waiting_for_data')
  assert.equal(wRes.qualifiedTreatmentVideos.length, 1)
  assert.equal(wRes.pendingTreatmentVideos.length, 1)

  // 2) Won (+8 Pp. >= +5 Pp.)
  const wonRes = bewerteExperiment(
    exp,
    [
      makeExpVideo('t1', '2026-12-15T00:00:00Z', 120, 300, 63, -30, 'dd-hook-15s'),
      makeExpVideo('t2', '2026-12-16T00:00:00Z', 150, 400, 63, -31, null), // date_window match
    ],
    config,
  )
  assert.equal(wonRes.verdict, 'won')
  assert.equal(wonRes.primaryDelta, 8)

  // 3) Regression (-6 Pp.)
  const regRes = bewerteExperiment(
    exp,
    [
      makeExpVideo('t1', '2026-12-15T00:00:00Z', 120, 300, 49, -46, 'dd-hook-15s'),
      makeExpVideo('t2', '2026-12-16T00:00:00Z', 150, 400, 49, -45, 'dd-hook-15s'),
    ],
    config,
  )
  assert.equal(regRes.verdict, 'regression')

  // 4) Inconclusive (+2 Pp. < +5 Pp.)
  const incRes = bewerteExperiment(
    exp,
    [
      makeExpVideo('t1', '2026-12-15T00:00:00Z', 120, 300, 57, -38, 'dd-hook-15s'),
      makeExpVideo('t2', '2026-12-16T00:00:00Z', 150, 400, 57, -38, 'dd-hook-15s'),
    ],
    config,
  )
  assert.equal(incRes.verdict, 'inconclusive')
})

function parseCsvRowsForTest(csv: string): string[][] {
  const src = csv.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch !== '\r') {
      cell += ch
    }
  }
  row.push(cell)
  rows.push(row)
  return rows
}

function makeExportFixtures(): {
  dashboard: YoutubeAnalyticsDashboardData
  report: YoutubeAnalyticsReport
  evaluatedExp: EvaluatedExperiment
} {
  const videos: VideoWithLatestSnapshot[] = [
    {
      video: {
        videoId: 'vid-exp-1',
        channelId: 'ch1',
        title: 'ASML | Deep Dive, "Moat" & Valuation',
        description: '00:00 Hook\n01:00 Moat\n04:00 Valuation',
        publishedAt: '2026-12-10T10:00:00Z',
        durationSeconds: 600,
        tags: ['asml'],
        thumbnailUrl: null,
        privacyStatus: 'public',
        videoType: 'deep_dive',
        templateVersion: 'dd-hook-v2',
        promptVersion: 'p3.1',
        hasMidrollCta: true,
        customNotes: 'Line 1\nLine 2, "quoted"',
        agentAuftragId: null,
        firstSeenAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-12T10:00:00Z',
      },
      snapshotCount: 2,
      latestSnapshot: {
        id: 'snap-exp-1',
        videoId: 'vid-exp-1',
        capturedAt: '2026-12-20T10:00:00Z',
        snapshotWindow: '7d',
        videoAgeHours: 240,
        views: 1200,
        engagedViews: 480,
        estimatedMinutesWatched: 5400,
        averageViewDuration: 270,
        averageViewPercentage: 45,
        likes: 65,
        dislikes: 2,
        comments: 12,
        shares: 18,
        playlistAdds: 9,
        cardClickRate: null,
        subscribersGained: 24,
        subscribersLost: 2,
        impressions: 20000,
        impressionsCtr: 5.4,
        subConversionRate: 0.02,
        trafficSources: [
          { sourceType: 'SUBSCRIBER', label: 'Startseite & Browse (Home/Abos)', views: 720, watchTimeMinutes: 3000, sharePct: 60 },
          { sourceType: 'RELATED_VIDEO', label: 'Vorgeschlagen (Suggested)', views: 300, watchTimeMinutes: 1500, sharePct: 25 },
        ],
        deviceTypes: [
          { deviceType: 'DESKTOP', label: 'Desktop', views: 600, watchTimeMinutes: 2700, avgViewDuration: 270, avgViewPercentage: 45, sharePct: 50 },
          { deviceType: 'MOBILE', label: 'Mobile', views: 600, watchTimeMinutes: 2700, avgViewDuration: 270, avgViewPercentage: 45, sharePct: 50 },
        ],
        subscribedStatus: [
          { status: 'SUBSCRIBED', label: 'Abonnenten', views: 400, watchTimeMinutes: 2000, avgViewDuration: 300, avgViewPercentage: 50, sharePct: 33.3 },
          { status: 'UNSUBSCRIBED', label: 'Nicht-Abonnenten', views: 800, watchTimeMinutes: 3400, avgViewDuration: 255, avgViewPercentage: 42.5, sharePct: 66.7 },
        ],
        playbackLocations: [
          { locationType: 'WATCH', label: 'Wiedergabeseite', views: 900, watchTimeMinutes: 4500, sharePct: 75 },
        ],
        countries: [
          { countryCode: 'US', label: 'USA', views: 600, watchTimeMinutes: 2800, avgViewDuration: 280, avgViewPercentage: 46.7, sharePct: 50 },
        ],
        searchTerms: [{ term: 'asml stock analysis', views: 85, watchTimeMinutes: 400, sharePct: 7.1 }],
        chaptersAnalysis: [
          {
            index: 1,
            title: 'Hook | Intro',
            startSec: 0,
            endSec: 60,
            durationSec: 60,
            startWatchPct: 96,
            endWatchPct: 64,
            retentionDeltaPctPoints: -32,
            avgRelativePct: 61,
            rewatchSpikeCount: 0,
          },
          {
            index: 2,
            title: 'Moat',
            startSec: 60,
            endSec: 240,
            durationSec: 180,
            startWatchPct: 64,
            endWatchPct: 52,
            retentionDeltaPctPoints: -12,
            avgRelativePct: 58,
            rewatchSpikeCount: 1,
          },
        ],
        dailyVelocity: [
          { date: '2026-12-10', views: 400, engagedViews: 160, watchTimeMinutes: 1800, subscribersGained: 8, subscribersLost: 0, netSubscribers: 8 },
          { date: '2026-12-11', views: 300, engagedViews: 120, watchTimeMinutes: 1350, subscribersGained: 6, subscribersLost: 1, netSubscribers: 5 },
        ],
        hookMetrics: {
          retention15sPct: 86,
          retention30sPct: 74,
          retention60sPct: 64,
          retentionMidpointPct: 48,
          retentionEndPct: 31,
          avgRelativeRetentionPct: 59,
          engagedRatePct: 40,
          velocityType: 'stable',
          first72hSharePct: 58,
        },
        retentionCurve: [
          { elapsedRatio: 0.05, elapsedSeconds: 30, audienceWatchRatio: 0.74, relativeRetentionPerformance: 0.62 },
          { elapsedRatio: 0.1, elapsedSeconds: 60, audienceWatchRatio: 0.64, relativeRetentionPerformance: 0.59 },
          { elapsedRatio: 0.5, elapsedSeconds: 300, audienceWatchRatio: 0.48, relativeRetentionPerformance: 0.55 },
          { elapsedRatio: 0.96, elapsedSeconds: 576, audienceWatchRatio: 0.31, relativeRetentionPerformance: 0.52 },
        ],
        detectedDrops: [
          {
            startRatio: 0.0,
            endRatio: 0.1,
            startSec: 0,
            endSec: 60,
            dropPctPoints: 32,
            watchRatioBefore: 0.96,
            watchRatioAfter: 0.64,
          },
        ],
        detectedSpikes: [
          { ratio: 0.25, timestampSec: 150, deltaPctPoints: 3.5, watchRatio: 0.58 },
        ],
        analysisStatus: 'qualified',
        insufficientReason: null,
      },
    },
  ]

  const baseMetrics = berechneMetrikSnapshotFuerVideos(videos)
  const experiment: YoutubeAnalyticsExperiment = {
    id: 'exp-export-1',
    reportId: 'rep-1',
    title: 'Hook auf 15s straffen',
    videoType: 'deep_dive',
    ziel: 'remotion_visual',
    templateVersionTag: 'dd-hook-15s',
    hypothesis: 'Schneller Einstieg senkt den Drop in Kapitel 1.',
    antigravityPrompt: 'Prompt text',
    targetFiles: ['remotion/longform/v2/scenes/Ch01RealityCheck.tsx'],
    primaryMetric: 'intro_retention_60s',
    targetDelta: 5,
    minTreatmentVideos: 3,
    status: 'running',
    startedAt: '2026-12-15T00:00:00Z',
    completedAt: null,
    baselineVideoIds: ['vid-exp-1'],
    baselineMetrics: baseMetrics,
    notes: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  }
  const evaluatedExp = bewerteExperiment(experiment, videos, config)

  const report: YoutubeAnalyticsReport = {
    id: 'rep-1',
    createdAt: '2026-12-26T09:00:00Z',
    reportDate: '2026-12-26',
    videoTypeFilter: 'all',
    configMinViews: 150,
    configMinAgeHours: 72,
    qualifiedVideoCount: 1,
    excludedVideoCount: 0,
    modelUsed: 'gemini-3-pro',
    summaryJson: {
      datenbasis: 'Basis: 1 qualifiziertes Deep-Dive-Video.',
      kapitelUndHookDiagnose: 'Kapitel 1 verliert 32 Pp. in 60s.',
      geraeteUndTrafficKontext: '60% Browse (SUBSCRIBER), 25% Suggested (RELATED_VIDEO).',
      seoUndZielgruppenInsights: 'US-Anteil bei 50%.',
      topMuster: [
        {
          titel: 'Steiler Intro-Verlust',
          format: 'Deep Dive',
          zeitfenster: '00:00–01:00',
          kennzahl: '-32.0 Pp. in Kapitel 1',
          betroffeneVideos: ['vid-exp-1'],
          ursacheHypothese: 'Langes 10k-Intro ohne Zahl in den ersten 5 Sekunden.',
        },
      ],
      aenderungsvorschlaege: [
        {
          ziel: 'remotion_visual',
          format: 'Deep Dive',
          titel: 'EXCLUSIVER_VORSCHLAGS_TITEL_XYZ',
          problem: 'Hoher Drop in Kapitel 1',
          istZustand: '90s Backtest-Intro',
          sollZustand: '15s Visual-Hook mit Kernzahl',
          konkreterVorschlag: 'Kürze den Einstieg auf 15 Sekunden.',
          erwarteterEffekt: '+5 Pp. 60s-Retention',
          messMetrik: 'intro_retention_60s',
          prioritaet: 'hoch',
          zielDateien: ['remotion/longform/v2/scenes/Ch01RealityCheck.tsx'],
          vorgeschlageneTemplateVersion: 'dd-hook-15s',
          primaerMetrik: 'intro_retention_60s',
          zielDelta: 5,
          ausfuehrungshinweis: 'Orchestrator (Neon)',
        },
      ],
    },
    markdownContent: '# Weekly Report',
    reportFilePath: 'reports/weekly-analytics-2026-12-26.md',
  }

  const dashboard: YoutubeAnalyticsDashboardData = {
    ok: true,
    schemaFehlt: false,
    erweiterteSpaltenFehlen: false,
    experimenteSchemaFehlt: false,
    config,
    channelSnapshot: {
      id: 'ch-snap-1',
      channelId: 'ch1',
      channelTitle: 'Daily Moat',
      capturedAt: '2026-12-26T08:00:00Z',
      windowDays: 28,
      views: 15000,
      engagedViews: 6000,
      estimatedMinutesWatched: 60000,
      averageViewDuration: 240,
      averageViewPercentage: 42.5,
      likes: 750,
      dislikes: 15,
      comments: 95,
      shares: 120,
      playlistAdds: 80,
      subscribersGained: 210,
      subscribersLost: 20,
      totalSubscribers: 1450,
      totalVideos: 18,
      trafficSources: videos[0]!.latestSnapshot!.trafficSources,
      deviceTypes: videos[0]!.latestSnapshot!.deviceTypes,
      dailyTrend: videos[0]!.latestSnapshot!.dailyVelocity,
      countries: videos[0]!.latestSnapshot!.countries,
      subscribedStatus: videos[0]!.latestSnapshot!.subscribedStatus,
      playbackLocations: videos[0]!.latestSnapshot!.playbackLocations,
      operatingSystems: [{ os: 'WINDOWS', label: 'Windows', views: 5000, watchTimeMinutes: 20000, sharePct: 33.3 }],
      demographics: [{ ageGroup: 'age25-34', gender: 'male', viewerPercentage: 42.5 }],
      topSearchTerms: videos[0]!.latestSnapshot!.searchTerms,
      topSuggestedSources: [{ sourceVideoId: 'src-1', title: 'Other Stock Video', channelTitle: 'Peer Channel', views: 450, watchTimeMinutes: 1800, sharePct: 3.0 }],
      topExternalSources: [{ source: 'reddit.com', views: 120, watchTimeMinutes: 480, sharePct: 0.8 }],
    },
    channelAggregation: aggregiereKanalMuster(videos, config, 'all'),
    videos,
    reports: [report],
    experiments: [evaluatedExp],
    stats: {
      totalVideos: 1,
      qualifiedVideos: 1,
      insufficientVideos: 0,
      byType: { deep_dive: 1, duel: 0, earnings: 0, short: 0, other: 0, unknown: 0 },
    },
  }

  return { dashboard, report, evaluatedExp }
}

run('baueAnalyticsDatenMarkdown includes data sections, respects briefing toggle and excludes proposals', () => {
  const { dashboard } = makeExportFixtures()
  const withBriefing = baueAnalyticsDatenMarkdown(dashboard, { includeBriefingHeader: true })
  assert.ok(withBriefing.includes('YouTube-Strategist, Algorithmus-Analyst & Growth-Director'))
  assert.ok(withBriefing.includes('Brutale Diagnose (Status Quo)'))
  assert.ok(withBriefing.includes('Packaging-Audit (Impressions & CTR)'))
  assert.ok(withBriefing.includes('Top-3-Hebel'))
  assert.ok(withBriefing.includes('Daily Moat'))
  assert.ok(withBriefing.includes('Longform only (ohne Shorts)'))
  assert.ok(withBriefing.includes('## 3. Kanalübergreifende Format-Aggregate'))
  assert.ok(withBriefing.includes('Kapitel-Heatmap'))
  assert.ok(withBriefing.includes('Einzel-Retention-Kurven & Watch-Page-Split'))
  assert.ok(withBriefing.includes('Packaging-Audit-Blöcke'))
  assert.ok(withBriefing.includes('Suggested-Traffic auf Video-Ebene'))
  assert.ok(withBriefing.includes('ASML / Deep Dive'))
  assert.ok(withBriefing.includes('Hook auf 15s straffen'))
  assert.ok(!withBriefing.includes('EXCLUSIVER_VORSCHLAGS_TITEL_XYZ'))

  const withoutBriefing = baueAnalyticsDatenMarkdown(dashboard, { includeBriefingHeader: false })
  assert.ok(!withoutBriefing.includes('YouTube-Strategist, Algorithmus-Analyst & Growth-Director'))
  assert.ok(withoutBriefing.includes('## 1. Leitplanken & Daten-Überblick'))
})

run('baueVorschlaegeMarkdown includes report metadata, patterns, proposals and briefing toggle', () => {
  const { report, evaluatedExp } = makeExportFixtures()
  const md = baueVorschlaegeMarkdown(report, { includeBriefingHeader: true, experiments: [evaluatedExp] })
  assert.ok(md.includes('Brutales Review der bestehenden KI-Vorschläge'))
  assert.ok(md.includes('gemini-3-pro'))
  assert.ok(md.includes('Steiler Intro-Verlust'))
  assert.ok(md.includes('EXCLUSIVER_VORSCHLAGS_TITEL_XYZ'))
  assert.ok(md.includes('90s Backtest-Intro'))
  assert.ok(md.includes('15s Visual-Hook mit Kernzahl'))
  assert.ok(md.includes('remotion/longform/v2/scenes/Ch01RealityCheck.tsx'))
  assert.ok(md.includes('npx tsc --noEmit'))
  assert.ok(md.includes('## Aktive & bisherige Experimente'))

  const noHeader = baueVorschlaegeMarkdown(report, { includeBriefingHeader: false })
  assert.ok(!noHeader.includes('Brutales Review der bestehenden KI-Vorschläge'))
})

run('baueKomplettExportMarkdown combines data + report and handles null report', () => {
  const { dashboard, report } = makeExportFixtures()
  const full = baueKomplettExportMarkdown(dashboard, report, { includeBriefingHeader: true })
  assert.ok(full.includes('TEIL A — Rohe Analytics-Daten'))
  assert.ok(full.includes('TEIL B — Aktuelle KI-Analyse & Änderungsvorschläge'))
  assert.ok(full.includes('EXCLUSIVER_VORSCHLAGS_TITEL_XYZ'))
  assert.ok(full.includes('Daily Moat'))

  const withoutReport = baueKomplettExportMarkdown(dashboard, null, { includeBriefingHeader: false })
  assert.ok(withoutReport.includes('Noch kein KI-Analyse-Report vorhanden'))
  assert.ok(!withoutReport.includes('EXCLUSIVER_VORSCHLAGS_TITEL_XYZ'))
})

run('JSON exporters produce valid structured payloads with expected fields', () => {
  const { dashboard, report, evaluatedExp } = makeExportFixtures()

  const dataJson = JSON.parse(baueAnalyticsDatenJson(dashboard)) as Record<string, unknown>
  assert.equal(dataJson.schemaVersion, 'youtube-analytics-data-v1')
  assert.equal(dataJson.exportType, 'data_only')
  assert.equal('reports' in dataJson, false)
  assert.equal((dataJson.videos as VideoWithLatestSnapshot[])[0]!.latestSnapshot!.retentionCurve.length, 4)

  const strippedJson = JSON.parse(baueAnalyticsDatenJson(dashboard, { includeRetentionCurves: false })) as {
    videos: Array<{ latestSnapshot: Record<string, unknown> }>
  }
  assert.equal('retentionCurve' in strippedJson.videos[0]!.latestSnapshot, false)

  const propJson = JSON.parse(baueVorschlaegeJson(report, [evaluatedExp])) as {
    schemaVersion: string
    exportType: string
    summary: { aenderungsvorschlaege: Array<{ antigravityPrompt?: string }> }
    experiments: unknown[]
  }
  assert.equal(propJson.schemaVersion, 'youtube-analytics-proposals-v1')
  assert.equal(propJson.exportType, 'proposals_only')
  assert.ok((propJson.summary.aenderungsvorschlaege[0]!.antigravityPrompt ?? '').includes('npx tsc --noEmit'))
  assert.equal(propJson.experiments.length, 1)

  const fullJson = JSON.parse(baueKomplettExportJson(dashboard, report)) as {
    schemaVersion: string
    exportType: string
    channelAggregation: unknown
    videos: unknown[]
    activeReport: { reportMeta: { id: string } }
    allReportsOverview: Array<{ proposalCount: number }>
  }
  assert.equal(fullJson.schemaVersion, 'youtube-analytics-complete-v1')
  assert.equal(fullJson.exportType, 'complete')
  assert.ok(fullJson.channelAggregation)
  assert.equal(fullJson.videos.length, 1)
  assert.equal(fullJson.activeReport.reportMeta.id, 'rep-1')
  assert.equal(fullJson.allReportsOverview[0]!.proposalCount, 1)
})

run('baueVideosCsv emits UTF-8 BOM, RFC-4180 escaping and matching column counts', () => {
  const { dashboard } = makeExportFixtures()
  const csv = baueVideosCsv(dashboard.videos)
  assert.ok(csv.startsWith('\uFEFF'))
  const rows = parseCsvRowsForTest(csv)
  assert.equal(rows.length, 2)
  assert.equal(rows[0]!.length, 47)
  assert.equal(rows[1]!.length, 47)
  assert.equal(rows[1]![1], 'ASML | Deep Dive, "Moat" & Valuation')
  assert.equal(rows[1]![46], 'Line 1\nLine 2, "quoted"')
})

run('interpoliereRetentionBeiRatio performs linear interpolation (fixes wqqeU9zh1BM & 0s)', () => {
  const curve: RetentionPoint[] = [
    { elapsedRatio: 0.01, elapsedSeconds: 10, audienceWatchRatio: 1.0, relativeRetentionPerformance: 0.38 },
    { elapsedRatio: 0.02, elapsedSeconds: 20, audienceWatchRatio: 0.5833, relativeRetentionPerformance: 0.45 },
    { elapsedRatio: 0.5, elapsedSeconds: 503, audienceWatchRatio: 0.1667, relativeRetentionPerformance: 0.46 },
    { elapsedRatio: 1.0, elapsedSeconds: 1005, audienceWatchRatio: 0.1667, relativeRetentionPerformance: 0.22 },
  ]
  const at0 = interpoliereRetentionBeiRatio(curve, 0)
  assert.equal(at0?.watchPct, 100)
  const at15s = interpoliereRetentionBeiRatio(curve, 15 / 1005)!
  assert.ok(at15s.watchPct > 78 && at15s.watchPct < 81, `Expected ~79.5%, got ${at15s.watchPct}`)
})

run('resolveAnalyticsViews fixes Data-API lag distortion (60OEgARP-6U 6.8% -> 60.0%)', () => {
  const aViews = resolveAnalyticsViews({
    views: 265,
    analyticsViews: null,
    playbackLocations: [
      { locationType: 'WATCH', label: 'Wiedergabeseite', views: 18, watchTimeMinutes: 48, sharePct: 60 },
      { locationType: 'BROWSE', label: 'Inline-Autoplay (Browse)', views: 12, watchTimeMinutes: 1, sharePct: 40 },
    ],
    trafficSources: [],
  })
  assert.equal(aViews, 30)
  const hook = berechneHookUndVelocityMetriken({
    curve: [],
    durationSeconds: 704,
    views: 265,
    analyticsViews: aViews,
    engagedViews: 18,
    dailyVelocity: [],
  })
  assert.equal(hook.engagedRatePct, 60)
})

run('parseStudioCtrCsv supports multi-row traffic-source breakdowns and normalizes German/English labels', () => {
  assert.equal(normalisiereStudioTrafficSource('Browse-Funktionen'), 'SUBSCRIBER')
  assert.equal(normalisiereStudioTrafficSource('YouTube search'), 'YT_SEARCH')
  assert.equal(normalisiereStudioTrafficSource('Vorgeschlagene Videos'), 'RELATED_VIDEO')

  const studioCsv = [
    'Inhalt;Zugriffsquelle;Impressionen;Klickrate der Impressionen (%)',
    'fuxqrqDuVD4;Browse-Funktionen;50.000;4,2%',
    'fuxqrqDuVD4;YouTube-Suche;10.000;6,0%',
    'fuxqrqDuVD4;Vorgeschlagene Videos;5.000;3,0%',
  ].join('\n')
  const parsed = parseStudioCtrCsv(studioCsv)
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0]!.videoId, 'fuxqrqDuVD4')
  assert.equal(parsed[0]!.impressions, 65000)
  assert.ok(parsed[0]!.impressionsCtr != null && Math.abs(parsed[0]!.impressionsCtr - 4.385) < 0.01)
  assert.equal(parsed[0]!.byTrafficSource?.length, 3)
})

run('Studio-CSV full importer parses DE/EN Views, Engaged views, Watchtime, AVD, Subs & CTR (last 3 days)', () => {
  assert.equal(parseStudioDurationSeconds('0:02:41'), 161)
  assert.equal(parseStudioDurationSeconds('4:37'), 277)
  assert.equal(parseStudioDurationSeconds('161'), 161)

  const deFullCsv = [
    'Inhalt;Videotitel;Aufrufe;Aufrufe mit Interaktion;Wiedergabezeit (Stunden);Durchschnittliche Wiedergabedauer;Abonnenten;Impressionen;Klickrate der Impressionen (%)',
    'Gesamt;;269;88;2,45;0:02:41;1;4500;4,2%',
    '60OEgARP-6U;Alphabet vs Microsoft;269;88;2,45;0:02:41;1;4.500;4,2%',
  ].join('\n')
  const deRows = parseStudioCtrCsv(deFullCsv)
  assert.equal(deRows.length, 1)
  assert.equal(deRows[0]!.videoId, '60OEgARP-6U')
  assert.equal(deRows[0]!.views, 269)
  assert.equal(deRows[0]!.engagedViews, 88)
  assert.equal(deRows[0]!.watchTimeMinutes, 147)
  assert.equal(deRows[0]!.averageViewDuration, 161)
  assert.equal(deRows[0]!.subscribersGained, 1)
  assert.equal(deRows[0]!.impressions, 4500)
  assert.equal(deRows[0]!.impressionsCtr, 4.2)

  const enFullCsv = [
    'Content,Video title,Views,Engaged views,Watch time (hours),Average view duration,Subscribers,Impressions,Impressions click-through rate (%)',
    '60OEgARP-6U,Alphabet vs Microsoft,269,88,2.5,0:02:41,2,4500,4.2%',
  ].join('\n')
  const enRows = parseStudioCtrCsv(enFullCsv)
  assert.equal(enRows.length, 1)
  assert.equal(enRows[0]!.views, 269)
  assert.equal(enRows[0]!.engagedViews, 88)
  assert.equal(enRows[0]!.watchTimeMinutes, 150)
  assert.equal(enRows[0]!.averageViewDuration, 161)
  assert.equal(enRows[0]!.subscribersGained, 2)
})

run('ermittleLetztenAnalyticsTag & markdown export show API lag date and [Studio] badge', () => {
  const { dashboard } = makeExportFixtures()
  const lastTag = ermittleLetztenAnalyticsTag(dashboard.channelSnapshot, dashboard.videos)
  assert.equal(lastTag, '2026-12-11')

  const withOverride: YoutubeAnalyticsDashboardData = {
    ...dashboard,
    videos: [
      {
        ...dashboard.videos[0]!,
        latestSnapshot: {
          ...dashboard.videos[0]!.latestSnapshot!,
          studioOverrideAt: '2026-12-27T13:15:00Z',
        },
      },
    ],
  }
  const md = baueAnalyticsDatenMarkdown(withOverride, { includeBriefingHeader: false })
  assert.ok(md.includes('Analytics-API-Datenstand:** bis **2026-12-11**'))
  assert.ok(md.includes('Aktive Studio-CSV-Overrides:** 1/1 Videos'))
  assert.ok(md.includes('[Studio]'))
})

run('berechneKanalLongformSplit separates Longform from Shorts accurately', () => {
  const { dashboard } = makeExportFixtures()
  const chWithShorts = {
    ...dashboard.channelSnapshot!,
    views: 2000,
    estimatedMinutesWatched: 1000,
    playbackLocations: [
      { locationType: 'WATCH', label: 'Wiedergabeseite', views: 900, watchTimeMinutes: 900, sharePct: 45 },
      { locationType: 'SHORTS_FEED', label: 'Shorts-Feed', views: 800, watchTimeMinutes: 58, sharePct: 40 },
    ],
    trafficSources: [
      { sourceType: 'SHORTS', label: 'Shorts-Feed', views: 800, watchTimeMinutes: 58, sharePct: 40 },
    ],
  }
  const split = berechneKanalLongformSplit(chWithShorts, dashboard.videos)
  assert.equal(split.longform.videoCount, 1)
  assert.equal(split.longform.views, 900) // from playbackLocations (no lag fallback)
  assert.equal(split.shortsInfo.shortsFeedViews, 800)
  assert.ok(split.shortsInfo.shortsFeedSecPerView > 4 && split.shortsInfo.shortsFeedSecPerView < 5)
})

run('klassifiziereVideosFuerPackaging classifies NVIDIA drafts vs active re-upload and formats UTC/EST', () => {
  const dt = formatiereUtcUndEst('2026-12-26T15:07:49Z')
  assert.equal(dt.utc, '2026-12-26 15:07 UTC')
  assert.equal(dt.est, '2026-12-26 10:07 EST')

  const base = makeExportFixtures().dashboard.videos[0]!
  const nvOld: VideoWithLatestSnapshot = {
    ...base,
    video: {
      ...base.video,
      videoId: '7Y40NgWDqW4',
      title: 'NVIDIA (NVDA) Stock: Is It Finally Time to Buy?',
      publishedAt: '2026-12-26T14:24:44Z',
      durationSeconds: 799,
      privacyStatus: 'private',
      agentAuftragId: 'auftrag-nvda',
    },
  }
  const nvNew: VideoWithLatestSnapshot = {
    ...base,
    video: {
      ...base.video,
      videoId: '2zQ4wZtlR9Q',
      title: "NVIDIA Stock: Is This the Safe Entry Point We've Been Waiting For?",
      publishedAt: '2026-12-26T15:07:49Z',
      durationSeconds: 799,
      privacyStatus: 'private',
      agentAuftragId: 'auftrag-nvda',
    },
  }
  const unlistedTest: VideoWithLatestSnapshot = {
    ...base,
    video: {
      ...base.video,
      videoId: 'testUnlist1',
      title: 'Test Video',
      publishedAt: '2026-12-20T12:00:00Z',
      durationSeconds: 300,
      privacyStatus: 'unlisted',
      agentAuftragId: null,
    },
  }
  const pkgMap = klassifiziereVideosFuerPackaging([nvOld, nvNew, unlistedTest], {
    activeAgentVideoIds: new Map([['auftrag-nvda', '2zQ4wZtlR9Q']]),
  })
  assert.match(pkgMap.get('7Y40NgWDqW4')!.publicationClassification, /Veralteter Entwurf/i)
  assert.match(pkgMap.get('2zQ4wZtlR9Q')!.publicationClassification, /Re-Upload/i)
  assert.match(pkgMap.get('testUnlist1')!.publicationClassification, /Unlisted/i)
})

run('baueEinzelvideoExportMarkdown and Json include metadata, hook, chapters, drops and history', () => {
  const { dashboard } = makeExportFixtures()
  const item = dashboard.videos[0]!
  const history = [item.latestSnapshot!]

  const md = baueEinzelvideoExportMarkdown(item, history)
  assert.ok(md.includes('vid-exp-1'))
  assert.ok(md.includes('KPIs & Hook-Trichter'))
  assert.ok(md.includes('Kapitel-Retention-Audit'))
  assert.ok(md.includes('Erkannte Drops & Rewatch-Spikes'))
  assert.ok(md.includes('Retention-Kurve (gesampelt)'))
  assert.ok(md.includes('Snapshot-Historie'))

  const parsed = JSON.parse(baueEinzelvideoExportJson(item, history)) as {
    schemaVersion: string
    video: { videoId: string }
    latestSnapshot: { id: string }
    snapshotHistory: unknown[]
  }
  assert.equal(parsed.schemaVersion, 'youtube-analytics-video-v1')
  assert.equal(parsed.video.videoId, 'vid-exp-1')
  assert.equal(parsed.latestSnapshot.id, 'snap-exp-1')
  assert.equal(parsed.snapshotHistory.length, 1)
})

console.log('\nAll YouTube Analytics v3 unit tests passed!')
