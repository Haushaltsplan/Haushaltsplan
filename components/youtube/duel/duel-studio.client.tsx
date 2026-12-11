'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import { aktualisiereDuelBeschreibung, recalculateAndGroundDuel } from '@/lib/youtube/duel/duel-math'
import {
  buildDuelPinnedComment,
  buildDuelTitleOptions,
  computeDuelRemotionYoutubeChapters,
  formatDuelYoutubeMetaTxt,
} from '@/lib/youtube/duel/duel-packaging'
import { rendereStockDuelImBrowser } from '@/lib/youtube/duel/duel-render-web'
import { formatiereDuelFuerElevenLabs } from '@/lib/youtube/duel/duel-tts'
import {
  DUEL_WORT_BUDGET,
  type DuelChapterPlan,
  type DuelComparisonData,
  type DuelGroundingStatus,
  type DuelVideoPlan,
} from '@/lib/youtube/duel/duel-types'
import { pruefeDuelVideoPlan, zaehleDuelWoerter } from '@/lib/youtube/duel/duel-validator'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { DEFAULT_DUEL_PLAN } from '@/remotion/duel/demo-duel-plan'

const DuelPreview = dynamic(() => import('./duel-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full animate-pulse rounded-[14px] bg-[var(--app-surface-muted)]" />,
})

type Schritt = 'setup' | 'verify' | 'studio'

function base64ZuMp3Url(b64: string): string {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return URL.createObjectURL(new Blob([arr], { type: 'audio/mpeg' }))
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

export function DuelStudio() {
  const [schritt, setSchritt] = useState<Schritt>('setup')

  // Step 1: Setup Ticker A & Ticker B
  const [tickerA, setTickerA] = useState('')
  const [tickerB, setTickerB] = useState('')
  const [exportJsonA, setExportJsonA] = useState<unknown>(null)
  const [exportJsonB, setExportJsonB] = useState<unknown>(null)
  const [exportNameA, setExportNameA] = useState<string | null>(null)
  const [exportNameB, setExportNameB] = useState<string | null>(null)
  const [ownedA, setOwnedA] = useState<'auto' | 'yes' | 'no'>('auto')
  const [ownedB, setOwnedB] = useState<'auto' | 'yes' | 'no'>('auto')

  // Step 2 & 3: Comparison, Plan & Audio/Render
  const [projectId, setProjectId] = useState<string>('demo-msft-vs-googl')
  const [comparison, setComparison] = useState<DuelComparisonData | null>(null)
  const [plan, setPlan] = useState<DuelVideoPlan | null>(null)
  const [chapterBlobUrls, setChapterBlobUrls] = useState<Record<string, string>>({})
  const [stimmeKonfiguriert, setStimmeKonfiguriert] = useState(true)

  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [renderStatus, setRenderStatus] = useState<{
    running: boolean
    prozent: number
    phase?: string
    dateiname?: string
    blob?: Blob
  }>({ running: false, prozent: 0 })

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
    void fetch('/api/youtube/duel/voice')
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

  const validation = useMemo(() => (plan ? pruefeDuelVideoPlan(plan) : null), [plan])

  async function leseExportDatei(file: File, side: 'A' | 'B') {
    try {
      const parsed = JSON.parse(await file.text()) as unknown
      if (side === 'A') {
        setExportJsonA(parsed)
        setExportNameA(file.name)
      } else {
        setExportJsonB(parsed)
        setExportNameB(file.name)
      }
      toast.success(`Export für Ticker ${side} geladen (${file.name}).`)
    } catch {
      toast.error('Ungültige JSON-Datei.')
    }
  }

  function ownedParam(v: 'auto' | 'yes' | 'no'): boolean | null | undefined {
    return v === 'yes' ? true : v === 'no' ? false : undefined
  }

  async function datenLaden() {
    const a = tickerA.trim().toUpperCase()
    const b = tickerB.trim().toUpperCase()
    if (!a || !b) {
      toast.error('Bitte Ticker A und Ticker B eingeben.')
      return
    }
    setBusyLabel('Lade Fundamentaldaten, 10Y-Kurse & SEC/Earnings-Belege für beide Ticker…')
    try {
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
      setProjectId(j.projectId || `${a}-VS-${b}`)
      setComparison(j.comparison)
      setPlan(null)
      setSchritt('verify')
      toast.success(`${j.comparison.companyA.ticker} vs. ${j.comparison.companyB.ticker} geladen!`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Laden fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  function ladeDemoDuell() {
    const demo = structuredClone(DEFAULT_DUEL_PLAN)
    setProjectId(demo.projectId)
    setTickerA(demo.tickerA)
    setTickerB(demo.tickerB)
    setComparison(demo.comparison)
    setPlan(demo)
    setUploadTitle(demo.youtubeMeta.title)
    setUploadDesc(demo.youtubeMeta.description)
    setPinnedComment(demo.youtubeMeta.pinnedComment ?? '')
    setSchritt('studio')
    toast.success('Demo-Duell MSFT vs. GOOGL geladen.')
  }

  async function skriptGenerieren(cmpOverride?: DuelComparisonData) {
    const target = cmpOverride ?? comparison
    if (!target) return
    const clean = recalculateAndGroundDuel(target)
    setComparison(clean)
    setBusyLabel('Schreibe 7-Kapitel-Duel-Skript (1.950–2.150 Wörter, Gemini Billing-Key)…')
    try {
      const res = await fetch('/api/youtube/duel/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, comparison: clean }),
      })
      const j = (await res.json()) as {
        ok?: boolean
        fehler?: string
        plan?: DuelVideoPlan
      }
      if (!res.ok || !j.ok || !j.plan) {
        throw new Error(j.fehler || 'Skript-Erstellung fehlgeschlagen.')
      }
      setPlan(j.plan)
      setUploadTitle(j.plan.youtubeMeta.title)
      setUploadDesc(j.plan.youtubeMeta.description)
      setPinnedComment(j.plan.youtubeMeta.pinnedComment ?? '')
      setSchritt('studio')
      toast.success('7-Kapitel-Duel-Skript generiert!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Skript-Erstellung fehlgeschlagen.')
    } finally {
      setBusyLabel(null)
    }
  }

  async function kapitelVertonen(targetPlan: DuelVideoPlan, onlyIdx?: number, force = false) {
    const nextPlan = structuredClone(targetPlan)
    const nextUrls = { ...chapterBlobUrls }
    const indices = onlyIdx != null ? [onlyIdx] : nextPlan.chapters.map((_, i) => i)

    for (const i of indices) {
      const ch = nextPlan.chapters[i]!
      setBusyLabel(`Vertone Kapitel ${i + 1}/7 (${ch.titel}) via ElevenLabs…`)
      const res = await fetch('/api/youtube/duel/voice', {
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
        chapter?: DuelChapterPlan
        audioBase64?: string
      }
      if (!res.ok || !j.ok || !j.chapter || !j.audioBase64) {
        throw new Error(j.fehler || `Stimme für Kapitel ${i + 1} fehlgeschlagen.`)
      }
      nextPlan.chapters[i] = j.chapter
      if (nextUrls[ch.id]) URL.revokeObjectURL(nextUrls[ch.id]!)
      nextUrls[ch.id] = base64ZuMp3Url(j.audioBase64)
    }

    nextPlan.youtubeChapters = computeDuelRemotionYoutubeChapters(nextPlan)
    const baseDesc = aktualisiereDuelBeschreibung(nextPlan)
    nextPlan.youtubeMeta.description = baseDesc
    if (!nextPlan.youtubeMeta.titleOptions?.length) {
      nextPlan.youtubeMeta.titleOptions = buildDuelTitleOptions(nextPlan)
    }
    if (!nextPlan.youtubeMeta.pinnedComment) {
      nextPlan.youtubeMeta.pinnedComment = buildDuelPinnedComment(nextPlan)
    }

    setChapterBlobUrls(nextUrls)
    setPlan(nextPlan)
    setUploadDesc(baseDesc)
    setPinnedComment(nextPlan.youtubeMeta.pinnedComment ?? '')
    return { updatedPlan: nextPlan, urls: nextUrls }
  }

  async function videoRendern(targetPlan: DuelVideoPlan, urls: Record<string, string>) {
    setRenderStatus({ running: true, prozent: 2, phase: 'Starte Remotion Render…' })
    try {
      const res = await fetch('/api/youtube/duel/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: targetPlan.projectId, plan: targetPlan }),
      })

      if (res.status === 501) {
        toast('Kein lokaler CLI-Server — rendere MP4 direkt im Browser…')
        const blob = await rendereStockDuelImBrowser(targetPlan, urls, (p) => {
          setRenderStatus({
            running: true,
            prozent: Math.round(p * 100),
            phase: 'Browser-Export (Chrome/Edge)',
          })
        })
        const dateiname = `${targetPlan.tickerA}VS${targetPlan.tickerB}-DL.mp4`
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
      throw e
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
    a.download = renderStatus.dateiname || `${plan?.tickerA ?? 'A'}-vs-${plan?.tickerB ?? 'B'}-DL.mp4`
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

  function updateChapterScript(idx: number, nextScript: string) {
    if (!plan) return
    const nextPlan = structuredClone(plan)
    const ch = nextPlan.chapters[idx]!
    ch.scriptText = nextScript
    ch.ttsText = formatiereDuelFuerElevenLabs(nextScript)
    ch.wordCount = zaehleDuelWoerter(nextScript)
    setPlan(nextPlan)
  }

  return (
    <div className="mt-4 space-y-6">
      {/* Schritt-Leiste */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['setup', '1. Ticker-Paar & Quellen'],
              ['verify', '2. Daten & Grounding-Check'],
              ['studio', '3. Skript, Stimme & Render'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'verify' && !comparison) return
                if (id === 'studio' && !plan) return
                setSchritt(id)
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                schritt === id
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={ladeDemoDuell} className={LF_KNOPF}>
          Demo laden (MSFT vs. GOOGL)
        </button>
      </div>

      {busyLabel && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
          {busyLabel}
        </div>
      )}

      {/* SCHRITT 1: SETUP */}
      {schritt === 'setup' && (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-5 py-3">
            <h3 className="text-base font-semibold text-[var(--app-text)]">Head-to-Head Stock Duel konfigurieren (13–15 Min.)</h3>
          </div>
          <div className="grid gap-6 p-5 md:grid-cols-2">
            {/* Ticker A (Cyan) */}
            <div className="space-y-3 rounded-xl border border-sky-500/40 bg-sky-500/5 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-400">Ticker A (Cyan #38BDF8)</div>
              <input
                value={tickerA}
                onChange={(e) => setTickerA(e.target.value.toUpperCase())}
                placeholder="z. B. MSFT"
                className={LF_FELD}
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--app-text-muted)]">
                <span>Depot-Status:</span>
                {(['auto', 'yes', 'no'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOwnedA(opt)}
                    className={`rounded-lg px-2.5 py-1 ${ownedA === opt ? 'bg-sky-500 text-slate-950 font-semibold' : 'border border-[var(--app-border)]'}`}
                  >
                    {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Im Depot' : 'Nicht im Depot'}
                  </button>
                ))}
              </div>
              <label className="block text-xs text-[var(--app-text-muted)]">
                Optional: Fundamentaldaten-Export JSON ({exportNameA || 'Live-Abruf'})
                <input
                  type="file"
                  accept="application/json"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void leseExportDatei(f, 'A')
                  }}
                  className="mt-1 block w-full text-xs"
                />
              </label>
            </div>

            {/* Ticker B (Amber) */}
            <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">Ticker B (Amber #F59E0B)</div>
              <input
                value={tickerB}
                onChange={(e) => setTickerB(e.target.value.toUpperCase())}
                placeholder="z. B. GOOGL"
                className={LF_FELD}
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--app-text-muted)]">
                <span>Depot-Status:</span>
                {(['auto', 'yes', 'no'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOwnedB(opt)}
                    className={`rounded-lg px-2.5 py-1 ${ownedB === opt ? 'bg-amber-500 text-slate-950 font-semibold' : 'border border-[var(--app-border)]'}`}
                  >
                    {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Im Depot' : 'Nicht im Depot'}
                  </button>
                ))}
              </div>
              <label className="block text-xs text-[var(--app-text-muted)]">
                Optional: Fundamentaldaten-Export JSON ({exportNameB || 'Live-Abruf'})
                <input
                  type="file"
                  accept="application/json"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void leseExportDatei(f, 'B')
                  }}
                  className="mt-1 block w-full text-xs"
                />
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-3 border-t border-[var(--app-border)] px-5 py-4">
            <button type="button" disabled={Boolean(busyLabel)} onClick={() => void datenLaden()} className={LF_KNOPF_PRIMAER}>
              Daten &amp; Filings laden
            </button>
          </div>
        </section>
      )}

      {/* SCHRITT 2: VERIFY */}
      {schritt === 'verify' && comparison && (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex items-center justify-between px-5 py-3">
            <h3 className="text-base font-semibold text-[var(--app-text)]">
              Parallele Fakten &amp; Strict Grounding: {comparison.companyA.ticker} vs. {comparison.companyB.ticker}
            </h3>
            <span className="text-xs font-mono text-[var(--app-text-muted)]">
              Scorecard: {comparison.companyA.scorecard100.total}/100 vs. {comparison.companyB.scorecard100.total}/100
            </span>
          </div>

          <div className="grid gap-5 p-5 md:grid-cols-2">
            {[
              { co: comparison.companyA, border: 'border-sky-500/40', accent: 'text-sky-400' },
              { co: comparison.companyB, border: 'border-amber-500/40', accent: 'text-amber-400' },
            ].map(({ co, border, accent }) => (
              <div key={co.ticker} className={`space-y-3 rounded-xl border ${border} bg-[var(--app-surface-muted)]/30 p-4`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className={`text-lg font-bold ${accent}`}>{co.ticker} · {co.companyName}</div>
                    <div className="text-xs text-[var(--app-text-muted)]">
                      {co.businessModel.revenueModelTag} · Moat {co.moat.averageScore}/10 ({co.moat.verdict}) · Scorecard {co.scorecard100.total}/100
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-black/20 p-2">
                    <div className="text-[var(--app-text-muted)]">10Y $10k Endwert</div>
                    <div className="font-mono font-bold">${Math.round(co.backtest.endUsd).toLocaleString('en-US')} ({co.backtest.cagrPct}%)</div>
                  </div>
                  <div className="rounded-lg bg-black/20 p-2">
                    <div className="text-[var(--app-text-muted)]">ROIC vs. WACC</div>
                    <div className="font-mono font-bold">
                      {co.capitalBalance.roicPct ?? '—'}% vs. {co.capitalBalance.waccPct}% ({co.capitalBalance.valueSpreadPp ?? '—'}pp)
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/20 p-2">
                    <div className="text-[var(--app-text-muted)]">Fwd P/E vs. 10Y Med</div>
                    <div className="font-mono font-bold">
                      {co.valuation.forwardPe.current ?? '—'}x ({co.valuation.forwardPe.deltaVsMedianPct ?? '—'}%)
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/20 p-2">
                    <div className="text-[var(--app-text-muted)]">Implied 5Y CAGR</div>
                    <div className="font-mono font-bold">
                      {co.valuation.implied5y ? `${co.valuation.implied5y.baseCagrPct}%–${co.valuation.implied5y.bullCagrPct}%` : '—'}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-black/20 p-3 text-xs">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold">Filing Insight ({co.businessModel.filingInsight.sourceLabel})</span>
                    <GroundingBadge status={co.businessModel.filingInsight.groundingStatus} />
                  </div>
                  <p className="text-[var(--app-text)]">{co.businessModel.filingInsight.headline}</p>
                  <p className="mt-1 italic text-[var(--app-text-muted)]">“{co.businessModel.filingInsight.evidenceQuote}”</p>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-black/20 p-3 text-xs">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold">Guardrail &amp; Exit Trigger</span>
                    <GroundingBadge status={co.guardrail.groundingStatus} />
                  </div>
                  <p>Holds if: {co.guardrail.thesisHoldsIf}</p>
                  <p className="mt-0.5 text-red-300">Exit if: {co.guardrail.exitTriggerIf}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 border-t border-[var(--app-border)] px-5 py-4">
            <button type="button" disabled={Boolean(busyLabel)} onClick={() => void skriptGenerieren()} className={LF_KNOPF_PRIMAER}>
              7-Kapitel-Skript generieren (1.950–2.150 Wörter)
            </button>
          </div>
        </section>
      )}

      {/* SCHRITT 3: STUDIO, STIMME & RENDER */}
      {schritt === 'studio' && plan && (
        <div className="space-y-6">
          <section className="app-section-shell">
            <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <h3 className="text-base font-semibold text-[var(--app-text)]">
                Remotion Vorschau · {plan.tickerA} vs. {plan.tickerB}
              </h3>
              <div className="text-xs font-mono text-[var(--app-text-muted)]">
                Wörter: {validation?.totalWords ?? 0} / Ziel {DUEL_WORT_BUDGET.gesamtMin}–{DUEL_WORT_BUDGET.gesamtMax} (~{validation?.estimatedMinutes ?? 0} Min.)
              </div>
            </div>
            <div className="p-5">
              <DuelPreview plan={plan} chapterBlobUrls={chapterBlobUrls} />

              {validation && (validation.errors.length > 0 || validation.warnings.length > 0) && (
                <div className="mt-4 space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  {validation.errors.map((err, i) => (
                    <div key={`e-${i}`} className="font-semibold text-red-300">ERR: {err}</div>
                  ))}
                  {validation.warnings.slice(0, 8).map((w, i) => (
                    <div key={`w-${i}`} className="text-amber-200">WARN: {w}</div>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || !stimmeKonfiguriert}
                  onClick={() => void kapitelVertonen(plan).finally(() => setBusyLabel(null))}
                  className={LF_KNOPF_PRIMAER}
                >
                  Alle 7 Kapitel vertonen (ElevenLabs)
                </button>
                <button
                  type="button"
                  disabled={renderStatus.running || Boolean(busyLabel)}
                  onClick={() => void videoRendern(plan, chapterBlobUrls)}
                  className={LF_KNOPF}
                >
                  {renderStatus.running ? `Rendere… ${renderStatus.prozent}%` : 'MP4 rendern'}
                </button>
                {renderStatus.blob && (
                  <button type="button" onClick={downloadMp4} className={LF_KNOPF}>
                    MP4 herunterladen
                  </button>
                )}
                <button type="button" onClick={downloadMetaTxt} className={LF_KNOPF}>
                  youtube_meta.txt speichern
                </button>
              </div>
            </div>
          </section>

          {/* 7-Kapitel Skript-Editor */}
          <section className="app-section-shell">
            <div className="app-surface-card-header px-5 py-3">
              <h3 className="text-base font-semibold text-[var(--app-text)]">7-Kapitel Skript-Editor</h3>
            </div>
            <div className="divide-y divide-[var(--app-border)]">
              {plan.chapters.map((ch, idx) => (
                <div key={ch.id} className="space-y-2 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[var(--app-text)]">
                      Kapitel {ch.nummer}: {ch.titel}{' '}
                      <span className="ml-2 font-mono text-xs text-[var(--app-text-muted)]">
                        ({ch.wordCount} Wörter · Ziel {ch.targetWords[0]}–{ch.targetWords[1]})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyLabel) || !stimmeKonfiguriert}
                      onClick={() => void kapitelVertonen(plan, idx, true).finally(() => setBusyLabel(null))}
                      className={LF_KNOPF}
                    >
                      {chapterBlobUrls[ch.id] ? 'Neu vertonen' : 'Vertonen'}
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={ch.scriptText}
                    onChange={(e) => updateChapterScript(idx, e.target.value)}
                    className={`${LF_FELD} text-xs leading-relaxed`}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* YouTube Upload */}
          <section className="app-section-shell">
            <div className="app-surface-card-header px-5 py-3">
              <h3 className="text-base font-semibold text-[var(--app-text)]">YouTube Upload</h3>
            </div>
            <div className="space-y-3 p-5">
              <input value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} className={LF_FELD} placeholder="Video-Titel" />
              <textarea rows={5} value={uploadDesc} onChange={(e) => setUploadDesc(e.target.value)} className={`${LF_FELD} text-xs`} />
              <div className="flex flex-wrap items-center gap-3">
                <select value={ytPrivacy} onChange={(e) => setYtPrivacy(e.target.value as YoutubePrivacy)} className={LF_FELD + ' max-w-[160px]'}>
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
