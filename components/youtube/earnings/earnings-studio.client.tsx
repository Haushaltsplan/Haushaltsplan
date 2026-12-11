'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import { aktualisiereEarningsBeschreibung, recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import {
  buildEarningsPinnedComment,
  buildEarningsTitleOptions,
  computeRemotionYoutubeChapters,
  formatYoutubeMetaTxt,
} from '@/lib/youtube/earnings/earnings-packaging'
import { rendereQuarterlyEarningsImBrowser } from '@/lib/youtube/earnings/earnings-render-web'
import { formatiereEarningsFuerElevenLabs } from '@/lib/youtube/earnings/earnings-tts'
import {
  EARNINGS_WORT_BUDGET,
  type AccountingBasis,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsVideoPlan,
  type GroundingStatus,
} from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsVideoPlan, zaehleEarningsWoerter } from '@/lib/youtube/earnings/earnings-validator'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'

const EarningsPreview = dynamic(() => import('./earnings-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full animate-pulse rounded-[14px] bg-[var(--app-surface-muted)]" />,
})

type Schritt = 'input' | 'verify' | 'studio'

function base64ZuMp3Url(b64: string): string {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return URL.createObjectURL(new Blob([arr], { type: 'audio/mpeg' }))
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

export function EarningsStudio() {
  const [schritt, setSchritt] = useState<Schritt>('input')

  // Step 1: Multimodaler Input
  const [tickerHint, setTickerHint] = useState('')
  const [quarterHint, setQuarterHint] = useState('')
  const [accountingHint, setAccountingHint] = useState<AccountingBasis | 'Auto'>('Auto')
  const [stockReactionPct, setStockReactionPct] = useState('')
  const [stockReactionSession, setStockReactionSession] = useState<'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'>('After-Hours')
  const [consensusText, setConsensusText] = useState('')
  const [consensusImage, setConsensusImage] = useState<{ file: File; previewUrl: string } | null>(null)
  const [pdfFiles, setPdfFiles] = useState<File[]>([])
  const [transcriptText, setTranscriptText] = useState('')
  const [transcriptFileName, setTranscriptFileName] = useState<string | null>(null)

  // Step 2 & 3: Extraktion, Plan & Audio/Render
  const [projectId, setProjectId] = useState<string>('demo-asml-q4-2025')
  const [extraction, setExtraction] = useState<EarningsExtraction | null>(null)
  const [plan, setPlan] = useState<EarningsVideoPlan | null>(null)
  const [chapterBlobUrls, setChapterBlobUrls] = useState<Record<string, string>>({})
  const [stimmeKonfiguriert, setStimmeKonfiguriert] = useState(true)

  // Busy & Progress States
  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [renderStatus, setRenderStatus] = useState<{
    running: boolean
    prozent: number
    phase?: string
    dateiname?: string
    blob?: Blob
  }>({ running: false, prozent: 0 })

  // YouTube Upload State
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
    void fetch('/api/youtube/earnings/voice')
      .then((r) => r.json() as Promise<{ configured?: boolean }>)
      .then((j) => setStimmeKonfiguriert(Boolean(j.configured)))
      .catch(() => setStimmeKonfiguriert(false))

    void fetch('/api/youtube/auth/status', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ connected?: boolean }>)
      .then((j) => setYtConnected(Boolean(j.connected)))
      .catch(() => setYtConnected(false))

    return () => {
      for (const u of Object.values(blobUrlsRef.current)) URL.revokeObjectURL(u)
    }
  }, [])

  // Screenshot-Paste (Ctrl+V) im Input-Schritt
  const handleScreenshotFile = useCallback((file: File | null | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Bitte ein Bild (PNG, JPG, WebP) hochladen oder einfügen.')
      return
    }
    setConsensusImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl)
      return { file, previewUrl: URL.createObjectURL(file) }
    })
  }, [])

  const validation = useMemo(() => (plan ? pruefeEarningsVideoPlan(plan) : null), [plan])

  function demoLaden() {
    const demo = structuredClone(DEFAULT_EARNINGS_PLAN)
    setProjectId(demo.projectId)
    setExtraction(demo.extraction)
    setPlan(demo)
    setUploadTitle(demo.youtubeMeta.title)
    setUploadDesc(demo.youtubeMeta.description)
    setPinnedComment(demo.youtubeMeta.pinnedComment || buildEarningsPinnedComment(demo))
    setChapterBlobUrls({})
    setRenderStatus({ running: false, prozent: 0 })
    setSchritt('verify')
    toast.success('ASML Q4-Demo geladen (30s-Verifizierungs-Check).')
  }

  async function datenExtrahieren() {
    if (!consensusImage && !consensusText.trim() && pdfFiles.length === 0 && !transcriptText.trim()) {
      toast.error('Bitte mindestens Konsens, Earnings-PDF oder Call-Transkript angeben.')
      return
    }
    setBusyLabel('Extrahiere Konsens, Fokus-KPIs & Call-Zitate mit Gemini…')
    try {
      const fd = new FormData()
      if (tickerHint.trim()) fd.append('tickerHint', tickerHint.trim())
      if (quarterHint.trim()) fd.append('quarterHint', quarterHint.trim())
      fd.append('accountingBasisHint', accountingHint)
      if (stockReactionPct.trim()) fd.append('stockReactionPct', stockReactionPct.trim())
      fd.append('stockReactionSession', stockReactionSession)
      if (consensusText.trim()) fd.append('consensusText', consensusText.trim())
      if (consensusImage) fd.append('consensusImage', consensusImage.file)
      for (const pdf of pdfFiles) fd.append('pdfs', pdf)
      if (transcriptText.trim()) fd.append('transcriptText', transcriptText.trim())

      const res = await fetch('/api/youtube/earnings/extract', { method: 'POST', body: fd })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        error?: string
        projectId?: string
        extraction?: EarningsExtraction
      }
      if (!res.ok || !j.ok || !j.extraction) {
        throw new Error(j.fehler || j.error || `HTTP ${res.status}`)
      }
      setProjectId(j.projectId || `${j.extraction.ticker}-QE`)
      setExtraction(j.extraction)
      setPlan(null)
      setSchritt('verify')
      toast.success('Extraktion fertig — bitte 30 Sekunden prüfen und bestätigen.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Extraktion fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  function updateExtraction(mutator: (draft: EarningsExtraction) => void) {
    setExtraction((prev) => {
      if (!prev) return prev
      const draft = structuredClone(prev)
      mutator(draft)
      return recalculateAndGroundExtraction(draft)
    })
  }

  async function skriptGenerieren(ex: EarningsExtraction): Promise<EarningsVideoPlan> {
    setBusyLabel('Generiere 4-Kapitel-Skript (900–1.150 Wörter)…')
    const res = await fetch('/api/youtube/earnings/script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, extraction: ex }),
    })
    const j = (await res.json()) as { ok?: boolean; fehler?: string; error?: string; plan?: EarningsVideoPlan }
    if (!res.ok || !j.ok || !j.plan) {
      throw new Error(j.fehler || j.error || 'Skript-Erstellung fehlgeschlagen.')
    }
    setPlan(j.plan)
    setUploadTitle(j.plan.youtubeMeta.title)
    setUploadDesc(j.plan.youtubeMeta.description)
    setPinnedComment(j.plan.youtubeMeta.pinnedComment || buildEarningsPinnedComment(j.plan))
    return j.plan
  }

  async function kapitelVertonen(targetPlan: EarningsVideoPlan, force = false): Promise<{
    updatedPlan: EarningsVideoPlan
    urls: Record<string, string>
  }> {
    const nextPlan = structuredClone(targetPlan)
    const nextUrls: Record<string, string> = { ...chapterBlobUrls }

    for (let i = 0; i < nextPlan.chapters.length; i++) {
      const ch = nextPlan.chapters[i]!
      setBusyLabel(`ElevenLabs Vertonung: Kapitel ${i + 1}/4 (${ch.titel})…`)
      const res = await fetch('/api/youtube/earnings/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: nextPlan.projectId,
          chapter: ch,
          prevTtsText: nextPlan.chapters[i - 1]?.ttsText,
          nextTtsText: nextPlan.chapters[i + 1]?.ttsText,
          force,
        }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        error?: string
        chapter?: EarningsChapterPlan
        audioBase64?: string
      }
      if (!res.ok || !j.ok || !j.chapter || !j.audioBase64) {
        throw new Error(j.fehler || j.error || `Stimme für Kapitel ${i + 1} fehlgeschlagen.`)
      }
      nextPlan.chapters[i] = j.chapter
      if (nextUrls[ch.id]) URL.revokeObjectURL(nextUrls[ch.id]!)
      nextUrls[ch.id] = base64ZuMp3Url(j.audioBase64)
    }

    const ytChapters = computeRemotionYoutubeChapters(nextPlan)
    nextPlan.youtubeChapters = ytChapters
    const baseDesc = aktualisiereEarningsBeschreibung(nextPlan)
    nextPlan.youtubeMeta.description = baseDesc
    if (!nextPlan.youtubeMeta.titleOptions?.length) {
      nextPlan.youtubeMeta.titleOptions = buildEarningsTitleOptions(nextPlan)
    }
    if (!nextPlan.youtubeMeta.pinnedComment) {
      nextPlan.youtubeMeta.pinnedComment = buildEarningsPinnedComment(nextPlan)
    }

    setChapterBlobUrls(nextUrls)
    setPlan(nextPlan)
    setUploadDesc(baseDesc)
    setPinnedComment(nextPlan.youtubeMeta.pinnedComment)
    return { updatedPlan: nextPlan, urls: nextUrls }
  }

  async function videoRendern(targetPlan: EarningsVideoPlan, urls: Record<string, string>) {
    setRenderStatus({ running: true, prozent: 2, phase: 'Starte Remotion Render…' })
    try {
      const res = await fetch('/api/youtube/earnings/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: targetPlan.projectId, plan: targetPlan }),
      })

      if (res.status === 501) {
        // Auf Vercel -> Browser-Web-Renderer Fallback
        toast('Kein lokaler CLI-Server — rendere MP4 direkt im Browser…')
        const blob = await rendereQuarterlyEarningsImBrowser(targetPlan, urls, (p) => {
          setRenderStatus({
            running: true,
            prozent: Math.round(p * 100),
            phase: 'Browser-Export (Chrome/Edge)',
          })
        })
        const dateiname = `${targetPlan.ticker}-QE.mp4`
        setRenderStatus({ running: false, prozent: 100, dateiname, blob })
        toast.success(`${dateiname} gerendert!`)
        return
      }

      const j = (await res.json()) as { ok?: boolean; fehler?: string; error?: string; dateiname?: string }
      if (!res.ok || !j.ok || !j.dateiname) {
        throw new Error(j.fehler || j.error || 'Render konnte nicht gestartet werden.')
      }

      const dateiname = j.dateiname
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000))
        const stRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(dateiname)}`, { cache: 'no-store' })
        const st = (await stRes.json()) as {
          ok?: boolean
          status?: 'laeuft' | 'fertig' | 'fehler'
          prozent?: number
          phase?: string
          fehler?: string
        }
        if (st.status === 'fehler') {
          throw new Error(st.fehler || 'Remotion Render fehlgeschlagen.')
        }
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
      throw e
    }
  }

  async function approveAndRenderAll() {
    if (!extraction) return
    try {
      const generated = await skriptGenerieren(extraction)
      setSchritt('studio')
      if (!stimmeKonfiguriert) {
        toast.error('ELEVENLABS_API_KEY fehlt — Skript erzeugt, bitte lokal für TTS/Render konfigurieren.')
        return
      }
      const { updatedPlan, urls } = await kapitelVertonen(generated)
      setBusyLabel(null)
      await videoRendern(updatedPlan, urls)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Pipeline fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function approveToScriptOnly() {
    if (!extraction) return
    try {
      await skriptGenerieren(extraction)
      setSchritt('studio')
      toast.success('4-Kapitel-Skript erstellt.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Skript-Erstellung fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function nachYoutubeHochladen() {
    if (!renderStatus.blob) {
      toast.error('Bitte zuerst das MP4 rendern.')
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
    if (!renderStatus.blob) return
    const url = URL.createObjectURL(renderStatus.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = renderStatus.dateiname || `${plan?.ticker || 'EARNINGS'}-QE.mp4`
    a.click()
    URL.revokeObjectURL(url)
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

  return (
    <div className="space-y-4">
      {/* Schritt-Navigation */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-2">
        {(
          [
            ['input', '1 · Multimodaler Input'],
            ['verify', '2 · 30s-Verifizierung'],
            ['studio', '3 · Skript, Vorschau & Render'],
          ] as const
        ).map(([id, label]) => {
          const disabled = (id === 'verify' && !extraction) || (id === 'studio' && !plan)
          return (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => setSchritt(id)}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition disabled:opacity-40 ${
                schritt === id
                  ? 'bg-red-600 text-white'
                  : 'text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
              }`}
            >
              {label}
            </button>
          )
        })}
        <button type="button" onClick={demoLaden} className={`${LF_KNOPF} ml-auto text-xs`}>
          Demo-Beispiel laden (ASML Q4)
        </button>
      </div>

      {busyLabel ? (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-300" />
          <span>{busyLabel}</span>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SCHRITT 1: MULTIMODALER INPUT (3 EINGABEN, KEIN MANUELLES KPI-SETUP) */}
      {/* =================================================================== */}
      {schritt === 'input' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
                1 · Multimodaler Earnings-Input (6–8 Min. Analyse)
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Kein manuelles KPI-Setup: Die KI erkennt anhand des Quartalsberichts & der Analysten-Q&A selbstständig die 2–3 wichtigsten Kurs-Treiber.
              </p>
            </div>
          </div>

          <div className="space-y-4 px-4 py-4 sm:px-5">
            {/* Optionale Kurz-Metadaten */}
            <div className="grid gap-3 sm:grid-cols-5">
              <label className="text-xs text-[var(--app-text-muted)]">
                Ticker (optional)
                <input
                  value={tickerHint}
                  onChange={(e) => setTickerHint(e.target.value.toUpperCase())}
                  placeholder="z. B. NOW, ASML, MSFT"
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
                  <option value="Auto">Automatisch erkennen</option>
                  <option value="Non-GAAP">Non-GAAP bevorzugt</option>
                  <option value="GAAP">GAAP bevorzugt</option>
                </select>
              </label>
              <label className="text-xs text-[var(--app-text-muted)]">
                Kursreaktion % (optional)
                <input
                  value={stockReactionPct}
                  onChange={(e) => setStockReactionPct(e.target.value)}
                  placeholder="z. B. +6.4 oder -4.2"
                  className={`${LF_FELD} mt-1`}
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
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* Eingabe 1: Konsens-Schätzungen (Screenshot oder Freitext) */}
              <div
                onPaste={(e) => {
                  const item = Array.from(e.clipboardData.items).find((it) => it.type.startsWith('image/'))
                  if (item) handleScreenshotFile(item.getAsFile())
                }}
                className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">1. Konsens-Schätzungen</h3>
                    <span className="text-[11px] text-[var(--app-text-muted)]">Screenshot / Text</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                    TIKR / Yahoo Finance Screenshot hier einfügen (Strg+V) oder hochladen, plus optional Konsens-Text.
                  </p>

                  <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border)] px-3 py-4 text-center text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                    {consensusImage ? (
                      <div className="w-full space-y-2">
                        <img
                          src={consensusImage.previewUrl}
                          alt="Konsens Screenshot"
                          className="mx-auto max-h-32 rounded-lg object-contain"
                        />
                        <div className="flex items-center justify-center gap-2">
                          <span className="truncate text-[var(--app-text)]">{consensusImage.file.name}</span>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.preventDefault()
                              URL.revokeObjectURL(consensusImage.previewUrl)
                              setConsensusImage(null)
                            }}
                            className="text-red-400 underline"
                          >
                            Entfernen
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span>Screenshot wählen (PNG/JPG/WebP) oder mit Strg+V einfügen</span>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleScreenshotFile(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>

                <textarea
                  value={consensusText}
                  onChange={(e) => setConsensusText(e.target.value)}
                  rows={5}
                  placeholder="Optional: Konsens-Zahlen als Freitext (z. B. Rev Consensus $4.12B, Non-GAAP EPS Consensus $3.15, Q1 Guide Consensus $4.25B, AH -3.4%)"
                  className={`${LF_FELD} mt-3 text-xs`}
                />
              </div>

              {/* Eingabe 2: Quartalsbericht / Earnings Release & Präsentation (PDFs) */}
              <div className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">2. Earnings Release & Deck</h3>
                    <span className="text-[11px] text-[var(--app-text-muted)]">1+ PDFs</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                    Quartalsbericht / 8-K Press Release und Investor-Präsentation als PDF hochladen.
                  </p>

                  <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--app-border)] px-3 py-6 text-center text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                    <span>PDF-Dateien hier auswählen (Press Release, Shareholder Letter, Deck)</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const list = Array.from(e.target.files ?? [])
                        if (list.length) setPdfFiles((prev) => [...prev, ...list])
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>

                <div className="mt-3 space-y-1.5">
                  {pdfFiles.length === 0 ? (
                    <p className="text-xs text-[var(--app-text-muted)]">Noch keine PDFs hinzugefügt.</p>
                  ) : (
                    pdfFiles.map((f, idx) => (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-[var(--app-text)]">
                          {f.name} ({(f.size / (1024 * 1024)).toFixed(1)} MB)
                        </span>
                        <button
                          type="button"
                          onClick={() => setPdfFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="ml-2 text-red-400 hover:underline"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Eingabe 3: Earnings Call Transcript */}
              <div className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--app-text)]">3. Earnings Call Transcript</h3>
                    <span className="text-[11px] text-[var(--app-text-muted)]">Text / .txt</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                    Komplettes Transkript inkl. Analysten-Q&A einfügen oder als `.txt` hochladen.
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <label className="cursor-pointer rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]">
                      .txt hochladen
                      <input
                        type="file"
                        accept=".txt,text/plain"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (!f) return
                          setTranscriptFileName(f.name)
                          void f.text().then(setTranscriptText)
                        }}
                      />
                    </label>
                    {transcriptFileName ? (
                      <span className="truncate text-xs text-emerald-300">{transcriptFileName}</span>
                    ) : null}
                  </div>
                </div>

                <textarea
                  value={transcriptText}
                  onChange={(e) => setTranscriptText(e.target.value)}
                  rows={8}
                  placeholder="Prepared Remarks + Analyst Q&A hier einfügen…"
                  className={`${LF_FELD} mt-3 font-mono text-xs`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-[var(--app-text-muted)]">
                Deterministische Berechnung: Alle Beat/Miss-% & Margin-bps werden nach der Extraktion per Code gerechnet.
              </span>
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void datenExtrahieren()}
                className={LF_KNOPF_PRIMAER}
              >
                Daten extrahieren & prüfen →
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* =================================================================== */}
      {/* SCHRITT 2: 30-SEKUNDEN-VERIFIZIERUNGS-STOPP VOR DEM RENDERING       */}
      {/* =================================================================== */}
      {schritt === 'verify' && extraction ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
                2 · 30-Sekunden-Verifizierungs-Stopp — {extraction.companyName} ({extraction.ticker}) · {extraction.quarterLabel}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Zahlen bei Bedarf direkt anpassen (Beat/Miss % & bps rechnen live nach) und mit einem Klick freigeben.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void approveToScriptOnly()}
                className={LF_KNOPF}
              >
                Freigeben & Skript prüfen
              </button>
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void approveAndRenderAll()}
                className={LF_KNOPF_PRIMAER}
              >
                Approve & Render Video
              </button>
            </div>
          </div>

          <div className="space-y-5 px-4 py-4 sm:px-5">
            {extraction.warnings.length > 0 ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-semibold">Grounding-Hinweise:</p>
                <ul className="mt-1 list-disc pl-4">
                  {extraction.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Kopf-Metadaten */}
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="text-xs text-[var(--app-text-muted)]">
                Ticker / Quartal
                <input
                  value={`${extraction.ticker} · ${extraction.quarterLabel}`}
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
                Kursreaktion (%)
                <input
                  type="number"
                  step="0.1"
                  value={extraction.stockReactionPct ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value)
                    updateExtraction((d) => {
                      d.stockReactionPct = v != null && Number.isFinite(v) ? v : null
                    })
                  }}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="sm:col-span-2 text-xs text-[var(--app-text-muted)]">
                Sofort-Einordnung (Warum reagiert der Markt?)
                <input
                  value={extraction.stockReactionSummary}
                  onChange={(e) =>
                    updateExtraction((d) => {
                      d.stockReactionSummary = e.target.value
                    })
                  }
                  className={`${LF_FELD} mt-1`}
                />
              </label>
            </div>

            {/* Tabelle 1: Schätzungen vs. Ist-Zahlen */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                Konsens vs. Ist-Zahlen (Kapitel 1)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]">
                    <tr>
                      <th className="px-3 py-2">Kennzahl</th>
                      <th className="px-3 py-2">Basis</th>
                      <th className="px-3 py-2">Consensus</th>
                      <th className="px-3 py-2">Actual</th>
                      <th className="px-3 py-2">Surprise (Code)</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Beleg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--app-border)]">
                    {extraction.headlineMetrics.map((m, idx) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2 font-medium text-[var(--app-text)]">
                          <div>{m.label}</div>
                          <div className="mt-0.5 max-w-xs truncate text-[11px] text-[var(--app-text-muted)]" title={m.evidenceQuote}>
                            “{m.evidenceQuote}”
                          </div>
                          {m.normalizationWarning ? (
                            <div className={`mt-1 text-[11px] ${m.currencyMismatch ? 'font-semibold text-red-300' : 'text-sky-300'}`}>
                              {m.normalizationWarning}
                            </div>
                          ) : null}
                          {m.currencyMismatch ? (
                            <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                              <span className="text-red-300">Währung angleichen:</span>
                              <select
                                value={m.actualCurrency || extraction.currency}
                                onChange={(e) =>
                                  updateExtraction((d) => {
                                    d.headlineMetrics[idx]!.actualCurrency = e.target.value
                                    d.headlineMetrics[idx]!.consensusCurrency = e.target.value
                                  })
                                }
                                className="rounded border border-red-500/40 bg-[var(--app-surface)] px-1.5 py-0.5 text-[11px] text-[var(--app-text)]"
                              >
                                <option value="USD">USD</option>
                                <option value="EUR">EUR</option>
                                <option value="GBP">GBP</option>
                                <option value="CHF">CHF</option>
                              </select>
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-[var(--app-text-muted)]">
                          <div>{m.accountingBasis}</div>
                          <div className="font-mono text-[10px] opacity-75">
                            {m.unit === 'money_m' ? `${extraction.currency} M` : m.unit}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="0.01"
                            value={m.consensusValue ?? ''}
                            onChange={(e) => {
                              const v = e.target.value === '' ? null : Number(e.target.value)
                              updateExtraction((d) => {
                                d.headlineMetrics[idx]!.consensusValue = v != null && Number.isFinite(v) ? v : null
                              })
                            }}
                            className="w-24 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-xs text-[var(--app-text)]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="0.01"
                            value={m.actualValue ?? ''}
                            onChange={(e) => {
                              const v = e.target.value === '' ? null : Number(e.target.value)
                              updateExtraction((d) => {
                                d.headlineMetrics[idx]!.actualValue = v != null && Number.isFinite(v) ? v : null
                              })
                            }}
                            className="w-24 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-xs font-semibold text-[var(--app-text)]"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-[var(--app-text)]">{m.deltaDisplay}</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={m.status} />
                        </td>
                        <td className="px-3 py-2">
                          <GroundingBadge status={m.groundingStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabelle 2: Autonom erkannte Fokus-KPIs */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                Autonom erkannte Fokus-KPIs (Kapitel 2)
              </h3>
              <div className="grid gap-3 md:grid-cols-3">
                {extraction.focusKpis.map((kpi, idx) => (
                  <div key={kpi.id} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--app-text)]">{kpi.name}</span>
                      <GroundingBadge status={kpi.groundingStatus} />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-lg font-bold text-[var(--app-text)]">{kpi.actualDisplay}</span>
                      {kpi.yoyDisplay ? <span className="font-mono text-emerald-300">{kpi.yoyDisplay}</span> : null}
                    </div>
                    <p className="mt-1.5 text-[var(--app-text-muted)]">{kpi.whyItMovesStock}</p>
                    <input
                      value={kpi.filingNote ?? ''}
                      onChange={(e) =>
                        updateExtraction((d) => {
                          d.focusKpis[idx]!.filingNote = e.target.value || null
                        })
                      }
                      placeholder="Optional: Filing Note…"
                      className={`${LF_FELD} mt-2 text-xs`}
                    />
                    <p className="mt-1.5 truncate text-[11px] text-[var(--app-text-muted)]" title={kpi.evidenceQuote}>
                      Beleg: “{kpi.evidenceQuote}”
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Call Decoder Zitate */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                Wichtigste Earnings-Call-Zitate (Kapitel 3)
              </h3>
              <div className="grid gap-3 md:grid-cols-3">
                {extraction.callInsights.map((c, idx) => (
                  <div key={c.id} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-amber-300">{c.speakerRole}</span>
                      <GroundingBadge status={c.groundingStatus} />
                    </div>
                    <p className="mt-1 font-semibold text-[var(--app-text)]">{c.topic}</p>
                    <textarea
                      value={c.takeaway}
                      rows={2}
                      onChange={(e) =>
                        updateExtraction((d) => {
                          d.callInsights[idx]!.takeaway = e.target.value
                        })
                      }
                      className={`${LF_FELD} mt-2 text-xs`}
                    />
                    <p className="mt-2 italic text-[var(--app-text-muted)]">“{c.verbatimQuote}”</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Guidance & Thesis Guardrails */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--app-text)]">
                    Guidance ({extraction.guidance.periodLabel} · {extraction.guidance.metricLabel})
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    {extraction.guidance.guidanceVerdict ?? extraction.guidance.direction}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <span>Spanne: <strong className="text-[var(--app-text)]">{extraction.guidance.guidanceDisplay}</strong></span>
                  <span>Konsens: <strong className="text-[var(--app-text)]">{extraction.guidance.consensusDisplay}</strong></span>
                  {extraction.guidance.deltaDisplay ? (
                    <span className="font-mono text-emerald-300">{extraction.guidance.deltaDisplay}</span>
                  ) : null}
                  {extraction.guidance.fullYearDisplay ? (
                    <span>
                      {extraction.guidance.fullYearPeriodLabel || 'FY'}:{' '}
                      <strong className="text-[var(--app-text)]">{extraction.guidance.fullYearDisplay}</strong>
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[var(--app-text-muted)]">{extraction.guidance.summaryNote}</p>
              </div>

              <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs space-y-2">
                <div className="font-semibold text-[var(--app-text)]">Thesis Guardrails (Kapitel 4)</div>
                <input
                  value={extraction.guidance.thesisIntactIf[0]}
                  onChange={(e) =>
                    updateExtraction((d) => {
                      d.guidance.thesisIntactIf[0] = e.target.value
                    })
                  }
                  className={`${LF_FELD} text-xs`}
                />
                <input
                  value={extraction.guidance.warningSignIf[0]}
                  onChange={(e) =>
                    updateExtraction((d) => {
                      d.guidance.warningSignIf[0] = e.target.value
                    })
                  }
                  className={`${LF_FELD} text-xs`}
                />
              </div>
            </div>

            {/* Forensische Earnings-Quality-Checks (4 Pflichtprüfungen) */}
            {extraction.forensicQuality ? (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                  Forensische Earnings-Quality-Checks
                </h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {/* 1. Einmaleffekte / FX / GAAP vs Non-GAAP */}
                  <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--app-text)]">1. Earnings Quality</span>
                      <select
                        value={extraction.forensicQuality.earningsQuality.status}
                        onChange={(e) =>
                          updateExtraction((d) => {
                            if (d.forensicQuality) {
                              d.forensicQuality.earningsQuality.status = e.target.value as 'CLEAN' | 'MIXED' | 'DISTORTED'
                            }
                          })
                        }
                        className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                      >
                        <option value="CLEAN">CLEAN</option>
                        <option value="MIXED">MIXED</option>
                        <option value="DISTORTED">DISTORTED</option>
                      </select>
                    </div>
                    <p className="mt-1.5 text-[var(--app-text-muted)]">{extraction.forensicQuality.earningsQuality.summary}</p>
                    {extraction.forensicQuality.earningsQuality.constantCurrencyNote ? (
                      <p className="mt-1 font-mono text-[11px] text-sky-300">
                        {extraction.forensicQuality.earningsQuality.constantCurrencyNote}
                      </p>
                    ) : null}
                    <div className="mt-2">
                      <GroundingBadge status={extraction.forensicQuality.earningsQuality.groundingStatus} />
                    </div>
                  </div>

                  {/* 2. Cash-Conversion & CapEx */}
                  <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--app-text)]">2. Cash Conversion</span>
                      <GroundingBadge status={extraction.forensicQuality.cashConversion.groundingStatus} />
                    </div>
                    <div className="mt-1.5 font-mono text-sm font-bold text-emerald-300">
                      {extraction.forensicQuality.cashConversion.fcfConversionPct != null
                        ? `${extraction.forensicQuality.cashConversion.fcfConversionPct.toFixed(1)}% FCF / ${extraction.forensicQuality.cashConversion.incomeMetricLabel}`
                        : '—'}
                    </div>
                    <p className="mt-1 text-[var(--app-text-muted)]">
                      {extraction.forensicQuality.cashConversion.workingCapitalNote || 'Kein Working-Capital-Ausreißer.'}
                    </p>
                  </div>

                  {/* 3. Pull-Forward & Saisonalität */}
                  <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--app-text)]">3. Pull-Forward</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          extraction.forensicQuality.pullForward.detected
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {extraction.forensicQuality.pullForward.detected ? 'Erkannt' : 'Unauffällig'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[var(--app-text-muted)]">{extraction.forensicQuality.pullForward.summary}</p>
                    <div className="mt-2">
                      <GroundingBadge status={extraction.forensicQuality.pullForward.groundingStatus} />
                    </div>
                  </div>

                  {/* 4. Kapitalallokation im Quartal */}
                  <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--app-text)]">4. Kapitalallokation</span>
                      <GroundingBadge status={extraction.forensicQuality.capitalAllocation.groundingStatus} />
                    </div>
                    <div className="mt-1.5 font-mono text-[11px] text-[var(--app-text)]">
                      Buybacks: {extraction.forensicQuality.capitalAllocation.buybacksM ?? '—'}M · SBC:{' '}
                      {extraction.forensicQuality.capitalAllocation.sbcM ?? '—'}M
                      {extraction.forensicQuality.capitalAllocation.dilutedShareCountYoYPct != null
                        ? ` · Shares YoY: ${extraction.forensicQuality.capitalAllocation.dilutedShareCountYoYPct > 0 ? '+' : ''}${extraction.forensicQuality.capitalAllocation.dilutedShareCountYoYPct.toFixed(1)}%`
                        : ''}
                    </div>
                    <p className="mt-1 text-[var(--app-text-muted)]">{extraction.forensicQuality.capitalAllocation.summary}</p>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* =================================================================== */}
      {/* SCHRITT 3: SKRIPT, REMOTION-VORSCHAU, RENDER & YOUTUBE UPLOAD       */}
      {/* =================================================================== */}
      {schritt === 'studio' && plan ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_440px]">
          {/* Links: 4-Kapitel-Skript & Validierung */}
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
                3 · 4-Kapitel-Skript ({validation?.totalWords ?? 0} Wörter · ~{validation?.estimatedMinutes ?? 0} Min.)
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  validation &&
                  validation.totalWords >= EARNINGS_WORT_BUDGET.gesamtMin &&
                  validation.totalWords <= EARNINGS_WORT_BUDGET.gesamtMax
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                Ziel: {EARNINGS_WORT_BUDGET.gesamtMin}–{EARNINGS_WORT_BUDGET.gesamtMax} Wörter
              </span>
            </div>

            <div className="space-y-4 px-4 py-4 sm:px-5">
              {validation && (validation.errors.length > 0 || validation.warnings.length > 0) ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  {validation.errors.map((e, i) => (
                    <div key={`e-${i}`} className="font-semibold text-red-300">
                      [ERR] {e}
                    </div>
                  ))}
                  {validation.warnings.slice(0, 6).map((w, i) => (
                    <div key={`w-${i}`}>[WARN] {w}</div>
                  ))}
                </div>
              ) : null}

              {plan.chapters.map((ch, idx) => (
                <div key={ch.id} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--app-text)]">
                      0{ch.nummer} · {ch.titel}
                    </span>
                    <span className="text-[var(--app-text-muted)]">
                      {zaehleEarningsWoerter(ch.scriptText)} Wörter (Ziel {ch.targetWords[0]}–{ch.targetWords[1]}) ·{' '}
                      {chapterBlobUrls[ch.id] ? '✓ vertont' : 'ohne Stimme'}
                    </span>
                  </div>
                  <textarea
                    value={ch.scriptText}
                    rows={5}
                    onChange={(e) => {
                      const text = e.target.value
                      setPlan((prev) => {
                        if (!prev) return prev
                        const next = structuredClone(prev)
                        next.chapters[idx]!.scriptText = text
                        next.chapters[idx]!.ttsText = formatiereEarningsFuerElevenLabs(text)
                        next.chapters[idx]!.wordCount = zaehleEarningsWoerter(text)
                        return next
                      })
                    }}
                    className={`${LF_FELD} font-sans text-xs leading-relaxed`}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Rechts: Vorschau, Vertonung, Render & Upload */}
          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Vorschau, Render & Upload</h2>
            </div>

            <div className="space-y-4 px-4 py-4 sm:px-5">
              <EarningsPreview plan={plan} chapterBlobUrls={chapterBlobUrls} />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || renderStatus.running || !stimmeKonfiguriert}
                  onClick={() => void kapitelVertonen(plan).catch((e) => toast.error(String(e)))}
                  className={`${LF_KNOPF} flex-1`}
                >
                  {stimmeKonfiguriert ? 'Alle 4 Kapitel vertonen (ElevenLabs)' : 'ELEVENLABS_API_KEY fehlt'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || renderStatus.running || plan.chapters.some((c) => !chapterBlobUrls[c.id])}
                  onClick={() => void videoRendern(plan, chapterBlobUrls).catch((e) => toast.error(String(e)))}
                  className={LF_KNOPF_PRIMAER}
                >
                  {renderStatus.running ? `Rendert ${renderStatus.prozent}%…` : 'MP4 rendern'}
                </button>
              </div>

              {renderStatus.running ? (
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                    <div className="h-full bg-red-600 transition-[width]" style={{ width: `${renderStatus.prozent}%` }} />
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)]">
                    {renderStatus.phase} ({renderStatus.prozent}%)
                  </p>
                </div>
              ) : null}

              {renderStatus.blob ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs">
                  <span className="text-emerald-200">
                    MP4 bereit: <code>{renderStatus.dateiname}</code> ({(renderStatus.blob.size / (1024 * 1024)).toFixed(1)} MB)
                  </span>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={downloadYoutubeMeta} className="font-semibold text-amber-300 underline">
                      youtube_meta.txt
                    </button>
                    <button type="button" onClick={downloadMp4} className="font-semibold text-emerald-300 underline">
                      MP4 herunterladen
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Direkt zu YouTube + Packaging-Export */}
              <div className="space-y-2.5 rounded-xl border border-[var(--app-border)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--app-text)]">YouTube-Packaging & Upload</p>
                  <button type="button" onClick={downloadYoutubeMeta} className="text-[11px] text-amber-300 underline">
                    youtube_meta.txt exportieren
                  </button>
                </div>
                {(plan.youtubeMeta.titleOptions?.length ? plan.youtubeMeta.titleOptions : buildEarningsTitleOptions(plan)).length ? (
                  <div className="space-y-1">
                    <span className="text-[11px] text-[var(--app-text-muted)]">3 Titel-Vorschläge (klicken zum Übernehmen):</span>
                    <div className="flex flex-col gap-1">
                      {(plan.youtubeMeta.titleOptions?.length
                        ? plan.youtubeMeta.titleOptions
                        : buildEarningsTitleOptions(plan)
                      ).map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setUploadTitle(opt)}
                          className={`rounded-lg border px-2.5 py-1 text-left text-[11px] transition ${
                            uploadTitle === opt
                              ? 'border-amber-400/60 bg-amber-500/10 text-amber-200'
                              : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
                          }`}
                        >
                          {idx + 1}. {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <input
                  value={uploadTitle}
                  maxLength={100}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  className={`${LF_FELD} text-xs`}
                  placeholder="YouTube Titel"
                />
                <textarea
                  value={uploadDesc}
                  rows={6}
                  onChange={(e) => setUploadDesc(e.target.value)}
                  className={`${LF_FELD} font-mono text-xs`}
                />
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] text-[var(--app-text-muted)]">Pinned Comment (Verweis auf 15-Min-Deep-Dive)</span>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(pinnedComment).then(() => toast.success('Pinned Comment kopiert'))
                      }
                      className="text-[11px] text-[var(--app-text-muted)] underline"
                    >
                      Kopieren
                    </button>
                  </div>
                  <textarea
                    value={pinnedComment}
                    rows={3}
                    onChange={(e) => setPinnedComment(e.target.value)}
                    className={`${LF_FELD} font-sans text-xs`}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={ytPrivacy}
                    onChange={(e) => setYtPrivacy(e.target.value as YoutubePrivacy)}
                    className={`${LF_FELD} text-xs`}
                  >
                    <option value="private">Privat</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Öffentlich</option>
                  </select>
                  <button
                    type="button"
                    disabled={uploading || !renderStatus.blob || !ytConnected}
                    onClick={() => void nachYoutubeHochladen()}
                    className={`${LF_KNOPF_PRIMAER} shrink-0`}
                  >
                    {uploading ? `Lädt ${uploadPct}%…` : ytConnected ? 'Auf YouTube hochladen' : 'YouTube verbinden'}
                  </button>
                </div>
                {videoId ? (
                  <div className="flex gap-3 text-xs">
                    <a href={youtubeStudioUrl(videoId)} target="_blank" rel="noreferrer" className="text-emerald-300 underline">
                      YouTube Studio
                    </a>
                    <a href={youtubeWatchUrl(videoId)} target="_blank" rel="noreferrer" className="text-red-300 underline">
                      Video ansehen
                    </a>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
