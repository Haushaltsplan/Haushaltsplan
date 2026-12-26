/**
 * Deterministische Unit-Tests für Scoring, Credit-Guard, Format-Klassifikation,
 * Template-Blueprints, Ticker-Extraktion und MCP-Response-Parser.
 * Aufruf: npm run test:vidiq
 */
import assert from 'node:assert/strict'
import { berechneTagZeichen, tagsZusammen } from '../lib/youtube/youtube-tags'
import { alleMarktTicker } from '../lib/youtube/vidiq/vidiq-market-universe'
import {
  baueDeterministischeTemplateBlueprints,
  baueKanalFitProfilAusAnalytics,
  baueOptimierteVidiqSeoTags,
  baueSmartPinnedComment,
  berechneChannelFitDelta,
  berechneCreditGuardEntscheidung,
  berechneEarningsAttentionScore,
  berechneSocialBuzzByTicker,
  berechneViralOpportunityScore,
  dedupliziereNachSchluessel,
  dedupliziereVidiqOutliers,
  extrahiereJsonAusMcpContent,
  extrahiereTickerAusText,
  klassifiziereOutlierFormat,
  parseVidiqBalance,
  parseVidiqBestTimes,
  parseVidiqChannels,
  parseVidiqCommentInsights,
  parseVidiqGeneratedThumbnail,
  parseVidiqKeywords,
  parseVidiqOutliers,
  parseVidiqSearchSuggestions,
  parseVidiqSocialPosts,
  parseVidiqThumbnails,
  parseVidiqThumbnailScore,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
  parseVidiqTitleThumbnailWins,
  parseVidiqViewForecast,
  waehleEmpfohlenesTemplate,
} from '../lib/youtube/vidiq/vidiq-scoring'

// 1) Credit-Guard
{
  const bgBlocked = berechneCreditGuardEntscheidung({
    remainingCredits: 350,
    monthlyLimitHint: 2000,
    estimatedCost: 10,
    callerContext: 'radar',
  })
  assert.equal(bgBlocked.allowed, false, 'Hintergrund-Scan muss bei <20% Reserve blockiert werden')
  assert.equal(bgBlocked.reserveFloor, 400)

  const pkgAllowed = berechneCreditGuardEntscheidung({
    remainingCredits: 350,
    monthlyLimitHint: 2000,
    estimatedCost: 10,
    callerContext: 'packaging',
  })
  assert.equal(pkgAllowed.allowed, true, 'Packaging darf unter 20%-Reserve bis zum harten Boden laufen')

  const hardFloor = berechneCreditGuardEntscheidung({
    remainingCredits: 20,
    monthlyLimitHint: 2000,
    estimatedCost: 10,
    callerContext: 'manual',
  })
  assert.equal(hardFloor.allowed, false, 'Harter Boden von 15 Credits muss schützen')

  const failOpen = berechneCreditGuardEntscheidung({
    remainingCredits: null,
    estimatedCost: 5,
    callerContext: 'radar',
  })
  assert.equal(failOpen.allowed, true, 'Unbekannte Balance muss Fail-Open für Einzelcall sein')
}

// 2) Viral Opportunity Score (100 % marktgetrieben — kein Nachkauf-Radar!)
{
  const hot = berechneViralOpportunityScore({
    searchVolume: 45_000,
    trendDirection: 'breakout',
    searchDemandGrowthPct: 55,
    competitionScore: 25,
    maxOutlierMultiplier: 5.5,
    isRisingKeyword: true,
    socialMentions: 3,
    estimatedRpmUsd: 18,
    daysSinceLastProduced: null,
  })
  assert.ok(hot.total >= 85 && hot.total <= 100, `Erwarte hohen Markt-Score >= 85, bekam ${hot.total}`)
  assert.equal(hot.momentumScore, 25)
  assert.equal(hot.fundamentalCatalystScore, 10, 'Demand-/Social-Katalysator muss bei 10 gedeckelt sein')
  assert.equal(hot.freshnessPenalty, 0)

  // Nachkauf-Radar-Felder dürfen den Score NICHT verzerren (0 Punkte Einfluss!)
  const hotWithLegacyNachkauf = berechneViralOpportunityScore({
    searchVolume: 45_000,
    trendDirection: 'breakout',
    searchDemandGrowthPct: 55,
    competitionScore: 25,
    maxOutlierMultiplier: 5.5,
    isRisingKeyword: true,
    socialMentions: 3,
    estimatedRpmUsd: 18,
    nachkaufAmpel: 'gruen',
    drawdownPct: 25,
    daysSinceLastProduced: null,
  })
  assert.equal(hotWithLegacyNachkauf.total, hot.total, 'Nachkauf-Ampel/Drawdown darf den vidIQ Score nicht verändern')
  assert.equal(hotWithLegacyNachkauf.fundamentalCatalystScore, hot.fundamentalCatalystScore)

  const recent = berechneViralOpportunityScore({
    searchVolume: 500,
    trendDirection: 'declining',
    competitionScore: 90,
    daysSinceLastProduced: 5,
  })
  assert.ok(recent.freshnessPenalty === -20)
  assert.ok(recent.total >= 0 && recent.total < 30, `Erwarte niedrigen Score < 30, bekam ${recent.total}`)
}

// 3) Template-Routing
{
  assert.equal(waehleEmpfohlenesTemplate({ isTop5Basket: true }), 'top5')
  assert.equal(waehleEmpfohlenesTemplate({ hasUpcomingEarnings: true }), 'quarterly_earnings')
  assert.equal(waehleEmpfohlenesTemplate({ hasRivalPair: true }), 'aktienduell')
  assert.equal(waehleEmpfohlenesTemplate({}), 'aktienanalyse')
}

// 4) Format-Klassifikation & Blueprint-Clustering
{
  assert.equal(klassifiziereOutlierFormat('MSFT vs GOOGL: Better Buy?').matchesExistingTemplate, 'aktienduell')
  assert.equal(klassifiziereOutlierFormat('ASML Q4 2026 Earnings Breakdown').matchesExistingTemplate, 'quarterly_earnings')
  assert.equal(klassifiziereOutlierFormat('Top 5 Wide Moat Stocks in the Buy Zone').matchesExistingTemplate, 'top5')
  assert.equal(klassifiziereOutlierFormat('If You Invested $10,000 in Visa 10 Years Ago').formatCluster, 'ten_k_backtest')
  assert.equal(klassifiziereOutlierFormat('Why Wall Street Is Wrong About Hermès').formatCluster, 'wall_street_wrong')
  assert.equal(klassifiziereOutlierFormat('The Quiet Monopoly Behind AI Chips').formatCluster, 'hidden_monopoly')

  const parsedOutliers = parseVidiqOutliers(
    {
      outliers: [
        { video_id: 'v1', title: 'If You Invested $10,000 in ASML 10 Years Ago', views: 250000, channel_avg_views: 50000 },
        { video_id: 'v2', title: '$10k Invested in Costco — What Happened?', views: 180000, outlier_multiplier: 4.5 },
        { video_id: 'v3', title: 'MSFT vs GOOGL Stock Analysis', views: 90000, outlier_multiplier: 3.1 },
      ],
    },
    ['ASML', 'MSFT', 'GOOGL', 'COST'],
  )
  assert.equal(parsedOutliers.length, 3)
  assert.equal(parsedOutliers[0].outlierMultiplier, 5)
  const bps = baueDeterministischeTemplateBlueprints(parsedOutliers)
  assert.equal(bps.length, 1, 'Nur ungedecktes Cluster ten_k_backtest sollte Blueprint erzeugen')
  assert.equal(bps[0].blueprintKey, 'ten_k_backtest')
  assert.equal(bps[0].evidenceCount, 2)
  assert.equal(bps[0].avgOutlierMultiplier, 4.75)
}

// 5) Ticker-Extraktion ohne Stoppwort-False-Positives (inkl. Markt-Firmennamen)
{
  const found = extrahiereTickerAusText('WHY $NVDA AND BUY NOW? Microsoft (MSFT) vs ASML STOCK ETF CEO USA', ['ASML', 'NVDA'])
  assert.ok(found.includes('NVDA'))
  assert.ok(found.includes('MSFT'))
  assert.ok(found.includes('ASML'))
  assert.ok(!found.includes('WHY'))
  assert.ok(!found.includes('BUY'))
  assert.ok(!found.includes('CEO'))
  assert.ok(!found.includes('USA'))
  assert.ok(!found.includes('ETF'))

  const byName = extrahiereTickerAusText('Why Palantir and Rocket Lab Stock Are Surging', [])
  assert.ok(byName.includes('PLTR'), `Erwarte PLTR in ${JSON.stringify(byName)}`)
  assert.ok(byName.includes('RKLB'), `Erwarte RKLB in ${JSON.stringify(byName)}`)
  assert.ok(!byName.includes('WHY'))
  assert.ok(!byName.includes('AND'))
  assert.ok(!byName.includes('ARE'))

  const duelNames = extrahiereTickerAusText('Novo Nordisk vs Eli Lilly: Better Buy Now?', [])
  assert.ok(duelNames.includes('NVO'), `Erwarte NVO in ${JSON.stringify(duelNames)}`)
  assert.ok(duelNames.includes('LLY'), `Erwarte LLY in ${JSON.stringify(duelNames)}`)
  assert.ok(!duelNames.includes('NOW'))
  assert.ok(!duelNames.includes('BUY'))
}

// 6) MCP JSON- & Defensive-Parser
{
  const unwrapped = extrahiereJsonAusMcpContent({
    content: [{ type: 'text', text: '```json\n{"remaining": 1450, "limit": 2000, "plan": "Boost"}\n```' }],
  })
  const bal = parseVidiqBalance(unwrapped)
  assert.equal(bal.remainingCredits, 1450)
  assert.equal(bal.monthlyLimit, 2000)
  assert.equal(bal.planName, 'Boost')

  const liveBal = parseVidiqBalance({
    _meta: {
      widgetData: {
        type: 'limited',
        totalCredits: 2254,
        renewableCredits: 1953,
        maxRenewableCredits: 2000,
        renewableResetsAt: '2027-01-22T16:12:15.209Z',
        addOnCredits: 301,
        maxAddOnCredits: 310,
        planName: 'Boost',
      },
    },
    structuredContent: {
      type: 'limited',
      totalCredits: 2254,
      renewableCredits: 1953,
      maxRenewableCredits: 2000,
      renewableResetsAt: '2027-01-22T16:12:15.209Z',
      addOnCredits: 301,
      maxAddOnCredits: 310,
      _credits: { used: 0 },
    },
  })
  assert.equal(liveBal.remainingCredits, 2254)
  assert.equal(liveBal.monthlyLimit, 2000)
  assert.equal(liveBal.usedCredits, 47)
  assert.equal(liveBal.planName, 'Boost')
  assert.equal(liveBal.resetsAt, '2027-01-22T16:12:15.209Z')

  const kws = parseVidiqKeywords({
    keywords: [
      { keyword: 'asml stock analysis', search_volume: 12400, competition_score: 38, trend: 'rising', related_keywords: ['asml stock', 'asml valuation'] },
    ],
  })
  assert.equal(kws.length, 1)
  assert.equal(kws[0].searchVolume, 12400)
  assert.equal(kws[0].trendDirection, 'rising')

  const titles = parseVidiqTitleCandidates({ titles: [{ title: 'ASML Is Quietly Winning AI', score: 88 }] })
  assert.equal(titles[0].score, 88)

  const ts = parseVidiqTitleScore({ title_score: 82.4, verdict: 'Strong', reasons: ['Clear curiosity gap'] })
  assert.equal(ts.score, 82.4)

  const thumbs = parseVidiqThumbnails({ videos: [{ video_id: 'abc123', title: 'Test', views: 50000 }] })
  assert.equal(thumbs[0].thumbnailUrl, 'https://i.ytimg.com/vi/abc123/hqdefault.jpg')

  const thumbScore = parseVidiqThumbnailScore({ score: 77, summary: 'Good contrast', strengths: ['Readable text'], improvements: ['Bigger ticker'] })
  assert.equal(thumbScore.score, 77)

  const comments = parseVidiqCommentInsights({ questions: ['What is ASML fair value in 2027?', 'How does China export ban affect revenue?'] })
  assert.equal(comments.length, 2)

  const channels = parseVidiqChannels({ channels: [{ channel_id: 'UC123', title: 'Quality Compounders', subscribers: 120000 }] })
  assert.equal(channels[0].channelId, 'UC123')
}

// 7) Ausbaustufe 2: Power-Tool-Parser (View Forecast, Best Time, Social Buzz, Wins)
{
  const vf = parseVidiqViewForecast({
    forecast: { median_views: 4200, low_views: 1800, high_views: 11500, confidence: 'medium' },
    recommendations: ['Shorten title below 60 chars', 'Highlight valuation number'],
  })
  assert.equal(vf.medianViews, 4200)
  assert.equal(vf.lowViews, 1800)
  assert.equal(vf.highViews, 11500)
  assert.equal(vf.recommendations.length, 2)

  const bt = parseVidiqBestTimes({
    recommended: [
      { day: 'Sunday', hour: 17, score: 94 },
      { day: 'Wednesday', hour: 18, score: 88 },
    ],
  })
  assert.equal(bt.recommendedByDay.Sonntag, '17:00')
  assert.equal(bt.recommendedByDay.Mittwoch, '18:00')
  assert.equal(bt.topSlots[0].wochentagDe, 'Sonntag')

  const redditPosts = parseVidiqSocialPosts(
    {
      posts: [
        { id: 'r1', title: 'Why $ASML and MSFT look undervalued right now', subreddit: 'ValueInvesting', score: 420, num_comments: 65, permalink: '/r/ValueInvesting/comments/r1' },
      ],
    },
    'reddit',
    ['ASML', 'MSFT'],
  )
  assert.equal(redditPosts.length, 1)
  assert.equal(redditPosts[0].url, 'https://www.reddit.com/r/ValueInvesting/comments/r1')
  assert.ok(redditPosts[0].detectedTickers.includes('ASML'))
  assert.ok(redditPosts[0].detectedTickers.includes('MSFT'))

  const buzz = berechneSocialBuzzByTicker(redditPosts)
  assert.equal(buzz.tickerCounts.ASML.mentions, 1)
  assert.equal(buzz.tickerCounts.ASML.engagement, 420 + 65 * 5)

  const wins = parseVidiqTitleThumbnailWins({
    wins: [
      { video_id: 'w1', new_title: 'ASML Is Quietly Winning AI', old_title: 'ASML Stock Analysis', vph_before: 40, vph_after: 160, change_type: 'title' },
    ],
  })
  assert.equal(wins.length, 1)
  assert.equal(wins[0].viewsRatio, 4)
  assert.equal(wins[0].oldTitle, 'ASML Stock Analysis')
}

// 8) Adaptives Channel-Fit-Signal
{
  const nowMs = Date.parse('2026-12-26T12:00:00Z')
  const mkItem = (opts: {
    id: string
    title: string
    videoType: 'deep_dive' | 'duel' | 'earnings'
    daysAgo: number
    views: number
    avgViewPct: number
    subConv: number
    browsePct: number
    status?: 'qualified' | 'insufficient_data'
  }) =>
    ({
      video: {
        videoId: opts.id,
        channelId: 'UC1',
        title: opts.title,
        description: '',
        publishedAt: new Date(nowMs - opts.daysAgo * 86_400_000).toISOString(),
        durationSeconds: 780,
        tags: [],
        thumbnailUrl: null,
        privacyStatus: 'public',
        videoType: opts.videoType,
        templateVersion: null,
        promptVersion: null,
        hasMidrollCta: null,
        customNotes: null,
        agentAuftragId: null,
        firstSeenAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
      },
      latestSnapshot: {
        id: `snap-${opts.id}`,
        videoId: opts.id,
        capturedAt: new Date(nowMs).toISOString(),
        snapshotWindow: '28d' as const,
        videoAgeHours: opts.daysAgo * 24,
        views: opts.views,
        engagedViews: opts.views,
        estimatedMinutesWatched: 1000,
        averageViewDuration: 300,
        averageViewPercentage: opts.avgViewPct,
        likes: 20,
        dislikes: 0,
        comments: 5,
        shares: 3,
        playlistAdds: 2,
        cardClickRate: null,
        subscribersGained: 10,
        subscribersLost: 0,
        impressions: 5000,
        impressionsCtr: 5,
        subConversionRate: opts.subConv,
        trafficSources: [{ sourceType: 'SUBSCRIBER', label: 'Browse', views: opts.views, watchTimeMinutes: 100, sharePct: opts.browsePct }],
        deviceTypes: [],
        subscribedStatus: [],
        playbackLocations: [],
        countries: [],
        searchTerms: [],
        chaptersAnalysis: [],
        dailyVelocity: [],
        hookMetrics: null,
        retentionCurve: [],
        detectedDrops: [],
        detectedSpikes: [],
        analysisStatus: opts.status ?? 'qualified',
        insufficientReason: null,
      },
      snapshotCount: 1,
    })

  const items = [
    // 3 starke Duelle (qualified >= 3)
    mkItem({ id: 'd1', title: 'MSFT vs GOOGL Stock Analysis', videoType: 'duel', daysAgo: 120, views: 2000, avgViewPct: 52, subConv: 0.025, browsePct: 60 }),
    mkItem({ id: 'd2', title: 'V vs MA Better Buy', videoType: 'duel', daysAgo: 50, views: 1500, avgViewPct: 48, subConv: 0.022, browsePct: 55 }),
    mkItem({ id: 'd3', title: 'ASML vs TSM Showdown', videoType: 'duel', daysAgo: 20, views: 1400, avgViewPct: 46, subConv: 0.02, browsePct: 50 }),
    // Nur 2 Earnings -> Explore-Modus!
    mkItem({ id: 'e1', title: 'ASML Q3 Earnings', videoType: 'earnings', daysAgo: 30, views: 400, avgViewPct: 28, subConv: 0.005, browsePct: 15 }),
    mkItem({ id: 'e2', title: 'META Q3 Earnings', videoType: 'earnings', daysAgo: 25, views: 450, avgViewPct: 30, subConv: 0.006, browsePct: 18 }),
    // 1 unqualifiziertes Deep Dive -> zählt nicht!
    mkItem({ id: 'l1', title: 'NVDA Deep Dive', videoType: 'deep_dive', daysAgo: 1, views: 20, avgViewPct: 90, subConv: 0.1, browsePct: 90, status: 'insufficient_data' }),
  ]

  const profile = baueKanalFitProfilAusAnalytics(items, ['MSFT', 'GOOGL', 'ASML', 'TSM', 'V', 'MA', 'NVDA', 'META'], nowMs)
  assert.equal(profile.qualifiedVideos, 5)

  const earningsFit = berechneChannelFitDelta(profile, { template: 'quarterly_earnings', ticker: 'ASML' })
  assert.equal(earningsFit.formatDelta, 0, 'Unter 3 Videos muss formatDelta 0 sein')
  assert.equal(earningsFit.mode, 'explore')

  const duelFit = berechneChannelFitDelta(profile, { template: 'aktienduell', ticker: 'NVDA' })
  assert.equal(duelFit.mode, 'active')
  assert.ok(duelFit.formatDelta > 0 && duelFit.formatDelta <= 8, `Erwarte positiven Format-Lift (0..8], bekam ${duelFit.formatDelta}`)

  const recentFit = berechneChannelFitDelta(profile, { template: 'aktienduell', ticker: 'V' })
  assert.equal(recentFit.sequelBonus, 0, 'Zu frischer Top-Performer V (<90 Tage) darf keinen Sequel-Bonus erhalten')

  const sequelFit = berechneChannelFitDelta(profile, { template: 'aktienduell', ticker: 'MSFT' })
  assert.equal(sequelFit.sequelBonus, 6, 'Top-Performer MSFT (>=90 Tage) muss Sequel-Bonus +6 erhalten')
  assert.ok(sequelFit.totalDelta <= 10, 'Gesamt-Channel-Fit muss bei +10 gedeckelt sein')
}

// 9) Ausbaustufe 3: Echte Live-Payloads aus dem Boost-Konto
{
  const liveKws = parseVidiqKeywords({
    _meta: {
      widgetData: {
        seedKeyword: {
          keyword: 'asml stock analysis',
          volume: 60.26,
          competition: 21.9,
          estimatedMonthlySearch: 10888,
          searchDemandGrowthPct: null,
        },
        relatedKeywords: [
          {
            keyword: 'asml stock',
            volume: 66.78,
            competition: 29.6,
            estimatedMonthlySearch: 29772,
            searchDemandGrowthPct: -37.0,
          },
        ],
      },
    },
  })
  assert.equal(liveKws[0].searchVolume, 10888, 'Muss estimatedMonthlySearch statt volume-Score 60.26 nutzen')
  assert.equal(liveKws[1].searchVolume, 29772)
  assert.equal(liveKws[1].trendDirection, 'declining')

  const liveOutliers = parseVidiqOutliers(
    {
      _meta: {
        widgetData: {
          videos: [
            {
              videoId: 'abc999',
              videoTitle: 'If You Are a Netflix Shareholder $NFLX',
              videoThumbnail: 'https://i.ytimg.com/vi/abc999/maxresdefault.jpg',
              videoPublishedAt: 1795866171,
              viewCount: 23099,
              breakoutScore: 2.75,
            },
          ],
        },
      },
    },
    ['NFLX'],
  )
  assert.equal(liveOutliers[0].title, 'If You Are a Netflix Shareholder $NFLX')
  assert.equal(liveOutliers[0].views, 23099)
  assert.equal(liveOutliers[0].outlierMultiplier, 2.75)
  assert.ok(liveOutliers[0].publishedAt?.startsWith('2026-'))

  const liveBestTimes = parseVidiqBestTimes({
    formats: [
      {
        format: 'long',
        basis: 'Benchmark from channels in your language.',
        topHours: [
          { day: 'Sunday', time: '03:00' },
          { day: 'Monday', time: '01:00' },
        ],
      },
    ],
  })
  assert.equal(liveBestTimes.recommendedByDay.Sonntag, '03:00')
  assert.equal(liveBestTimes.recommendedByDay.Montag, '01:00')
  assert.ok(liveBestTimes.summary.includes('Benchmark'))

  const liveForecast = parseVidiqViewForecast({
    status: 'completed',
    result: {
      confidence: 'low',
      summary:
        '**7-day forecast:** about 120 views; typical range 38 to 380, which holds about half of outcomes.\n\n**Fix first:**\n1. **Give the description useful detail** (medium): Your description is empty.\n\n**Working:** Your title creates curiosity.',
    },
  })
  assert.equal(liveForecast.medianViews, 120)
  assert.equal(liveForecast.lowViews, 38)
  assert.equal(liveForecast.highViews, 380)
  assert.ok(liveForecast.recommendations.length >= 1)

  const att = berechneEarningsAttentionScore({
    earningsSearchVolume: 25000,
    growthPct: 40,
    competitionScore: 25,
    matchingOutlierCount: 2,
    maxOutlierBreakout: 3.5,
    questionCount: 4,
  })
  assert.ok(att >= 70 && att <= 100, `Erwarte hohen Attention-Score >= 70, bekam ${att}`)

  const comment = baueSmartPinnedComment({
    ticker: 'ASML',
    companyName: 'ASML Holding',
    template: 'aktienanalyse',
    topQuestion: 'Is ASML still undervalued after export curbs?',
  })
  assert.ok(comment.includes('$ASML') && comment.includes('export curbs'))
}

// 10) Batch-Deduplizierung (Postgres ON CONFLICT DO UPDATE Schutz)
{
  const dupOutliers = dedupliziereVidiqOutliers([
    {
      videoId: 'vid-dup',
      channelId: null,
      channelTitle: '',
      title: 'NVDA vs AMD',
      thumbnailUrl: null,
      publishedAt: null,
      views: 12000,
      channelAvgViews: null,
      outlierMultiplier: 2.4,
      detectedTickers: ['NVDA'],
      formatCluster: 'other',
      matchesExistingTemplate: null,
      transcriptSummary: null,
      commentPainPoints: [],
      changeHistory: [],
      rawJson: {},
      firstSeenAt: '2026-12-26T10:00:00Z',
      updatedAt: '2026-12-26T10:00:00Z',
    },
    {
      videoId: 'vid-dup',
      channelId: 'UC99',
      channelTitle: 'Stock Alpha',
      title: 'NVDA vs AMD',
      thumbnailUrl: 'https://i.ytimg.com/vi/vid-dup/hqdefault.jpg',
      publishedAt: '2026-12-20T10:00:00Z',
      views: 48000,
      channelAvgViews: 10000,
      outlierMultiplier: 4.8,
      detectedTickers: ['AMD', 'NVDA'],
      formatCluster: 'aktienduell',
      matchesExistingTemplate: 'aktienduell',
      transcriptSummary: null,
      commentPainPoints: [],
      changeHistory: [],
      rawJson: {},
      firstSeenAt: '2026-12-26T10:05:00Z',
      updatedAt: '2026-12-26T10:05:00Z',
    },
  ])
  assert.equal(dupOutliers.length, 1, 'Doppelte videoId muss auf 1 Eintrag reduziert werden')
  assert.equal(dupOutliers[0].views, 48000)
  assert.equal(dupOutliers[0].outlierMultiplier, 4.8)
  assert.equal(dupOutliers[0].channelId, 'UC99')
  assert.equal(dupOutliers[0].formatCluster, 'aktienduell')
  assert.deepEqual(dupOutliers[0].detectedTickers.sort(), ['AMD', 'NVDA'])

  const dupByKey = dedupliziereNachSchluessel(
    [
      { key: 'a', score: 90 },
      { key: 'b', score: 80 },
      { key: 'a', score: 50 },
      { key: '  ', score: 10 },
    ],
    (x) => x.key,
  )
  assert.equal(dupByKey.length, 2)
  assert.equal(dupByKey[0].score, 90, 'Erster Eintrag je Key muss erhalten bleiben')

  // Duell-Erkennung für "Mastercard vs. Visa" (MA + V)
  const maVsV = extrahiereTickerAusText(
    'Mastercard vs. Visa: Which Stock Is the Better Buy?',
    alleMarktTicker(),
  )
  assert.ok(maVsV.includes('MA'), `Erwarte MA in ${JSON.stringify(maVsV)}`)
  assert.ok(maVsV.includes('V'), `Erwarte V in ${JSON.stringify(maVsV)}`)

  // Parser für vidiq_generate_thumbnail / vidiq_refine_thumbnail (inkl. job_poll Wrapper)
  const aiThumb = parseVidiqGeneratedThumbnail({
    status: 'completed',
    result: {
      imageUrl: 'https://cdn.vidiq.com/thumbs/ma-vs-v.png',
      score: 86,
      feedback: 'High contrast split-screen works well on mobile.',
    },
  })
  assert.ok(aiThumb, 'Muss Thumbnail-Ergebnis parsen')
  assert.equal(aiThumb.imageUrl, 'https://cdn.vidiq.com/thumbs/ma-vs-v.png')
  assert.equal(aiThumb.score, 86)
  assert.ok(aiThumb.feedback.includes('High contrast'))

  // 11) Optimaler 500-Zeichen SEO-Tag-Packer & YouTube-Autocomplete-Parser
  const parsedSug = parseVidiqSearchSuggestions({
    suggestions: [
      'mastercard vs visa which is better',
      { query: 'visa vs mastercard stock 2027' },
      'mastercard vs visa which is better', // Duplikat
    ],
  })
  assert.equal(parsedSug.length, 2)

  const packed = baueOptimierteVidiqSeoTags({
    ticker: 'MA',
    tickerB: 'V',
    companyName: 'Mastercard',
    companyNameB: 'Visa',
    contextType: 'aktienduell',
    primaryKeyword: 'mastercard vs visa stock',
    keywords: [
      {
        keyword: 'low priority declining kw',
        searchVolume: 100,
        competitionScore: 95,
        overallScore: 20,
        trendDirection: 'declining',
        relatedKeywords: ['unrelated dog food'],
      },
      {
        keyword: 'visa vs mastercard moat',
        searchVolume: 18000,
        competitionScore: 22,
        overallScore: 82,
        trendDirection: 'breakout',
        relatedKeywords: ['best payment stocks to buy'],
      },
    ],
    autocompleteSuggestions: parsedSug,
    baseTags: ['generic channel tag', 'finance video'],
  })
  const packedLen = berechneTagZeichen(packed)
  assert.ok(packedLen <= 500, `Tags überschreiten 500 Zeichen (${packedLen})`)
  assert.equal(packed[0], 'mastercard vs visa stock', 'Primary Keyword muss Tag #1 sein')
  assert.ok(packed.some((t) => t.toLowerCase() === 'ma vs v'))
  assert.ok(packed.some((t) => t.toLowerCase() === 'mastercard vs visa'))
  assert.ok(
    packed.indexOf('visa vs mastercard moat') < packed.indexOf('generic channel tag'),
    'Gerankte vidIQ-Keywords müssen VOR generischen baseTags stehen',
  )
  assert.ok(!packed.includes('unrelated dog food'), 'Irrelevante Spam-Tags müssen gefiltert werden')

  // tagsZusammen darf bei einem zu langen Zwischentag nicht abbrechen, sondern muss kürzere weiterpacken
  const gapPacked = tagsZusammen(
    ['a'.repeat(40), 'short tag'],
    ['b'.repeat(475)],
  )
  assert.ok(gapPacked.includes('short tag'), 'Kürzerer Tag muss Restplatz nach zu langem Tag füllen')
  assert.ok(berechneTagZeichen(gapPacked) <= 500)
}

console.log('✅ Alle vidIQ-Scoring-, Guard-, Blueprint- und MCP-Parser-Tests erfolgreich bestanden.')
