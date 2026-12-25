/**
 * Deterministische Unit-Tests für die YouTube Analytics Pipeline (ohne DB-/Netzwerk-Abhängigkeit).
 * Aufruf: npm run test:youtube-analytics
 */
import assert from 'node:assert/strict'
import {
  aggregiereKanalMuster,
  baueInsufficientDataReport,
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
} from '@/lib/youtube/analytics/analytics-config'
import type {
  RetentionPoint,
  VideoWithLatestSnapshot,
} from '@/lib/youtube/analytics/analytics-types'

function run(name: string, fn: () => void): void {
  fn()
  console.log(`  PASS  ${name}`)
}

console.log('Running YouTube Analytics unit tests...')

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

run('erkenneRetentionDropsUndSpikes detects sharp drops and rewatch spikes', () => {
  const curve: RetentionPoint[] = [
    { elapsedRatio: 0.0, elapsedSeconds: 0, audienceWatchRatio: 1.0, relativeRetentionPerformance: 0.5 },
    { elapsedRatio: 0.05, elapsedSeconds: 30, audienceWatchRatio: 0.85, relativeRetentionPerformance: 0.55 },
    { elapsedRatio: 0.1, elapsedSeconds: 60, audienceWatchRatio: 0.72, relativeRetentionPerformance: 0.45 }, // -13 Pp. drop
    { elapsedRatio: 0.2, elapsedSeconds: 120, audienceWatchRatio: 0.7, relativeRetentionPerformance: 0.5 },
    { elapsedRatio: 0.3, elapsedSeconds: 180, audienceWatchRatio: 0.74, relativeRetentionPerformance: 0.65 }, // +4 Pp. rewatch spike
    { elapsedRatio: 0.5, elapsedSeconds: 300, audienceWatchRatio: 0.62, relativeRetentionPerformance: 0.58 },
  ]
  const { drops, spikes } = erkenneRetentionDropsUndSpikes(curve, 600, config)
  assert.ok(drops.length >= 1, 'Expected at least 1 drop')
  assert.equal(drops[0]!.startSec, 0)
  assert.ok(drops[0]!.dropPctPoints >= 27, 'Merged initial drop expected')
  assert.ok(spikes.length >= 1, 'Expected at least 1 rewatch spike')
  assert.equal(spikes[0]!.timestampSec, 180)
  assert.equal(spikes[0]!.deltaPctPoints, 4)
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

run('aggregiereKanalMuster separates formats, excludes insufficient_data, compares templates', () => {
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
      description: '',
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
      engagedViews: Math.round(views * 0.7),
      estimatedMinutesWatched: views * 4,
      averageViewDuration: 240,
      averageViewPercentage: avgPct,
      likes: 20,
      comments: 4,
      subscribersGained: Math.round(views * 0.02),
      subscribersLost: 1,
      impressions: 3000,
      impressionsCtr: 4.5,
      subConversionRate: 0.02,
      trafficSources: [
        { sourceType: 'BROWSE', label: 'Startseite (Browse)', views: Math.round(views * 0.6), watchTimeMinutes: 100, sharePct: 60 },
        { sourceType: 'YT_SEARCH', label: 'YouTube-Suche', views: Math.round(views * 0.4), watchTimeMinutes: 80, sharePct: 40 },
      ],
      deviceTypes: [
        { deviceType: 'MOBILE', label: 'Mobile', views: Math.round(views * 0.5), watchTimeMinutes: 90, avgViewDuration: 210, avgViewPercentage: 35, sharePct: 50 },
        { deviceType: 'TV', label: 'TV / Smart-TV', views: Math.round(views * 0.5), watchTimeMinutes: 140, avgViewDuration: 300, avgViewPercentage: 50, sharePct: 50 },
      ],
      retentionCurve: [
        { elapsedRatio: 0.05, elapsedSeconds: 30, audienceWatchRatio: 0.78, relativeRetentionPerformance: 0.55 },
        { elapsedRatio: 0.1, elapsedSeconds: 60, audienceWatchRatio: 0.68, relativeRetentionPerformance: 0.48 },
        { elapsedRatio: 0.5, elapsedSeconds: 300, audienceWatchRatio: 0.45, relativeRetentionPerformance: 0.52 },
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
    makeItem('low1', 'deep_dive', 50, 200, 35, 'v2', true, 0.05), // excluded: <150 views
    makeItem('new1', 'earnings', 800, 24, 50, 'v2', true, 0.05), // excluded: <72h
  ]

  const agg = aggregiereKanalMuster(items, config, 'all')
  assert.equal(agg.qualifiedCount, 3)
  assert.equal(agg.excludedCount, 2)
  assert.equal(agg.formats.length, 2)

  const dd = agg.formats.find((f) => f.videoType === 'deep_dive')!
  assert.equal(dd.videoCount, 2)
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

console.log('\nAll YouTube Analytics unit tests passed!')
