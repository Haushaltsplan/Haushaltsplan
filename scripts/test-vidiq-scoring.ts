/**
 * Deterministische Unit-Tests für Scoring, Credit-Guard, Format-Klassifikation,
 * Template-Blueprints, Ticker-Extraktion und MCP-Response-Parser.
 * Aufruf: npm run test:vidiq
 */
import assert from 'node:assert/strict'
import {
  baueDeterministischeTemplateBlueprints,
  berechneCreditGuardEntscheidung,
  berechneViralOpportunityScore,
  extrahiereJsonAusMcpContent,
  extrahiereTickerAusText,
  klassifiziereOutlierFormat,
  parseVidiqBalance,
  parseVidiqChannels,
  parseVidiqCommentInsights,
  parseVidiqKeywords,
  parseVidiqOutliers,
  parseVidiqThumbnails,
  parseVidiqThumbnailScore,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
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

// 2) Viral Opportunity Score
{
  const hot = berechneViralOpportunityScore({
    searchVolume: 45_000,
    trendDirection: 'breakout',
    competitionScore: 25,
    maxOutlierMultiplier: 5.5,
    nachkaufAmpel: 'gruen',
    drawdownPct: 18,
    hasUpcomingEarnings: true,
    estimatedRpmUsd: 18,
    daysSinceLastProduced: null,
  })
  assert.ok(hot.total >= 80 && hot.total <= 100, `Erwarte hohen Score >= 80, bekam ${hot.total}`)
  assert.equal(hot.momentumScore, 20)
  assert.equal(hot.fundamentalCatalystScore, 15, 'Katalysator muss bei 15 gedeckelt sein')
  assert.equal(hot.freshnessPenalty, 0)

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

// 5) Ticker-Extraktion ohne Stoppwort-False-Positives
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

console.log('✅ Alle vidIQ-Scoring-, Guard-, Blueprint- und MCP-Parser-Tests erfolgreich bestanden.')
