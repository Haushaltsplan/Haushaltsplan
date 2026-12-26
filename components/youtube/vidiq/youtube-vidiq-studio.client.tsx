'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { YoutubeKanalStatus } from '@/components/youtube/youtube-hub.client'
import type { YoutubeAnalyticsExperiment } from '@/lib/youtube/analytics/analytics-types'
import { VidiqEarningsDemandTab } from '@/components/youtube/vidiq/vidiq-earnings-demand-tab.client'
import { VidiqRescueTab } from '@/components/youtube/vidiq/vidiq-rescue-tab.client'
import type {
  VidiqBestTimesResult,
  VidiqBlueprintStatus,
  VidiqCompetitorChannel,
  VidiqOpportunity,
  VidiqOutlierVideo,
  VidiqPackagingResult,
  VidiqSlotPitch,
  VidiqSocialBuzzSummary,
  VidiqStatusSummary,
  VidiqTemplateBlueprint,
  VidiqTitleThumbnailWin,
} from '@/lib/youtube/vidiq/vidiq-types'

type SubTab = 'pitch' | 'radar' | 'earnings' | 'rescue' | 'packaging' | 'outliers' | 'audit'
const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as const

const TEMPLATE_BADGE: Record<string, { label: string; cls: string }> = {
  aktienanalyse: { label: 'Deep Dive', cls: 'bg-red-500/15 text-red-200 border-red-500/30' },
  aktienduell: { label: 'Aktienduell', cls: 'bg-sky-500/15 text-sky-200 border-sky-500/30' },
  quarterly_earnings: { label: 'Earnings', cls: 'bg-amber-500/15 text-amber-200 border-amber-500/30' },
  top5: { label: 'Top 5 Trending', cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30' },
  new_template: { label: 'Neues Template', cls: 'bg-purple-500/15 text-purple-200 border-purple-500/30' },
}

function fmtNum(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

export function YoutubeVidiqStudio({
  ytStatus: _ytStatus,
  onSwitchTab,
}: {
  ytStatus?: YoutubeKanalStatus
  onSwitchTab?: (tab: 'wochenplan' | 'analyse' | 'duel' | 'earnings' | 'top5' | 'analytics' | 'vidiq') => void
}) {
  const [subTab, setSubTab] = useState<SubTab>('pitch')
  const [status, setStatus] = useState<VidiqStatusSummary | null>(null)
  const [testingConn, setTestingConn] = useState(false)

  // Slot-Planer (Auto-Pitch) State
  const [pitchDay, setPitchDay] = useState<string>('Sonntag')
  const [pitchFormat, setPitchFormat] = useState<'auto' | 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'>('aktienanalyse')
  const [pitchFocus, setPitchFocus] = useState('')
  const [pitchIncludeSocial, setPitchIncludeSocial] = useState(true)
  const [pitchIncludeForecast, setPitchIncludeForecast] = useState(true)
  const [pitchBusy, setPitchBusy] = useState(false)
  const [pitches, setPitches] = useState<VidiqSlotPitch[]>([])
  const [bestTimes, setBestTimes] = useState<VidiqBestTimesResult | null>(null)
  const [socialBuzz, setSocialBuzz] = useState<VidiqSocialBuzzSummary>({ posts: [], tickerCounts: {} })
  const [titleWins, setTitleWins] = useState<VidiqTitleThumbnailWin[]>([])
  const [socialBusy, setSocialBusy] = useState(false)
  const [winsBusy, setWinsBusy] = useState(false)

  // Radar State
  const [opportunities, setOpportunities] = useState<VidiqOpportunity[]>([])
  const [seedTickers, setSeedTickers] = useState('')
  const [scanningRadar, setScanningRadar] = useState(false)
  const [showDismissed, setShowDismissed] = useState(false)

  // Packaging State
  const [pkgType, setPkgType] = useState<'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'>('aktienanalyse')
  const [pkgTicker, setPkgTicker] = useState('')
  const [pkgTickerB, setPkgTickerB] = useState('')
  const [pkgCompany, setPkgCompany] = useState('')
  const [pkgBaseTitle, setPkgBaseTitle] = useState('')
  const [pkgThumbUrl, setPkgThumbUrl] = useState('')
  const [pkgGenThumb, setPkgGenThumb] = useState(false)
  const [pkgRunning, setPkgRunning] = useState(false)
  const [pkgResult, setPkgResult] = useState<VidiqPackagingResult | null>(null)

  // Outliers & Blueprints State
  const [competitors, setCompetitors] = useState<VidiqCompetitorChannel[]>([])
  const [outliers, setOutliers] = useState<VidiqOutlierVideo[]>([])
  const [blueprints, setBlueprints] = useState<VidiqTemplateBlueprint[]>([])
  const [compSeed, setCompSeed] = useState('fundamental stock analysis wide moat')
  const [manualChannelId, setManualChannelId] = useState('')
  const [manualChannelTitle, setManualChannelTitle] = useState('')
  const [outlierBusy, setOutlierBusy] = useState<string | null>(null)

  // Audit & Experiments State
  const [channelData, setChannelData] = useState<{
    channelAnalytics: unknown | null
    performanceTrends: unknown | null
    subscriberInsights: unknown | null
    channelAudit: unknown | null
    packagingRuns: Record<string, unknown>[]
    experiments: YoutubeAnalyticsExperiment[]
    bestTimes?: VidiqBestTimesResult | null
    warnings: string[]
  } | null>(null)
  const [auditBusy, setAuditBusy] = useState(false)
  const [abTestsData, setAbTestsData] = useState<{ tests: unknown | null; insights: unknown | null } | null>(null)
  const [extendedData, setExtendedData] = useState<unknown | null>(null)
  const [suggestQuery, setSuggestQuery] = useState('stock analysis')

  const loadAll = useCallback(async () => {
    try {
      const [sRes, rRes, oRes, aRes] = await Promise.all([
        fetch('/api/youtube/vidiq/status', { cache: 'no-store' }),
        fetch('/api/youtube/vidiq/radar', { cache: 'no-store' }),
        fetch('/api/youtube/vidiq/outliers', { cache: 'no-store' }),
        fetch('/api/youtube/vidiq/analytics', { cache: 'no-store' }),
      ])
      if (sRes.ok) setStatus((await sRes.json()) as VidiqStatusSummary)
      if (rRes.ok) {
        const j = (await rRes.json()) as { opportunities?: VidiqOpportunity[] }
        setOpportunities(j.opportunities ?? [])
      }
      if (oRes.ok) {
        const j = (await oRes.json()) as {
          competitors?: VidiqCompetitorChannel[]
          outliers?: VidiqOutlierVideo[]
          blueprints?: VidiqTemplateBlueprint[]
        }
        setCompetitors(j.competitors ?? [])
        setOutliers(j.outliers ?? [])
        setBlueprints(j.blueprints ?? [])
      }
      if (aRes.ok) {
        const aj = await aRes.json()
        setChannelData(aj)
        if (aj.bestTimes) setBestTimes(aj.bestTimes as VidiqBestTimesResult)
      }
    } catch {
      /* ignore initial fetch errors */
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function testConnection() {
    setTestingConn(true)
    try {
      const res = await fetch('/api/youtube/vidiq/status', { method: 'POST' })
      const j = (await res.json()) as VidiqStatusSummary
      setStatus(j)
      if (j.reachable) toast.success(`Verbunden — ${j.toolCount} MCP-Tools entdeckt.`)
      else toast.error(j.error || 'Verbindung fehlgeschlagen.')
    } finally {
      setTestingConn(false)
    }
  }

  async function runRadarScan() {
    setScanningRadar(true)
    try {
      const res = await fetch('/api/youtube/vidiq/radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedTickers, maxKeywordChecks: 8 }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        opportunities?: VidiqOpportunity[]
        savedOpportunities?: number
        estimatedCreditsSpent?: number
        blockedByGuard?: boolean
        warnings?: string[]
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Radar-Scan fehlgeschlagen.')
      setOpportunities(j.opportunities ?? [])
      toast.success(
        `Radar aktualisiert: ${j.savedOpportunities ?? 0} Ideen (~${j.estimatedCreditsSpent ?? 0} Credits)${
          j.blockedByGuard ? ' · Guard aktiv' : ''
        }`,
      )
      if (j.warnings?.length) toast(j.warnings[0])
      void loadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Scan fehlgeschlagen.')
    } finally {
      setScanningRadar(false)
    }
  }

  async function queueOpportunity(opp: VidiqOpportunity) {
    try {
      const res = await fetch('/api/youtube/vidiq/radar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: opp.id, action: 'queue', privacy: 'private' }),
      })
      const j = (await res.json()) as { ok?: boolean; deepLink?: string | null; message?: string; error?: string }
      if (!res.ok) throw new Error(j.error || 'Übernahme fehlgeschlagen.')
      toast.success(j.message || 'Übernommen!')
      void loadAll()
      if (opp.recommendedTemplate === 'top5' && j.deepLink) {
        window.location.href = j.deepLink
      } else if (onSwitchTab && opp.recommendedTemplate !== 'new_template') {
        onSwitchTab('wochenplan')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    }
  }

  async function setOppStatus(id: string, nextStatus: VidiqOpportunity['status']) {
    const res = await fetch('/api/youtube/vidiq/radar', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'status', status: nextStatus }),
    })
    if (res.ok) {
      setOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, status: nextStatus } : o)))
    }
  }

  async function runPackaging() {
    if (!pkgTicker.trim() || !pkgBaseTitle.trim()) {
      toast.error('Bitte Ticker und Ausgangstitel eingeben.')
      return
    }
    setPkgRunning(true)
    try {
      const res = await fetch('/api/youtube/vidiq/packaging', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contextType: pkgType,
          ticker: pkgTicker.trim().toUpperCase(),
          tickerB: pkgType === 'aktienduell' ? pkgTickerB.trim().toUpperCase() || null : null,
          companyName: pkgCompany.trim() || undefined,
          baseTitle: pkgBaseTitle.trim(),
          draftThumbnailUrl: pkgThumbUrl.trim() || null,
          generateThumbnailConcept: pkgGenThumb,
          fetchCommentInsights: true,
        }),
      })
      const j = (await res.json()) as { result?: VidiqPackagingResult; error?: string }
      if (!res.ok || !j.result) throw new Error(j.error || 'Packaging fehlgeschlagen.')
      setPkgResult(j.result)
      toast.success(
        j.result.usedVidiq
          ? `Packaging optimiert (~${j.result.creditsEstimated} Credits).`
          : j.result.fallbackReason || 'Fallback-Packaging erstellt.',
      )
      void loadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setPkgRunning(false)
    }
  }

  async function runOutlierAction(action: string, payload: Record<string, unknown> = {}) {
    setOutlierBusy(action)
    try {
      const res = await fetch('/api/youtube/vidiq/outliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        competitors?: VidiqCompetitorChannel[]
        outliers?: VidiqOutlierVideo[]
        blueprints?: VidiqTemplateBlueprint[]
        warnings?: string[]
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Aktion fehlgeschlagen.')
      if (j.competitors) setCompetitors(j.competitors)
      if (j.outliers) setOutliers(j.outliers)
      if (j.blueprints) setBlueprints(j.blueprints)
      toast.success('Aktualisiert.')
      if (j.warnings?.length) toast(j.warnings[0])
      if (action === 'deep_analyze_outlier') void loadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setOutlierBusy(null)
    }
  }

  async function runGeneratePitches() {
    setPitchBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_pitches',
          targetFormat: pitchFormat,
          wochentag: pitchDay,
          wunschFokus: pitchFocus.trim() || undefined,
          includeSocialBuzz: pitchIncludeSocial,
          includeViewForecast: pitchIncludeForecast,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        pitches?: VidiqSlotPitch[]
        bestTimes?: VidiqBestTimesResult
        socialBuzz?: VidiqSocialBuzzSummary
        warnings?: string[]
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Pitch-Erstellung fehlgeschlagen.')
      setPitches(j.pitches ?? [])
      if (j.bestTimes) setBestTimes(j.bestTimes)
      if (j.socialBuzz) setSocialBuzz(j.socialBuzz)
      toast.success(`${j.pitches?.length ?? 0} datengetriebene Video-Pitches erstellt.`)
      if (j.warnings?.length) toast(j.warnings[0])
      void loadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setPitchBusy(false)
    }
  }

  async function schedulePitch(pitch: VidiqSlotPitch) {
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'schedule_pitch', pitch, privacy: 'private' }),
      })
      const j = (await res.json()) as { ok?: boolean; deepLink?: string | null; message?: string; error?: string }
      if (!res.ok) throw new Error(j.error || 'Einplanung fehlgeschlagen.')
      toast.success(j.message || 'Eingeplant!')
      if (pitch.template === 'top5' && j.deepLink) {
        window.location.href = j.deepLink
      } else if (onSwitchTab) {
        onSwitchTab('wochenplan')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    }
  }

  async function refreshSocialTrends() {
    setSocialBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'social_trends', query: pitchFocus.trim() || undefined, skipCache: true }),
      })
      const j = (await res.json()) as { socialBuzz?: VidiqSocialBuzzSummary; warnings?: string[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'Social-Scan fehlgeschlagen.')
      if (j.socialBuzz) setSocialBuzz(j.socialBuzz)
      toast.success(`${j.socialBuzz?.posts.length ?? 0} Reddit/X Trends geladen.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setSocialBusy(false)
    }
  }

  async function refreshTitleWins() {
    setWinsBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'title_wins', skipCache: true }),
      })
      const j = (await res.json()) as { titleWins?: VidiqTitleThumbnailWin[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'Title/Thumbnail-Wins fehlgeschlagen.')
      setTitleWins(j.titleWins ?? [])
      toast.success(`${j.titleWins?.length ?? 0} 2×+ VPH Gewinner geladen.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setWinsBusy(false)
    }
  }

  async function runChannelAction(
    action: 'sync_channel_insights' | 'run_channel_audit' | 'create_experiment' | 'ab_tests' | 'ab_test_insights' | 'extended_ctr' | 'search_suggestions',
    extra?: Record<string, unknown>,
  ) {
    setAuditBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error || 'Aktion fehlgeschlagen.')
      if (action === 'create_experiment') {
        toast.success('A/B-Experiment in YouTube Analytics angelegt!')
        void loadAll()
      } else if (action === 'ab_tests' || action === 'ab_test_insights') {
        setAbTestsData({ tests: j.tests ?? null, insights: j.insights ?? null })
        toast.success(action === 'ab_test_insights' ? 'A/B-KI-Auswertung fertig.' : 'A/B-Tests geladen.')
      } else if (action === 'extended_ctr' || action === 'search_suggestions') {
        setExtendedData(j.data ?? null)
        toast.success(action === 'extended_ctr' ? 'Thumbnail-CTR geladen.' : 'YouTube-Autocomplete geladen.')
      } else {
        setChannelData(j)
        if (j.bestTimes) setBestTimes(j.bestTimes as VidiqBestTimesResult)
        toast.success(action === 'run_channel_audit' ? 'Kanal-Audit abgeschlossen.' : 'Kanal-Insights synchronisiert.')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setAuditBusy(false)
    }
  }

  const visibleOpps = opportunities.filter((o) => (showDismissed ? true : o.status !== 'dismissed'))

  return (
    <div className="space-y-4">
      {/* Status & Credit-Tacho */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">vidIQ MCP Engine</h2>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                status?.reachable
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : status?.configured
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-red-500/40 bg-red-500/15 text-red-200'
              }`}
            >
              {status?.reachable
                ? `Verbunden · ${status.toolCount} Tools`
                : status?.configured
                  ? 'Key gesetzt · Test ausstehend/Fehler'
                  : 'Key fehlt'}
            </span>
          </div>
          <button
            type="button"
            disabled={testingConn}
            onClick={() => void testConnection()}
            className="rounded-lg border border-[var(--app-border)] px-3 py-1.5 text-xs font-medium text-[var(--app-text)] hover:bg-[var(--app-surface-muted)] disabled:opacity-50"
          >
            {testingConn ? 'Teste…' : 'Verbindung testen'}
          </button>
        </div>

        <div className="space-y-3 px-4 py-3 sm:px-5">
          {!status?.configured ? (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm text-[var(--app-text)]">
              <p className="font-semibold text-indigo-200">Schnell-Einrichtung (2 Minuten)</p>
              <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs text-[var(--app-text-muted)]">
                <li>
                  Öffne <span className="font-mono text-[var(--app-text)]">app.vidiq.com → Account Settings → MCP</span> und generiere deinen API-Key.
                </li>
                <li>
                  Trage <code className="text-indigo-200">VIDIQ_API_KEY=...</code> in deine <code>.env.local</code> sowie in Vercel Environment Variables ein.
                </li>
                <li>
                  Server neu starten / redeployen und oben auf <strong>„Verbindung testen“</strong> klicken.
                </li>
              </ol>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <p className="text-[11px] text-[var(--app-text-muted)]">Credits verfügbar</p>
              <p className="mt-1 text-xl font-bold text-[var(--app-text)]">
                {status?.balance?.remainingCredits ?? '—'}
                {status?.balance?.monthlyLimit ? (
                  <span className="text-xs font-normal text-[var(--app-text-muted)]"> / {status.balance.monthlyLimit}</span>
                ) : null}
              </p>
              <p className="text-[11px] text-[var(--app-text-muted)]">{status?.balance?.planName ?? 'Dynamisch erkannt'}</p>
            </div>
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <p className="text-[11px] text-[var(--app-text-muted)]">Credit-Guard Reserve</p>
              <p className="mt-1 text-xl font-bold text-[var(--app-text)]">{status?.reserveFloor ?? 100}</p>
              <p className={`text-[11px] ${status?.backgroundAllowed ? 'text-emerald-300' : 'text-amber-300'}`}>
                {status?.backgroundAllowed ? 'Hintergrund-Scans frei' : 'Nur manuell / Packaging'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <p className="text-[11px] text-[var(--app-text-muted)]">Cache-Trefferquote (7T)</p>
              <p className="mt-1 text-xl font-bold text-emerald-300">{status?.cacheHitRatePct ?? 0}%</p>
              <p className="text-[11px] text-[var(--app-text-muted)]">{status?.cacheEntries ?? 0} Einträge gecacht</p>
            </div>
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
              <p className="text-[11px] text-[var(--app-text-muted)]">Verbrauch (7T geschätzt)</p>
              <p className="mt-1 text-xl font-bold text-[var(--app-text)]">{status?.estimatedCredits7d ?? 0}</p>
              <p className="text-[11px] text-[var(--app-text-muted)]">{status?.totalCalls7d ?? 0} Aufrufe gesamt</p>
            </div>
          </div>

          {status?.error ? <p className="text-xs text-red-300">{status.error}</p> : null}
        </div>
      </section>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'pitch', label: 'Slot-Planer (Auto-Pitch)' },
            { id: 'radar', label: `Opportunity Radar (${visibleOpps.length})` },
            { id: 'earnings', label: 'Earnings-Demand (15)' },
            { id: 'rescue', label: '48h-Rescue & Thumbnails' },
            { id: 'packaging', label: 'Packaging & CTR Studio' },
            { id: 'outliers', label: `Outliers & Templates (${outliers.length} / ${blueprints.length})` },
            { id: 'audit', label: 'Kanal-Audit & MCP-Log' },
          ] as { id: SubTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
              subTab === t.id
                ? 'bg-indigo-600 text-white'
                : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 0: Slot-Planer (Auto-Pitch) */}
      {subTab === 'pitch' ? (
        <div className="space-y-4">
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--app-text)]">Slot-Planer: Sag mir Tag &amp; Format — vidIQ pitcht die Gewinner-Idee</h3>
                <p className="text-[11px] text-[var(--app-text-muted)]">
                  100 % marktgetrieben: vidIQ Suchvolumen, Rising Keywords, YouTube-Outliers, Reddit/X-Buzz, View-Forecast &amp; beste Upload-Zeit.
                </p>
              </div>
              {bestTimes?.recommendedByDay?.[pitchDay] ? (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-medium text-emerald-200">
                  Beste Zeit ({pitchDay}): <strong>{bestTimes.recommendedByDay[pitchDay]}</strong>
                </span>
              ) : null}
            </div>
            <div className="space-y-3 p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  value={pitchDay}
                  onChange={(e) => setPitchDay(e.target.value)}
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
                >
                  {WOCHENTAGE.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  value={pitchFormat}
                  onChange={(e) => setPitchFormat(e.target.value as typeof pitchFormat)}
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
                >
                  <option value="auto">Bestes Format (Auto)</option>
                  <option value="aktienanalyse">Aktienanalyse (Deep Dive)</option>
                  <option value="aktienduell">Aktienduell (Head-to-Head)</option>
                  <option value="quarterly_earnings">Quarterly Earnings</option>
                  <option value="top5">Top 5 Trending</option>
                </select>
                <input
                  value={pitchFocus}
                  onChange={(e) => setPitchFocus(e.target.value)}
                  placeholder="Optional: Fokus (z. B. AI Chips, Palantir, NVDA, Cybersecurity)"
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)] sm:col-span-2"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
                  <input type="checkbox" checked={pitchIncludeSocial} onChange={(e) => setPitchIncludeSocial(e.target.checked)} />
                  Reddit &amp; X Frühwarn-Radar einbeziehen
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
                  <input type="checkbox" checked={pitchIncludeForecast} onChange={(e) => setPitchIncludeForecast(e.target.checked)} />
                  Pre-Publish View Forecast berechnen
                </label>
                <button
                  type="button"
                  disabled={pitchBusy}
                  onClick={() => void runGeneratePitches()}
                  className="ml-auto rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {pitchBusy ? 'Analysiere & pitche…' : 'Top 3 Video-Pitches vorschlagen'}
                </button>
              </div>

              {pitches.length > 0 ? (
                <div className="grid gap-3 pt-2 lg:grid-cols-3">
                  {pitches.map((p, idx) => {
                    const badge = TEMPLATE_BADGE[p.template] ?? TEMPLATE_BADGE.aktienanalyse
                    return (
                      <div key={p.pitchId} className="flex flex-col justify-between rounded-xl border border-indigo-500/35 bg-[var(--app-surface)] p-3.5 text-xs">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-200">
                                #{idx + 1}
                              </span>
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              <span className="font-mono font-bold text-[var(--app-text)]">
                                {p.ticker}{p.tickerB ? ` vs ${p.tickerB}` : ''}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-bold text-indigo-300">
                              {Math.round(p.viralScore)}/100
                            </span>
                          </div>

                          <p className="text-sm font-semibold leading-snug text-[var(--app-text)]">{p.recommendedTitle}</p>
                          <div className="flex flex-wrap gap-2 text-[11px] text-[var(--app-text-muted)]">
                            {p.titleScore !== null ? <span>Titel-Score: <strong className="text-emerald-300">{p.titleScore}/100</strong></span> : null}
                            {p.socialMentions > 0 ? <span>Social-Buzz: <strong className="text-amber-200">{p.socialMentions}×</strong></span> : null}
                            {p.estimatedRpmUsd ? <span>RPM: <strong className="text-emerald-300">${p.estimatedRpmUsd.toFixed(0)}</strong></span> : null}
                            {p.channelFit ? (
                              <span
                                title={p.channelFit.reason}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  p.channelFit.mode === 'explore'
                                    ? 'border-zinc-500/40 bg-zinc-500/15 text-zinc-300'
                                    : p.channelFit.totalDelta >= 0
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                      : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                                }`}
                              >
                                {p.channelFit.mode === 'explore'
                                  ? `Explore-Modus (n=${p.channelFit.sampleSize}/3)`
                                  : `Channel-Fit ${p.channelFit.totalDelta >= 0 ? '+' : ''}${p.channelFit.totalDelta}${p.channelFit.sequelBonus > 0 ? ' · Sequel!' : ''}`}
                              </span>
                            ) : null}
                          </div>

                          {p.viewForecast && (p.viewForecast.medianViews !== null || p.viewForecast.summary) ? (
                            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2 text-[11px]">
                              <div className="font-semibold text-sky-200">
                                View-Forecast:{' '}
                                {p.viewForecast.medianViews !== null ? `${fmtNum(p.viewForecast.medianViews)} Median` : '—'}
                                {p.viewForecast.lowViews !== null && p.viewForecast.highViews !== null
                                  ? ` (${fmtNum(p.viewForecast.lowViews)}–${fmtNum(p.viewForecast.highViews)})`
                                  : ''}
                              </div>
                              {p.viewForecast.recommendations.length > 0 ? (
                                <p className="mt-0.5 line-clamp-2 text-sky-100/80">{p.viewForecast.recommendations[0]}</p>
                              ) : p.viewForecast.summary ? (
                                <p className="mt-0.5 line-clamp-2 text-sky-100/80">{p.viewForecast.summary}</p>
                              ) : null}
                            </div>
                          ) : null}

                          <ul className="list-inside list-disc space-y-0.5 text-[11px] text-[var(--app-text-muted)]">
                            {p.whyNow.slice(0, 3).map((w, i) => <li key={i}>{w}</li>)}
                          </ul>

                          {p.targetKeywords.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {p.targetKeywords.slice(0, 4).map((kw) => (
                                <span key={kw} className="rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--app-text-muted)]">
                                  {kw}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() => void schedulePitch(p)}
                          className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          {p.template === 'top5'
                            ? 'Im Top-5-Studio öffnen'
                            : `1-Klick für ${p.wochentag} ${p.recommendedTime} einplanen`}
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-[var(--app-text-muted)]">
                  Wähle deinen Wochentag und das gewünschte Format und klicke auf <strong>„Top 3 Video-Pitches vorschlagen“</strong>.
                </p>
              )}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="app-section-shell">
              <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
                <h3 className="text-sm font-semibold text-[var(--app-text)]">Reddit &amp; X Frühwarn-Radar ({socialBuzz.posts.length})</h3>
                <button
                  type="button"
                  disabled={socialBusy}
                  onClick={() => void refreshSocialTrends()}
                  className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  {socialBusy ? 'Lädt…' : 'Live scannen'}
                </button>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto p-4 text-xs sm:p-5">
                {socialBuzz.posts.length === 0 ? (
                  <p className="text-[var(--app-text-muted)]">Noch keine Social-Trends geladen.</p>
                ) : (
                  socialBuzz.posts.slice(0, 12).map((post) => (
                    <div key={`${post.platform}-${post.id}`} className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--app-text-muted)]">
                        <span className={`rounded px-1.5 py-0.5 font-semibold uppercase ${post.platform === 'reddit' ? 'bg-orange-500/20 text-orange-200' : 'bg-sky-500/20 text-sky-200'}`}>
                          {post.platform}
                        </span>
                        <span>{post.communityOrAuthor}</span>
                        <span>· {fmtNum(post.scoreOrViews)} {post.platform === 'reddit' ? 'Score' : 'Views'}</span>
                        {post.detectedTickers.map((t) => (
                          <span key={t} className="font-mono font-bold text-indigo-300">${t}</span>
                        ))}
                      </div>
                      {post.url ? (
                        <a href={post.url} target="_blank" rel="noreferrer" className="mt-1 line-clamp-2 block font-medium text-[var(--app-text)] hover:text-indigo-300">
                          {post.title}
                        </a>
                      ) : (
                        <p className="mt-1 line-clamp-2 font-medium text-[var(--app-text)]">{post.title}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="app-section-shell">
              <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
                <h3 className="text-sm font-semibold text-[var(--app-text)]">Title &amp; Thumbnail Wins (2×+ VPH)</h3>
                <button
                  type="button"
                  disabled={winsBusy}
                  onClick={() => void refreshTitleWins()}
                  className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  {winsBusy ? 'Lädt…' : 'Wins laden'}
                </button>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto p-4 text-xs sm:p-5">
                {titleWins.length === 0 ? (
                  <p className="text-[var(--app-text-muted)]">Klicke auf „Wins laden“, um Videos zu sehen, deren Views/Std. sich nach Titel-/Thumbnail-Änderung verdoppelt haben.</p>
                ) : (
                  titleWins.slice(0, 10).map((w) => (
                    <div key={w.videoId} className="flex items-start gap-2.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2">
                      {w.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={w.thumbnailUrl} alt={w.title} className="h-12 w-20 shrink-0 rounded object-cover" />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          {w.viewsRatio ? (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300">
                              {w.viewsRatio.toFixed(1)}× Lift
                            </span>
                          ) : null}
                          {w.changeType ? <span className="text-[var(--app-text-muted)]">{w.changeType}</span> : null}
                        </div>
                        <a href={`https://www.youtube.com/watch?v=${w.videoId}`} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium text-[var(--app-text)] hover:text-indigo-300">
                          {w.title}
                        </a>
                        {w.oldTitle ? <p className="line-clamp-1 text-[10px] text-[var(--app-text-muted)] line-through">{w.oldTitle}</p> : null}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {/* TAB: Earnings-Demand (15 Stamm-Aktien) */}
      {subTab === 'earnings' ? (
        <VidiqEarningsDemandTab onSwitchToQueue={() => onSwitchTab?.('wochenplan')} />
      ) : null}

      {/* TAB: 48h-Rescue & Brand-Thumbnails */}
      {subTab === 'rescue' ? <VidiqRescueTab /> : null}

      {/* TAB 1: Opportunity Radar */}
      {subTab === 'radar' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <h3 className="text-sm font-semibold text-[var(--app-text)]">Trend → Template Opportunity Radar</h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={seedTickers}
                onChange={(e) => setSeedTickers(e.target.value)}
                placeholder="Seed-Ticker (z. B. NVDA, ASML)"
                className="w-52 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-text)]"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                <input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} />
                Verworfene
              </label>
              <button
                type="button"
                disabled={scanningRadar}
                onClick={() => void runRadarScan()}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {scanningRadar ? 'Scanne Markt…' : 'Radar-Scan starten'}
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {visibleOpps.length === 0 ? (
              <p className="text-sm text-[var(--app-text-muted)]">
                Noch keine Opportunities gespeichert. Klicke oben auf <strong>„Radar-Scan starten“</strong>, um live nach steigendem Suchvolumen, Breakout-Keywords &amp; YouTube-Outliers im gesamten Aktienmarkt zu scannen.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {visibleOpps.map((o) => {
                  const badge = TEMPLATE_BADGE[o.recommendedTemplate] ?? TEMPLATE_BADGE.aktienanalyse
                  const trendDir = String(o.fundamentalContext?.trendDirection ?? '')
                  const growthPct = typeof o.fundamentalContext?.searchDemandGrowthPct === 'number' ? o.fundamentalContext.searchDemandGrowthPct : null
                  const maxOutlier = typeof o.fundamentalContext?.maxOutlierMultiplier === 'number' ? o.fundamentalContext.maxOutlierMultiplier : null
                  const socialMentions = typeof o.fundamentalContext?.socialMentions === 'number' ? o.fundamentalContext.socialMentions : 0
                  const fit = o.fundamentalContext?.channelFit as { mode?: string; totalDelta?: number; sequelBonus?: number; sampleSize?: number; reason?: string } | undefined
                  return (
                    <div key={o.id} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="font-mono text-xs font-bold text-[var(--app-text)]">
                              {o.ticker}
                              {o.tickerB ? ` vs ${o.tickerB}` : ''}
                            </span>
                            {trendDir === 'breakout' ? (
                              <span className="rounded-full border border-fuchsia-500/40 bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-200">
                                BREAKOUT
                              </span>
                            ) : trendDir === 'rising' ? (
                              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                RISING
                              </span>
                            ) : null}
                            {growthPct !== null && growthPct > 0 ? (
                              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                                +{Math.round(growthPct)}% Growth
                              </span>
                            ) : null}
                            {maxOutlier !== null && maxOutlier >= 2 ? (
                              <span className="rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                {maxOutlier.toFixed(1)}× Outlier
                              </span>
                            ) : null}
                            {socialMentions > 0 ? (
                              <span className="rounded-full border border-sky-500/40 bg-sky-500/20 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                                {socialMentions}× Social
                              </span>
                            ) : null}
                            {fit?.mode ? (
                              <span
                                title={fit.reason}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  fit.mode === 'explore'
                                    ? 'border-zinc-500/40 bg-zinc-500/15 text-zinc-300'
                                    : (fit.totalDelta ?? 0) >= 0
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                      : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                                }`}
                              >
                                {fit.mode === 'explore'
                                  ? `Explore (n=${fit.sampleSize ?? 0}/3)`
                                  : `Fit ${(fit.totalDelta ?? 0) >= 0 ? '+' : ''}${fit.totalDelta ?? 0}${(fit.sequelBonus ?? 0) > 0 ? ' · Sequel' : ''}`}
                              </span>
                            ) : null}
                            {o.status === 'queued' ? (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Eingeplant
                              </span>
                            ) : null}
                          </div>
                          <h4 className="mt-1.5 text-sm font-semibold text-[var(--app-text)]">{o.topicTitle}</h4>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-xl font-bold text-indigo-300">{Math.round(o.viralScore)}</div>
                          <div className="text-[10px] text-[var(--app-text-muted)]">Viral Score</div>
                        </div>
                      </div>

                      <p className="mt-1.5 text-xs text-[var(--app-text-muted)]">{o.angleSummary}</p>

                      <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-[var(--app-text-muted)]">
                        <span>Volumen: <strong className="text-[var(--app-text)]">{fmtNum(o.searchVolume)}</strong></span>
                        <span>Wettbewerb: <strong className="text-[var(--app-text)]">{o.competitionScore !== null ? Math.round(o.competitionScore) : '—'}</strong></span>
                        <span>Est. RPM: <strong className="text-emerald-300">{o.estimatedRpmUsd ? `$${o.estimatedRpmUsd.toFixed(0)}` : '—'}</strong></span>
                      </div>

                      {o.targetKeywords.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {o.targetKeywords.slice(0, 5).map((kw) => (
                            <span key={kw} className="rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--app-text-muted)]">
                              {kw}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--app-border)] pt-2.5">
                        <button
                          type="button"
                          onClick={() => void queueOpportunity(o)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          {o.recommendedTemplate === 'top5' ? 'Im Top-5-Studio öffnen' : '1-Klick in Wochenplan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPkgTicker(o.ticker)
                            setPkgTickerB(o.tickerB ?? '')
                            setPkgCompany(o.companyName)
                            setPkgBaseTitle(o.topicTitle)
                            setPkgType(o.recommendedTemplate === 'new_template' ? 'aktienanalyse' : o.recommendedTemplate)
                            setSubTab('packaging')
                          }}
                          className="rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
                        >
                          Packaging testen
                        </button>
                        {o.status !== 'dismissed' ? (
                          <button
                            type="button"
                            onClick={() => void setOppStatus(o.id, 'dismissed')}
                            className="ml-auto text-xs text-[var(--app-text-muted)] hover:text-red-300"
                          >
                            Verwerfen
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void setOppStatus(o.id, 'open')}
                            className="ml-auto text-xs text-emerald-300 hover:underline"
                          >
                            Reaktivieren
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* TAB 2: Packaging & CTR Studio */}
      {subTab === 'packaging' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h3 className="text-sm font-semibold text-[var(--app-text)]">Packaging, Titel-Schmiede & Thumbnail-Intelligence</h3>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <select
                value={pkgType}
                onChange={(e) => setPkgType(e.target.value as typeof pkgType)}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
              >
                <option value="aktienanalyse">Aktienanalyse (Deep Dive)</option>
                <option value="aktienduell">Aktienduell</option>
                <option value="quarterly_earnings">Quarterly Earnings</option>
                <option value="top5">Top 5 Trending</option>
              </select>
              <input
                value={pkgTicker}
                onChange={(e) => setPkgTicker(e.target.value)}
                placeholder="Ticker A (z. B. MSFT)"
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
              />
              {pkgType === 'aktienduell' ? (
                <input
                  value={pkgTickerB}
                  onChange={(e) => setPkgTickerB(e.target.value)}
                  placeholder="Ticker B (z. B. GOOGL)"
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
                />
              ) : (
                <input
                  value={pkgCompany}
                  onChange={(e) => setPkgCompany(e.target.value)}
                  placeholder="Firmenname (optional)"
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
                />
              )}
              <input
                value={pkgBaseTitle}
                onChange={(e) => setPkgBaseTitle(e.target.value)}
                placeholder="Ausgangstitel zum Vergleichen & Optimieren"
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)] sm:col-span-2"
              />
              <input
                value={pkgThumbUrl}
                onChange={(e) => setPkgThumbUrl(e.target.value)}
                placeholder="Draft-Thumbnail-URL zum Scoren (optional)"
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
                <input type="checkbox" checked={pkgGenThumb} onChange={(e) => setPkgGenThumb(e.target.checked)} />
                KI-Thumbnail-Konzept via vidIQ generieren (+~15 Credits)
              </label>
              <button
                type="button"
                disabled={pkgRunning}
                onClick={() => void runPackaging()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {pkgRunning ? 'Optimiere…' : 'Jetzt optimieren'}
              </button>
            </div>

            {pkgResult ? (
              <div className="space-y-4 border-t border-[var(--app-border)] pt-4">
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                      Gescorte Titel-Varianten
                    </h4>
                    {pkgResult.titleCandidates.map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 text-xs">
                        <span className="flex-1 text-[var(--app-text)]">{c.title}</span>
                        <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 font-mono font-semibold text-indigo-200">
                          {c.score !== null ? `${c.score}/100` : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(c.title)
                            toast.success('Titel kopiert.')
                          }}
                          className="rounded border border-[var(--app-border)] px-2 py-0.5 text-[11px] hover:bg-[var(--app-surface-muted)]"
                        >
                          Copy
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                      SEO-Tags ({pkgResult.optimizedTags.join(', ').length}/500 Zeichen)
                    </h4>
                    <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text)]">
                      {pkgResult.optimizedTags.join(', ') || '—'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(pkgResult.optimizedTags.join(', '))
                        toast.success('Tags kopiert.')
                      }}
                      className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                    >
                      Tags kopieren
                    </button>

                    <h4 className="pt-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                      SEO-Beschreibungs-Einstieg
                    </h4>
                    <p className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text)]">
                      {pkgResult.seoDescriptionLead}
                    </p>
                  </div>
                </div>

                {pkgResult.commentPainPoints.length > 0 ? (
                  <div>
                    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                      Zuschauerfragen aus Konkurrenz-Kommentaren (Skript-Gold)
                    </h4>
                    <ul className="list-inside list-disc space-y-1 text-xs text-[var(--app-text)]">
                      {pkgResult.commentPainPoints.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {pkgResult.thumbnailBenchmarks.length > 0 ? (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                      Erfolgreiche Benchmark-Thumbnails
                    </h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {pkgResult.thumbnailBenchmarks.slice(0, 8).map((b) => (
                        <div key={b.videoId} className="overflow-hidden rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={b.thumbnailUrl} alt={b.title} className="aspect-video w-full object-cover" />
                          <div className="p-2 text-[11px]">
                            <p className="line-clamp-2 font-medium text-[var(--app-text)]">{b.title}</p>
                            <p className="mt-0.5 text-[10px] text-[var(--app-text-muted)]">
                              {fmtNum(b.views)} Views {b.outlierMultiplier ? `· ${b.outlierMultiplier.toFixed(1)}×` : ''}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {pkgResult.viewForecast && (pkgResult.viewForecast.medianViews !== null || pkgResult.viewForecast.summary) ? (
                  <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 text-xs">
                    <div className="font-semibold text-sky-200">
                      Pre-Publish View Forecast:{' '}
                      {pkgResult.viewForecast.medianViews !== null
                        ? `${fmtNum(pkgResult.viewForecast.medianViews)} Median Views`
                        : 'Schätzung'}
                      {pkgResult.viewForecast.lowViews !== null && pkgResult.viewForecast.highViews !== null
                        ? ` (Spanne ${fmtNum(pkgResult.viewForecast.lowViews)}–${fmtNum(pkgResult.viewForecast.highViews)})`
                        : ''}
                    </div>
                    {pkgResult.viewForecast.summary ? (
                      <p className="mt-1 text-sky-100/85">{pkgResult.viewForecast.summary}</p>
                    ) : null}
                    {pkgResult.viewForecast.recommendations.length > 0 ? (
                      <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-sky-100/80">
                        {pkgResult.viewForecast.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                {pkgResult.generatedThumbnailUrl ? (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                      Generiertes KI-Thumbnail-Konzept
                    </h4>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pkgResult.generatedThumbnailUrl}
                      alt="Generated Thumbnail Concept"
                      className="max-w-md rounded-xl border border-emerald-500/40"
                    />
                  </div>
                ) : null}

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-300">
                    Automatische Brand-Thumbnails (1280×720 · 0 Credits)
                  </h4>
                  <div className="grid gap-3 md:grid-cols-3">
                    {(['A', 'B', 'C'] as const).map((variant) => {
                      const sp = new URLSearchParams({
                        format: pkgType,
                        variant,
                        ticker: pkgResult.ticker,
                        title: pkgResult.selectedTitle,
                      })
                      if (pkgResult.tickerB) sp.set('tickerB', pkgResult.tickerB)
                      const url = `/api/youtube/thumbnail/render?${sp.toString()}`
                      return (
                        <div key={variant} className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={`Brand Thumbnail ${variant}`} className="aspect-video w-full object-cover" />
                          <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                            <span className="font-medium text-[var(--app-text)]">Variante {variant}</span>
                            <a
                              href={url}
                              download={`${pkgResult.ticker}-thumb-${variant}.png`}
                              className="text-indigo-300 underline hover:text-indigo-200"
                            >
                              PNG laden
                            </a>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* TAB 3: Outliers & Template Blueprints */}
      {subTab === 'outliers' ? (
        <div className="space-y-4">
          {/* Competitors */}
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">Beobachtete Nischen-Konkurrenten ({competitors.length})</h3>
              <div className="flex flex-wrap gap-2">
                <input
                  value={compSeed}
                  onChange={(e) => setCompSeed(e.target.value)}
                  className="w-56 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs text-[var(--app-text)]"
                />
                <button
                  type="button"
                  disabled={outlierBusy !== null}
                  onClick={() => void runOutlierAction('discover_competitors', { seedQuery: compSeed })}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  Konkurrenten finden
                </button>
                <button
                  type="button"
                  disabled={outlierBusy !== null}
                  onClick={() => void runOutlierAction('scan_outliers', { nicheQuery: compSeed })}
                  className="rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500"
                >
                  {outlierBusy === 'scan_outliers' ? 'Scanne…' : 'Outliers & Blueprints scannen'}
                </button>
              </div>
            </div>
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap gap-2">
                <input
                  value={manualChannelId}
                  onChange={(e) => setManualChannelId(e.target.value)}
                  placeholder="Channel-ID (UC...)"
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs text-[var(--app-text)]"
                />
                <input
                  value={manualChannelTitle}
                  onChange={(e) => setManualChannelTitle(e.target.value)}
                  placeholder="Kanalname"
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs text-[var(--app-text)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!manualChannelId.trim()) return
                    void runOutlierAction('add_competitor', {
                      channelId: manualChannelId.trim(),
                      channelTitle: manualChannelTitle.trim() || manualChannelId.trim(),
                    })
                    setManualChannelId('')
                    setManualChannelTitle('')
                  }}
                  className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  + Hinzufügen
                </button>
              </div>
              {competitors.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {competitors.map((c) => (
                    <button
                      key={c.channelId}
                      type="button"
                      onClick={() => void runOutlierAction('toggle_competitor', { channelId: c.channelId, active: !c.active })}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        c.active
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-[var(--app-border)] text-[var(--app-text-muted)] line-through opacity-60'
                      }`}
                    >
                      {c.channelTitle} {c.subscriberCount ? `(${fmtNum(c.subscriberCount)})` : ''}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--app-text-muted)]">Noch keine Konkurrenten hinterlegt.</p>
              )}
            </div>
          </section>

          {/* Template Blueprints */}
          <section className="app-section-shell">
            <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">Neue Template-Blueprints (aus ungedeckten Outliern)</h3>
              <button
                type="button"
                onClick={() => void runOutlierAction('generate_blueprints')}
                className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
              >
                Neu clustern
              </button>
            </div>
            <div className="grid gap-3 p-4 sm:p-5 md:grid-cols-2">
              {blueprints.length === 0 ? (
                <p className="text-xs text-[var(--app-text-muted)]">
                  Noch keine Blueprints — starte zuerst einen Outlier-Scan.
                </p>
              ) : (
                blueprints.map((bp) => (
                  <div key={bp.id} className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] font-semibold text-purple-200">
                          {bp.avgOutlierMultiplier.toFixed(1)}× Ø Outlier · {bp.evidenceCount} Belege
                        </span>
                        <h4 className="mt-1.5 text-sm font-semibold text-[var(--app-text)]">{bp.name}</h4>
                      </div>
                      <select
                        value={bp.status}
                        onChange={(e) =>
                          void runOutlierAction('update_blueprint_status', {
                            id: bp.id,
                            status: e.target.value as VidiqBlueprintStatus,
                          })
                        }
                        className="rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[11px]"
                      >
                        <option value="idea">Idee</option>
                        <option value="planned">Geplant</option>
                        <option value="built">Umgesetzt</option>
                        <option value="dismissed">Verworfen</option>
                      </select>
                    </div>
                    <p className="mt-1.5 italic text-[var(--app-text-muted)]">&ldquo;{bp.hookPattern}&rdquo;</p>
                    <div className="mt-2 space-y-1 text-[11px] text-[var(--app-text-muted)]">
                      <div><strong>Ziel-Länge:</strong> ~{bp.targetLengthMinutes} Min · <strong>Est. RPM:</strong> ${bp.estimatedRpmUsd}</div>
                      <div><strong>Remotion-Ideen:</strong> {bp.remotionVisualIdeas.join(' · ')}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Outliers */}
          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">Virale Outlier-Videos ({outliers.length})</h3>
            </div>
            <div className="grid gap-3 p-4 sm:p-5 md:grid-cols-2 lg:grid-cols-3">
              {outliers.map((o) => (
                <div key={o.videoId} className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
                  {o.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={o.thumbnailUrl} alt={o.title} className="aspect-video w-full object-cover" />
                  ) : null}
                  <div className="space-y-1.5 p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {o.outlierMultiplier ? (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {o.outlierMultiplier.toFixed(1)}× Outlier
                        </span>
                      ) : null}
                      <span className="rounded bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--app-text-muted)]">
                        {o.formatCluster}
                      </span>
                      {o.detectedTickers.map((t) => (
                        <span key={t} className="font-mono text-[10px] font-semibold text-indigo-300">${t}</span>
                      ))}
                    </div>
                    <a
                      href={`https://www.youtube.com/watch?v=${o.videoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 font-semibold text-[var(--app-text)] hover:text-indigo-300"
                    >
                      {o.title}
                    </a>
                    <p className="text-[11px] text-[var(--app-text-muted)]">
                      {o.channelTitle || 'Unbekannt'} · {fmtNum(o.views)} Views
                    </p>
                    {o.transcriptSummary ? (
                      <p className="line-clamp-3 rounded bg-[var(--app-surface-muted)] p-2 text-[11px] text-[var(--app-text-muted)]">
                        {o.transcriptSummary}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      disabled={outlierBusy !== null}
                      onClick={() => void runOutlierAction('deep_analyze_outlier', { videoId: o.videoId })}
                      className="mt-1 rounded border border-[var(--app-border)] px-2.5 py-1 text-[11px] hover:bg-[var(--app-surface-muted)]"
                    >
                      Deep-Dive (Transkript & Kommentare)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 4: Kanal-Audit, Experimente & MCP-Log */}
      {subTab === 'audit' ? (
        <div className="space-y-4">
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">vidIQ Kanal-Audit & Experimente</h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('sync_channel_insights')}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  Insights laden
                </button>
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('run_channel_audit')}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Tiefes Kanal-Audit (~15 Credits)
                </button>
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() =>
                    void runChannelAction('create_experiment', {
                      title: 'vidIQ Packaging & CTR Booster Test',
                      videoType: 'all',
                      targetDelta: 1.5,
                    })
                  }
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  + Als A/B-Experiment tracken
                </button>
              </div>
            </div>
            <div className="space-y-3 p-4 text-xs sm:p-5">
              {channelData?.warnings?.length ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
                  {channelData.warnings.join(' · ')}
                </div>
              ) : null}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                  <p className="mb-1.5 font-semibold text-[var(--app-text)]">Packaging-Runs ({channelData?.packagingRuns?.length ?? 0})</p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {(channelData?.packagingRuns ?? []).map((r, i) => (
                      <div key={String(r.id ?? i)} className="rounded border border-[var(--app-border)] p-2">
                        <span className="font-mono font-bold text-indigo-300">{String(r.ticker ?? '')}</span>{' '}
                        <span className="text-[var(--app-text)]">{String(r.selected_title ?? '')}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                  <p className="mb-1.5 font-semibold text-[var(--app-text)]">Verknüpfte Experimente ({channelData?.experiments?.length ?? 0})</p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {(channelData?.experiments ?? []).map((e) => (
                      <div key={e.id} className="rounded border border-[var(--app-border)] p-2">
                        <span className="font-semibold text-[var(--app-text)]">{e.title}</span>
                        <span className="ml-2 text-[10px] text-emerald-300">{e.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {channelData?.channelAudit ? (
                <pre className="max-h-64 overflow-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-[11px] text-[var(--app-text-muted)]">
                  {JSON.stringify(channelData.channelAudit, null, 2)}
                </pre>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--app-border)] pt-3">
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('ab_tests')}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  YouTube A/B-Tests laden
                </button>
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('ab_test_insights')}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  A/B-Test KI-Insights
                </button>
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('extended_ctr')}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  Extended Thumbnail CTR
                </button>
                <input
                  value={suggestQuery}
                  onChange={(e) => setSuggestQuery(e.target.value)}
                  placeholder="Autocomplete Query"
                  className="w-40 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runChannelAction('search_suggestions', { query: suggestQuery })}
                  className="rounded-lg border border-[var(--app-border)] px-3 py-1 text-xs hover:bg-[var(--app-surface-muted)]"
                >
                  YouTube Autocomplete
                </button>
              </div>

              {bestTimes ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <p className="mb-1.5 font-semibold text-emerald-200">Beste Upload-Zeiten (pro Wochentag)</p>
                  <div className="flex flex-wrap gap-2">
                    {WOCHENTAGE.map((d) => (
                      <span key={d} className="rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-0.5 text-[11px]">
                        {d}: <strong className="text-emerald-300">{bestTimes.recommendedByDay[d] ?? '18:00'}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {abTestsData ? (
                <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-[11px] text-[var(--app-text-muted)]">
                  {JSON.stringify(abTestsData, null, 2)}
                </pre>
              ) : null}

              {extendedData ? (
                <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-[11px] text-[var(--app-text-muted)]">
                  {JSON.stringify(extendedData, null, 2)}
                </pre>
              ) : null}
            </div>
          </section>

          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h3 className="text-sm font-semibold text-[var(--app-text)]">Entdeckte MCP-Tools ({status?.toolCount ?? 0}) & Credit-Log</h3>
            </div>
            <div className="grid gap-4 p-4 text-xs sm:p-5 lg:grid-cols-2">
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                {(status?.tools ?? []).length === 0 ? (
                  <p className="text-[var(--app-text-muted)]">Noch keine Tools geladen.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {(status?.tools ?? []).map((t) => (
                      <span
                        key={t.name}
                        title={t.description}
                        className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--app-text)]"
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                {(status?.recentLogs ?? []).length === 0 ? (
                  <p className="text-[var(--app-text-muted)]">Noch keine Aufrufe protokolliert.</p>
                ) : (
                  <div className="space-y-1">
                    {(status?.recentLogs ?? []).map((l) => (
                      <div key={l.id} className="flex items-center justify-between gap-2 border-b border-[var(--app-border)] pb-1">
                        <span className="truncate font-mono text-[10px] text-[var(--app-text)]">{l.toolName}</span>
                        <span className={`shrink-0 text-[10px] ${l.cacheHit ? 'text-emerald-300' : l.ok ? 'text-amber-200' : 'text-red-300'}`}>
                          {l.cacheHit ? 'CACHE' : l.ok ? `~${l.estimatedCredits} cr` : 'ERR'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
