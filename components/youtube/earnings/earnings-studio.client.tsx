'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import {
  ELEVENLABS_V4_SIMILARITY_DEFAULT,
  ELEVENLABS_V4_STABILITY_DEFAULT,
  ELEVENLABS_V4_STABILITY_MAX,
  ELEVENLABS_V4_STABILITY_MIN,
} from '@/lib/youtube/elevenlabs-modell'
import {
  aktualisiereEarningsBeschreibung,
  baueLeerenEarningsPlan,
  detectExcludeGrossMarginFromNotes,
  recalculateAndGroundExtraction,
} from '@/lib/youtube/earnings/earnings-math'
import {
  buildEarningsPinnedComment,
  buildEarningsTitleOptions,
  computeRemotionYoutubeChapters,
  formatYoutubeMetaTxt,
} from '@/lib/youtube/earnings/earnings-packaging'
import {
  rendereEarningsEinzelKapitelImBrowser,
  rendereQuarterlyEarningsImBrowser,
} from '@/lib/youtube/earnings/earnings-render-web'
import { formatiereEarningsFuerElevenLabs, pruefeEarningsTtsSanity } from '@/lib/youtube/earnings/earnings-tts'
import {
  EARNINGS_KAPITEL_IDS,
  EARNINGS_STANDARD_TEMPO,
  EARNINGS_WORT_BUDGET,
  resolveEarningsTempo,
  type AccountingBasis,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsFact,
  type EarningsKapitelId,
  type EarningsVideoPlan,
  type GroundingStatus,
  type PriorQuarterPromiseStatus,
} from '@/lib/youtube/earnings/earnings-types'
import {
  pruefeEarningsKapitel,
  pruefeEarningsVideoPlan,
  zaehleEarningsWoerter,
} from '@/lib/youtube/earnings/earnings-validator'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'

const EarningsPreview = dynamic(() => import('./earnings-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full animate-pulse rounded-[14px] bg-[var(--app-surface-muted)]" />,
})

type Schritt = 'input' | 'fakten' | 'skript' | 'stimme' | 'video'

const SCHRITTE: { id: Schritt; label: string }[] = [
  { id: 'input', label: '1 · Quellen' },
  { id: 'fakten', label: '2 · Fakten' },
  { id: 'skript', label: '3 · Skript' },
  { id: 'stimme', label: '4 · Stimme' },
  { id: 'video', label: '5 · Video' },
]

const STORAGE_KEY = 'earnings_studio_projekte_v2'

type SavedEarningsSummary = {
  projectId: string
  ticker: string
  companyName: string
  quarterLabel: string
  updatedAt: string
  plan: EarningsVideoPlan
}

type LocalFileEntry = {
  id: string
  file: File
  previewUrl?: string
}

function loadSavedProjects(): SavedEarningsSummary[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SavedEarningsSummary[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveProjectsToStorage(list: SavedEarningsSummary[]) {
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

function formatDauerMs(ms: number | null | undefined, tempo: 1 | 1.1 | 1.12 = 1): string {
  if (!ms || ms <= 0) return '—'
  const s = Math.round(ms / tempo / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function GroundingBadge({ status }: { status: GroundingStatus }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        ✓ Verifiziert
      </span>
    )
  }
  if (status === 'screenshot_visual') {
    return (
      <span className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
        Screenshot prüfen
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
      Bitte prüfen
    </span>
  )
}

function StatusBadge({ status }: { status: 'BEAT' | 'MISS' | 'IN-LINE' }) {
  const cls =
    status === 'BEAT'
      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
      : status === 'MISS'
        ? 'border-red-500/50 bg-red-500/15 text-red-300'
        : 'border-neutral-500/40 bg-neutral-500/15 text-neutral-300'
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${cls}`}>{status}</span>
}

function computeEarningsQualityGate(ex: EarningsExtraction) {
  const validHeadlines = ex.headlineMetrics.filter((m) => m.actualValue != null && Number.isFinite(m.actualValue))
  const currencyConflict = ex.headlineMetrics.some((m) => m.currencyMismatch) || Boolean(ex.guidance.currencyMismatch)
  const groundingAll = [
    ...ex.headlineMetrics.map((m) => m.groundingStatus),
    ...ex.focusKpis.map((k) => k.groundingStatus),
    ...(ex.segments ?? []).map((s) => s.groundingStatus),
    ...ex.callInsights.map((c) => c.groundingStatus),
  ]
  const verifiedCount = groundingAll.filter((g) => g !== 'unverified').length

  const checks = [
    {
      id: 'headlines',
      label: 'Headline Actuals vs. Konsens',
      ok: validHeadlines.length >= 2 && !currencyConflict,
      severity: validHeadlines.length < 2 || currencyConflict ? ('error' as const) : ('ok' as const),
      detail: currencyConflict
        ? 'Währungs-Konflikt erkannt'
        : `${validHeadlines.length} Kennzahlen (${validHeadlines.map((m) => `${m.label}: ${m.status}`).join(', ')})`,
    },
    {
      id: 'kpis',
      label: 'Focus KPIs & Segmente',
      ok: ex.focusKpis.length >= 2,
      severity: ex.focusKpis.length >= 2 ? ('ok' as const) : ('warn' as const),
      detail: `${ex.focusKpis.length} KPIs · ${(ex.segments ?? []).length} Segmente`,
    },
    {
      id: 'margins',
      label: 'Margen & Forensik',
      ok: ex.marginCashflow.margins.length >= 1 && Boolean(ex.forensicQuality),
      severity: ex.marginCashflow.margins.length >= 1 ? ('ok' as const) : ('warn' as const),
      detail: `${ex.marginCashflow.margins.length} Margen · FCF Conv. ${ex.forensicQuality?.cashConversion.fcfConversionPct ?? '—'}%`,
    },
    {
      id: 'call',
      label: ex.hasTranscript === false ? 'Release-Signale (ohne Transkript)' : 'Call & Q&A Decoder',
      ok: ex.callInsights.length >= 2,
      severity: ex.callInsights.length >= 2 ? ('ok' as const) : ('warn' as const),
      detail: `${ex.callInsights.length} Decoder-Karten`,
    },
    {
      id: 'guidance',
      label: 'Guidance & Guardrails',
      ok: Boolean(ex.guidance.periodLabel && ex.guidance.direction),
      severity: Boolean(ex.guidance.periodLabel) ? ('ok' as const) : ('warn' as const),
      detail: `${ex.guidance.guidanceVerdict ?? ex.guidance.direction} (${ex.guidance.guidanceStatus ?? 'NUMERIC_RANGE'})`,
    },
    {
      id: 'grounding',
      label: 'Strict Grounding',
      ok: groundingAll.length > 0 && verifiedCount / groundingAll.length >= 0.5,
      severity: groundingAll.length > 0 && verifiedCount / groundingAll.length >= 0.5 ? ('ok' as const) : ('warn' as const),
      detail: `${verifiedCount}/${groundingAll.length} Belege verifiziert`,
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

function groupFacts(facts: Record<string, EarningsFact>): { titel: string; items: EarningsFact[] }[] {
  const all = Object.values(facts)
  const defs: { titel: string; match: (id: string) => boolean }[] = [
    { titel: 'Kapitel 1 · Verdict & Reaction', match: (id) => id.startsWith('ch1.') },
    { titel: 'Kapitel 2 · Focus KPIs & Segmente', match: (id) => id.startsWith('ch2.') },
    { titel: 'Kapitel 3 · Margen, Cashflow, Forensik & Bilanz', match: (id) => id.startsWith('ch3.') },
    { titel: 'Kapitel 5 · Guidance & Bewertung', match: (id) => id.startsWith('ch5.') },
    { titel: 'Vorquartale · Historischer Verlauf', match: (id) => id.startsWith('prior.') },
  ]
  return defs.map((d) => ({ titel: d.titel, items: all.filter((f) => d.match(f.id)) })).filter((g) => g.items.length > 0)
}

export function EarningsStudio() {
  const [schritt, setSchritt] = useState<Schritt>('input')
  const [savedProjects, setSavedProjects] = useState<SavedEarningsSummary[]>([])

  // Schritt 1: 2-Spalten-Input + frühe After-Hours-Kursreaktion
  const [tickerHint, setTickerHint] = useState('')
  const [quarterHint, setQuarterHint] = useState('')
  const [accountingHint, setAccountingHint] = useState<AccountingBasis | 'Auto'>('Auto')
  const [stockReactionPct, setStockReactionPct] = useState('')
  const [stockReactionSession, setStockReactionSession] = useState<'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'>('After-Hours')
  const [stockReactionNote, setStockReactionNote] = useState('')
  const [ownedChoice, setOwnedChoice] = useState<'auto' | 'yes' | 'no'>('auto')
  const [customNotes, setCustomNotes] = useState('')
  const [excludeGmOverride, setExcludeGmOverride] = useState<boolean | null>(null)

  const [estimatesFiles, setEstimatesFiles] = useState<LocalFileEntry[]>([])
  const [estimatesText, setEstimatesText] = useState('')
  const [actualsFiles, setActualsFiles] = useState<LocalFileEntry[]>([])
  const [actualsText, setActualsText] = useState('')
  const [priorQuartersFiles, setPriorQuartersFiles] = useState<LocalFileEntry[]>([])
  const [priorQuartersText, setPriorQuartersText] = useState('')
  const [dragCol, setDragCol] = useState<'estimates' | 'actuals' | 'prior_quarters' | null>(null)

  const autoDetectedNoGm = useMemo(() => detectExcludeGrossMarginFromNotes(customNotes), [customNotes])
  const effectiveExcludeGm = excludeGmOverride ?? autoDetectedNoGm

  // Zentraler Projektzustand (ab Schritt 2)
  const [plan, setPlan] = useState<EarningsVideoPlan | null>(null)
  const [dirty, setDirty] = useState(false)
  const [chapterBlobUrls, setChapterBlobUrls] = useState<Record<string, string>>({})
  const [voiceCacheFlags, setVoiceCacheFlags] = useState<Record<string, boolean>>({})
  const [stimmeKonfiguriert, setStimmeKonfiguriert] = useState(true)

  // Stimm-Parameter (identisch zu Aktienanalyse / ElevenLabs eleven_v4)
  const [stability, setStability] = useState(ELEVENLABS_V4_STABILITY_DEFAULT)
  const [similarity, setSimilarity] = useState(ELEVENLABS_V4_SIMILARITY_DEFAULT)
  const [hookTestAudioUrl, setHookTestAudioUrl] = useState<string | null>(null)

  // Skript-Werkstatt
  const [chatInput, setChatInput] = useState<Record<string, string>>({})
  const [showTtsPreview, setShowTtsPreview] = useState(false)

  // Cloud-Stimmen-Restore & Logo-Auto-Backfill
  const [voiceRestoreRunning, setVoiceRestoreRunning] = useState(false)
  const autoVoiceRestoredRef = useRef<string | null>(null)
  const autoLogoBackfillRef = useRef<string | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const logoUploadInputRef = useRef<HTMLInputElement | null>(null)

  // Vorschau & Render
  const [previewMode, setPreviewMode] = useState<'chapter' | 'full'>('chapter')
  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [renderStatus, setRenderStatus] = useState<{
    running: boolean
    prozent: number
    phase?: string
    dateiname?: string
    blob?: Blob
    downloadUrl?: string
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

    void fetch('/api/youtube/earnings/voice')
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

  const activeChapterId: EarningsKapitelId = useMemo(() => {
    if (!plan) return 'ch01_verdict'
    if (plan.activeChapterId && (EARNINGS_KAPITEL_IDS as readonly string[]).includes(plan.activeChapterId)) {
      return plan.activeChapterId
    }
    const approved = new Set(plan.approvedChapters ?? [])
    return EARNINGS_KAPITEL_IDS.find((id) => !approved.has(id)) ?? 'ch01_verdict'
  }, [plan])

  const activeChapter = useMemo(
    () => plan?.chapters.find((c) => c.id === activeChapterId) ?? plan?.chapters[0] ?? null,
    [plan, activeChapterId],
  )

  const activeChapterCheck = useMemo(() => {
    if (!plan || !activeChapter || !activeChapter.scriptText.trim()) return null
    const exGm = Boolean(plan.extraction.excludeGrossMargin || plan.extraction.directives?.excludeGrossMargin)
    return pruefeEarningsKapitel(activeChapter, plan.extraction.facts, exGm)
  }, [plan, activeChapter])

  const planValidation = useMemo(() => (plan ? pruefeEarningsVideoPlan(plan) : null), [plan])
  const qualityGate = useMemo(() => (plan ? computeEarningsQualityGate(plan.extraction) : null), [plan])
  const totalWords = useMemo(
    () => (plan ? plan.chapters.reduce((s, c) => s + zaehleEarningsWoerter(c.scriptText), 0) : 0),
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

  const persistPlan = useCallback((target: EarningsVideoPlan) => {
    const cleanTarget: EarningsVideoPlan = {
      ...target,
      updatedAt: new Date().toISOString(),
      musicEnabled: false,
      musicVolume: 0,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      chapters: target.chapters.map((ch) => ({
        ...ch,
        audioPath: ch.audioPath?.startsWith('blob:') ? null : ch.audioPath,
      })),
    }
    const existing = loadSavedProjects().filter((p) => p.projectId !== cleanTarget.projectId)
    const next: SavedEarningsSummary[] = [
      {
        projectId: cleanTarget.projectId,
        ticker: cleanTarget.ticker,
        companyName: cleanTarget.companyName,
        quarterLabel: cleanTarget.quarterLabel,
        updatedAt: cleanTarget.updatedAt,
        plan: cleanTarget,
      },
      ...existing,
    ]
    saveProjectsToStorage(next)
    setSavedProjects(next)
    setDirty(false)
  }, [])

  const ladeFirmenlogoNeu = useCallback(
    async (mitToast = false) => {
      if (!plan?.ticker) return
      setLogoBusy(true)
      try {
        const res = await fetch(
          `/api/youtube/logo?ticker=${encodeURIComponent(plan.ticker)}&company=${encodeURIComponent(plan.companyName || plan.ticker)}`,
          { cache: 'no-store' },
        )
        const j = (await res.json()) as { ok?: boolean; logoUrl?: string | null }
        if (j.logoUrl) {
          setPlan((prev) => {
            if (!prev || prev.projectId !== plan.projectId) return prev
            const next: EarningsVideoPlan = { ...prev, logoUrl: j.logoUrl! }
            persistPlan(next)
            return next
          })
          if (mitToast) toast.success(`Logo für ${plan.ticker} geladen.`)
        } else if (mitToast) {
          toast.error(`Kein automatisches Logo für ${plan.ticker} gefunden — du kannst es per „Logo ↑“ hochladen.`)
        }
      } catch {
        if (mitToast) toast.error(`Logo-Abruf für ${plan.ticker} fehlgeschlagen.`)
      } finally {
        setLogoBusy(false)
      }
    },
    [plan?.projectId, plan?.ticker, plan?.companyName, persistPlan],
  )

  useEffect(() => {
    if (!plan?.ticker || plan.logoUrl) return
    const key = `${plan.projectId}|${plan.ticker}`
    if (autoLogoBackfillRef.current === key) return
    autoLogoBackfillRef.current = key
    void ladeFirmenlogoNeu(false)
  }, [plan?.projectId, plan?.ticker, plan?.logoUrl, ladeFirmenlogoNeu])

  const stelleGecachteStimmenWiederHer = useCallback(
    async (targetPlan: EarningsVideoPlan): Promise<Record<string, string>> => {
      const brauchtCheck = targetPlan.chapters.some((c) => Boolean(c.audioStoragePath || c.audioPath || c.textHash))
      if (!brauchtCheck) return {}
      setVoiceRestoreRunning(true)
      try {
        const res = await fetch('/api/youtube/earnings/voice', {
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
          restored?: Record<string, { available: boolean; url?: string; audioBase64?: string; audioStoragePath?: string }>
        }
        if (!res.ok || !j.ok || !j.restored) return {}

        const newUrls: Record<string, string> = {}
        const updatedPaths: Partial<Record<EarningsKapitelId, string>> = {}
        for (const ch of targetPlan.chapters) {
          const hit = j.restored[ch.id]
          if (!hit?.available) continue
          if (hit.url) newUrls[ch.id] = hit.url
          else if (hit.audioBase64) newUrls[ch.id] = base64ZuMp3Url(hit.audioBase64)
          if (hit.audioStoragePath && hit.audioStoragePath !== ch.audioStoragePath) {
            updatedPaths[ch.id] = hit.audioStoragePath
          }
        }
        if (Object.keys(newUrls).length > 0) setChapterBlobUrls((prev) => ({ ...prev, ...newUrls }))
        if (Object.keys(updatedPaths).length > 0) {
          const synced: EarningsVideoPlan = {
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

  function updatePlanState(updater: (prev: EarningsVideoPlan) => EarningsVideoPlan, markDirty = true) {
    setPlan((prev) => {
      if (!prev) return prev
      const next = updater(prev)
      if (markDirty) setDirty(true)
      return next
    })
  }

  function updateExtraction(mutator: (draft: EarningsExtraction) => void) {
    updatePlanState((prev) => {
      const next = structuredClone(prev)
      mutator(next.extraction)
      next.extraction = recalculateAndGroundExtraction(next.extraction)
      next.youtubeMeta.description = aktualisiereEarningsBeschreibung(next)
      return next
    })
  }

  const addColumnFiles = useCallback((col: 'estimates' | 'actuals' | 'prior_quarters', incoming: FileList | File[] | null | undefined) => {
    if (!incoming) return
    const list = Array.from(incoming)
    if (!list.length) return
    const entries: LocalFileEntry[] = list.map((file, idx) => ({
      id: `${col}-${Date.now()}-${idx}-${file.name}`,
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
    }))
    if (col === 'estimates') setEstimatesFiles((prev) => [...prev, ...entries])
    else if (col === 'actuals') setActualsFiles((prev) => [...prev, ...entries])
    else setPriorQuartersFiles((prev) => [...prev, ...entries])
  }, [])

  const removeColumnFile = useCallback((col: 'estimates' | 'actuals' | 'prior_quarters', id: string) => {
    const setter =
      col === 'estimates'
        ? setEstimatesFiles
        : col === 'actuals'
          ? setActualsFiles
          : setPriorQuartersFiles
    setter((prev) => {
      const target = prev.find((e) => e.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((e) => e.id !== id)
    })
  }, [])

  function ownedParam(): boolean | null {
    return ownedChoice === 'yes' ? true : ownedChoice === 'no' ? false : null
  }

  async function datenExtrahieren() {
    const hasCol1 = estimatesFiles.length > 0 || estimatesText.trim().length > 0
    const hasCol2 = actualsFiles.length > 0 || actualsText.trim().length > 0
    if (!hasCol1 && !hasCol2) {
      toast.error('Bitte mindestens Quartalsschätzungen (Spalte 1) oder Ergebnisse/Call (Spalte 2) einfügen.')
      return
    }
    setBusyLabel('Analysiere Schätzungen, Ergebnisse, Präsentation & Earnings Call mit Gemini…')
    try {
      const fd = new FormData()
      if (tickerHint.trim()) fd.append('tickerHint', tickerHint.trim())
      if (quarterHint.trim()) fd.append('quarterHint', quarterHint.trim())
      fd.append('accountingBasisHint', accountingHint)
      if (stockReactionPct.trim()) fd.append('stockReactionPct', stockReactionPct.trim())
      fd.append('stockReactionSession', stockReactionSession)
      if (stockReactionNote.trim()) fd.append('stockReactionNote', stockReactionNote.trim())
      fd.append('excludeGrossMargin', String(effectiveExcludeGm))
      if (customNotes.trim()) fd.append('customNotes', customNotes.trim())
      if (estimatesText.trim()) fd.append('estimatesText', estimatesText.trim())
      for (const e of estimatesFiles) fd.append('estimatesFiles', e.file)
      if (actualsText.trim()) fd.append('actualsText', actualsText.trim())
      for (const a of actualsFiles) fd.append('actualsFiles', a.file)
      if (priorQuartersText.trim()) fd.append('priorQuartersText', priorQuartersText.trim())
      for (const pq of priorQuartersFiles) fd.append('priorQuartersFiles', pq.file)

      const res = await fetch('/api/youtube/earnings/extract', { method: 'POST', body: fd })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        projectId?: string
        extraction?: EarningsExtraction
        logoUrl?: string | null
      }
      if (!res.ok || !j.ok || !j.extraction) {
        throw new Error(j.fehler || `HTTP ${res.status}`)
      }
      const newPlan = baueLeerenEarningsPlan({
        projectId: j.projectId || `${j.extraction.ticker}-QE`,
        extraction: j.extraction,
        owned: ownedParam(),
        logoUrl: j.logoUrl ?? null,
        customAngle: customNotes.trim() || undefined,
      })
      autoVoiceRestoredRef.current = null
      setPlan(newPlan)
      setChapterBlobUrls({})
      setUploadTitle(newPlan.youtubeMeta.title)
      setUploadDesc(newPlan.youtubeMeta.description)
      setPinnedComment(buildEarningsPinnedComment(newPlan))
      persistPlan(newPlan)
      setSchritt('fakten')
      toast.success(`${newPlan.ticker} ${newPlan.quarterLabel} extrahiert — prüfe jetzt die Fakten in Schritt 2.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Extraktion fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  function demoLaden() {
    const demo = structuredClone(DEFAULT_EARNINGS_PLAN)
    demo.activeChapterId = 'ch01_verdict'
    demo.approvedChapters = []
    demo.musicEnabled = false
    demo.musicVolume = 0
    demo.backgroundMusicSrc = null
    demo.wiedergabeTempo = resolveEarningsTempo(demo.wiedergabeTempo)
    autoVoiceRestoredRef.current = null
    setPlan(demo)
    setChapterBlobUrls({})
    setUploadTitle(demo.youtubeMeta.title)
    setUploadDesc(demo.youtubeMeta.description)
    setPinnedComment(demo.youtubeMeta.pinnedComment || buildEarningsPinnedComment(demo))
    setRenderStatus({ running: false, prozent: 0 })
    persistPlan(demo)
    setSchritt('fakten')
    toast.success('ASML Q4-Demo geladen (5 Kapitel, 1,1× Tempo).')
  }

  function oeffneGespeichertes(item: SavedEarningsSummary) {
    const loaded = structuredClone(item.plan)
    if (loaded.chapters.length !== EARNINGS_KAPITEL_IDS.length) {
      toast('Älteres 4-Kapitel-Projekt wird auf 5-Kapitel-Struktur aktualisiert.')
      const upgraded = baueLeerenEarningsPlan({
        projectId: loaded.projectId,
        extraction: recalculateAndGroundExtraction(loaded.extraction),
        owned: loaded.owned,
        logoUrl: loaded.logoUrl ?? null,
        customAngle: loaded.customAngle,
      })
      setPlan(upgraded)
      setSchritt('fakten')
      return
    }
    loaded.wiedergabeTempo = resolveEarningsTempo(loaded.wiedergabeTempo)
    loaded.youtubeChapters = computeRemotionYoutubeChapters(loaded)
    loaded.youtubeMeta.description = aktualisiereEarningsBeschreibung(loaded)
    autoVoiceRestoredRef.current = null
    setPlan(loaded)
    setChapterBlobUrls({})
    setUploadTitle(loaded.youtubeMeta.title)
    setUploadDesc(loaded.youtubeMeta.description)
    setPinnedComment(loaded.youtubeMeta.pinnedComment || buildEarningsPinnedComment(loaded))
    setDirty(false)
    const hasScript = loaded.chapters.some((c) => c.scriptText.trim().length > 20)
    setSchritt(hasScript ? 'skript' : 'fakten')
    toast.success(`${loaded.ticker} ${loaded.quarterLabel} geöffnet.`)
  }

  function loescheGespeichertes(id: string) {
    const next = savedProjects.filter((p) => p.projectId !== id)
    saveProjectsToStorage(next)
    setSavedProjects(next)
    if (plan?.projectId === id) {
      setPlan(null)
      setSchritt('input')
    }
  }

  async function schreibeKapitel(chapterId: EarningsKapitelId) {
    if (!plan) return
    const idx = plan.chapters.findIndex((c) => c.id === chapterId)
    if (idx < 0) return
    const prevText = idx > 0 ? plan.chapters[idx - 1]?.scriptText : ''
    const prevEnding = prevText ? prevText.split(/(?<=[.!?])\s+/).slice(-1)[0] : undefined

    setBusyLabel(`Schreibe Kapitel ${idx + 1}/5 (${plan.chapters[idx]!.titel})…`)
    try {
      const res = await fetch('/api/youtube/earnings/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aktion: 'kapitel',
          extraction: plan.extraction,
          chapterId,
          owned: plan.owned,
          customAngle: plan.customAngle,
          previousChapterEnding: prevEnding,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        chapter?: EarningsChapterPlan
        verdictHeadline?: string
        logoUrl?: string | null
      }
      if (!res.ok || !j.ok || !j.chapter) throw new Error(j.fehler || 'Kapitel konnte nicht geschrieben werden.')

      const nextPlan = structuredClone(plan)
      nextPlan.chapters[idx] = j.chapter
      nextPlan.activeChapterId = chapterId
      if (j.verdictHeadline) nextPlan.verdictHeadline = j.verdictHeadline
      if (!nextPlan.logoUrl && j.logoUrl) nextPlan.logoUrl = j.logoUrl
      nextPlan.youtubeChapters = computeRemotionYoutubeChapters(nextPlan)
      nextPlan.youtubeMeta.titleOptions = buildEarningsTitleOptions(nextPlan)
      nextPlan.youtubeMeta.title = nextPlan.youtubeMeta.titleOptions[0]
      nextPlan.youtubeMeta.pinnedComment = buildEarningsPinnedComment(nextPlan)
      nextPlan.youtubeMeta.description = aktualisiereEarningsBeschreibung(nextPlan)
      setPlan(nextPlan)
      setUploadTitle(nextPlan.youtubeMeta.title)
      setUploadDesc(nextPlan.youtubeMeta.description)
      setPinnedComment(nextPlan.youtubeMeta.pinnedComment)
      persistPlan(nextPlan)
      toast.success(`Kapitel ${idx + 1} geschrieben (${j.chapter.wordCount} Wörter).`)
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
      setBusyLabel(`Schreibe offenes Kapitel ${i + 1}/5 (${ch.titel})…`)
      try {
        const res = await fetch('/api/youtube/earnings/script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            aktion: 'kapitel',
            extraction: current.extraction,
            chapterId: ch.id,
            owned: current.owned,
            customAngle: current.customAngle,
            previousChapterEnding: prevEnding,
          }),
        })
        const j = (await res.json()) as {
          ok?: boolean
          fehler?: string
          chapter?: EarningsChapterPlan
          verdictHeadline?: string
          logoUrl?: string | null
        }
        if (!res.ok || !j.ok || !j.chapter) throw new Error(j.fehler || `Kapitel ${i + 1} fehlgeschlagen.`)
        current.chapters[i] = j.chapter
        if (j.verdictHeadline) current.verdictHeadline = j.verdictHeadline
        if (!current.logoUrl && j.logoUrl) current.logoUrl = j.logoUrl
        setPlan(structuredClone(current))
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Kapitel ${i + 1} abgebrochen.`)
        setBusyLabel(null)
        return
      }
    }
    current.youtubeChapters = computeRemotionYoutubeChapters(current)
    current.youtubeMeta.titleOptions = buildEarningsTitleOptions(current)
    current.youtubeMeta.title = current.youtubeMeta.titleOptions[0]
    current.youtubeMeta.pinnedComment = buildEarningsPinnedComment(current)
    current.youtubeMeta.description = aktualisiereEarningsBeschreibung(current)
    setPlan(current)
    setUploadTitle(current.youtubeMeta.title)
    setUploadDesc(current.youtubeMeta.description)
    setPinnedComment(current.youtubeMeta.pinnedComment)
    persistPlan(current)
    setBusyLabel(null)
    toast.success('Alle 5 Kapitel geschrieben!')
  }

  async function kapitelPerChatUmschreiben(chapterId: EarningsKapitelId) {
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
      const res = await fetch('/api/youtube/earnings/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aktion: 'chat',
          extraction: plan.extraction,
          chapter: plan.chapters[idx],
          instruction,
          owned: plan.owned,
          customAngle: plan.customAngle,
        }),
      })
      const j = (await res.json()) as { ok?: boolean; fehler?: string; chapter?: EarningsChapterPlan }
      if (!res.ok || !j.ok || !j.chapter) throw new Error(j.fehler || 'Chat-Umschreiben fehlgeschlagen.')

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

  function skriptEntfernen(chapterId: EarningsKapitelId) {
    if (!plan) return
    const ch = plan.chapters.find((c) => c.id === chapterId)
    if (!ch || !ch.scriptText.trim()) return
    if (!window.confirm(`Skript und Stimme von Kapitel ${ch.nummer} („${ch.titel}“) wirklich löschen?`)) return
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
    if (chapterBlobUrls[chapterId]?.startsWith('blob:')) {
      URL.revokeObjectURL(chapterBlobUrls[chapterId]!)
    }
    setChapterBlobUrls((prev) => {
      const copy = { ...prev }
      delete copy[chapterId]
      return copy
    })
    setPlan(nextPlan)
    persistPlan(nextPlan)
    toast.success(`Kapitel ${ch.nummer} zurückgesetzt.`)
  }

  function toggleFreigabe(chapterId: EarningsKapitelId) {
    if (!plan) return
    const cur = new Set(plan.approvedChapters ?? [])
    if (cur.has(chapterId)) cur.delete(chapterId)
    else cur.add(chapterId)
    const next = { ...plan, approvedChapters: [...cur] }
    setPlan(next)
    persistPlan(next)
  }

  async function kapitelVertonen(chapterIds: EarningsKapitelId[], force = false) {
    if (!plan) return
    const nextPlan = structuredClone(plan)
    const nextUrls = { ...chapterBlobUrls }
    const nextFlags = { ...voiceCacheFlags }

    for (const id of chapterIds) {
      const i = nextPlan.chapters.findIndex((c) => c.id === id)
      if (i < 0) continue
      const ch = nextPlan.chapters[i]!
      if (!ch.scriptText.trim()) continue
      setBusyLabel(`Vertone Kapitel ${ch.nummer}/5 (${ch.titel}) via ElevenLabs…`)
      const res = await fetch('/api/youtube/earnings/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: nextPlan.projectId,
          chapter: ch,
          stability,
          similarity,
          atempo: resolveEarningsTempo(nextPlan.wiedergabeTempo),
          tickerMap: { [nextPlan.ticker]: nextPlan.companyName },
          force,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        chapter?: EarningsChapterPlan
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

    nextPlan.youtubeChapters = computeRemotionYoutubeChapters(nextPlan)
    nextPlan.youtubeMeta.description = aktualisiereEarningsBeschreibung(nextPlan)
    if (!nextPlan.youtubeMeta.titleOptions?.length) nextPlan.youtubeMeta.titleOptions = buildEarningsTitleOptions(nextPlan)
    if (!nextPlan.youtubeMeta.pinnedComment) nextPlan.youtubeMeta.pinnedComment = buildEarningsPinnedComment(nextPlan)

    setChapterBlobUrls(nextUrls)
    setVoiceCacheFlags(nextFlags)
    setPlan(nextPlan)
    setUploadDesc(nextPlan.youtubeMeta.description)
    setPinnedComment(nextPlan.youtubeMeta.pinnedComment ?? '')
    persistPlan(nextPlan)
  }

  async function hookTestSprechen() {
    if (!plan) return
    const ch = plan.chapters[0]
    if (!ch || !ch.scriptText.trim()) {
      toast.error('Bitte zuerst Kapitel 1 schreiben, bevor du den Hook testest.')
      return
    }
    setBusyLabel('Erzeuge 30s Hook-Stimmtest via ElevenLabs…')
    try {
      const res = await fetch('/api/youtube/earnings/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: plan.projectId,
          chapter: ch,
          stability,
          similarity,
          atempo: currentTempo,
          tickerMap: { [plan.ticker]: plan.companyName },
          hookTest: true,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        audioBase64?: string
        audioUrl?: string | null
      }
      if (!res.ok || !j.ok || (!j.audioBase64 && !j.audioUrl)) {
        throw new Error(j.fehler || 'Hook-Test fehlgeschlagen.')
      }
      setHookTestAudioUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
        return j.audioBase64 ? base64ZuMp3Url(j.audioBase64) : j.audioUrl!
      })
      toast.success('Hook-Test bereit.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Hook-Test fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function einzelKapitelMp4Laden(chapterId: EarningsKapitelId) {
    if (!plan) return
    const ch = plan.chapters.find((c) => c.id === chapterId)
    if (!ch) return
    setRenderStatus({ running: true, prozent: 2, phase: `Rendere Kapitel ${ch.nummer} (${ch.titel})…` })
    try {
      const renderPlan = plan
      let activeUrls = chapterBlobUrls
      if (!activeUrls[chapterId]) {
        const restored = await stelleGecachteStimmenWiederHer(renderPlan)
        if (Object.keys(restored).length > 0) activeUrls = { ...activeUrls, ...restored }
      }
      const blob = await rendereEarningsEinzelKapitelImBrowser(
        renderPlan,
        chapterId,
        activeUrls[chapterId] ?? null,
        (p) => setRenderStatus({ running: true, prozent: Math.round(p * 100), phase: `Kapitel ${ch.nummer} Browser-MP4` }),
      )
      const dateiname = `${plan.ticker}-QE-ch0${ch.nummer}.mp4`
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
      const renderPlan = plan
      let activeUrls = chapterBlobUrls
      if (renderPlan.chapters.some((c) => !activeUrls[c.id])) {
        const restored = await stelleGecachteStimmenWiederHer(renderPlan)
        if (Object.keys(restored).length > 0) activeUrls = { ...activeUrls, ...restored }
      }

      const res = await fetch('/api/youtube/earnings/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: renderPlan.projectId, plan: renderPlan }),
      })

      if (res.status === 501) {
        toast('Kein lokaler CLI-Server — rendere Gesamt-MP4 direkt im Browser…')
        const blob = await rendereQuarterlyEarningsImBrowser(renderPlan, activeUrls, (p) =>
          setRenderStatus({ running: true, prozent: Math.round(p * 100), phase: 'Browser-Export (Chrome/Edge)' }),
        )
        const dateiname = `${plan.ticker}-QE.mp4`
        setRenderStatus({ running: false, prozent: 100, dateiname, blob })
        toast.success(`${dateiname} gerendert!`)
        return
      }

      const j = (await res.json()) as { ok?: boolean; fehler?: string; dateiname?: string }
      if (!res.ok || !j.ok || !j.dateiname) throw new Error(j.fehler || 'Render konnte nicht gestartet werden.')

      const dateiname = j.dateiname
      let pollFehler = 0
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000))
        let stRes: Response
        try {
          stRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(dateiname)}`, { cache: 'no-store' })
        } catch (netErr) {
          pollFehler += 1
          if (pollFehler >= 5) throw netErr
          continue
        }
        const st = (await stRes.json().catch(() => ({}))) as {
          status?: 'laeuft' | 'fertig' | 'fehler'
          prozent?: number
          phase?: string
          fehler?: string
        }
        if (st.status === 'fehler') throw new Error(st.fehler || 'Remotion Render fehlgeschlagen.')
        if (!stRes.ok) {
          pollFehler += 1
          if (pollFehler >= 5) throw new Error(st.fehler || `Render-Status fehlgeschlagen (HTTP ${stRes.status}).`)
          continue
        }
        pollFehler = 0
        if (st.status === 'fertig') {
          if (dateiname.startsWith('LAMBDA--')) {
            const dlJsonRes = await fetch(
              `/api/youtube/render?datei=${encodeURIComponent(dateiname)}&download=1&format=json`,
              { cache: 'no-store' },
            )
            const dlJson = (await dlJsonRes.json().catch(() => ({}))) as {
              ok?: boolean
              url?: string
              dateiname?: string
              fehler?: string
            }
            if (!dlJsonRes.ok || !dlJson.ok || !dlJson.url) {
              throw new Error(dlJson.fehler || 'Download-Link für fertige MP4 konnte nicht erstellt werden.')
            }
            const cleanName = dlJson.dateiname || `${plan.ticker}-QE.mp4`
            const a = document.createElement('a')
            a.href = dlJson.url
            a.download = cleanName
            a.style.display = 'none'
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            setRenderStatus({ running: false, prozent: 100, dateiname: cleanName, downloadUrl: dlJson.url })
            toast.success(`${cleanName} fertig gerendert und Download gestartet!`)
            return
          }
          const dlRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(dateiname)}&download=1`)
          if (!dlRes.ok) throw new Error('Fertige MP4 konnte nicht geladen werden.')
          const blob = await dlRes.blob()
          setRenderStatus({ running: false, prozent: 100, dateiname, blob })
          toast.success(`${dateiname} fertig gerendert!`)
          return
        }
        setRenderStatus({ running: true, prozent: st.prozent ?? 10, phase: st.phase || 'Rendering MP4…', dateiname })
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
      toast.success('Quarterly Earnings Video auf YouTube hochgeladen!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload fehlgeschlagen.')
    } finally {
      setUploading(false)
    }
  }

  function downloadMp4() {
    const fileName = renderStatus.dateiname || `${plan?.ticker || 'EARNINGS'}-QE.mp4`
    if (renderStatus.blob) {
      const url = URL.createObjectURL(renderStatus.blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    if (renderStatus.downloadUrl) {
      const a = document.createElement('a')
      a.href = renderStatus.downloadUrl
      a.download = fileName
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    }
  }

  function downloadYoutubeMeta() {
    if (!plan) return
    const synced: EarningsVideoPlan = {
      ...plan,
      youtubeChapters: computeRemotionYoutubeChapters(plan),
      youtubeMeta: {
        ...plan.youtubeMeta,
        title: uploadTitle.trim() || plan.youtubeMeta.title,
        description: uploadDesc,
        pinnedComment,
      },
    }
    const txt = formatYoutubeMetaTxt(synced)
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${plan.ticker}_youtube_meta.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const approvedSet = new Set(plan?.approvedChapters ?? [])
  const currentTempo = resolveEarningsTempo(plan?.wiedergabeTempo)

  return (
    <div className="mt-4 space-y-4">
      {/* 5-Schritte-Leiste (identisch zu Aktienanalyse & Aktienduell) */}
      <div className="flex flex-wrap items-center gap-2">
        {SCHRITTE.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={!plan && s.id !== 'input'}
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
        <button type="button" onClick={demoLaden} className={`${LF_KNOPF} ml-auto`}>
          Demo laden (ASML Q4 2025)
        </button>
      </div>

      {busyLabel && (
        <div className="flex items-center gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400/30 border-t-sky-300" />
          <span>{busyLabel}</span>
        </div>
      )}

      {/* Permanente Projekt- & Kapitel-Steuerleiste (ab Schritt 2) */}
      {plan && schritt !== 'input' && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2.5 text-sm">
          <span className="flex items-center gap-2 font-semibold text-[var(--app-text)]">
            {plan.logoUrl ? (
              <img
                src={plan.logoUrl.startsWith('/') || /^(https?:|data:|blob:)/i.test(plan.logoUrl) ? plan.logoUrl : `/${plan.logoUrl}`}
                alt={plan.companyName}
                className="h-6 w-auto max-w-[54px] rounded bg-white/95 object-contain px-1 py-0.5 shadow-sm"
              />
            ) : (
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: plan.accentColor }} />
            )}
            <span>{plan.ticker}</span>
            <span className="font-mono text-xs text-[var(--app-text-muted)]">{plan.quarterLabel}</span>
            {plan.extraction.guidance.guidanceVerdict && (
              <span className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--app-text-muted)]">
                {plan.extraction.guidance.guidanceVerdict}
              </span>
            )}
            <button
              type="button"
              disabled={logoBusy || Boolean(busyLabel)}
              onClick={() => void ladeFirmenlogoNeu(true)}
              title="Firmenlogo automatisch neu laden"
              className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--app-text-muted)] transition hover:bg-[var(--app-surface-muted)] disabled:opacity-40"
            >
              {logoBusy ? '…' : 'Logo neu'}
            </button>
            <button
              type="button"
              disabled={logoBusy || Boolean(busyLabel)}
              onClick={() => logoUploadInputRef.current?.click()}
              title="Eigenes Firmenlogo (PNG/SVG/WEBP) hochladen"
              className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--app-text-muted)] transition hover:bg-[var(--app-surface-muted)] disabled:opacity-40"
            >
              Logo ↑
            </button>
            <input
              ref={logoUploadInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                if (file.size > 500_000) {
                  toast.error('Logo zu groß (max. 500 KB). Bitte komprimiertes PNG/SVG wählen.')
                  return
                }
                const reader = new FileReader()
                reader.onload = () => {
                  const dataUrl = typeof reader.result === 'string' ? reader.result : null
                  if (!dataUrl) return
                  setPlan((prev) => {
                    if (!prev) return prev
                    const next: EarningsVideoPlan = { ...prev, logoUrl: dataUrl }
                    persistPlan(next)
                    return next
                  })
                  toast.success(`Logo für ${plan.ticker} übernommen.`)
                }
                reader.readAsDataURL(file)
              }}
            />
          </span>

          {/* 5 Kapitel-Pills */}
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
                  {ch.nummer}. {ch.titel.split(':')[0]}
                </button>
              )
            })}
          </div>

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
              value={currentTempo === 1.12 ? '1.12' : currentTempo === 1.1 ? '1.1' : '1'}
              onChange={(e) => {
                const wiedergabeTempo =
                  e.target.value === '1.12' ? (1.12 as const) : e.target.value === '1.1' ? EARNINGS_STANDARD_TEMPO : (1 as const)
                const next = structuredClone(plan)
                next.wiedergabeTempo = wiedergabeTempo
                next.youtubeChapters = computeRemotionYoutubeChapters(next)
                next.youtubeMeta.description = aktualisiereEarningsBeschreibung(next)
                setPlan(next)
                setUploadDesc(next.youtubeMeta.description)
                setDirty(true)
              }}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
              title="Nur beim Rendern bzw. Vorab-atempo."
            >
              <option value="1">1,0×</option>
              <option value="1.1">1,1×</option>
              <option value="1.12">1,12×</option>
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
              if (window.confirm(`${plan.ticker} ${plan.quarterLabel} wirklich aus dem lokalen Speicher entfernen?`)) {
                loescheGespeichertes(plan.projectId)
              }
            }}
          >
            Löschen
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* SCHRITT 1: 2-SPALTEN-INPUT + FRÜHE AFTER-HOURS-REAKTION            */}
      {/* =================================================================== */}
      {schritt === 'input' && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
                1 · Quellen &amp; After-Hours-Kursreaktion (6–8 Min. Analyse · 5 Kapitel)
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Spalte 1: Konsens-Schätzungen · Spalte 2: Aktuelles Quartal (Bericht/Deck/Call) · Bereich 3: Vorquartale als Kontext — oben die ersten Minuten der After-Hours-Kursreaktion.
              </p>
            </div>
          </div>

          <div className="space-y-4 p-5">
            {/* Frühe Kursreaktion & Meta-Leiste */}
            <div className="grid gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/35 p-3.5 sm:grid-cols-6">
              <label className="text-xs text-[var(--app-text-muted)]">
                After-Hours Reaktion (%)
                <input
                  value={stockReactionPct}
                  onChange={(e) => setStockReactionPct(e.target.value)}
                  placeholder="z. B. +6.4 oder -4.2"
                  className={`${LF_FELD} mt-1 font-semibold`}
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Session
                <select
                  value={stockReactionSession}
                  onChange={(e) => setStockReactionSession(e.target.value as typeof stockReactionSession)}
                  className={`${LF_FELD} mt-1`}
                >
                  <option value="After-Hours">After-Hours</option>
                  <option value="Pre-Market">Pre-Market</option>
                  <option value="Intraday">Intraday</option>
                  <option value="Close">Close</option>
                </select>
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Ticker (optional)
                <input
                  value={tickerHint}
                  onChange={(e) => setTickerHint(e.target.value.toUpperCase())}
                  placeholder="z. B. NVDA, ASML"
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Quartal (optional)
                <input
                  value={quarterHint}
                  onChange={(e) => setQuarterHint(e.target.value)}
                  placeholder="z. B. Q4 2025"
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                GAAP / Non-GAAP
                <select
                  value={accountingHint}
                  onChange={(e) => setAccountingHint(e.target.value as AccountingBasis | 'Auto')}
                  className={`${LF_FELD} mt-1`}
                >
                  <option value="Auto">Automatisch</option>
                  <option value="Non-GAAP">Non-GAAP</option>
                  <option value="GAAP">GAAP</option>
                </select>
              </label>
              <div className="text-xs text-[var(--app-text-muted)]">
                Im Depot?
                <div className="mt-1 flex gap-1">
                  {(['auto', 'yes', 'no'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setOwnedChoice(opt)}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs ${
                        ownedChoice === opt
                          ? 'bg-red-600 font-semibold text-white'
                          : 'border border-[var(--app-border)] hover:bg-[var(--app-surface-muted)]'
                      }`}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Ja' : 'Nein'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="text-xs text-[var(--app-text-muted)] sm:col-span-6">
                Kurzer Kontext zur frühen Kursbewegung (optional)
                <input
                  value={stockReactionNote}
                  onChange={(e) => setStockReactionNote(e.target.value)}
                  placeholder="z. B. Erst +5 % nach Beat, dann auf -2 % gedreht wegen schwacher Q1-Guidance"
                  className={`${LF_FELD} mt-1`}
                />
              </label>
            </div>

            {/* Drei Bereiche: Spalte 1 = Schätzungen | Spalte 2 = Aktuelles Quartal | Bereich 3 = Vorquartale (Optional) */}
            <div className="grid gap-4 lg:grid-cols-3">
              {/* SPALTE 1: QUARTALSSCHÄTZUNGEN */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragCol('estimates')
                }}
                onDragLeave={() => setDragCol(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragCol(null)
                  addColumnFiles('estimates', e.dataTransfer.files)
                }}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.items)
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f))
                  if (files.length) addColumnFiles('estimates', files)
                }}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  dragCol === 'estimates'
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">
                      Spalte 1 · Quartalsschätzungen (Konsens)
                    </h3>
                    <span className="rounded-full border border-[var(--app-border)] px-2 py-0.5 text-[11px] text-[var(--app-text-muted)]">
                      Bild · Text · Excel · PDF
                    </span>
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)]">
                    TIKR / FactSet / Yahoo-Screenshots (Strg+V oder Drag&amp;Drop), Excel (`.xlsx`/`.csv`), PDF oder Text hier ablegen.
                  </p>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border)] px-3 py-5 text-center text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                    <span>Schätzungen-Dateien wählen / hierher ziehen (Bilder, .xlsx, .csv, .pdf, .txt)</span>
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,.pdf,application/pdf,.xlsx,.csv,.tsv,.txt,.md"
                      className="hidden"
                      onChange={(e) => {
                        addColumnFiles('estimates', e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>

                  {estimatesFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {estimatesFiles.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            {entry.previewUrl && (
                              <img src={entry.previewUrl} alt="" className="h-8 w-8 rounded object-cover" />
                            )}
                            <span className="truncate text-[var(--app-text)]">
                              {entry.file.name} ({(entry.file.size / 1024).toFixed(0)} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeColumnFile('estimates', entry.id)}
                            className="text-red-400 hover:underline"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <textarea
                  value={estimatesText}
                  onChange={(e) => setEstimatesText(e.target.value)}
                  rows={7}
                  placeholder="Optional: Konsens-Zahlen direkt einfügen (z. B. Q4 Rev Consensus $4.12B, Non-GAAP EPS $3.15, Q1 Rev Consensus $4.25B)…"
                  className={`${LF_FELD} mt-3 font-mono text-xs`}
                />
              </div>

              {/* SPALTE 2: QUARTALSERGEBNISSE, PRÄSENTATION & EARNINGS CALL */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragCol('actuals')
                }}
                onDragLeave={() => setDragCol(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragCol(null)
                  addColumnFiles('actuals', e.dataTransfer.files)
                }}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.items)
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f))
                  if (files.length) addColumnFiles('actuals', files)
                }}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  dragCol === 'actuals'
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">
                      Spalte 2 · Ergebnisse, Präsentation &amp; Call
                    </h3>
                    <span className="rounded-full border border-[var(--app-border)] px-2 py-0.5 text-[11px] text-[var(--app-text-muted)]">
                      PDF · Text · Excel · PPTX
                    </span>
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)]">
                    Press Release / 8-K / 10-Q (`.pdf`), Präsentation (`.pptx`/`.pdf`), Tabellen (`.xlsx`/`.csv`) &amp; Call-Transkript (`.txt`).
                  </p>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border)] px-3 py-5 text-center text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                    <span>Ergebnis-Dateien wählen / hierher ziehen (.pdf, .pptx, .xlsx, .csv, .txt, Bild)</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,application/pdf,.pptx,.xlsx,.csv,.tsv,.txt,.md,.html,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        addColumnFiles('actuals', e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>

                  {actualsFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {actualsFiles.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            {entry.previewUrl && (
                              <img src={entry.previewUrl} alt="" className="h-8 w-8 rounded object-cover" />
                            )}
                            <span className="truncate text-[var(--app-text)]">
                              {entry.file.name} ({(entry.file.size / (1024 * 1024)).toFixed(2)} MB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeColumnFile('actuals', entry.id)}
                            className="text-red-400 hover:underline"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <textarea
                  value={actualsText}
                  onChange={(e) => setActualsText(e.target.value)}
                  rows={7}
                  placeholder="Earnings Call Transkript (Prepared Remarks + Analyst Q&A) und/oder Quartalsbericht-Text hier einfügen…"
                  className={`${LF_FELD} mt-3 font-mono text-xs`}
                />
              </div>

              {/* BEREICH 3: VORQUARTALE (HISTORISCHER KONTEXT & VERLAUF) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragCol('prior_quarters')
                }}
                onDragLeave={() => setDragCol(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragCol(null)
                  addColumnFiles('prior_quarters', e.dataTransfer.files)
                }}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.items)
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f))
                  if (files.length) addColumnFiles('prior_quarters', files)
                }}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  dragCol === 'prior_quarters'
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">
                      Bereich 3 · Vorquartale (Kontext)
                    </h3>
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                      Optional · Read-Only
                    </span>
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)]">
                    Berichte &amp; Earnings Calls der Vorquartale (Q-1 bis Q-3) für QoQ-Verlauf, Tonwechsel &amp; Promise-vs.-Delivery — strikt getrennt von aktuellen Ist-Zahlen.
                  </p>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border)] px-3 py-5 text-center text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                    <span>Vorquartals-Dateien wählen / hierher ziehen (.pdf, .pptx, .xlsx, .txt, Bild)</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,application/pdf,.pptx,.xlsx,.csv,.tsv,.txt,.md,.html,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        addColumnFiles('prior_quarters', e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>

                  {priorQuartersFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {priorQuartersFiles.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            {entry.previewUrl && (
                              <img src={entry.previewUrl} alt="" className="h-8 w-8 rounded object-cover" />
                            )}
                            <span className="truncate text-[var(--app-text)]">
                              {entry.file.name} ({(entry.file.size / 1024).toFixed(0)} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeColumnFile('prior_quarters', entry.id)}
                            className="text-red-400 hover:underline"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <textarea
                  value={priorQuartersText}
                  onChange={(e) => setPriorQuartersText(e.target.value)}
                  rows={7}
                  placeholder="Optional: Vorquartals-Calls, frühere Guidance-Versprechen oder QoQ-Kennzahlen hier einfügen…"
                  className={`${LF_FELD} mt-3 font-mono text-xs`}
                />
              </div>
            </div>

            {/* Hinweise & Direktiven */}
            <div className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/35 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--app-text)]">
                  Hinweise für Analyse, Fokus &amp; Skript (optional)
                </span>
                {autoDetectedNoGm && effectiveExcludeGm && (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
                    Auto-erkannt: Bruttomarge wird weggelassen
                  </span>
                )}
              </div>
              <textarea
                rows={2}
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value.slice(0, 1500))}
                placeholder="z. B. Fokus auf Data-Center-Wachstum vs. CapEx-Anstieg; oder bei Bank/Payment-Aktie ohne Bruttomarge auswerten."
                className={LF_FELD}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={effectiveExcludeGm}
                    onChange={(e) => setExcludeGmOverride(e.target.checked)}
                  />
                  <span>Bruttomarge weglassen (z. B. Banken, Versicherungen, REITs, Zahlungsdienstleister)</span>
                </label>
                <span className="text-[var(--app-text-muted)]">
                  Zero-Math-Garantie: Beat/Miss %, YoY, bps &amp; Net-Cash rechnet der Code deterministisch.
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(busyLabel)}
              onClick={() => void datenExtrahieren()}
              className={LF_KNOPF_PRIMAER}
            >
              Daten extrahieren &amp; Faktenblatt prüfen →
            </button>

            {savedProjects.length > 0 && (
              <div className="border-t border-[var(--app-border)] pt-4">
                <h3 className="mb-2 text-sm font-medium text-[var(--app-text)]">Letzte Earnings-Projekte</h3>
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
                        {p.ticker} · {p.quarterLabel} — {p.companyName}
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

      {/* =================================================================== */}
      {/* SCHRITT 2: FAKTENBLATT & LIVE-VERIFIZIERUNG                         */}
      {/* =================================================================== */}
      {plan && schritt === 'fakten' && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
                2 · Fakten &amp; Buchhaltungs-Check — {plan.companyName} ({plan.ticker}) · {plan.quarterLabel}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Jede Zahl live editierbar — Beat/Miss %, YoY %, Margen-bps, FCF Conversion &amp; Net Cash rechnen deterministisch nach.
              </p>
            </div>
            <button type="button" onClick={() => setSchritt('skript')} className={LF_KNOPF_PRIMAER}>
              Weiter zu Skript (Kapitel-für-Kapitel) →
            </button>
          </div>

          <div className="space-y-5 p-5">
            {qualityGate && (
              <div className="grid gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/35 p-3 sm:grid-cols-3 lg:grid-cols-6">
                {qualityGate.checks.map((c) => (
                  <div key={c.id} className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{c.label}</span>
                      <span className={c.severity === 'ok' ? 'text-emerald-400' : c.severity === 'error' ? 'text-red-400' : 'text-amber-300'}>
                        {c.severity === 'ok' ? '✓' : c.severity === 'error' ? '✕' : '!'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--app-text-muted)]">{c.detail}</div>
                  </div>
                ))}
              </div>
            )}

            {plan.extraction.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-semibold">Grounding- &amp; Einheiten-Hinweise:</p>
                <ul className="mt-1 list-disc pl-4">
                  {plan.extraction.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Kopfdaten */}
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="text-xs text-[var(--app-text-muted)]">
                Ticker / Quartal
                <input
                  value={`${plan.extraction.ticker} · ${plan.extraction.quarterLabel}`}
                  onChange={(e) => {
                    const [t, ...rest] = e.target.value.split('·')
                    updateExtraction((d) => {
                      d.ticker = (t || d.ticker).trim().toUpperCase()
                      if (rest.length) d.quarterLabel = rest.join('·').trim()
                    })
                  }}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Kursreaktion % ({plan.extraction.stockReactionSession})
                <input
                  type="number"
                  step="0.1"
                  value={plan.extraction.stockReactionPct ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value)
                    updateExtraction((d) => {
                      d.stockReactionPct = v != null && Number.isFinite(v) ? v : null
                    })
                  }}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Währung / Sektor
                <input
                  value={`${plan.extraction.currency}${plan.extraction.sector ? ` · ${plan.extraction.sector}` : ''}`}
                  onChange={(e) => {
                    const [ccy, ...sec] = e.target.value.split('·')
                    updateExtraction((d) => {
                      d.currency = (ccy || 'USD').trim().toUpperCase()
                      if (sec.length) d.sector = sec.join('·').trim()
                    })
                  }}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={Boolean(plan.extraction.excludeGrossMargin || plan.extraction.directives?.excludeGrossMargin)}
                    onChange={(e) => {
                      const checked = e.target.checked
                      updateExtraction((d) => {
                        d.excludeGrossMargin = checked
                        d.directives = { ...(d.directives ?? {}), excludeGrossMargin: checked }
                      })
                    }}
                  />
                  <span>Bruttomarge ausblenden</span>
                </label>
              </div>
              <label className="text-xs text-[var(--app-text-muted)] sm:col-span-4">
                Market Takeaway (Warum bewegt sich die Aktie?)
                <input
                  value={plan.extraction.stockReactionSummary}
                  onChange={(e) => updateExtraction((d) => { d.stockReactionSummary = e.target.value })}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
            </div>

            {/* Headline Consensus vs. Actual */}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-[var(--app-text)]">1. Headline-Zahlen: Consensus vs. Actual</h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]">
                    <tr>
                      <th className="px-3 py-2">Metrik</th>
                      <th className="px-3 py-2">Basis</th>
                      <th className="px-3 py-2">Consensus</th>
                      <th className="px-3 py-2">Actual</th>
                      <th className="px-3 py-2">Prior Year</th>
                      <th className="px-3 py-2">Delta / YoY</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Grounding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.extraction.headlineMetrics.map((m, idx) => (
                      <tr key={m.id} className="border-t border-[var(--app-border)]">
                        <td className="px-3 py-2 font-medium text-[var(--app-text)]">
                          {m.label}
                          <div className="mt-0.5 max-w-xs truncate text-[10px] italic text-[var(--app-text-muted)]">„{m.evidenceQuote}“</div>
                        </td>
                        <td className="px-3 py-2 text-[var(--app-text-muted)]">{m.accountingBasis}</td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            value={m.consensusValue ?? ''}
                            onChange={(e) => {
                              const v = e.target.value === '' ? null : Number(e.target.value)
                              updateExtraction((d) => { d.headlineMetrics[idx]!.consensusValue = v != null && Number.isFinite(v) ? v : null })
                            }}
                            className={`${LF_FELD} w-28 py-1 text-xs`}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            value={m.actualValue ?? ''}
                            onChange={(e) => {
                              const v = e.target.value === '' ? null : Number(e.target.value)
                              updateExtraction((d) => { d.headlineMetrics[idx]!.actualValue = v != null && Number.isFinite(v) ? v : null })
                            }}
                            className={`${LF_FELD} w-28 py-1 text-xs font-semibold`}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            value={m.priorYearValue ?? ''}
                            onChange={(e) => {
                              const v = e.target.value === '' ? null : Number(e.target.value)
                              updateExtraction((d) => { d.headlineMetrics[idx]!.priorYearValue = v != null && Number.isFinite(v) ? v : null })
                            }}
                            className={`${LF_FELD} w-28 py-1 text-xs`}
                          />
                        </td>
                        <td className="px-3 py-2 font-mono">
                          <div>{m.deltaDisplay}</div>
                          <div className="text-[11px] text-[var(--app-text-muted)]">{m.yoyDisplay ?? '—'}</div>
                        </td>
                        <td className="px-3 py-2"><StatusBadge status={m.status} /></td>
                        <td className="px-3 py-2"><GroundingBadge status={m.groundingStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Focus KPIs & Segmente */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold text-[var(--app-text)]">2. Kursbewegende Focus-KPIs</h3>
                <div className="space-y-2">
                  {plan.extraction.focusKpis.map((k, idx) => (
                    <div key={k.id} className="rounded-xl border border-[var(--app-border)] p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          value={k.name}
                          onChange={(e) => updateExtraction((d) => { d.focusKpis[idx]!.name = e.target.value })}
                          className={`${LF_FELD} py-1 text-xs font-semibold`}
                        />
                        <GroundingBadge status={k.groundingStatus} />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="text-[11px] text-[var(--app-text-muted)]">
                          Actual ({k.actualDisplay})
                          <input
                            type="number"
                            step="any"
                            value={k.actualValue ?? ''}
                            onChange={(e) => updateExtraction((d) => { d.focusKpis[idx]!.actualValue = e.target.value === '' ? null : Number(e.target.value) })}
                            className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                          />
                        </label>
                        <label className="text-[11px] text-[var(--app-text-muted)]">
                          Prior ({k.yoyDisplay ?? '—'})
                          <input
                            type="number"
                            step="any"
                            value={k.priorYearValue ?? ''}
                            onChange={(e) => updateExtraction((d) => { d.focusKpis[idx]!.priorYearValue = e.target.value === '' ? null : Number(e.target.value) })}
                            className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                          />
                        </label>
                        <label className="text-[11px] text-[var(--app-text-muted)]">
                          Consensus
                          <input
                            type="number"
                            step="any"
                            value={k.consensusValue ?? ''}
                            onChange={(e) => updateExtraction((d) => { d.focusKpis[idx]!.consensusValue = e.target.value === '' ? null : Number(e.target.value) })}
                            className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                          />
                        </label>
                      </div>
                      <input
                        value={k.whyItMovesStock}
                        onChange={(e) => updateExtraction((d) => { d.focusKpis[idx]!.whyItMovesStock = e.target.value })}
                        className={`${LF_FELD} py-1 text-xs`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-[var(--app-text)]">3. Segmente &amp; Umsatzmix</h3>
                <div className="space-y-2">
                  {(plan.extraction.segments ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--app-border)] p-4 text-xs text-[var(--app-text-muted)]">
                      Keine separaten Segmente extrahiert — Kapitel 2 fokussiert sich auf Focus-KPIs &amp; Pull-Forward-Check.
                    </div>
                  ) : (
                    (plan.extraction.segments ?? []).map((seg, idx) => (
                      <div key={seg.id} className="rounded-xl border border-[var(--app-border)] p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            value={seg.name}
                            onChange={(e) => updateExtraction((d) => { if (d.segments?.[idx]) d.segments[idx]!.name = e.target.value })}
                            className={`${LF_FELD} py-1 text-xs font-semibold`}
                          />
                          <span className="shrink-0 font-mono text-[11px] text-emerald-300">
                            {seg.actualDisplay} · {seg.sharePct != null ? `${seg.sharePct.toFixed(1)}%` : '—'} · {seg.yoyDisplay ?? '—'}
                          </span>
                          <GroundingBadge status={seg.groundingStatus} />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[11px] text-[var(--app-text-muted)]">
                            Actual
                            <input
                              type="number"
                              step="any"
                              value={seg.actualValue ?? ''}
                              onChange={(e) => updateExtraction((d) => { if (d.segments?.[idx]) d.segments[idx]!.actualValue = e.target.value === '' ? null : Number(e.target.value) })}
                              className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                            />
                          </label>
                          <label className="text-[11px] text-[var(--app-text-muted)]">
                            Prior Year
                            <input
                              type="number"
                              step="any"
                              value={seg.priorYearValue ?? ''}
                              onChange={(e) => updateExtraction((d) => { if (d.segments?.[idx]) d.segments[idx]!.priorYearValue = e.target.value === '' ? null : Number(e.target.value) })}
                              className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                            />
                          </label>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Margen, Forensik & Bilanz */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-[var(--app-border)] p-3.5 text-xs space-y-2">
                <h3 className="text-sm font-semibold text-[var(--app-text)]">4. Margen (bps), FCF &amp; CapEx</h3>
                {plan.extraction.marginCashflow.margins.map((m, idx) => (
                  <div key={m.id} className="grid grid-cols-4 items-center gap-2">
                    <span className="font-medium text-[var(--app-text)]">{m.label}</span>
                    <input
                      type="number"
                      step="0.1"
                      value={m.actualPct ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.marginCashflow.margins[idx]!.actualPct = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} py-1 text-xs`}
                      placeholder="Actual %"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={m.priorYearPct ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.marginCashflow.margins[idx]!.priorYearPct = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} py-1 text-xs`}
                      placeholder="Prior %"
                    />
                    <span className="font-mono text-[var(--app-text-muted)]">{m.diffBpsDisplay ?? '—'}</span>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--app-border)]">
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    FCF ($M)
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.marginCashflow.fcfActualM ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.marginCashflow.fcfActualM = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    CapEx ($M)
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.marginCashflow.capexActualM ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.marginCashflow.capexActualM = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                </div>

                {/* Forensik & Bilanz */}
                <div className="space-y-2 border-t border-[var(--app-border)] pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--app-text-muted)]">
                    <span>Forensik &amp; Bilanz</span>
                    <span className="font-mono">
                      FCF Conv.: {plan.extraction.forensicQuality?.cashConversion.fcfConversionPct ?? '—'}% · Net Cash:{' '}
                      {plan.extraction.balanceSheet?.netCashM != null ? `${plan.extraction.balanceSheet.netCashM}M` : '—'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="text-[11px] text-[var(--app-text-muted)]">
                      Buybacks ($M)
                      <input
                        type="number"
                        step="any"
                        value={plan.extraction.forensicQuality?.capitalAllocation.buybacksM ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          updateExtraction((d) => {
                            if (!d.forensicQuality) return
                            d.forensicQuality.capitalAllocation.buybacksM = v != null && Number.isFinite(v) ? v : null
                          })
                        }}
                        className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      />
                    </label>
                    <label className="text-[11px] text-[var(--app-text-muted)]">
                      SBC ($M)
                      <input
                        type="number"
                        step="any"
                        value={plan.extraction.forensicQuality?.capitalAllocation.sbcM ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          updateExtraction((d) => {
                            if (!d.forensicQuality) return
                            d.forensicQuality.capitalAllocation.sbcM = v != null && Number.isFinite(v) ? v : null
                          })
                        }}
                        className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      />
                    </label>
                    <label className="text-[11px] text-[var(--app-text-muted)]">
                      Shares YoY (%)
                      <input
                        type="number"
                        step="0.1"
                        value={plan.extraction.forensicQuality?.capitalAllocation.dilutedShareCountYoYPct ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          updateExtraction((d) => {
                            if (!d.forensicQuality) return
                            d.forensicQuality.capitalAllocation.dilutedShareCountYoYPct = v != null && Number.isFinite(v) ? v : null
                          })
                        }}
                        className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      />
                    </label>
                    <label className="text-[11px] text-[var(--app-text-muted)]">
                      Cash ($M)
                      <input
                        type="number"
                        step="any"
                        value={plan.extraction.balanceSheet?.cashM ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          updateExtraction((d) => {
                            const bs = d.balanceSheet ?? {
                              cashM: null,
                              debtM: null,
                              netCashM: null,
                              summary: '',
                              sourceDoc: 'user_text' as const,
                              evidenceQuote: 'Manual edit in Step 2',
                              groundingStatus: 'verified' as const,
                            }
                            bs.cashM = v != null && Number.isFinite(v) ? v : null
                            d.balanceSheet = bs
                          })
                        }}
                        className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      />
                    </label>
                    <label className="text-[11px] text-[var(--app-text-muted)]">
                      Debt ($M)
                      <input
                        type="number"
                        step="any"
                        value={plan.extraction.balanceSheet?.debtM ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          updateExtraction((d) => {
                            const bs = d.balanceSheet ?? {
                              cashM: null,
                              debtM: null,
                              netCashM: null,
                              summary: '',
                              sourceDoc: 'user_text' as const,
                              evidenceQuote: 'Manual edit in Step 2',
                              groundingStatus: 'verified' as const,
                            }
                            bs.debtM = v != null && Number.isFinite(v) ? v : null
                            d.balanceSheet = bs
                          })
                        }}
                        className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      />
                    </label>
                  </div>
                  {plan.extraction.forensicQuality && (
                    <div className="space-y-1.5">
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--app-text)]">
                        <input
                          type="checkbox"
                          checked={plan.extraction.forensicQuality.pullForward.detected}
                          onChange={(e) => {
                            const checked = e.target.checked
                            updateExtraction((d) => {
                              if (d.forensicQuality) d.forensicQuality.pullForward.detected = checked
                            })
                          }}
                        />
                        <span>Pull-Forward / Vorzieheffekte erkannt</span>
                      </label>
                      <input
                        value={plan.extraction.forensicQuality.earningsQuality.summary}
                        onChange={(e) => {
                          const val = e.target.value
                          updateExtraction((d) => {
                            if (d.forensicQuality) d.forensicQuality.earningsQuality.summary = val
                          })
                        }}
                        className={`${LF_FELD} py-1 text-xs`}
                        placeholder="Earnings Quality Summary (Clean / One-Offs / FX)"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--app-border)] p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--app-text)]">5. Guidance, Forward Multiple &amp; Guardrails</h3>
                  <select
                    value={plan.extraction.guidance.guidanceStatus ?? 'NUMERIC_RANGE'}
                    onChange={(e) => {
                      const val = e.target.value as 'NUMERIC_RANGE' | 'QUALITATIVE_ONLY' | 'NOT_PROVIDED'
                      updateExtraction((d) => { d.guidance.guidanceStatus = val })
                    }}
                    className={`${LF_FELD} w-auto py-1 text-[11px]`}
                  >
                    <option value="NUMERIC_RANGE">NUMERIC_RANGE</option>
                    <option value="QUALITATIVE_ONLY">QUALITATIVE_ONLY</option>
                    <option value="NOT_PROVIDED">NOT_PROVIDED</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    NQ Guide Low
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.guidanceLow ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.guidanceLow = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    NQ Guide High
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.guidanceHigh ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.guidanceHigh = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    NQ Consensus ({plan.extraction.guidance.deltaDisplay ?? '—'})
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.consensusValue ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.consensusValue = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    FY Guide Low
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.fullYearLow ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.fullYearLow = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    FY Guide High
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.fullYearHigh ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.fullYearHigh = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    FY Consensus ({plan.extraction.guidance.fullYearDeltaDisplay ?? '—'})
                    <input
                      type="number"
                      step="any"
                      value={plan.extraction.guidance.fullYearConsensus ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.fullYearConsensus = e.target.value === '' ? null : Number(e.target.value) })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    Multiple Label
                    <input
                      value={plan.extraction.guidance.forwardMultipleLabel ?? ''}
                      onChange={(e) => updateExtraction((d) => { d.guidance.forwardMultipleLabel = e.target.value || null })}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                      placeholder="z. B. NTM P/E"
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    Multiple Wert (x)
                    <input
                      type="number"
                      step="0.1"
                      value={plan.extraction.guidance.forwardMultipleValue ?? ''}
                      onChange={(e) => {
                        const v = e.target.value === '' ? null : Number(e.target.value)
                        updateExtraction((d) => { d.guidance.forwardMultipleValue = v != null && Number.isFinite(v) ? v : null })
                      }}
                      className={`${LF_FELD} mt-0.5 py-1 text-xs`}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={plan.extraction.guidance.thesisIntactIf[0] ?? ''}
                    onChange={(e) => updateExtraction((d) => { d.guidance.thesisIntactIf[0] = e.target.value })}
                    className={`${LF_FELD} py-1 text-xs`}
                    placeholder="Thesis intact 1"
                  />
                  <input
                    value={plan.extraction.guidance.warningSignIf[0] ?? ''}
                    onChange={(e) => updateExtraction((d) => { d.guidance.warningSignIf[0] = e.target.value })}
                    className={`${LF_FELD} py-1 text-xs`}
                    placeholder="Warning sign 1"
                  />
                  <input
                    value={plan.extraction.guidance.thesisIntactIf[1] ?? ''}
                    onChange={(e) => updateExtraction((d) => { d.guidance.thesisIntactIf[1] = e.target.value })}
                    className={`${LF_FELD} py-1 text-xs`}
                    placeholder="Thesis intact 2"
                  />
                  <input
                    value={plan.extraction.guidance.warningSignIf[1] ?? ''}
                    onChange={(e) => updateExtraction((d) => { d.guidance.warningSignIf[1] = e.target.value })}
                    className={`${LF_FELD} py-1 text-xs`}
                    placeholder="Warning sign 2"
                  />
                </div>
              </div>
            </div>

            {/* 6. Call & Q&A Decoder */}
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--app-text)]">6. Call &amp; Q&amp;A Decoder</h3>
                {plan.extraction.hasTranscript === false && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                    Ohne Transkript (Release-Signale)
                  </span>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {plan.extraction.callInsights.map((c, idx) => (
                  <div key={c.id} className="space-y-2 rounded-xl border border-[var(--app-border)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-sky-300">{c.speakerRole}</span>
                      <GroundingBadge status={c.groundingStatus} />
                    </div>
                    <input
                      value={c.topic}
                      onChange={(e) => updateExtraction((d) => { d.callInsights[idx]!.topic = e.target.value })}
                      className={`${LF_FELD} py-1 text-xs font-semibold`}
                      placeholder="Topic"
                    />
                    <textarea
                      rows={2}
                      value={c.takeaway}
                      onChange={(e) => updateExtraction((d) => { d.callInsights[idx]!.takeaway = e.target.value })}
                      className={`${LF_FELD} py-1 text-xs`}
                      placeholder="Takeaway"
                    />
                    <input
                      value={c.verbatimQuote}
                      onChange={(e) => updateExtraction((d) => { d.callInsights[idx]!.verbatimQuote = e.target.value })}
                      className={`${LF_FELD} py-1 text-[11px] italic`}
                      placeholder="Verbatim Quote"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* 7. Vorquartals-Kontext (Bereich 3) */}
            {plan.extraction.priorQuarterContext && (
              <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--app-text)]">
                    7. Vorquartals-Kontext — Verlauf, Promise-vs.-Delivery &amp; Tonwechsel
                  </h3>
                  {plan.extraction.priorQuarterContext.quartersIncluded.length > 0 && (
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] text-amber-300">
                      {plan.extraction.priorQuarterContext.quartersIncluded.join(' · ')}
                    </span>
                  )}
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    Sequentieller Trend (QoQ)
                    <textarea
                      rows={2}
                      value={plan.extraction.priorQuarterContext.sequentialTrendSummary}
                      onChange={(e) =>
                        updateExtraction((d) => {
                          if (d.priorQuarterContext) d.priorQuarterContext.sequentialTrendSummary = e.target.value
                        })
                      }
                      className={`${LF_FELD} mt-1 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    Guidance Track Record
                    <textarea
                      rows={2}
                      value={plan.extraction.priorQuarterContext.guidanceTrackRecord ?? ''}
                      onChange={(e) =>
                        updateExtraction((d) => {
                          if (d.priorQuarterContext) d.priorQuarterContext.guidanceTrackRecord = e.target.value || null
                        })
                      }
                      className={`${LF_FELD} mt-1 py-1 text-xs`}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--app-text-muted)]">
                    Tonwechsel im Management-Call
                    <textarea
                      rows={2}
                      value={plan.extraction.priorQuarterContext.toneShiftNote ?? ''}
                      onChange={(e) =>
                        updateExtraction((d) => {
                          if (d.priorQuarterContext) d.priorQuarterContext.toneShiftNote = e.target.value || null
                        })
                      }
                      className={`${LF_FELD} mt-1 py-1 text-xs`}
                    />
                  </label>
                </div>

                {plan.extraction.priorQuarterContext.promiseVsDelivery.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-semibold text-[var(--app-text)]">Promise vs. Delivery</div>
                    <div className="grid gap-2 md:grid-cols-3">
                      {plan.extraction.priorQuarterContext.promiseVsDelivery.map((p, idx) => (
                        <div key={p.id} className="space-y-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              value={p.priorQuarterLabel}
                              onChange={(e) =>
                                updateExtraction((d) => {
                                  if (d.priorQuarterContext?.promiseVsDelivery[idx]) {
                                    d.priorQuarterContext.promiseVsDelivery[idx]!.priorQuarterLabel = e.target.value
                                  }
                                })
                              }
                              className={`${LF_FELD} w-24 py-0.5 text-[11px] font-mono`}
                            />
                            <select
                              value={p.deliveryStatus}
                              onChange={(e) =>
                                updateExtraction((d) => {
                                  if (d.priorQuarterContext?.promiseVsDelivery[idx]) {
                                    d.priorQuarterContext.promiseVsDelivery[idx]!.deliveryStatus =
                                      e.target.value as PriorQuarterPromiseStatus
                                  }
                                })
                              }
                              className={`${LF_FELD} w-auto py-0.5 text-[11px]`}
                            >
                              <option value="DELIVERED">DELIVERED</option>
                              <option value="PARTIAL">PARTIAL</option>
                              <option value="MISSED">MISSED</option>
                              <option value="IN_PROGRESS">IN_PROGRESS</option>
                            </select>
                            <GroundingBadge status={p.groundingStatus} />
                          </div>
                          <input
                            value={p.promise}
                            onChange={(e) =>
                              updateExtraction((d) => {
                                if (d.priorQuarterContext?.promiseVsDelivery[idx]) {
                                  d.priorQuarterContext.promiseVsDelivery[idx]!.promise = e.target.value
                                }
                              })
                            }
                            className={`${LF_FELD} py-1 text-xs font-semibold`}
                            placeholder="Früheres Versprechen"
                          />
                          <textarea
                            rows={2}
                            value={p.outcomeDetail}
                            onChange={(e) =>
                              updateExtraction((d) => {
                                if (d.priorQuarterContext?.promiseVsDelivery[idx]) {
                                  d.priorQuarterContext.promiseVsDelivery[idx]!.outcomeDetail = e.target.value
                                }
                              })
                            }
                            className={`${LF_FELD} py-1 text-xs`}
                            placeholder="Ergebnis heute"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {plan.extraction.priorQuarterContext.priorQuarterTrajectory.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]">
                        <tr>
                          <th className="px-2.5 py-1.5">Vorquartal</th>
                          <th className="px-2.5 py-1.5">Umsatz</th>
                          <th className="px-2.5 py-1.5">EPS</th>
                          <th className="px-2.5 py-1.5">Op. Marge</th>
                          <th className="px-2.5 py-1.5">Key KPI</th>
                          <th className="px-2.5 py-1.5">Grounding</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plan.extraction.priorQuarterContext.priorQuarterTrajectory.map((t, idx) => (
                          <tr key={`${t.quarterLabel}-${idx}`} className="border-t border-[var(--app-border)]">
                            <td className="px-2.5 py-1 font-mono font-semibold text-[var(--app-text)]">{t.quarterLabel}</td>
                            <td className="px-2.5 py-1">{t.revenueDisplay ?? '—'}</td>
                            <td className="px-2.5 py-1">{t.epsDisplay ?? '—'}</td>
                            <td className="px-2.5 py-1">{t.operatingMarginPct != null ? `${t.operatingMarginPct.toFixed(1)}%` : '—'}</td>
                            <td className="px-2.5 py-1 text-[var(--app-text-muted)]">{t.keyKpiSummary ?? '—'}</td>
                            <td className="px-2.5 py-1"><GroundingBadge status={t.groundingStatus} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Gruppiertes Faktenblatt */}
            <div className="space-y-3">
              {groupFacts(plan.extraction.facts).map((g) => (
                <div key={g.titel}>
                  <h4 className="mb-1 text-xs font-semibold text-[var(--app-text-muted)]">{g.titel}</h4>
                  <div className="overflow-x-auto rounded-lg border border-[var(--app-border)]">
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {g.items.map((f) => (
                          <tr key={f.id} className="border-t border-[var(--app-border)] first:border-0">
                            <td className="px-2.5 py-1 font-mono text-[11px] text-[var(--app-text-muted)]">{f.id}</td>
                            <td className="px-2.5 py-1 text-[var(--app-text)]">{f.label}</td>
                            <td className="px-2.5 py-1 font-semibold text-[var(--app-text)]">{f.text}</td>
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

      {/* =================================================================== */}
      {/* SCHRITT 3: SKRIPT (KAPITEL-FÜR-KAPITEL + CHAT-UMSCHREIBEN)          */}
      {/* =================================================================== */}
      {plan && schritt === 'skript' && activeChapter && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
              3 · Skript — Kapitel {activeChapter.nummer}/5: {activeChapter.titel}
            </h2>
            <span className="font-mono text-xs text-[var(--app-text-muted)]">
              Gesamt: {totalWords} / {EARNINGS_WORT_BUDGET.gesamtMin}–{EARNINGS_WORT_BUDGET.gesamtMax} Wörter (~{planValidation?.estimatedMinutes ?? 0} Min.)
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
              <div className="space-y-3 rounded-xl border border-dashed border-[var(--app-border)] p-6 text-center">
                <p className="text-sm text-[var(--app-text-muted)]">
                  Für Kapitel {activeChapter.nummer} („{activeChapter.titel}“, Ziel {activeChapter.targetWords[0]}–{activeChapter.targetWords[1]} Wörter) liegt noch kein Skript vor.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => void schreibeKapitel(activeChapter.id)}
                    className={LF_KNOPF_PRIMAER}
                  >
                    Kapitel {activeChapter.nummer} schreiben
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => void schreibeAlleOffenenKapitel()}
                    className={LF_KNOPF}
                  >
                    Alle 5 Kapitel automatisch schreiben
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={chatInput[activeChapter.id] ?? ''}
                    onChange={(e) => setChatInput((m) => ({ ...m, [activeChapter.id]: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && void kapitelPerChatUmschreiben(activeChapter.id)}
                    placeholder="Dieses Kapitel per Chat ändern (z. B. ‚Noch spannender einsteigen und mehr Fokus auf CapEx‘)…"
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
                        next.chapters[idx]!.ttsText = formatiereEarningsFuerElevenLabs(txt)
                        next.chapters[idx]!.wordCount = zaehleEarningsWoerter(txt)
                      }
                      return next
                    })
                  }}
                  className={`${LF_FELD} text-sm leading-relaxed`}
                />

                {showTtsPreview && (() => {
                  const cleanLiveTts = formatiereEarningsFuerElevenLabs(activeChapter.scriptText)
                  const ttsIssues = pruefeEarningsTtsSanity(cleanLiveTts)
                  return (
                    <div className="space-y-1.5 rounded-xl border border-[var(--app-border)] bg-black/25 p-3 text-xs">
                      <div className="flex items-center justify-between font-semibold">
                        <span>ElevenLabs TTS-Text</span>
                        <span className={ttsIssues.length === 0 ? 'text-emerald-400' : 'text-amber-300'}>
                          {ttsIssues.length === 0
                            ? '✓ Alle Zahlen/Abkürzungen sauber'
                            : `${ttsIssues.length} TTS-Hinweise`}
                        </span>
                      </div>
                      <p className="leading-relaxed text-[var(--app-text-muted)]">{cleanLiveTts}</p>
                    </div>
                  )
                })()}

                {activeChapterCheck && (activeChapterCheck.errors.length > 0 || activeChapterCheck.warnings.length > 0) && (
                  <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    {activeChapterCheck.errors.map((e, i) => (
                      <div key={`err-${i}`} className="font-semibold text-red-300">ERR: {e}</div>
                    ))}
                    {activeChapterCheck.warnings.map((w, i) => (
                      <div key={`warn-${i}`} className="text-amber-200">WARN: {w}</div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-[var(--app-border)] p-3">
                  <div className="mb-2 text-xs font-semibold text-[var(--app-text)]">
                    Visual Beats ({activeChapter.beats.length}) — Voice-to-Visual Synchronisation
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {activeChapter.beats.map((b) => {
                      const hit = activeChapter.scriptText.toLowerCase().includes(b.anchorPhrase.trim().toLowerCase())
                      return (
                        <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                          <div className="truncate">
                            <span className={hit ? 'mr-1.5 text-emerald-400' : 'mr-1.5 text-red-400'}>{hit ? '✓' : '✕'}</span>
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

                <div className="flex flex-wrap justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleFreigabe(activeChapter.id)}
                    className={approvedSet.has(activeChapter.id) ? LF_KNOPF : LF_KNOPF_PRIMAER}
                  >
                    {approvedSet.has(activeChapter.id) ? 'Freigabe zurücknehmen' : '✓ Kapitel freigeben'}
                  </button>
                  {activeChapter.nummer < 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextId = (EARNINGS_KAPITEL_IDS as readonly EarningsKapitelId[])[activeChapter.nummer]
                        if (nextId) updatePlanState((p) => ({ ...p, activeChapterId: nextId }), false)
                      }}
                      className={LF_KNOPF}
                    >
                      Nächstes Kapitel ({activeChapter.nummer + 1}/5) →
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* SCHRITT 4: STIMME (ELEVENLABS HASH-CACHE + CLOUD-RESTORE)           */}
      {/* =================================================================== */}
      {plan && schritt === 'stimme' && activeChapter && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-5 py-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
              4 · Stimme — Kapitel {activeChapter.nummer}/5: {activeChapter.titel}
            </h2>
            <button
              type="button"
              disabled={Boolean(busyLabel) || !stimmeKonfiguriert || !plan.chapters[0]?.scriptText.trim()}
              onClick={() => void hookTestSprechen()}
              className={`${LF_KNOPF} ml-auto`}
            >
              Hook testen (~30s)
            </button>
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
              className={LF_KNOPF}
            >
              Alle fehlenden sprechen
            </button>
            <button type="button" onClick={() => setSchritt('video')} className={LF_KNOPF_PRIMAER}>
              Weiter zu Video &amp; Vorschau →
            </button>
          </div>

          <div className="space-y-4 p-5">
            <div className="space-y-2 rounded-xl border border-[var(--app-border)] p-4">
              <p className="text-[11px] text-[var(--app-text-muted)]">
                Eleven v4 · Default 0.35 / 0.72 · Speaker Boost aktiv (Audio-Tags steuern Prosodie)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-[var(--app-text-muted)]">
                  Stabilität (0.30–0.42) <span className="font-mono">{stability.toFixed(2)}</span>
                  <input
                    type="range"
                    min={ELEVENLABS_V4_STABILITY_MIN}
                    max={ELEVENLABS_V4_STABILITY_MAX}
                    step={0.01}
                    value={stability}
                    onChange={(e) => setStability(Number(e.target.value))}
                    className="mt-1 block w-full accent-red-500"
                  />
                </label>
                <label className="text-xs text-[var(--app-text-muted)]">
                  Ähnlichkeit <span className="font-mono">{similarity.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0.5}
                    max={0.95}
                    step={0.01}
                    value={similarity}
                    onChange={(e) => setSimilarity(Number(e.target.value))}
                    className="mt-1 block w-full accent-red-500"
                  />
                </label>
              </div>
              {hookTestAudioUrl && (
                <div className="pt-2">
                  <div className="mb-1 text-[11px] font-medium text-[var(--app-text-muted)]">Hook-Test (~30s)</div>
                  <audio controls src={hookTestAudioUrl} className="w-full" />
                </div>
              )}
            </div>

            {!activeChapter.scriptText.trim() ? (
              <p className="text-sm text-[var(--app-text-muted)]">
                Dieses Kapitel hat noch kein Skript. Wechsle zu <strong>3 · Skript</strong> oder klicke oben auf „Kapitel {activeChapter.nummer} schreiben“.
              </p>
            ) : (
              <div className="space-y-3 rounded-xl border border-[var(--app-border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--app-text)]">
                    TTS-Sprechtext ({activeChapter.wordCount} Wörter · Dauer {formatDauerMs(activeChapter.durationMs, currentTempo)})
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

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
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
                    <div className="truncate font-semibold text-[var(--app-text)]">{ch.nummer}. {ch.titel}</div>
                    <div className={voiced ? 'text-emerald-400' : needsRevoice ? 'text-amber-300' : 'text-[var(--app-text-muted)]'}>
                      {voiced
                        ? `✓ Vertont (${formatDauerMs(ch.durationMs, currentTempo)})`
                        : voiceRestoreRunning && ch.audioPath
                          ? 'Lade Stimme aus Cloud…'
                          : needsRevoice
                            ? 'Stimme fehlt (neu sprechen)'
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

      {/* =================================================================== */}
      {/* SCHRITT 5: VIDEO, VORSCHAU, MUSIK, RENDER & YOUTUBE UPLOAD          */}
      {/* =================================================================== */}
      {plan && schritt === 'video' && (
        <div className="space-y-6">
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center gap-3 px-5 py-3">
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">5 · Vorschau &amp; Render</h2>

              <label className="flex items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
                Depot:
                <select
                  value={plan.owned === true ? 'ja' : plan.owned === false ? 'nein' : ''}
                  onChange={(e) =>
                    updatePlanState((p) => ({
                      ...p,
                      owned: e.target.value === 'ja' ? true : e.target.value === 'nein' ? false : null,
                    }))
                  }
                  className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
                >
                  <option value="">Offen</option>
                  <option value="ja">Im Depot</option>
                  <option value="nein">Nicht im Depot</option>
                </select>
              </label>

              <label className="flex items-center gap-1 text-xs text-[var(--app-text-muted)]">
                <input
                  type="color"
                  value={plan.accentColor}
                  onChange={(e) => updatePlanState((p) => ({ ...p, accentColor: e.target.value.toUpperCase() }))}
                  className="h-5 w-6 cursor-pointer rounded border border-[var(--app-border)] bg-transparent"
                />
                <span className="font-mono" style={{ color: plan.accentColor }}>{plan.ticker}</span>
              </label>

              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                100 % Clean Voice · -15 LUFS
              </span>

              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('chapter')}
                  className={`rounded-lg px-2.5 py-1 text-xs ${
                    previewMode === 'chapter' ? 'bg-sky-500 font-semibold text-slate-950' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
                >
                  Aktives Kapitel
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('full')}
                  className={`rounded-lg px-2.5 py-1 text-xs ${
                    previewMode === 'full' ? 'bg-sky-500 font-semibold text-slate-950' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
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
              <EarningsPreview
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
                {(renderStatus.blob || renderStatus.downloadUrl) && (
                  <button type="button" onClick={downloadMp4} className={LF_KNOPF_PRIMAER}>
                    Gesamt-MP4 herunterladen
                  </button>
                )}
                <button type="button" onClick={downloadYoutubeMeta} className={LF_KNOPF}>
                  youtube_meta.txt speichern
                </button>
              </div>

              <div className="space-y-2 pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                  Einzelne Kapitel prüfen &amp; Test-MP4 laden
                </div>
                {plan.chapters.map((ch) => {
                  const stimmeDa = Boolean(chapterBlobUrls[ch.id])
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
                      <span className="text-[var(--app-text-muted)]">
                        {stimmeDa
                          ? `✓ Vertont (${formatDauerMs(ch.durationMs, currentTempo)})`
                          : voiceRestoreRunning && ch.audioPath
                            ? 'Lade Stimme…'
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
                        uploadTitle === opt
                          ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                          : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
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
