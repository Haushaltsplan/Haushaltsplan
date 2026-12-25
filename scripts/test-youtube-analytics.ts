/**
 * Deterministische Unit-Tests für die YouTube Analytics Pipeline v2 (ohne DB-/Netzwerk-Abhängigkeit).
 * Aufruf: npm run test:youtube-analytics
 */
import assert from 'node:assert/strict'
import {
  aggregiereKanalMuster,
  baueInsufficientDataReport,
  berechneHookUndVelocityMetriken,
  berechneKapitelRetention,
  erkenneRetentionDropsUndSpikes,
  parseStudioCtrCsv,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  bewerteDatenQualitaet,
  erkenneVideoFormat,
  formatTimestampSekunden,
  klassifiziereSnapshotWindow,
  leseAnalyticsConfig,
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
import type {
  RetentionPoint,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsExperiment,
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
  assert.equal(chRet[0]!.startWatchPct, 80)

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
    ['src/fake/does-not-exist.ts', 'remotion/longform/v2/scenes/Ch01RealityCheck.tsx'],
    'Deep Dive',
    'remotion_visual',
  )
  assert.deepEqual(cleaned, ['remotion/longform/v2/scenes/Ch01RealityCheck.tsx'])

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

console.log('\nAll YouTube Analytics v3 unit tests passed!')
