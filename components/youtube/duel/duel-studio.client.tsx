'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import { resolveDuelBrandColors } from '@/lib/youtube/duel/duel-colors'
import {
  aktualisiereDuelBeschreibung,
  baueLeerenDuelPlan,
  detectExcludeGrossMarginFromNotes,
  normalizeDuelDirectives,
  recalculateAndGroundDuel,
} from '@/lib/youtube/duel/duel-math'
import {
  buildDuelPinnedComment,
  buildDuelTitleOptions,
  computeDuelRemotionYoutubeChapters,
  formatDuelYoutubeMetaTxt,
} from '@/lib/youtube/duel/duel-packaging'
import {
  rendereDuelEinzelKapitelImBrowser,
  rendereStockDuelImBrowser,
} from '@/lib/youtube/duel/duel-render-web'
import { formatiereDuelFuerElevenLabs, pruefeDuelTtsSanity } from '@/lib/youtube/duel/duel-tts'
import {
  DUEL_KAPITEL_IDS,
  DUEL_STANDARD_TEMPO,
  DUEL_WORT_BUDGET,
  resolveDuelTempo,
  type DuelChapterPlan,
  type DuelComparisonData,
  type DuelFact,
  type DuelGroundingStatus,
  type DuelKapitelId,
  type DuelMusicTrackEntry,
  type DuelVideoPlan,
} from '@/lib/youtube/duel/duel-types'
import {
  pruefeDuelKapitel,
  pruefeDuelVideoPlan,
  zaehleDuelWoerter,
} from '@/lib/youtube/duel/duel-validator'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { DEFAULT_DUEL_PLAN } from '@/remotion/duel/demo-duel-plan'

const DuelPreview = dynamic(() => import('./duel-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full animate-pulse rounded-[14px] bg-[var(--app-surface-muted)]" />,
})

type Schritt = 'export' | 'fakten' | 'skript' | 'stimme' | 'video'

const SCHRITTE: { id: Schritt; label: string }[] = [
  { id: 'export', label: '1 · Export' },
  { id: 'fakten', label: '2 · Fakten' },
  { id: 'skript', label: '3 · Skript' },
  { id: 'stimme', label: '4 · Stimme' },
  { id: 'video', label: '5 · Video' },
]

const STORAGE_KEY = 'duel_studio_projekte_v1'

type SavedDuelSummary = {
  projectId: string
  tickerA: string
  tickerB: string
  companyAName: string
  companyBName: string
  updatedAt: string
  plan: DuelVideoPlan
}

function loadSavedProjects(): SavedDuelSummary[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SavedDuelSummary[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveProjectsToStorage(list: SavedDuelSummary[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 12)))
  } catch {
    /* Quota-Fehler still ignorieren */
  }
}

function base64ZuMp3Url(b64: string): string {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return URL.createObjectURL(new Blob([arr], { type: 'audio/mpeg' }))
}

function formatDauerMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—'
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function GroundingBadge({ status }: { status: DuelGroundingStatus }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        ✓ Verifiziert
      </span>
    )
  }
  if (status === 'deterministic_kpi') {
    return (
      <span className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
        KPI-geerdet
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
      Bitte prüfen
    </span>
  )
}

function computeDuelQualityGate(cmp: DuelComparisonData) {
  const a = cmp.companyA
  const b = cmp.companyB
  const checks = [
    {
      id: 'backtest',
      label: '10Y Backtest',
      ok: cmp.backtestPoints.length >= 20,
      severity: cmp.backtestPoints.length >= 20 ? ('ok' as const) : ('error' as const),
      detail: `${cmp.years.toFixed(1)} Jahre · ${a.ticker} $${Math.round(a.backtest.endUsd).toLocaleString('en-US')} vs ${b.ticker} $${Math.round(b.backtest.endUsd).toLocaleString('en-US')}`,
    },
    {
      id: 'segments',
      label: 'Segmente',
      ok: a.businessModel.segments.length >= 2 && b.businessModel.segments.length >= 2,
      severity: a.businessModel.segments.length >= 2 && b.businessModel.segments.length >= 2 ? ('ok' as const) : ('warn' as const),
      detail: `${a.ticker}: ${a.businessModel.segments.length} Seg. · ${b.ticker}: ${b.businessModel.segments.length} Seg.`,
    },
    {
      id: 'moat',
      label: 'Moat-Säulen',
      ok: a.moat.pillars.length === 4 && b.moat.pillars.length === 4,
      severity: 'ok' as const,
      detail: `${a.ticker} ${a.moat.averageScore}/10 · ${b.ticker} ${b.moat.averageScore}/10`,
    },
    {
      id: 'roic',
      label: 'ROIC vs. WACC',
      ok: a.capitalBalance.roicPct != null && b.capitalBalance.roicPct != null,
      severity: a.capitalBalance.roicPct != null && b.capitalBalance.roicPct != null ? ('ok' as const) : ('warn' as const),
      detail: `${a.ticker} ${a.capitalBalance.roicPct ?? '—'}% vs ${b.ticker} ${b.capitalBalance.roicPct ?? '—'}%`,
    },
    {
      id: 'valuation',
      label: '10Y Median & 5Y CAGR',
      ok: Boolean(a.valuation.implied5y && b.valuation.implied5y),
      severity: a.valuation.implied5y && b.valuation.implied5y ? ('ok' as const) : ('warn' as const),
      detail: `${a.ticker} ${a.valuation.implied5y ? `${a.valuation.implied5y.baseCagrPct}–${a.valuation.implied5y.bullCagrPct}%` : '—'} · ${b.ticker} ${b.valuation.implied5y ? `${b.valuation.implied5y.baseCagrPct}–${b.valuation.implied5y.bullCagrPct}%` : '—'}`,
    },
    {
      id: 'grounding',
      label: 'Strict Grounding',
      ok:
        a.businessModel.filingInsight.groundingStatus !== 'unverified' &&
        b.businessModel.filingInsight.groundingStatus !== 'unverified' &&
        a.moat.groundingStatus !== 'unverified' &&
        b.moat.groundingStatus !== 'unverified',
      severity:
        a.businessModel.filingInsight.groundingStatus === 'unverified' ||
        b.businessModel.filingInsight.groundingStatus === 'unverified'
          ? ('warn' as const)
          : ('ok' as const),
      detail:
        a.businessModel.filingInsight.groundingStatus === 'verified' && b.businessModel.filingInsight.groundingStatus === 'verified'
          ? 'Filing-Zitate wörtlich belegt'
          : 'Mindestens ein Zitat prüfen',
    },
  ]
  const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100)
  const hasErr = checks.some((c) => c.severity === 'error')
  const hasWarn = checks.some((c) => c.severity === 'warn')
  return {
    status: hasErr ? ('block' as const) : hasWarn ? ('warn' as const) : ('pass' as const),
    score,
    checks,
  }
}

function groupFacts(facts: Record<string, DuelFact>): { titel: string; items: DuelFact[] }[] {
  const all = Object.values(facts)
  const defs: { titel: string; match: (id: string) => boolean }[] = [
    { titel: '10Y Backtest & Attribution', match: (id) => id.includes('end_usd') || id.includes('total_return') || id.includes('cagr_10y') || id.includes('attr_') || id.includes('max_dd') || id.startsWith('cmp.spy') || id.startsWith('cmp.backtest') || id.startsWith('cmp.initial') || id.endsWith('.years') },
    { titel: 'Segmente', match: (id) => id.includes('.seg.') },
    { titel: 'Economic Moat', match: (id) => id.includes('.moat.') },
    { titel: 'Growth & Margins', match: (id) => id.includes('rev_cagr') || id.includes('eps_cagr') || id.includes('consensus_growth') || id.includes('_margin') || id.includes('fcf_') || id.includes('capex_') || id.includes('sbc_') || id.includes('share_cagr') },
    { titel: 'ROIC, Balance Sheet & Kapitalallokation', match: (id) => id.includes('roic') || id.includes('wacc') || id.includes('value_spread') || id.includes('debt') || id.includes('cash') || id.includes('interest') || id.includes('buybacks') || id.includes('dividends') || id.includes('div_yield') || id.includes('capex_ttm') },
    { titel: 'Valuation & Implied 5Y CAGR', match: (id) => id.includes('fwd_pe') || id.includes('ev_ebitda') || id.includes('implied_') },
    { titel: '100-Punkte-Scorecard', match: (id) => id.includes('scorecard') },
  ]
  return defs
    .map((d) => ({ titel: d.titel, items: all.filter((f) => d.match(f.id)) }))
    .filter((g) => g.items.length > 0)
}

export function DuelStudio() {
  const [schritt, setSchritt] = useState<Schritt>('export')
  const [savedProjects, setSavedProjects] = useState<SavedDuelSummary[]>([])

  // Schritt 1: Setup Ticker A & Ticker B
  const [tickerA, setTickerA] = useState('')
  const [tickerB, setTickerB] = useState('')
  const [rawTextA, setRawTextA] = useState('')
  const [rawTextB, setRawTextB] = useState('')
  const [exportNameA, setExportNameA] = useState<string | null>(null)
  const [exportNameB, setExportNameB] = useState<string | null>(null)
  const [ownedA, setOwnedA] = useState<'auto' | 'yes' | 'no'>('auto')
  const [ownedB, setOwnedB] = useState<'auto' | 'yes' | 'no'>('auto')
  const [userNotes, setUserNotes] = useState('')
  const [excludeGrossMarginOverride, setExcludeGrossMarginOverride] = useState<boolean | null>(null)

  const autoDetectedNoGm = useMemo(() => detectExcludeGrossMarginFromNotes(userNotes), [userNotes])
  const effectiveExcludeGm = excludeGrossMarginOverride ?? autoDetectedNoGm
  const previewBrandColors = useMemo(
    () =>
      resolveDuelBrandColors({
        tickerA: tickerA.trim() || 'MSFT',
        tickerB: tickerB.trim() || 'GOOGL',
      }),
    [tickerA, tickerB],
  )

  // Zentraler Projektzustand
  const [plan, setPlan] = useState<DuelVideoPlan | null>(null)
  const [dirty, setDirty] = useState(false)
  const [chapterBlobUrls, setChapterBlobUrls] = useState<Record<string, string>>({})
  const [voiceCacheFlags, setVoiceCacheFlags] = useState<Record<string, boolean>>({})
  const [stimmeKonfiguriert, setStimmeKonfiguriert] = useState(true)

  // Stimm-Parameter (ElevenLabs eleven_v4: Stability + Similarity)
  const [stability, setStability] = useState(0.44)
  const [similarity, setSimilarity] = useState(0.8)

  // Skript-Werkstatt States
  const [chatInput, setChatInput] = useState<Record<string, string>>({})
  const [showTtsPreview, setShowTtsPreview] = useState(false)

  // Musik-Status (geteilte ElevenLabs-Bibliothek)
  const [musikLaeuft, setMusikLaeuft] = useState(false)
  const [musikFehler, setMusikFehler] = useState<string | null>(null)
  const autoMusicLoadedRef = useRef<string | null>(null)

  // Cloud-Stimmen-Wiederherstellung nach Reload / Redeploy
  const [voiceRestoreRunning, setVoiceRestoreRunning] = useState(false)
  const autoVoiceRestoredRef = useRef<string | null>(null)

  // Vorschau & Render States
  const [previewMode, setPreviewMode] = useState<'chapter' | 'full'>('chapter')
  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [renderStatus, setRenderStatus] = useState<{
    running: boolean
    prozent: number
    phase?: string
    dateiname?: string
    blob?: Blob
  }>({ running: false, prozent: 0 })

  // YouTube Upload
  const [ytConnected, setYtConnected] = useState(false)
  const [ytPrivacy, setYtPrivacy] = useState<YoutubePrivacy>('private')
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDesc, setUploadDesc] = useState('')
  const [pinnedComment, setPinnedComment] = useState('')
  const [uploadPct, setUploadPct] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [videoId, setVideoId] = useState<string | null>(null)

  const blobUrlsRef = useRef<Record<string, string>>({})
  blobUrlsRef.current = chapterBlobUrls

  useEffect(() => {
    setSavedProjects(loadSavedProjects())

    void fetch('/api/youtube/duel/voice')
      .then((r) => r.json() as Promise<{ configured?: boolean }>)
      .then((j) => setStimmeKonfiguriert(Boolean(j.configured)))
      .catch(() => setStimmeKonfiguriert(false))

    void fetch('/api/youtube/auth/status', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ connected?: boolean }>)
      .then((j) => setYtConnected(Boolean(j.connected)))
      .catch(() => setYtConnected(false))

    return () => {
      for (const u of Object.values(blobUrlsRef.current)) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u)
      }
    }
  }, [])

  const activeChapterId: DuelKapitelId = useMemo(() => {
    if (!plan) return 'ch01_reality_check'
    if (plan.activeChapterId && (DUEL_KAPITEL_IDS as readonly string[]).includes(plan.activeChapterId)) {
      return plan.activeChapterId
    }
    const approved = new Set(plan.approvedChapters ?? [])
    return DUEL_KAPITEL_IDS.find((id) => !approved.has(id)) ?? 'ch01_reality_check'
  }, [plan])

  const activeChapter = useMemo(
    () => plan?.chapters.find((c) => c.id === activeChapterId) ?? plan?.chapters[0] ?? null,
    [plan, activeChapterId],
  )

  const activeChapterCheck = useMemo(() => {
    if (!plan || !activeChapter || !activeChapter.scriptText.trim()) return null
    return pruefeDuelKapitel(activeChapter, plan.comparison.facts, plan.comparison.directives)
  }, [plan, activeChapter])

  const planValidation = useMemo(() => (plan ? pruefeDuelVideoPlan(plan) : null), [plan])

  const qualityGate = useMemo(
    () => (plan ? computeDuelQualityGate(plan.comparison) : null),
    [plan],
  )

  const totalWords = useMemo(
    () => (plan ? plan.chapters.reduce((s, c) => s + zaehleDuelWoerter(c.scriptText), 0) : 0),
    [plan],
  )

  const allScriptsPresent = useMemo(
    () => Boolean(plan && plan.chapters.every((c) => c.scriptText.trim().length > 20)),
    [plan],
  )

  const allVoicesPresent = useMemo(
    () => Boolean(plan && plan.chapters.every((c) => Boolean(chapterBlobUrls[c.id]))),
    [plan, chapterBlobUrls],
  )

  const persistPlan = useCallback((target: DuelVideoPlan) => {
    const strippedMusicTracks = target.musicTracks
      ? (Object.fromEntries(
          Object.entries(target.musicTracks).flatMap(([k, v]) =>
            v ? [[k, { trackId: v.trackId, stimmung: v.stimmung, pfad: v.pfad }]] : [],
          ),
        ) as Partial<Record<DuelKapitelId, DuelMusicTrackEntry>>)
      : undefined

    const cleanTarget: DuelVideoPlan = {
      ...target,
      updatedAt: new Date().toISOString(),
      musicTracks: strippedMusicTracks,
      chapters: target.chapters.map((ch) => ({
        ...ch,
        audioPath: ch.audioPath?.startsWith('blob:') ? null : ch.audioPath,
      })),
    }
    const existing = loadSavedProjects().filter((p) => p.projectId !== cleanTarget.projectId)
    const next: SavedDuelSummary[] = [
      {
        projectId: cleanTarget.projectId,
        tickerA: cleanTarget.tickerA,
        tickerB: cleanTarget.tickerB,
        companyAName: cleanTarget.companyAName,
        companyBName: cleanTarget.companyBName,
        updatedAt: cleanTarget.updatedAt,
        plan: cleanTarget,
      },
      ...existing,
    ]
    saveProjectsToStorage(next)
    setSavedProjects(next)
    setDirty(false)
  }, [])

  const sichereDuelMusik = useCallback(
    async (targetPlan: DuelVideoPlan, generateMissing: boolean): Promise<DuelVideoPlan | null> => {
      setMusikLaeuft(true)
      setMusikFehler(null)
      let working: DuelVideoPlan = targetPlan
      try {
        const schrittLimit = generateMissing ? 8 : 1
        for (let runde = 0; runde < schrittLimit; runde++) {
          const res = await fetch('/api/youtube/duel/musik', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tickerA: working.tickerA,
              tickerB: working.tickerB,
              existing: working.musicTracks,
              generateMissing,
            }),
          })
          const j = (await res.json()) as {
            ok?: boolean
            fehler?: string
            musicTracks?: Partial<Record<DuelKapitelId, DuelMusicTrackEntry>>
            missingCount?: number
            generatedTrackId?: string | null
          }
          if (!res.ok || !j.ok || !j.musicTracks) {
            throw new Error(j.fehler || 'Musik-Bibliothek konnte nicht geladen werden.')
          }
          working = { ...working, musicTracks: j.musicTracks }
          setPlan((prev) =>
            prev && prev.projectId === working.projectId
              ? { ...prev, musicTracks: j.musicTracks }
              : prev,
          )
          persistPlan(working)
          if (!generateMissing || !j.missingCount || !j.generatedTrackId) {
            break
          }
        }
        return working
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Musik fehlgeschlagen.'
        setMusikFehler(msg)
        throw e
      } finally {
        setMusikLaeuft(false)
      }
    },
    [persistPlan],
  )

  useEffect(() => {
    if (!plan || plan.musicEnabled === false) return
    if (autoMusicLoadedRef.current === plan.projectId) return
    autoMusicLoadedRef.current = plan.projectId
    void sichereDuelMusik(plan, false).catch(() => undefined)
  }, [plan, sichereDuelMusik])

  const stelleGecachteStimmenWiederHer = useCallback(
    async (targetPlan: DuelVideoPlan): Promise<Record<string, string>> => {
      const brauchtCheck = targetPlan.chapters.some(
        (c) => Boolean(c.audioStoragePath || c.audioPath || c.textHash),
      )
      if (!brauchtCheck) return {}
      setVoiceRestoreRunning(true)
      try {
        const res = await fetch('/api/youtube/duel/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            aktion: 'restore',
            projectId: targetPlan.projectId,
            chapters: targetPlan.chapters,
          }),
        })
        const j = (await res.json()) as {
          ok?: boolean
          restored?: Record<
            string,
            { available: boolean; url?: string; audioBase64?: string; audioStoragePath?: string }
          >
        }
        if (!res.ok || !j.ok || !j.restored) return {}

        const newUrls: Record<string, string> = {}
        const updatedPaths: Partial<Record<DuelKapitelId, string>> = {}
        for (const ch of targetPlan.chapters) {
          const hit = j.restored[ch.id]
          if (!hit?.available) continue
          if (hit.url) {
            newUrls[ch.id] = hit.url
          } else if (hit.audioBase64) {
            newUrls[ch.id] = base64ZuMp3Url(hit.audioBase64)
          }
          if (hit.audioStoragePath && hit.audioStoragePath !== ch.audioStoragePath) {
            updatedPaths[ch.id] = hit.audioStoragePath
          }
        }

        if (Object.keys(newUrls).length > 0) {
          setChapterBlobUrls((prev) => ({ ...prev, ...newUrls }))
        }
        if (Object.keys(updatedPaths).length > 0) {
          const synced: DuelVideoPlan = {
            ...targetPlan,
            chapters: targetPlan.chapters.map((ch) =>
              updatedPaths[ch.id] ? { ...ch, audioStoragePath: updatedPaths[ch.id] } : ch,
            ),
          }
          setPlan((prev) => (prev && prev.projectId === synced.projectId ? synced : prev))
          persistPlan(synced)
        }
        return newUrls
      } catch {
        return {}
      } finally {
        setVoiceRestoreRunning(false)
      }
    },
    [persistPlan],
  )

  useEffect(() => {
    if (!plan) return
    if (autoVoiceRestoredRef.current === plan.projectId) return
    autoVoiceRestoredRef.current = plan.projectId
    void stelleGecachteStimmenWiederHer(plan)
  }, [plan, stelleGecachteStimmenWiederHer])

  function updatePlanState(updater: (prev: DuelVideoPlan) => DuelVideoPlan, markDirty = true) {
    setPlan((prev) => {
      if (!prev) return prev
      const next = updater(prev)
      if (markDirty) setDirty(true)
      return next
    })
  }

  function ownedParam(v: 'auto' | 'yes' | 'no'): boolean | null | undefined {
    return v === 'yes' ? true : v === 'no' ? false : undefined
  }

  async function leseExportDatei(file: File, side: 'A' | 'B') {
    const txt = await file.text()
    try {
      JSON.parse(txt)
    } catch {
      toast.error(`Ungültiges JSON in ${file.name}.`)
      return
    }
    if (side === 'A') {
      setRawTextA(txt)
      setExportNameA(file.name)
    } else {
      setRawTextB(txt)
      setExportNameB(file.name)
    }
    toast.success(`Export für Ticker ${side} geladen (${file.name}).`)
  }

  async function projektAnlegen() {
    const a = tickerA.trim().toUpperCase()
    const b = tickerB.trim().toUpperCase()
    if (!a || !b) {
      toast.error('Bitte Ticker A und Ticker B angeben.')
      return
    }
    let exportJsonA: unknown
    let exportJsonB: unknown
    if (rawTextA.trim()) {
      try {
        exportJsonA = JSON.parse(rawTextA)
      } catch {
        toast.error('JSON für Ticker A ist ungültig.')
        return
      }
    }
    if (rawTextB.trim()) {
      try {
        exportJsonB = JSON.parse(rawTextB)
      } catch {
        toast.error('JSON für Ticker B ist ungültig.')
        return
      }
    }

    setBusyLabel(`Lade Fundamentaldaten, 10Y-Kurse, Filings & frischen Moat-Score für ${a} vs. ${b}…`)
    try {
      const directives = normalizeDuelDirectives({
        userNotes,
        excludeGrossMargin: effectiveExcludeGm,
      })
      const res = await fetch('/api/youtube/duel/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tickerA: a,
          tickerB: b,
          exportJsonA,
          exportJsonB,
          ownedA: ownedParam(ownedA),
          ownedB: ownedParam(ownedB),
          directives,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        projectId?: string
        comparison?: DuelComparisonData
      }
      if (!res.ok || !j.ok || !j.comparison) {
        throw new Error(j.fehler || 'Datenabruf fehlgeschlagen.')
      }

      const emptyPlan = baueLeerenDuelPlan({
        projectId: j.projectId || `${j.comparison.companyA.ticker}-VS-${j.comparison.companyB.ticker}`,
        comparison: j.comparison,
        customAngle: directives.userNotes,
      })
      autoMusicLoadedRef.current = null
      autoVoiceRestoredRef.current = null
      setPlan(emptyPlan)
      setChapterBlobUrls({})
      setUploadTitle(emptyPlan.youtubeMeta.title)
      setUploadDesc(emptyPlan.youtubeMeta.description)
      setPinnedComment(emptyPlan.youtubeMeta.pinnedComment ?? '')
      persistPlan(emptyPlan)
      setSchritt('fakten')
      toast.success(`${j.comparison.companyA.ticker} vs. ${j.comparison.companyB.ticker} geladen — prüfe jetzt Schritt 2 (Fakten).`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Projektanlage fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  function ladeDemoDuell() {
    const demo = structuredClone(DEFAULT_DUEL_PLAN)
    demo.activeChapterId = 'ch01_reality_check'
    demo.approvedChapters = []
    demo.musicEnabled = true
    demo.musicVolume = 50
    demo.wiedergabeTempo = resolveDuelTempo(demo.wiedergabeTempo)
    setTickerA(demo.tickerA)
    setTickerB(demo.tickerB)
    autoMusicLoadedRef.current = null
    autoVoiceRestoredRef.current = null
    setPlan(demo)
    setChapterBlobUrls({})
    setUploadTitle(demo.youtubeMeta.title)
    setUploadDesc(demo.youtubeMeta.description)
    setPinnedComment(demo.youtubeMeta.pinnedComment ?? '')
    persistPlan(demo)
    setSchritt('fakten')
    toast.success('Demo-Duell MSFT vs. GOOGL geladen.')
  }

  function oeffneGespeichertes(item: SavedDuelSummary) {
    const loaded = structuredClone(item.plan)
    const fallbackColors = resolveDuelBrandColors({
      tickerA: loaded.tickerA,
      tickerB: loaded.tickerB,
      companyNameA: loaded.companyAName,
      companyNameB: loaded.companyBName,
      sectorA: loaded.comparison.companyA.sector,
      sectorB: loaded.comparison.companyB.sector,
      suggestedA: loaded.comparison.companyA.brandColor ?? loaded.colorA,
      suggestedB: loaded.comparison.companyB.brandColor ?? loaded.colorB,
    })
    if (!loaded.colorA) loaded.colorA = fallbackColors.colorA
    if (!loaded.colorB) loaded.colorB = fallbackColors.colorB
    loaded.wiedergabeTempo = resolveDuelTempo(loaded.wiedergabeTempo)
    loaded.youtubeChapters = computeDuelRemotionYoutubeChapters(loaded)
    loaded.youtubeMeta.description = aktualisiereDuelBeschreibung(loaded)
    setTickerA(loaded.tickerA)
    setTickerB(loaded.tickerB)
    setUserNotes(loaded.comparison.directives?.userNotes ?? loaded.customAngle ?? '')
    setExcludeGrossMarginOverride(loaded.comparison.directives?.excludeGrossMargin ?? null)
    autoMusicLoadedRef.current = null
    autoVoiceRestoredRef.current = null
    setPlan(loaded)
    setChapterBlobUrls({})
    setUploadTitle(loaded.youtubeMeta.title)
    setUploadDesc(loaded.youtubeMeta.description)
    setPinnedComment(loaded.youtubeMeta.pinnedComment ?? '')
    setDirty(false)
    const hasAnyScript = loaded.chapters.some((c) => c.scriptText.trim().length > 0)
    setSchritt(hasAnyScript ? 'skript' : 'fakten')
    toast.success(`${loaded.tickerA} vs. ${loaded.tickerB} geöffnet.`)
  }

  function loescheGespeichertes(id: string) {
    const next = savedProjects.filter((p) => p.projectId !== id)
    saveProjectsToStorage(next)
    setSavedProjects(next)
    if (plan?.projectId === id) {
      setPlan(null)
      setSchritt('export')
    }
  }

  function faktenNeuBerechnen() {
    if (!plan) return
    const nextCmp = recalculateAndGroundDuel(plan.comparison)
    const nextPlan: DuelVideoPlan = {
      ...plan,
      comparison: nextCmp,
    }
    nextPlan.youtubeMeta.description = aktualisiereDuelBeschreibung(nextPlan)
    setPlan(nextPlan)
    setUploadDesc(nextPlan.youtubeMeta.description)
    persistPlan(nextPlan)
    toast.success('Kennzahlen, 100-Punkte-Scorecard & Faktenblatt neu berechnet.')
  }

  async function moatNeuKalibrieren() {
    if (!plan) return
    setBusyLabel(`Kalibriere Moat-Säulen Head-to-Head für ${plan.tickerA} vs. ${plan.tickerB}…`)
    try {
      const res = await fetch('/api/youtube/duel/moat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comparison: plan.comparison }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        comparison?: DuelComparisonData
      }
      if (!res.ok || !j.ok || !j.comparison) {
        throw new Error(j.fehler || 'Moat-Kalibrierung fehlgeschlagen.')
      }
      const nextPlan: DuelVideoPlan = {
        ...plan,
        comparison: j.comparison,
      }
      nextPlan.youtubeMeta.description = aktualisiereDuelBeschreibung(nextPlan)
      setPlan(nextPlan)
      setUploadDesc(nextPlan.youtubeMeta.description)
      persistPlan(nextPlan)
      toast.success(
        `Moat neu kalibriert: ${j.comparison.companyA.ticker} ${j.comparison.companyA.moat.averageScore.toFixed(1)}/10 vs. ${j.comparison.companyB.ticker} ${j.comparison.companyB.moat.averageScore.toFixed(1)}/10`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Moat-Kalibrierung fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function schreibeKapitel(chapterId: DuelKapitelId) {
    if (!plan) return
    const idx = plan.chapters.findIndex((c) => c.id === chapterId)
    if (idx < 0) return
    const prevText = idx > 0 ? plan.chapters[idx - 1]?.scriptText : ''
    const prevEnding = prevText ? prevText.split(/(?<=[.!?])\s+/).slice(-1)[0] : undefined

    setBusyLabel(`Schreibe Kapitel ${idx + 1}/7 (${plan.chapters[idx]!.titel})…`)
    try {
      const res = await fetch('/api/youtube/duel/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aktion: 'kapitel',
          comparison: plan.comparison,
          chapterId,
          openLoopQuestion: plan.openLoopQuestion,
          customAngle: plan.comparison.directives?.userNotes || plan.customAngle,
          previousChapterEnding: prevEnding,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        chapter?: DuelChapterPlan
        openLoopQuestion?: string
      }
      if (!res.ok || !j.ok || !j.chapter) {
        throw new Error(j.fehler || 'Kapitel konnte nicht geschrieben werden.')
      }
      const nextPlan = structuredClone(plan)
      nextPlan.chapters[idx] = j.chapter
      nextPlan.activeChapterId = chapterId
      if (j.openLoopQuestion) nextPlan.openLoopQuestion = j.openLoopQuestion
      nextPlan.youtubeChapters = computeDuelRemotionYoutubeChapters(nextPlan)
      nextPlan.youtubeMeta.description = aktualisiereDuelBeschreibung(nextPlan)
      setPlan(nextPlan)
      setUploadDesc(nextPlan.youtubeMeta.description)
      persistPlan(nextPlan)
      toast.success(`Kapitel ${idx + 1} (${j.chapter.titel}) geschrieben (${j.chapter.wordCount} Wörter).`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Kapitel-Schreiben fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function schreibeAlleOffenenKapitel() {
    if (!plan) return
    let current = structuredClone(plan)
    for (let i = 0; i < current.chapters.length; i++) {
      const ch = current.chapters[i]!
      if (ch.scriptText.trim().length > 20) continue
      const prevText = i > 0 ? current.chapters[i - 1]?.scriptText : ''
      const prevEnding = prevText ? prevText.split(/(?<=[.!?])\s+/).slice(-1)[0] : undefined
      setBusyLabel(`Schreibe offenes Kapitel ${i + 1}/7 (${ch.titel})…`)
      try {
        const res = await fetch('/api/youtube/duel/script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            aktion: 'kapitel',
            comparison: current.comparison,
            chapterId: ch.id,
            openLoopQuestion: current.openLoopQuestion,
            customAngle: current.comparison.directives?.userNotes || current.customAngle,
            previousChapterEnding: prevEnding,
          }),
        })
        const j = (await res.json()) as {
          ok?: boolean
          fehler?: string
          chapter?: DuelChapterPlan
          openLoopQuestion?: string
        }
        if (!res.ok || !j.ok || !j.chapter) {
          throw new Error(j.fehler || `Kapitel ${i + 1} fehlgeschlagen.`)
        }
        current.chapters[i] = j.chapter
        if (j.openLoopQuestion) current.openLoopQuestion = j.openLoopQuestion
        setPlan(structuredClone(current))
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Kapitel ${i + 1} abgebrochen.`)
        setBusyLabel(null)
        return
      }
    }
    current.youtubeChapters = computeDuelRemotionYoutubeChapters(current)
    current.youtubeMeta.description = aktualisiereDuelBeschreibung(current)
    setPlan(current)
    setUploadDesc(current.youtubeMeta.description)
    persistPlan(current)
    setBusyLabel(null)
    toast.success('Alle offenen Kapitel geschrieben!')
  }

  async function kapitelPerChatUmschreiben(chapterId: DuelKapitelId) {
    if (!plan) return
    const instruction = (chatInput[chapterId] ?? '').trim()
    if (instruction.length < 3) {
      toast.error('Bitte eine konkrete Änderungsanweisung eingeben.')
      return
    }
    const idx = plan.chapters.findIndex((c) => c.id === chapterId)
    if (idx < 0) return

    setBusyLabel(`Schreibe Kapitel ${idx + 1} per Chat um…`)
    try {
      const res = await fetch('/api/youtube/duel/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aktion: 'chat',
          comparison: plan.comparison,
          chapter: plan.chapters[idx],
          instruction,
          openLoopQuestion: plan.openLoopQuestion,
        }),
      })
      const j = (await res.json()) as { ok?: boolean; fehler?: string; chapter?: DuelChapterPlan }
      if (!res.ok || !j.ok || !j.chapter) {
        throw new Error(j.fehler || 'Chat-Umschreiben fehlgeschlagen.')
      }
      const nextPlan = structuredClone(plan)
      nextPlan.chapters[idx] = j.chapter
      nextPlan.approvedChapters = (nextPlan.approvedChapters ?? []).filter((id) => id !== chapterId)
      setPlan(nextPlan)
      setChatInput((m) => ({ ...m, [chapterId]: '' }))
      persistPlan(nextPlan)
      toast.success(`Kapitel ${idx + 1} umgeschrieben (${j.chapter.wordCount} Wörter).`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Umschreiben fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  function skriptEntfernen(chapterId: DuelKapitelId) {
    if (!plan) return
    const ch = plan.chapters.find((c) => c.id === chapterId)
    if (!ch || !ch.scriptText.trim()) return
    if (!window.confirm(`Skript und Stimme von Kapitel ${ch.nummer} („${ch.titel}“) wirklich löschen? Die anderen Kapitel bleiben.`)) {
      return
    }
    const nextPlan = structuredClone(plan)
    const idx = nextPlan.chapters.findIndex((c) => c.id === chapterId)
    nextPlan.chapters[idx] = {
      ...ch,
      wordCount: 0,
      scriptText: '',
      ttsText: '',
      textHash: null,
      audioPath: null,
      durationMs: null,
      wordTimings: [],
      beats: [],
      faktIds: [],
      warnings: undefined,
    }
    nextPlan.approvedChapters = (nextPlan.approvedChapters ?? []).filter((id) => id !== chapterId)
    if (chapterBlobUrls[chapterId]) {
      URL.revokeObjectURL(chapterBlobUrls[chapterId]!)
      setChapterBlobUrls((prev) => {
        const copy = { ...prev }
        delete copy[chapterId]
        return copy
      })
    }
    setPlan(nextPlan)
    persistPlan(nextPlan)
    toast.success(`Kapitel ${ch.nummer} zurückgesetzt.`)
  }

  function toggleFreigabe(chapterId: DuelKapitelId) {
    if (!plan) return
    const cur = new Set(plan.approvedChapters ?? [])
    if (cur.has(chapterId)) cur.delete(chapterId)
    else cur.add(chapterId)
    const next = { ...plan, approvedChapters: [...cur] }
    setPlan(next)
    persistPlan(next)
  }

  async function kapitelVertonen(chapterIds: DuelKapitelId[], force = false) {
    if (!plan) return
    const nextPlan = structuredClone(plan)
    const nextUrls = { ...chapterBlobUrls }
    const nextFlags = { ...voiceCacheFlags }

    for (const id of chapterIds) {
      const i = nextPlan.chapters.findIndex((c) => c.id === id)
      if (i < 0) continue
      const ch = nextPlan.chapters[i]!
      if (!ch.scriptText.trim()) continue
      setBusyLabel(`Vertone Kapitel ${ch.nummer}/7 (${ch.titel}) via ElevenLabs…`)
      const res = await fetch('/api/youtube/duel/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: nextPlan.projectId,
          chapter: ch,
          prevTtsText: nextPlan.chapters[i - 1]?.ttsText,
          nextTtsText: nextPlan.chapters[i + 1]?.ttsText,
          stability,
          similarity,
          force,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        chapter?: DuelChapterPlan
        audioBase64?: string
        audioUrl?: string | null
        cacheHit?: boolean
      }
      if (!res.ok || !j.ok || !j.chapter || (!j.audioBase64 && !j.audioUrl)) {
        throw new Error(j.fehler || `Stimme für Kapitel ${ch.nummer} fehlgeschlagen.`)
      }
      nextPlan.chapters[i] = j.chapter
      if (nextUrls[id]?.startsWith('blob:')) URL.revokeObjectURL(nextUrls[id]!)
      nextUrls[id] = j.audioBase64 ? base64ZuMp3Url(j.audioBase64) : j.audioUrl!
      nextFlags[id] = Boolean(j.cacheHit)
    }

    nextPlan.youtubeChapters = computeDuelRemotionYoutubeChapters(nextPlan)
    nextPlan.youtubeMeta.description = aktualisiereDuelBeschreibung(nextPlan)
    if (!nextPlan.youtubeMeta.titleOptions?.length) {
      nextPlan.youtubeMeta.titleOptions = buildDuelTitleOptions(nextPlan)
    }
    if (!nextPlan.youtubeMeta.pinnedComment) {
      nextPlan.youtubeMeta.pinnedComment = buildDuelPinnedComment(nextPlan)
    }

    setChapterBlobUrls(nextUrls)
    setVoiceCacheFlags(nextFlags)
    setPlan(nextPlan)
    setUploadDesc(nextPlan.youtubeMeta.description)
    setPinnedComment(nextPlan.youtubeMeta.pinnedComment ?? '')
    persistPlan(nextPlan)
    return { updatedPlan: nextPlan, urls: nextUrls }
  }

  async function einzelKapitelMp4Laden(chapterId: DuelKapitelId) {
    if (!plan) return
    const ch = plan.chapters.find((c) => c.id === chapterId)
    if (!ch) return
    setRenderStatus({ running: true, prozent: 2, phase: `Rendere Kapitel ${ch.nummer} (${ch.titel})…` })
    try {
      let renderPlan = plan
      let activeUrls = chapterBlobUrls
      if (!activeUrls[chapterId]) {
        const restored = await stelleGecachteStimmenWiederHer(renderPlan)
        if (Object.keys(restored).length > 0) activeUrls = { ...activeUrls, ...restored }
      }
      if (renderPlan.musicEnabled !== false && !renderPlan.musicTracks?.[chapterId]?.url) {
        const refreshed = await sichereDuelMusik(renderPlan, false).catch(() => null)
        if (refreshed) renderPlan = refreshed
      }
      const blob = await rendereDuelEinzelKapitelImBrowser(
        renderPlan,
        chapterId,
        activeUrls[chapterId] ?? null,
        (p) => {
          setRenderStatus({
            running: true,
            prozent: Math.round(p * 100),
            phase: `Kapitel ${ch.nummer} Browser-MP4`,
          })
        },
      )
      const dateiname = `${plan.tickerA}VS${plan.tickerB}-ch0${ch.nummer}.mp4`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = dateiname
      a.click()
      URL.revokeObjectURL(url)
      setRenderStatus({ running: false, prozent: 100 })
      toast.success(`${dateiname} heruntergeladen!`)
    } catch (e) {
      setRenderStatus({ running: false, prozent: 0 })
      toast.error(e instanceof Error ? e.message : 'Kapitel-Render fehlgeschlagen.')
    }
  }

  async function ganzesVideoRendern() {
    if (!plan) return
    setRenderStatus({ running: true, prozent: 2, phase: 'Starte Gesamt-Render…' })
    try {
      let renderPlan = plan
      let activeUrls = chapterBlobUrls
      if (renderPlan.chapters.some((c) => !activeUrls[c.id])) {
        const restored = await stelleGecachteStimmenWiederHer(renderPlan)
        if (Object.keys(restored).length > 0) activeUrls = { ...activeUrls, ...restored }
      }
      const hatAlleUrls =
        renderPlan.musicEnabled === false ||
        DUEL_KAPITEL_IDS.every((id) => Boolean(renderPlan.musicTracks?.[id]?.url))
      if (!hatAlleUrls) {
        const refreshed = await sichereDuelMusik(renderPlan, false).catch(() => null)
        if (refreshed) renderPlan = refreshed
      }

      const res = await fetch('/api/youtube/duel/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: renderPlan.projectId, plan: renderPlan }),
      })

      if (res.status === 501) {
        toast('Kein lokaler CLI-Server — rendere Gesamt-MP4 im Browser…')
        const blob = await rendereStockDuelImBrowser(renderPlan, activeUrls, (p) => {
          setRenderStatus({
            running: true,
            prozent: Math.round(p * 100),
            phase: 'Browser-Export (Chrome/Edge)',
          })
        })
        const dateiname = `${plan.tickerA}VS${plan.tickerB}-DL.mp4`
        setRenderStatus({ running: false, prozent: 100, dateiname, blob })
        toast.success(`${dateiname} gerendert!`)
        return
      }

      const j = (await res.json()) as { ok?: boolean; fehler?: string; dateiname?: string }
      if (!res.ok || !j.ok || !j.dateiname) {
        throw new Error(j.fehler || 'Render konnte nicht gestartet werden.')
      }

      const dateiname = j.dateiname
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000))
        const stRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(dateiname)}`, { cache: 'no-store' })
        const st = (await stRes.json()) as {
          status?: 'laeuft' | 'fertig' | 'fehler'
          prozent?: number
          phase?: string
          fehler?: string
        }
        if (st.status === 'fehler') throw new Error(st.fehler || 'Remotion Render fehlgeschlagen.')
        if (st.status === 'fertig') {
          const dlRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(dateiname)}&download=1`)
          if (!dlRes.ok) throw new Error('Fertige MP4 konnte nicht geladen werden.')
          const blob = await dlRes.blob()
          setRenderStatus({ running: false, prozent: 100, dateiname, blob })
          toast.success(`${dateiname} fertig gerendert!`)
          return
        }
        setRenderStatus({
          running: true,
          prozent: st.prozent ?? 10,
          phase: st.phase || 'Rendering MP4…',
          dateiname,
        })
      }
    } catch (e) {
      setRenderStatus({ running: false, prozent: 0 })
      toast.error(e instanceof Error ? e.message : 'Gesamt-Render fehlgeschlagen.')
    }
  }

  async function nachYoutubeHochladen() {
    if (!renderStatus.blob) {
      toast.error('Bitte zuerst das ganze MP4 rendern.')
      return
    }
    if (!ytConnected) {
      toast.error('Bitte oben zuerst YouTube verbinden.')
      return
    }
    setUploading(true)
    setUploadPct(0)
    try {
      const res = await fetch('/api/youtube/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: uploadTitle.trim().slice(0, 100),
          description: uploadDesc,
          tags: plan?.youtubeMeta.tags ?? [],
          privacy: ytPrivacy,
          dateigroesse: renderStatus.blob.size,
        }),
      })
      const j = (await res.json()) as { uploadUrl?: string; error?: string }
      if (!res.ok || !j.uploadUrl) throw new Error(j.error || 'Upload-Init fehlgeschlagen.')
      const id = await ladeMp4ZuYoutube(j.uploadUrl, renderStatus.blob, setUploadPct)
      setVideoId(id)
      toast.success('Stock Duel Video auf YouTube hochgeladen!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload fehlgeschlagen.')
    } finally {
      setUploading(false)
    }
  }

  function downloadMp4() {
    if (!renderStatus.blob) return
    const url = URL.createObjectURL(renderStatus.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = renderStatus.dateiname || `${plan?.tickerA ?? 'A'}VS${plan?.tickerB ?? 'B'}-DL.mp4`
    a.click()
    URL.revokeObjectURL(url)
  }

  function downloadMetaTxt() {
    if (!plan) return
    const txt = formatDuelYoutubeMetaTxt(plan)
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${plan.tickerA}-vs-${plan.tickerB}.youtube_meta.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const approvedSet = new Set(plan?.approvedChapters ?? [])

  return (
    <div className="mt-4 space-y-4">
      {/* 5-Schritte-Leiste (exakt wie Aktienanalyse) */}
      <div className="flex flex-wrap items-center gap-2">
        {SCHRITTE.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={!plan && s.id !== 'export'}
            onClick={() => setSchritt(s.id)}
            className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${
              schritt === s.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)] disabled:opacity-40'
            }`}
          >
            {s.label}
          </button>
        ))}
        <button type="button" onClick={ladeDemoDuell} className={`${LF_KNOPF} ml-auto`}>
          Demo laden (MSFT vs. GOOGL)
        </button>
      </div>

      {busyLabel && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
          {busyLabel}
        </div>
      )}

      {/* Permanente Projekt- & Kapitel-Steuerleiste (ab Schritt 2) */}
      {plan && schritt !== 'export' && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2.5 text-sm">
          <span className="font-semibold text-[var(--app-text)]">
            <span style={{ color: plan.colorA }}>{plan.tickerA}</span> vs. <span style={{ color: plan.colorB }}>{plan.tickerB}</span>
            <span className="ml-2 font-mono text-xs text-[var(--app-text-muted)]">
              ({plan.comparison.companyA.scorecard100.total}/100 vs. {plan.comparison.companyB.scorecard100.total}/100)
            </span>
          </span>

          {/* 7 Kapitel-Pills */}
          <div className="flex flex-wrap gap-1.5">
            {plan.chapters.map((ch) => {
              const hat = ch.scriptText.trim().length > 20
              const frei = approvedSet.has(ch.id)
              const dran = ch.id === activeChapterId
              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={Boolean(busyLabel)}
                  onClick={() => updatePlanState((p) => ({ ...p, activeChapterId: ch.id }), false)}
                  title={frei ? 'freigegeben' : hat ? 'Skript da' : 'noch offen'}
                  className={`rounded-lg px-2.5 py-1 text-xs transition ${
                    dran
                      ? 'bg-red-600 text-white'
                      : frei
                        ? 'border border-emerald-600/50 bg-emerald-500/10 text-emerald-200'
                        : hat
                          ? 'border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text)]'
                          : 'border border-dashed border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
                >
                  {ch.nummer}. {ch.titel}
                </button>
              )
            })}
          </div>

          {/* Direkte Kapitel-Aktionen */}
          {activeChapter && !activeChapter.scriptText.trim() ? (
            <button
              type="button"
              className={LF_KNOPF_PRIMAER}
              disabled={Boolean(busyLabel)}
              onClick={() => {
                setSchritt('skript')
                void schreibeKapitel(activeChapter.id)
              }}
            >
              Kapitel {activeChapter.nummer} schreiben
            </button>
          ) : activeChapter ? (
            <>
              <button
                type="button"
                className={approvedSet.has(activeChapter.id) ? LF_KNOPF : LF_KNOPF_PRIMAER}
                disabled={Boolean(busyLabel)}
                onClick={() => toggleFreigabe(activeChapter.id)}
              >
                {approvedSet.has(activeChapter.id) ? 'Freigabe zurück' : 'Kapitel freigeben'}
              </button>
              <button
                type="button"
                className={LF_KNOPF}
                disabled={Boolean(busyLabel)}
                onClick={() => skriptEntfernen(activeChapter.id)}
              >
                Skript entfernen
              </button>
            </>
          ) : null}

          <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
            Export
            <select
              value={resolveDuelTempo(plan.wiedergabeTempo) === 1.1 ? '1.1' : '1'}
              onChange={(e) => {
                const wiedergabeTempo = e.target.value === '1.1' ? DUEL_STANDARD_TEMPO : (1 as const)
                const next = structuredClone(plan)
                next.wiedergabeTempo = wiedergabeTempo
                next.youtubeChapters = computeDuelRemotionYoutubeChapters(next)
                next.youtubeMeta.description = aktualisiereDuelBeschreibung(next)
                setPlan(next)
                setUploadDesc(next.youtubeMeta.description)
                setDirty(true)
              }}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
              title="Nur beim Rendern/Vorschau. ElevenLabs-Takes bleiben bei 1,0."
            >
              <option value="1">1,0×</option>
              <option value="1.1">1,1×</option>
            </select>
          </label>

          <button
            type="button"
            className={`${LF_KNOPF} ml-auto`}
            disabled={!dirty || Boolean(busyLabel)}
            onClick={() => persistPlan(plan)}
          >
            {dirty ? 'Speichern' : 'Gespeichert'}
          </button>
          <button
            type="button"
            className={LF_KNOPF}
            disabled={Boolean(busyLabel)}
            onClick={() => {
              if (window.confirm(`${plan.tickerA} vs. ${plan.tickerB} wirklich aus dem lokalen Speicher entfernen?`)) {
                loescheGespeichertes(plan.projectId)
              }
            }}
          >
            Löschen
          </button>
        </div>
      )}

      {/* SCHRITT 1 · EXPORT */}
      {schritt === 'export' && (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">1 · Export &amp; Ticker-Paar</h2>
          </div>
          <div className="space-y-4 p-5">
            <p className="text-sm text-[var(--app-text-muted)]">
              Wähle Ticker A und Ticker B. Die Video-Farben passen sich automatisch an die Markenfarben beider Unternehmen an, und der Moat-Score wird bei jedem Projektstart frisch neu errechnet (nie aus dem Cache). Optional kannst du vorab Hinweise &amp; Metrik-Ausschlüsse vorgeben oder ein Export-JSON laden.
            </p>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Ticker A */}
              <div
                className="space-y-3 rounded-xl border p-4"
                style={{
                  borderColor: `${previewBrandColors.colorA}66`,
                  backgroundColor: `${previewBrandColors.colorA}0D`,
                }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: previewBrandColors.colorA }}>
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: previewBrandColors.colorA }} />
                    Ticker A ({previewBrandColors.colorA})
                  </div>
                </div>
                <input
                  value={tickerA}
                  onChange={(e) => setTickerA(e.target.value.toUpperCase())}
                  placeholder="z. B. MSFT"
                  className={LF_FELD}
                />
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--app-text-muted)]">
                  <span>Im Depot:</span>
                  {(['auto', 'yes', 'no'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setOwnedA(opt)}
                      style={ownedA === opt ? { backgroundColor: previewBrandColors.colorA, color: '#0A0A0C' } : undefined}
                      className={`rounded-lg px-2.5 py-1 ${ownedA === opt ? 'font-semibold' : 'border border-[var(--app-border)]'}`}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Ja' : 'Nein'}
                    </button>
                  ))}
                </div>
                <textarea
                  value={rawTextA}
                  onChange={(e) => setRawTextA(e.target.value)}
                  placeholder="Optional: Export-JSON für Ticker A hier einfügen…"
                  rows={4}
                  spellCheck={false}
                  className={`${LF_FELD} font-mono text-xs`}
                />
                <label className={`${LF_KNOPF} inline-block cursor-pointer`}>
                  {exportNameA ? `JSON: ${exportNameA}` : 'JSON-Datei A wählen (optional)'}
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void leseExportDatei(f, 'A')
                    }}
                  />
                </label>
              </div>

              {/* Ticker B */}
              <div
                className="space-y-3 rounded-xl border p-4"
                style={{
                  borderColor: `${previewBrandColors.colorB}66`,
                  backgroundColor: `${previewBrandColors.colorB}0D`,
                }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: previewBrandColors.colorB }}>
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: previewBrandColors.colorB }} />
                    Ticker B ({previewBrandColors.colorB})
                  </div>
                </div>
                <input
                  value={tickerB}
                  onChange={(e) => setTickerB(e.target.value.toUpperCase())}
                  placeholder="z. B. GOOGL"
                  className={LF_FELD}
                />
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--app-text-muted)]">
                  <span>Im Depot:</span>
                  {(['auto', 'yes', 'no'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setOwnedB(opt)}
                      style={ownedB === opt ? { backgroundColor: previewBrandColors.colorB, color: '#0A0A0C' } : undefined}
                      className={`rounded-lg px-2.5 py-1 ${ownedB === opt ? 'font-semibold' : 'border border-[var(--app-border)]'}`}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Ja' : 'Nein'}
                    </button>
                  ))}
                </div>
                <textarea
                  value={rawTextB}
                  onChange={(e) => setRawTextB(e.target.value)}
                  placeholder="Optional: Export-JSON für Ticker B hier einfügen…"
                  rows={4}
                  spellCheck={false}
                  className={`${LF_FELD} font-mono text-xs`}
                />
                <label className={`${LF_KNOPF} inline-block cursor-pointer`}>
                  {exportNameB ? `JSON: ${exportNameB}` : 'JSON-Datei B wählen (optional)'}
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void leseExportDatei(f, 'B')
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Hinweise vor der Generierung */}
            <div className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/35 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--app-text)]">
                  Hinweise für Moat-Berechnung &amp; Video-Generierung (optional)
                </span>
                {autoDetectedNoGm && effectiveExcludeGm && (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
                    Auto-erkannt: Bruttomarge wird weggelassen
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                value={userNotes}
                onChange={(e) => setUserNotes(e.target.value.slice(0, 1500))}
                placeholder="z. B. Bei diesen beiden Unternehmen nicht auf die Bruttomarge achten und diese auch beim Moat-Score weglassen; Fokus auf Net Revenue Retention und Free Cashflow."
                className={LF_FELD}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={effectiveExcludeGm}
                    onChange={(e) => setExcludeGrossMarginOverride(e.target.checked)}
                  />
                  <span>Bruttomarge weglassen (Moat-Score, 100-Pkt.-Scorecard, Charts &amp; Skript)</span>
                </label>
                <span className="text-[var(--app-text-muted)]">
                  Moat-Score wird beim Laden immer frisch neu errechnet.
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(busyLabel) || !tickerA.trim() || !tickerB.trim()}
              onClick={() => void projektAnlegen()}
              className={LF_KNOPF_PRIMAER}
            >
              Duel-Projekt anlegen (Kurse &amp; Fakten laden)
            </button>

            {savedProjects.length > 0 && (
              <div className="border-t border-[var(--app-border)] pt-4">
                <h3 className="mb-2 text-sm font-medium text-[var(--app-text)]">Letzte Duel-Projekte</h3>
                <ul className="space-y-1.5">
                  {savedProjects.map((p) => (
                    <li
                      key={p.projectId}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-[var(--app-surface-muted)]/60"
                    >
                      <button
                        type="button"
                        className="text-left text-sm text-sky-400 hover:underline"
                        onClick={() => oeffneGespeichertes(p)}
                      >
                        {p.tickerA} vs. {p.tickerB} · {p.companyAName} / {p.companyBName}
                        <span className="ml-2 text-xs text-[var(--app-text-muted)]">
                          {new Date(p.updatedAt).toLocaleString('de-DE')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => loescheGespeichertes(p.projectId)}
                        className="shrink-0 rounded-md border border-[var(--app-border)] px-2 py-0.5 text-xs text-[var(--app-text-muted)] hover:border-red-500/60 hover:text-red-300"
                      >
                        Entfernen
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SCHRITT 2 · FAKTEN */}
      {plan && schritt === 'fakten' && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">2 · Faktenblatt &amp; Strict Grounding</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void moatNeuKalibrieren()}
                className={LF_KNOPF}
              >
                Moat neu kalibrieren
              </button>
              <button type="button" onClick={faktenNeuBerechnen} className={LF_KNOPF}>
                Neu berechnen
              </button>
              <button type="button" onClick={() => setSchritt('skript')} className={LF_KNOPF_PRIMAER}>
                Weiter zum Skript →
              </button>
            </div>
          </div>

          <div className="space-y-5 p-5">
            {/* Datenqualitäts-Gate */}
            {qualityGate && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  qualityGate.status === 'pass'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                    : qualityGate.status === 'block'
                      ? 'border-red-500/40 bg-red-500/10 text-red-100'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between font-semibold">
                  <span>
                    Datenqualitäts-Gate:{' '}
                    {qualityGate.status === 'pass' ? 'GEPRÜFT' : qualityGate.status === 'block' ? 'FEHLER' : 'HINWEISE'}
                  </span>
                  <span>{qualityGate.score}%</span>
                </div>
                <div className="grid gap-1 sm:grid-cols-2">
                  {qualityGate.checks.map((c) => (
                    <div key={c.id} className="flex items-center gap-1.5">
                      <span>{c.severity === 'error' ? '✕' : c.ok ? '✓' : '⚠'}</span>
                      <span className="font-medium">{c.label}:</span>
                      <span className="opacity-85">{c.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Video-Farben (Unternehmensfarben) */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/30 px-4 py-2.5 text-xs">
              <span className="font-semibold text-[var(--app-text)]">Video-Farben:</span>
              <label className="flex items-center gap-2">
                <input
                  type="color"
                  value={plan.colorA}
                  onChange={(e) => {
                    const hex = e.target.value.toUpperCase()
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      next.colorA = hex
                      next.comparison.companyA.brandColor = hex
                      return next
                    })
                  }}
                  className="h-6 w-8 cursor-pointer rounded border border-[var(--app-border)] bg-transparent"
                />
                <span className="font-mono font-semibold" style={{ color: plan.colorA }}>
                  {plan.tickerA} ({plan.colorA})
                </span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="color"
                  value={plan.colorB}
                  onChange={(e) => {
                    const hex = e.target.value.toUpperCase()
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      next.colorB = hex
                      next.comparison.companyB.brandColor = hex
                      return next
                    })
                  }}
                  className="h-6 w-8 cursor-pointer rounded border border-[var(--app-border)] bg-transparent"
                />
                <span className="font-mono font-semibold" style={{ color: plan.colorB }}>
                  {plan.tickerB} ({plan.colorB})
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const auto = resolveDuelBrandColors({
                    tickerA: plan.tickerA,
                    tickerB: plan.tickerB,
                    companyNameA: plan.companyAName,
                    companyNameB: plan.companyBName,
                    sectorA: plan.comparison.companyA.sector,
                    sectorB: plan.comparison.companyB.sector,
                  })
                  updatePlanState((p) => {
                    const next = structuredClone(p)
                    next.colorA = auto.colorA
                    next.colorB = auto.colorB
                    next.comparison.companyA.brandColor = auto.colorA
                    next.comparison.companyB.brandColor = auto.colorB
                    return next
                  })
                }}
                className={`${LF_KNOPF} ml-auto`}
              >
                Auto-Brand
              </button>
            </div>

            {/* Editierbare Grounding- & Guardrail-Karten */}
            {plan.comparison.moatCalibrationNote && (
              <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/30 px-4 py-2.5 text-xs text-[var(--app-text-muted)]">
                <span className="font-semibold text-[var(--app-text)]">Moat-Kalibrierung: </span>
                {plan.comparison.moatCalibrationNote}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ['companyA', plan.comparison.companyA, plan.colorA],
                  ['companyB', plan.comparison.companyB, plan.colorB],
                ] as const
              ).map(([sideKey, co, brandHex]) => (
                <div
                  key={co.ticker}
                  className="space-y-3 rounded-xl border bg-[var(--app-surface-muted)]/30 p-4 text-xs"
                  style={{ borderColor: `${brandHex}66` }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold" style={{ color: brandHex }}>{co.ticker} · {co.companyName}</span>
                    <span className="font-mono">
                      {co.scorecard100.total}/100 Pkt. · Moat {co.moat.averageScore.toFixed(1)}/10
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--app-border)] bg-black/20 p-2 text-[11px]">
                    {co.moat.pillars.map((pil, idx) => (
                      <div key={pil.id} className="flex items-center justify-between gap-2">
                        <span className="truncate text-[var(--app-text-muted)]">{pil.label}</span>
                        <select
                          aria-label={`${co.ticker} ${pil.label}`}
                          value={pil.score}
                          onChange={(e) => {
                            const nextScore = Number(e.target.value)
                            updatePlanState((p) => {
                              const next = structuredClone(p)
                              const targetPillar = next.comparison[sideKey].moat.pillars[idx]
                              if (targetPillar) targetPillar.score = nextScore
                              next.comparison = recalculateAndGroundDuel(next.comparison)
                              next.youtubeMeta.description = aktualisiereDuelBeschreibung(next)
                              return next
                            })
                          }}
                          style={{ color: brandHex }}
                          className="rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-0.5 font-mono font-bold"
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
                            <option key={val} value={val}>
                              {val}/10
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  {/* Segmente & editierbare YoY-Wachstumsraten für Kapitel 2 */}
                  {co.businessModel.segments.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-[var(--app-border)] bg-black/20 p-2.5 text-[11px]">
                      <div className="flex items-center justify-between font-semibold text-[var(--app-text)]">
                        <span>Kap. 2 Segmente &amp; YoY (%)</span>
                        <span className="font-mono text-[10px] text-[var(--app-text-muted)]">Anteil · YoY</span>
                      </div>
                      <div className="space-y-1">
                        {co.businessModel.segments.map((seg, idx) => (
                          <div key={seg.name} className="flex items-center justify-between gap-2">
                            <span className="truncate text-[var(--app-text-muted)]">
                              {seg.name} <span className="font-mono text-[var(--app-text)]">({seg.sharePct.toFixed(1)}%)</span>
                            </span>
                            <label className="flex shrink-0 items-center gap-1">
                              <span className="text-[10px] text-[var(--app-text-muted)]">YoY</span>
                              <input
                                type="number"
                                step="0.1"
                                placeholder="—"
                                value={seg.growthPct ?? ''}
                                onChange={(e) => {
                                  const rawVal = e.target.value.trim()
                                  const parsed = rawVal === '' ? null : Number(rawVal)
                                  if (parsed != null && !Number.isFinite(parsed)) return
                                  updatePlanState((p) => {
                                    const next = structuredClone(p)
                                    const targetSeg = next.comparison[sideKey].businessModel.segments[idx]
                                    if (targetSeg) targetSeg.growthPct = parsed
                                    next.comparison = recalculateAndGroundDuel(next.comparison)
                                    next.youtubeMeta.description = aktualisiereDuelBeschreibung(next)
                                    return next
                                  })
                                }}
                                className="w-16 rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-0.5 text-right font-mono text-[11px] text-[var(--app-text)]"
                              />
                              <span className="font-mono text-[10px] text-[var(--app-text-muted)]">%</span>
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Kap. 2 Filing Insight ({co.businessModel.filingInsight.sourceLabel})</span>
                      <GroundingBadge status={co.businessModel.filingInsight.groundingStatus} />
                    </div>
                    <input
                      value={co.businessModel.filingInsight.headline}
                      onChange={(e) =>
                        updatePlanState((p) => {
                          const next = structuredClone(p)
                          next.comparison[sideKey].businessModel.filingInsight.headline = e.target.value
                          return next
                        })
                      }
                      className={LF_FELD}
                    />
                    <textarea
                      rows={2}
                      value={co.businessModel.filingInsight.detail}
                      onChange={(e) =>
                        updatePlanState((p) => {
                          const next = structuredClone(p)
                          next.comparison[sideKey].businessModel.filingInsight.detail = e.target.value
                          return next
                        })
                      }
                      className={LF_FELD}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Kap. 3 Moat Evidence ({co.moat.sourceLabel})</span>
                      <GroundingBadge status={co.moat.groundingStatus} />
                    </div>
                    <textarea
                      rows={2}
                      value={co.moat.evidenceQuote}
                      onChange={(e) =>
                        updatePlanState((p) => {
                          const next = structuredClone(p)
                          next.comparison[sideKey].moat.evidenceQuote = e.target.value
                          return next
                        })
                      }
                      className={LF_FELD}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Kap. 7 Choose If &amp; Guardrails</span>
                      <GroundingBadge status={co.guardrail.groundingStatus} />
                    </div>
                    <input
                      value={co.guardrail.chooseIf}
                      onChange={(e) =>
                        updatePlanState((p) => {
                          const next = structuredClone(p)
                          next.comparison[sideKey].guardrail.chooseIf = e.target.value
                          return next
                        })
                      }
                      placeholder="Choose if…"
                      className={LF_FELD}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={co.guardrail.thesisHoldsIf}
                        onChange={(e) =>
                          updatePlanState((p) => {
                            const next = structuredClone(p)
                            next.comparison[sideKey].guardrail.thesisHoldsIf = e.target.value
                            return next
                          })
                        }
                        placeholder="Holds if…"
                        className={LF_FELD}
                      />
                      <input
                        value={co.guardrail.exitTriggerIf}
                        onChange={(e) =>
                          updatePlanState((p) => {
                            const next = structuredClone(p)
                            next.comparison[sideKey].guardrail.exitTriggerIf = e.target.value
                            return next
                          })
                        }
                        placeholder="Exit if…"
                        className={LF_FELD}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Hinweise & Metrik-Filter (Moat-Score, Charts & Skript) */}
            <div className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/25 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--app-text)]">
                  Hinweise &amp; Metrik-Filter für Skript &amp; Visuals (optional)
                </span>
                {Boolean(plan.comparison.directives?.excludeGrossMargin) && (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
                    Bruttomarge ausgeblendet
                  </span>
                )}
              </div>
              <textarea
                rows={2}
                value={plan.comparison.directives?.userNotes ?? plan.customAngle ?? ''}
                onChange={(e) => {
                  const val = e.target.value.slice(0, 1500)
                  updatePlanState((p) => {
                    const next = structuredClone(p)
                    next.customAngle = val
                    next.comparison.directives = {
                      userNotes: val.trim() || undefined,
                      excludeGrossMargin:
                        p.comparison.directives?.excludeGrossMargin ?? detectExcludeGrossMarginFromNotes(val),
                    }
                    return next
                  })
                }}
                placeholder="z. B. Nicht auf die Bruttomarge achten und diese beim Moat-Score weglassen; Fokus auf AI-CapEx-ROI und Cloud-Marge."
                className={LF_FELD}
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--app-text)]">
                <input
                  type="checkbox"
                  checked={Boolean(plan.comparison.directives?.excludeGrossMargin)}
                  onChange={(e) => {
                    const checked = e.target.checked
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      next.comparison = recalculateAndGroundDuel({
                        ...next.comparison,
                        directives: {
                          userNotes: (next.comparison.directives?.userNotes ?? next.customAngle ?? '').trim() || undefined,
                          excludeGrossMargin: checked,
                        },
                      })
                      next.youtubeMeta.description = aktualisiereDuelBeschreibung(next)
                      return next
                    })
                  }}
                />
                <span>Bruttomarge weglassen (Moat-Score, 100-Pkt.-Scorecard, Charts &amp; Skript)</span>
              </label>
            </div>

            {/* Gruppierte Fakten-Tabellen */}
            <div className="space-y-4">
              {groupFacts(plan.comparison.facts).map((g) => (
                <div key={g.titel}>
                  <h3 className="mb-1 text-sm font-medium text-[var(--app-text)]">{g.titel}</h3>
                  <div className="overflow-x-auto rounded-lg border border-[var(--app-border)]">
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {g.items.map((f) => (
                          <tr key={f.id} className="border-t border-[var(--app-border)] first:border-0">
                            <td className="px-2.5 py-1.5 font-mono text-[var(--app-text-muted)]">{f.id}</td>
                            <td className="px-2.5 py-1.5 text-[var(--app-text)]">{f.label}</td>
                            <td className="px-2.5 py-1.5 font-semibold text-[var(--app-text)]">{f.text}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SCHRITT 3 · SKRIPT (Kapitel-für-Kapitel) */}
      {plan && schritt === 'skript' && activeChapter && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
              3 · Skript — Kapitel {activeChapter.nummer}/7: {activeChapter.titel}
            </h2>
            <span className="font-mono text-xs text-[var(--app-text-muted)]">
              Gesamt: {totalWords} / {DUEL_WORT_BUDGET.gesamtMin}–{DUEL_WORT_BUDGET.gesamtMax} Wörter (~{planValidation?.estimatedMinutes ?? 0} Min.)
            </span>
            <button
              type="button"
              onClick={() => void schreibeAlleOffenenKapitel()}
              disabled={Boolean(busyLabel) || allScriptsPresent}
              className={`${LF_KNOPF} ml-auto`}
            >
              Alle offenen schreiben
            </button>
            <button
              type="button"
              onClick={() => setSchritt('stimme')}
              disabled={!activeChapter.scriptText.trim()}
              className={LF_KNOPF_PRIMAER}
            >
              Weiter zur Stimme →
            </button>
          </div>

          <div className="space-y-4 p-5">
            {!activeChapter.scriptText.trim() ? (
              <div className="rounded-xl border border-dashed border-[var(--app-border)] p-6 text-center space-y-3">
                <p className="text-sm text-[var(--app-text-muted)]">
                  Für Kapitel {activeChapter.nummer} („{activeChapter.titel}“, Ziel {activeChapter.targetWords[0]}–{activeChapter.targetWords[1]} Wörter) liegt noch kein Skript vor.
                </p>
                <button
                  type="button"
                  disabled={Boolean(busyLabel)}
                  onClick={() => void schreibeKapitel(activeChapter.id)}
                  className={LF_KNOPF_PRIMAER}
                >
                  Kapitel {activeChapter.nummer} schreiben
                </button>
              </div>
            ) : (
              <>
                {/* Chat-Umschreiben-Zeile */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={chatInput[activeChapter.id] ?? ''}
                    onChange={(e) => setChatInput((m) => ({ ...m, [activeChapter.id]: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && void kapitelPerChatUmschreiben(activeChapter.id)}
                    placeholder="Dieses Kapitel per Chat ändern (z. B. ‚Kürzer fassen und mehr Fokus auf CapEx‘)…"
                    className={`${LF_FELD} max-w-xl`}
                  />
                  <button
                    type="button"
                    disabled={Boolean(busyLabel) || (chatInput[activeChapter.id] ?? '').trim().length < 3}
                    onClick={() => void kapitelPerChatUmschreiben(activeChapter.id)}
                    className={LF_KNOPF}
                  >
                    Umschreiben
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => void schreibeKapitel(activeChapter.id)}
                    className={LF_KNOPF}
                  >
                    Komplett neu schreiben
                  </button>
                </div>

                {/* Wortbudget & Editor */}
                <div className="flex flex-wrap items-center justify-between text-xs">
                  <span className="font-mono text-[var(--app-text-muted)]">
                    Kapitel-Wortzahl:{' '}
                    <strong
                      className={
                        activeChapter.wordCount >= activeChapter.targetWords[0] &&
                        activeChapter.wordCount <= activeChapter.targetWords[1]
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }
                    >
                      {activeChapter.wordCount}
                    </strong>{' '}
                    / Ziel {activeChapter.targetWords[0]}–{activeChapter.targetWords[1]} Wörter
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTtsPreview((v) => !v)}
                    className="text-sky-400 hover:underline"
                  >
                    {showTtsPreview ? 'TTS-Normalisierung ausblenden' : 'TTS-Normalisierung prüfen'}
                  </button>
                </div>

                <textarea
                  rows={8}
                  value={activeChapter.scriptText}
                  onChange={(e) => {
                    const txt = e.target.value
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      const idx = next.chapters.findIndex((c) => c.id === activeChapter.id)
                      if (idx >= 0) {
                        next.chapters[idx]!.scriptText = txt
                        next.chapters[idx]!.ttsText = formatiereDuelFuerElevenLabs(txt)
                        next.chapters[idx]!.wordCount = zaehleDuelWoerter(txt)
                      }
                      return next
                    })
                  }}
                  className={`${LF_FELD} text-sm leading-relaxed`}
                />

                {showTtsPreview && (
                  <div className="rounded-xl border border-[var(--app-border)] bg-black/25 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-semibold">
                      <span>ElevenLabs TTS-Text</span>
                      <span className={pruefeDuelTtsSanity(activeChapter.ttsText).length === 0 ? 'text-emerald-400' : 'text-amber-300'}>
                        {pruefeDuelTtsSanity(activeChapter.ttsText).length === 0
                          ? '✓ Alle Zahlen/Abkürzungen sauber'
                          : `${pruefeDuelTtsSanity(activeChapter.ttsText).length} TTS-Hinweise`}
                      </span>
                    </div>
                    <p className="text-[var(--app-text-muted)] leading-relaxed">{activeChapter.ttsText}</p>
                  </div>
                )}

                {/* Validierungs-Hinweise für aktives Kapitel */}
                {activeChapterCheck && (activeChapterCheck.errors.length > 0 || activeChapterCheck.warnings.length > 0) && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                    {activeChapterCheck.errors.map((e, i) => (
                      <div key={`err-${i}`} className="font-semibold text-red-300">ERR: {e}</div>
                    ))}
                    {activeChapterCheck.warnings.map((w, i) => (
                      <div key={`warn-${i}`} className="text-amber-200">WARN: {w}</div>
                    ))}
                  </div>
                )}

                {/* Visual Beats Inspector */}
                <div className="rounded-xl border border-[var(--app-border)] p-3">
                  <div className="mb-2 text-xs font-semibold text-[var(--app-text)]">
                    Visual Beats ({activeChapter.beats.length}) — Synchronisation mit Remotion-Szenen
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {activeChapter.beats.map((b) => {
                      const hit = activeChapter.scriptText.toLowerCase().includes(b.anchorPhrase.trim().toLowerCase())
                      return (
                        <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                          <div className="truncate">
                            <span className={hit ? 'text-emerald-400 mr-1.5' : 'text-red-400 mr-1.5'}>{hit ? '✓' : '✕'}</span>
                            <span className="font-mono text-sky-300">{b.visualType}</span>
                            <span className="text-[var(--app-text-muted)]"> · {b.focusTarget}</span>
                            <div className="truncate text-[11px] italic text-[var(--app-text-muted)]">„{b.anchorPhrase}“</div>
                          </div>
                          {b.highlightBadge && (
                            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                              {b.highlightBadge}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Nächstes Kapitel */}
                <div className="flex flex-wrap justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleFreigabe(activeChapter.id)}
                    className={approvedSet.has(activeChapter.id) ? LF_KNOPF : LF_KNOPF_PRIMAER}
                  >
                    {approvedSet.has(activeChapter.id) ? 'Freigabe zurücknehmen' : '✓ Kapitel freigeben'}
                  </button>
                  {activeChapter.nummer < 7 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextId = (DUEL_KAPITEL_IDS as readonly DuelKapitelId[])[activeChapter.nummer]
                        if (nextId) updatePlanState((p) => ({ ...p, activeChapterId: nextId }), false)
                      }}
                      className={LF_KNOPF}
                    >
                      Nächstes Kapitel ({activeChapter.nummer + 1}/7) →
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* SCHRITT 4 · STIMME */}
      {plan && schritt === 'stimme' && activeChapter && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
              4 · Stimme — Kapitel {activeChapter.nummer}/7: {activeChapter.titel}
            </h2>
            <button
              type="button"
              disabled={Boolean(busyLabel) || !stimmeKonfiguriert}
              onClick={() => {
                const openIds = plan.chapters
                  .filter((c) => c.scriptText.trim().length > 20 && !chapterBlobUrls[c.id])
                  .map((c) => c.id)
                if (!openIds.length) {
                  toast('Alle geschriebenen Kapitel sind bereits vertont.')
                  return
                }
                void kapitelVertonen(openIds).finally(() => setBusyLabel(null))
              }}
              className={`${LF_KNOPF} ml-auto`}
            >
              Alle fehlenden sprechen
            </button>
            <button type="button" onClick={() => setSchritt('video')} className={LF_KNOPF_PRIMAER}>
              Weiter zu Video &amp; Vorschau →
            </button>
          </div>

          <div className="space-y-4 p-5">
            {/* ElevenLabs v4 Regler */}
            <div className="grid gap-4 rounded-xl border border-[var(--app-border)] p-4 sm:grid-cols-2">
              <label className="text-xs text-[var(--app-text-muted)]">
                Stability ({stability.toFixed(2)})
                <input
                  type="range"
                  min={0.2}
                  max={0.85}
                  step={0.02}
                  value={stability}
                  onChange={(e) => setStability(Number(e.target.value))}
                  className="mt-1 block w-full"
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Similarity ({similarity.toFixed(2)})
                <input
                  type="range"
                  min={0.5}
                  max={0.95}
                  step={0.02}
                  value={similarity}
                  onChange={(e) => setSimilarity(Number(e.target.value))}
                  className="mt-1 block w-full"
                />
              </label>
            </div>

            {!activeChapter.scriptText.trim() ? (
              <p className="text-sm text-[var(--app-text-muted)]">
                Dieses Kapitel hat noch kein Skript. Wechsle zu <strong>3 · Skript</strong> oder klicke oben auf „Kapitel {activeChapter.nummer} schreiben“.
              </p>
            ) : (
              <div className="space-y-3 rounded-xl border border-[var(--app-border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--app-text)]">
                    TTS-Sprechtext ({activeChapter.wordCount} Wörter · Dauer {formatDauerMs(activeChapter.durationMs)})
                    {voiceCacheFlags[activeChapter.id] && (
                      <span className="ml-2 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                        Hash-Cache Hit
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyLabel) || !stimmeKonfiguriert}
                      onClick={() => void kapitelVertonen([activeChapter.id], false).finally(() => setBusyLabel(null))}
                      className={LF_KNOPF_PRIMAER}
                    >
                      Dieses Kapitel sprechen
                    </button>
                    {chapterBlobUrls[activeChapter.id] && (
                      <button
                        type="button"
                        disabled={Boolean(busyLabel) || !stimmeKonfiguriert}
                        onClick={() => void kapitelVertonen([activeChapter.id], true).finally(() => setBusyLabel(null))}
                        className={LF_KNOPF}
                      >
                        Neu sprechen (Force)
                      </button>
                    )}
                  </div>
                </div>

                <p className="rounded-lg bg-black/25 p-3 text-xs leading-relaxed text-[var(--app-text-muted)]">
                  {activeChapter.ttsText}
                </p>

                {chapterBlobUrls[activeChapter.id] && (
                  <audio controls src={chapterBlobUrls[activeChapter.id]} className="w-full" />
                )}
              </div>
            )}

            {/* Übersicht aller 7 Kapitel-Stimmen */}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {plan.chapters.map((ch) => {
                const voiced = Boolean(chapterBlobUrls[ch.id])
                const needsRevoice = !voiced && Boolean(ch.audioPath)
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => updatePlanState((p) => ({ ...p, activeChapterId: ch.id }), false)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs ${
                      ch.id === activeChapterId ? 'border-red-500 bg-red-500/10' : 'border-[var(--app-border)]'
                    }`}
                  >
                    <div className="font-semibold text-[var(--app-text)]">{ch.nummer}. {ch.titel}</div>
                    <div className={voiced ? 'text-emerald-400' : needsRevoice ? 'text-amber-300' : 'text-[var(--app-text-muted)]'}>
                      {voiced
                        ? `✓ Vertont (${formatDauerMs(ch.durationMs)})`
                        : voiceRestoreRunning && ch.audioPath
                          ? 'Lade Stimme aus Cloud…'
                          : needsRevoice
                            ? 'Stimme fehlt (neu sprechen nötig)'
                            : ch.scriptText
                              ? 'Offen (Skript bereit)'
                              : 'Kein Skript'}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* SCHRITT 5 · VIDEO */}
      {plan && schritt === 'video' && (
        <div className="space-y-6">
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center gap-3 px-5 py-3">
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">5 · Vorschau &amp; Render</h2>

              {/* Disclosures A & B */}
              <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                {plan.tickerA}:
                <select
                  value={plan.comparison.companyA.owned === true ? 'ja' : plan.comparison.companyA.owned === false ? 'nein' : ''}
                  onChange={(e) =>
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      next.comparison.companyA.owned = e.target.value === 'ja' ? true : e.target.value === 'nein' ? false : null
                      return next
                    })
                  }
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
                >
                  <option value="">Offen</option>
                  <option value="ja">Im Depot</option>
                  <option value="nein">Nicht im Depot</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                {plan.tickerB}:
                <select
                  value={plan.comparison.companyB.owned === true ? 'ja' : plan.comparison.companyB.owned === false ? 'nein' : ''}
                  onChange={(e) =>
                    updatePlanState((p) => {
                      const next = structuredClone(p)
                      next.comparison.companyB.owned = e.target.value === 'ja' ? true : e.target.value === 'nein' ? false : null
                      return next
                    })
                  }
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
                >
                  <option value="">Offen</option>
                  <option value="ja">Im Depot</option>
                  <option value="nein">Nicht im Depot</option>
                </select>
              </label>

              {/* Farben A & B direkt anpassbar */}
              <div className="flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
                <label className="flex items-center gap-1">
                  <input
                    type="color"
                    value={plan.colorA}
                    onChange={(e) => {
                      const hex = e.target.value.toUpperCase()
                      updatePlanState((p) => {
                        const next = structuredClone(p)
                        next.colorA = hex
                        next.comparison.companyA.brandColor = hex
                        return next
                      })
                    }}
                    className="h-5 w-6 cursor-pointer rounded border border-[var(--app-border)] bg-transparent"
                  />
                  <span className="font-mono" style={{ color: plan.colorA }}>{plan.tickerA}</span>
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="color"
                    value={plan.colorB}
                    onChange={(e) => {
                      const hex = e.target.value.toUpperCase()
                      updatePlanState((p) => {
                        const next = structuredClone(p)
                        next.colorB = hex
                        next.comparison.companyB.brandColor = hex
                        return next
                      })
                    }}
                    className="h-5 w-6 cursor-pointer rounded border border-[var(--app-border)] bg-transparent"
                  />
                  <span className="font-mono" style={{ color: plan.colorB }}>{plan.tickerB}</span>
                </label>
              </div>

              {/* Musik */}
              <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                <input
                  type="checkbox"
                  checked={plan.musicEnabled !== false}
                  onChange={(e) => {
                    const aktiv = e.target.checked
                    setMusikFehler(null)
                    updatePlanState((p) => ({ ...p, musicEnabled: aktiv }))
                    if (aktiv) {
                      void sichereDuelMusik({ ...plan, musicEnabled: true }, false).catch(() => undefined)
                    }
                  }}
                />
                Musik an
              </label>
              <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                Pegel
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={plan.musicVolume ?? 50}
                  onChange={(e) => updatePlanState((p) => ({ ...p, musicVolume: Number(e.target.value) }))}
                />
              </label>
              {plan.musicEnabled !== false && (() => {
                const assignedCount = DUEL_KAPITEL_IDS.filter((id) => Boolean(plan.musicTracks?.[id]?.url)).length
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--app-text-muted)]">
                      {musikLaeuft
                        ? `ElevenLabs-Bibliothek wird zugewiesen… (${assignedCount}/7)`
                        : `Musik: ${assignedCount}/7 Eleven-Bibliothek (Spar-Modus)${
                            assignedCount < 7 ? ' (Rest: Ambient-Fallback)' : ''
                          }`}
                    </span>
                    <button
                      type="button"
                      className={LF_KNOPF}
                      disabled={renderStatus.running || Boolean(busyLabel) || musikLaeuft}
                      onClick={() => {
                        void sichereDuelMusik(plan, true)
                          .then(() => {
                            toast.success('ElevenLabs-Musikbetten sind aktuell.')
                          })
                          .catch((e) => {
                            const msg = e instanceof Error ? e.message : 'ElevenLabs-Musik fehlgeschlagen.'
                            toast.error(msg)
                          })
                      }}
                    >
                      {musikLaeuft ? 'Musik wird erzeugt…' : 'ElevenLabs-Musik erzeugen'}
                    </button>
                    {musikFehler ? <span className="text-xs text-red-400">{musikFehler}</span> : null}
                  </div>
                )
              })()}

              {/* Vorschau-Modus Toggle */}
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('chapter')}
                  className={`rounded-lg px-2.5 py-1 text-xs ${previewMode === 'chapter' ? 'bg-sky-500 text-slate-950 font-semibold' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'}`}
                >
                  Aktives Kapitel
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('full')}
                  className={`rounded-lg px-2.5 py-1 text-xs ${previewMode === 'full' ? 'bg-sky-500 text-slate-950 font-semibold' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'}`}
                >
                  Ganzes Video
                </button>
                <button
                  type="button"
                  disabled={renderStatus.running || Boolean(busyLabel) || !allVoicesPresent}
                  onClick={() => void ganzesVideoRendern()}
                  className={LF_KNOPF_PRIMAER}
                >
                  {renderStatus.running ? `Rendere… ${renderStatus.prozent}%` : 'Ganzes Video rendern'}
                </button>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <DuelPreview
                plan={plan}
                chapterBlobUrls={chapterBlobUrls}
                mode={previewMode}
                activeChapterId={activeChapterId}
              />

              {renderStatus.running && (
                <div className="space-y-1">
                  <div className="text-xs text-[var(--app-text-muted)]">{renderStatus.phase} ({renderStatus.prozent}%)</div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                    <div className="h-full bg-red-600 transition-[width]" style={{ width: `${renderStatus.prozent}%` }} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {renderStatus.blob && (
                  <button type="button" onClick={downloadMp4} className={LF_KNOPF_PRIMAER}>
                    Gesamt-MP4 herunterladen
                  </button>
                )}
                <button type="button" onClick={downloadMetaTxt} className={LF_KNOPF}>
                  youtube_meta.txt speichern
                </button>
              </div>

              {/* 7-Kapitel-Einzel-Render & Vorschau-Liste */}
              <div className="space-y-2 pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                  Einzelne Kapitel prüfen &amp; Test-MP4 laden
                </div>
                {plan.chapters.map((ch) => {
                  const stimmeDa = Boolean(chapterBlobUrls[ch.id])
                  const stimmeFehltNachReload = !stimmeDa && Boolean(ch.audioPath)
                  const dran = ch.id === activeChapterId
                  return (
                    <div
                      key={ch.id}
                      className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                        dran ? 'border-red-600' : 'border-[var(--app-border)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          updatePlanState((p) => ({ ...p, activeChapterId: ch.id }), false)
                          setPreviewMode('chapter')
                        }}
                        className="min-w-48 text-left text-sm font-medium text-[var(--app-text)]"
                      >
                        {ch.nummer}. {ch.titel}
                        {dran && <span className="ml-2 text-xs text-red-400">dran</span>}
                      </button>
                      <span className={stimmeFehltNachReload && !voiceRestoreRunning ? 'text-amber-300' : 'text-[var(--app-text-muted)]'}>
                        {stimmeDa
                          ? `✓ Vertont (${formatDauerMs(ch.durationMs)})`
                          : voiceRestoreRunning && ch.audioPath
                            ? 'Lade Stimme aus Cloud…'
                            : stimmeFehltNachReload
                              ? 'Stimme fehlt nach Redeploy · in Schritt 4 sprechen'
                              : ch.scriptText
                                ? 'Skript da · noch keine Stimme'
                                : 'Kein Skript'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          updatePlanState((p) => ({ ...p, activeChapterId: ch.id }), false)
                          setPreviewMode('chapter')
                        }}
                        className={`${LF_KNOPF} ml-auto`}
                      >
                        Vorschau
                      </button>
                      <button
                        type="button"
                        disabled={!stimmeDa || renderStatus.running || Boolean(busyLabel)}
                        onClick={() => void einzelKapitelMp4Laden(ch.id)}
                        className={LF_KNOPF}
                      >
                        Kapitel-MP4 laden
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          {/* YouTube Packaging & Upload */}
          <section className="app-section-shell">
            <div className="app-surface-card-header px-5 py-3">
              <h3 className="text-base font-semibold text-[var(--app-text)]">YouTube Packaging &amp; Upload</h3>
            </div>
            <div className="space-y-3 p-5">
              {(plan.youtubeMeta.titleOptions ?? []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {plan.youtubeMeta.titleOptions!.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setUploadTitle(opt)}
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        uploadTitle === opt ? 'border-sky-500 bg-sky-500/15 text-sky-200' : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
                      }`}
                    >
                      Titel {idx + 1}: {opt}
                    </button>
                  ))}
                </div>
              )}
              <input value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} className={LF_FELD} placeholder="Video-Titel" />
              <textarea rows={5} value={uploadDesc} onChange={(e) => setUploadDesc(e.target.value)} className={`${LF_FELD} text-xs`} />
              <div className="flex flex-wrap items-center gap-3">
                <select value={ytPrivacy} onChange={(e) => setYtPrivacy(e.target.value as YoutubePrivacy)} className={`${LF_FELD} max-w-[160px]`}>
                  <option value="private">Private</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="public">Public</option>
                </select>
                <button
                  type="button"
                  disabled={uploading || !renderStatus.blob || !ytConnected}
                  onClick={() => void nachYoutubeHochladen()}
                  className={LF_KNOPF_PRIMAER}
                >
                  {uploading ? `Upload ${uploadPct}%` : 'Zu YouTube hochladen'}
                </button>
                {videoId && (
                  <div className="flex gap-3 text-xs">
                    <a href={youtubeWatchUrl(videoId)} target="_blank" rel="noreferrer" className="text-sky-400 underline">Watch</a>
                    <a href={youtubeStudioUrl(videoId)} target="_blank" rel="noreferrer" className="text-sky-400 underline">Studio</a>
                  </div>
                )}
              </div>
              {pinnedComment && (
                <div className="text-xs text-[var(--app-text-muted)]">
                  Pinned Comment Vorschlag: <span className="italic">{pinnedComment}</span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
