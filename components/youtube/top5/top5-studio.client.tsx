'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PaAktienSucheInput, type AktienSucheAuswahl } from '@/components/portfolio-analyse/pa-aktien-suche-input'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import { VidiqPackagingWidget } from '@/components/youtube/vidiq/vidiq-packaging-widget.client'
import {
  ELEVENLABS_V4_SIMILARITY_DEFAULT,
  ELEVENLABS_V4_STABILITY_DEFAULT,
  ELEVENLABS_V4_STABILITY_MAX,
  ELEVENLABS_V4_STABILITY_MIN,
} from '@/lib/youtube/elevenlabs-modell'
import { aktualisiereTop5Beschreibung, recalculateAndGroundTop5 } from '@/lib/youtube/top5/top5-math'
import {
  buildTop5PinnedComment,
  buildTop5TitleOptions,
  computeTop5YoutubeChapters,
  formatTop5YoutubeMetaTxt,
} from '@/lib/youtube/top5/top5-packaging'
import { rendereTop5ImBrowser } from '@/lib/youtube/top5/top5-render-web'
import {
  TOP5_MOAT_VISUAL_VARIANTS,
  TOP5_STANDARD_TEMPO,
  type Top5ChapterPlan,
  type Top5KapitelId,
  type Top5MoatVisualVariant,
  type Top5Rank,
  type Top5StockInput,
  type Top5VideoPlan,
} from '@/lib/youtube/top5/top5-types'
import { pruefeTop5VideoPlan, zaehleTop5Woerter } from '@/lib/youtube/top5/top5-validator'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { DEFAULT_TOP5_PLAN } from '@/remotion/top5/demo-top5-plan'

const Top5Preview = dynamic(() => import('./top5-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full animate-pulse rounded-[14px] bg-[var(--app-surface-muted)]" />,
})

type Schritt = 'auswahl' | 'fakten' | 'skript' | 'stimme' | 'video'

const SCHRITTE: { id: Schritt; label: string }[] = [
  { id: 'auswahl', label: '1 · 5 Aktien' },
  { id: 'fakten', label: '2 · Fakten' },
  { id: 'skript', label: '3 · Skript' },
  { id: 'stimme', label: '4 · Stimme' },
  { id: 'video', label: '5 · Video' },
]

const VISUAL_LABELS: Record<Top5MoatVisualVariant, string> = {
  roic_wacc: 'ROIC vs. WACC Spread',
  margin_power: 'Gross / Op / FCF Margen',
  fcf_compounding: 'Mehrjahres-FCF-Trend',
  revenue_scale: 'Umsatz-Skalierung (5Y)',
  moat_pillars: '4-Säulen-Moat-Scorecard',
}

const STORAGE_KEY = 'top5_studio_projekte_v1'
const INITIAL_INPUTS: Top5StockInput[] = [
  { rank: 5, ticker: '', userNote: '' },
  { rank: 4, ticker: '', userNote: '' },
  { rank: 3, ticker: '', userNote: '' },
  { rank: 2, ticker: '', userNote: '' },
  { rank: 1, ticker: '', userNote: '' },
]

function base64ToBlobUrl(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
}

export function Top5Studio() {
  const [schritt, setSchritt] = useState<Schritt>('auswahl')
  const [inputs, setInputs] = useState<Top5StockInput[]>(INITIAL_INPUTS)
  const [themeNote, setThemeNote] = useState('')
  const [plan, setPlan] = useState<Top5VideoPlan | null>(null)
  const [loadingData, setLoadingData] = useState(false)
  const [generatingScript, setGeneratingScript] = useState(false)
  const [revisionText, setRevisionText] = useState<Record<string, string>>({})
  const [revisingId, setRevisingId] = useState<string | null>(null)
  const [runningCritic, setRunningCritic] = useState(false)

  // Stimme (ElevenLabs v4 — KEINE Musik!)
  const [stability, setStability] = useState(ELEVENLABS_V4_STABILITY_DEFAULT)
  const [similarity, setSimilarity] = useState(ELEVENLABS_V4_SIMILARITY_DEFAULT)
  const [chapterBlobUrls, setChapterBlobUrls] = useState<Record<string, string>>({})
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const [speakingAll, setSpeakingAll] = useState(false)

  // Render & Upload
  const [rendering, setRendering] = useState(false)
  const [renderProgress, setRenderProgress] = useState(0)
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadedVideoId, setUploadedVideoId] = useState<string | null>(null)

  // Letztes Projekt aus localStorage laden + optional ?tickers=... Deep-Link aus vidIQ übernehmen
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const sp = new URLSearchParams(window.location.search)
      const urlTickersRaw = sp.get('tickers')
      if (urlTickersRaw) {
        const parsedTickers = urlTickersRaw
          .split(',')
          .map((t) => t.trim().toUpperCase())
          .filter(Boolean)
          .slice(0, 5)
        if (parsedTickers.length > 0) {
          setInputs([
            { rank: 5, ticker: parsedTickers[0] ?? '', userNote: '' },
            { rank: 4, ticker: parsedTickers[1] ?? '', userNote: '' },
            { rank: 3, ticker: parsedTickers[2] ?? '', userNote: '' },
            { rank: 2, ticker: parsedTickers[3] ?? '', userNote: '' },
            { rank: 1, ticker: parsedTickers[4] ?? '', userNote: '' },
          ])
          setSchritt('auswahl')
          toast.success(`${parsedTickers.length} Ticker aus vidIQ vorausgewählt.`)
          const next = new URL(window.location.href)
          next.searchParams.delete('tickers')
          window.history.replaceState({}, '', next.pathname + next.search)
          return
        }
      }
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return
        const parsed = JSON.parse(raw) as Top5VideoPlan
        if (parsed?.mode === 'top5_buy_zone' && parsed.comparison?.stocks?.length === 5) {
          setPlan(parsed)
          setInputs(
            parsed.comparison.stocks
              .slice()
              .sort((a, b) => b.rank - a.rank)
              .map((s) => ({
                rank: s.rank,
                ticker: s.ticker,
                firmenname: s.companyName,
                userNote: s.userNote,
              })),
          )
        }
      } catch {
        /* ignore */
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const persistPlan = useCallback((next: Top5VideoPlan) => {
    setPlan(next)
    try {
      const slim: Top5VideoPlan = {
        ...next,
        chapters: next.chapters.map((c) => ({
          ...c,
          audioPath: c.audioPath?.startsWith('blob:') ? null : c.audioPath,
        })),
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim))
    } catch {
      /* Quota ignorieren */
    }
  }, [])

  const validation = useMemo(() => (plan ? pruefeTop5VideoPlan(plan) : null), [plan])

  function updateInput(idx: number, patch: Partial<Top5StockInput>) {
    setInputs((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  function swapRows(idxA: number, idxB: number) {
    setInputs((prev) => {
      if (idxB < 0 || idxB >= prev.length) return prev
      const copy = [...prev]
      const a = copy[idxA]!
      const b = copy[idxB]!
      copy[idxA] = { ...b, rank: a.rank }
      copy[idxB] = { ...a, rank: b.rank }
      return copy
    })
  }

  function uebernehmeSuche(idx: number, auswahl: AktienSucheAuswahl) {
    const sym = (
      auswahl.meta.symbolYahoo?.split('.')[0] ||
      auswahl.meta.symbolYahoo ||
      auswahl.isin ||
      ''
    ).toUpperCase()
    updateInput(idx, {
      ticker: sym,
      isin: auswahl.isin ?? auswahl.meta.isin ?? undefined,
      firmenname: auswahl.meta.name,
    })
  }

  async function datenLaden() {
    const filled = inputs.filter((i) => i.ticker.trim().length > 0)
    if (filled.length !== 5) {
      toast.error('Bitte alle 5 Aktien (#5 bis #1) auswählen.')
      return
    }
    setLoadingData(true)
    try {
      const res = await lfApi<{ ok: true; plan: Top5VideoPlan }>('/api/youtube/top5/load', {
        method: 'POST',
        json: { stocks: inputs, themeNote },
      })
      persistPlan(res.plan)
      setChapterBlobUrls({})
      setRenderedBlob(null)
      setUploadedVideoId(null)
      toast.success('Daten für alle 5 Aktien geladen (inkl. Drawdown & Moat-Varianten)!')
      setSchritt('fakten')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Laden fehlgeschlagen.')
    } finally {
      setLoadingData(false)
    }
  }

  function updateStockField(rank: Top5Rank, fn: (s: Top5VideoPlan['comparison']['stocks'][number]) => Top5VideoPlan['comparison']['stocks'][number]) {
    if (!plan) return
    const nextStocks = plan.comparison.stocks.map((s) => (s.rank === rank ? fn(s) : s))
    const nextComp = recalculateAndGroundTop5({
      schemaVersion: 1,
      loadedAt: plan.comparison.loadedAt,
      themeNote: plan.comparison.themeNote,
      warnings: plan.comparison.warnings,
      stocks: nextStocks,
    })
    const next: Top5VideoPlan = { ...plan, comparison: nextComp, updatedAt: new Date().toISOString() }
    next.youtubeMeta.description = aktualisiereTop5Beschreibung(next)
    persistPlan(next)
  }

  async function skriptGenerieren() {
    if (!plan) return
    setGeneratingScript(true)
    try {
      const res = await lfApi<{ ok: true; plan: Top5VideoPlan }>('/api/youtube/top5/script', {
        method: 'POST',
        json: { plan, customAngle: themeNote },
      })
      persistPlan(res.plan)
      setChapterBlobUrls({})
      toast.success('7-Kapitel-Skript erstellt & YPP-geprüft!')
      setSchritt('skript')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Skript-Generierung fehlgeschlagen.')
    } finally {
      setGeneratingScript(false)
    }
  }

  async function kapitelUeberarbeiten(chapterId: Top5KapitelId, overrideInstruction?: string) {
    if (!plan) return
    const instruction = (overrideInstruction ?? revisionText[chapterId] ?? '').trim()
    if (!instruction) {
      toast.error('Bitte kurze Änderungsanweisung eingeben.')
      return
    }
    setRevisingId(chapterId)
    try {
      const res = await lfApi<{ ok: true; plan: Top5VideoPlan }>('/api/youtube/top5/script', {
        method: 'POST',
        json: { plan, chapterId, instruction },
      })
      persistPlan(res.plan)
      if (!overrideInstruction) {
        setRevisionText((prev) => ({ ...prev, [chapterId]: '' }))
      }
      toast.success('Kapitel überarbeitet.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Revision fehlgeschlagen.')
    } finally {
      setRevisingId(null)
    }
  }

  async function preVoiceCriticPruefen() {
    if (!plan) return
    setRunningCritic(true)
    try {
      const res = await lfApi<{ ok: true; plan: Top5VideoPlan }>('/api/youtube/top5/script', {
        method: 'POST',
        json: { plan, criticOnly: true },
      })
      persistPlan(res.plan)
      toast.success('Pre-Voice-Critic abgeschlossen!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Pre-Voice-Critic fehlgeschlagen.')
    } finally {
      setRunningCritic(false)
    }
  }

  function updateChapterScript(chapterId: Top5KapitelId, scriptText: string) {
    if (!plan) return
    const next: Top5VideoPlan = {
      ...plan,
      updatedAt: new Date().toISOString(),
      chapters: plan.chapters.map((c) =>
        c.id === chapterId
          ? {
              ...c,
              scriptText,
              wordCount: zaehleTop5Woerter(scriptText),
              textHash: null,
              audioPath: null,
              durationMs: null,
              wordTimings: [],
            }
          : c,
      ),
    }
    persistPlan(next)
  }

  async function stimmeFuerKapitel(ch: Top5ChapterPlan, hookTestOnly = false): Promise<Top5ChapterPlan | null> {
    if (!plan) return null
    if (!ch.scriptText.trim()) {
      toast.error(`Kapitel ${ch.nummer} ist leer.`)
      return null
    }
    setSpeakingId(hookTestOnly ? `${ch.id}-hook` : ch.id)
    try {
      const idx = plan.chapters.findIndex((c) => c.id === ch.id)
      const prevTxt = idx > 0 ? plan.chapters[idx - 1]!.scriptText : undefined
      const nextTxt = idx < plan.chapters.length - 1 ? plan.chapters[idx + 1]!.scriptText : undefined
      const res = await lfApi<{
        ok: true
        audioBase64: string
        audioPath: string
        audioStoragePath: string | null
        durationMs: number
        wordTimings: Top5ChapterPlan['wordTimings']
        textHash: string
        tempoApplied: number
      }>('/api/youtube/top5/voice', {
        method: 'POST',
        json: {
          action: 'generate',
          projectId: plan.projectId,
          chapter: ch,
          previousChapterText: prevTxt,
          nextChapterText: nextTxt,
          stability,
          similarity,
          tempo: plan.wiedergabeTempo ?? TOP5_STANDARD_TEMPO,
          hookTestOnly,
        },
      })
      const blobUrl = base64ToBlobUrl(res.audioBase64)
      if (hookTestOnly) {
        new Audio(blobUrl).play().catch(() => undefined)
        toast.success('Hook-Test wird abgespielt.')
        return null
      }
      setChapterBlobUrls((prev) => ({ ...prev, [ch.id]: blobUrl }))
      const updatedChapter: Top5ChapterPlan = {
        ...ch,
        audioPath: blobUrl,
        audioStoragePath: res.audioStoragePath,
        durationMs: res.durationMs,
        wordTimings: res.wordTimings,
        textHash: res.textHash,
        tempoApplied: res.tempoApplied,
      }
      return updatedChapter
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `Stimme für Kapitel ${ch.nummer} fehlgeschlagen.`)
      return null
    } finally {
      setSpeakingId(null)
    }
  }

  async function alleStimmenErzeugen() {
    if (!plan) return
    setSpeakingAll(true)
    try {
      const updated = [...plan.chapters]
      for (let i = 0; i < updated.length; i++) {
        const res = await stimmeFuerKapitel(updated[i]!, false)
        if (!res) break
        updated[i] = res
        persistPlan({ ...plan, chapters: [...updated], updatedAt: new Date().toISOString() })
      }
      // Kapitel-Timestamps & Beschreibung automatisch aktualisieren
      const withAudio: Top5VideoPlan = { ...plan, chapters: updated, updatedAt: new Date().toISOString() }
      withAudio.youtubeChapters = computeTop5YoutubeChapters(withAudio)
      withAudio.youtubeMeta.titleOptions = buildTop5TitleOptions(withAudio)
      withAudio.youtubeMeta.pinnedComment = buildTop5PinnedComment(withAudio)
      withAudio.youtubeMeta.description = aktualisiereTop5Beschreibung(withAudio)
      persistPlan(withAudio)
      toast.success('Alle 7 Kapitel vertont & Kapitel-Zeitstempel berechnet!')
    } finally {
      setSpeakingAll(false)
    }
  }

  async function cloudStimmenLaden() {
    if (!plan) return
    try {
      const res = await lfApi<{
        ok: true
        cached: Record<string, { available: boolean; url: string | null; durationMs: number | null; wordTimings: Top5ChapterPlan['wordTimings'] }>
      }>('/api/youtube/top5/voice', {
        method: 'POST',
        json: { action: 'restore', projectId: plan.projectId, chapters: plan.chapters },
      })
      let count = 0
      const nextUrls = { ...chapterBlobUrls }
      const nextChapters = plan.chapters.map((c) => {
        const hit = res.cached[c.id]
        if (hit?.available && hit.url) {
          nextUrls[c.id] = hit.url
          count += 1
          return {
            ...c,
            audioPath: hit.url,
            durationMs: hit.durationMs ?? c.durationMs,
            wordTimings: hit.wordTimings.length ? hit.wordTimings : c.wordTimings,
          }
        }
        return c
      })
      setChapterBlobUrls(nextUrls)
      persistPlan({ ...plan, chapters: nextChapters })
      toast.success(`${count}/7 Stimmen aus dem Cloud-Speicher geladen.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Wiederherstellen fehlgeschlagen.')
    }
  }

  async function imBrowserRendern() {
    if (!plan) return
    setRendering(true)
    setRenderProgress(0)
    try {
      const blob = await rendereTop5ImBrowser(plan, chapterBlobUrls, (p) => setRenderProgress(Math.round(p * 100)))
      setRenderedBlob(blob)
      toast.success(`MP4 fertig (${(blob.size / 1e6).toFixed(1)} MB) — bereit für Download oder Upload!`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Browser-Render fehlgeschlagen.')
    } finally {
      setRendering(false)
    }
  }

  function mp4Download() {
    if (!renderedBlob) return
    const url = URL.createObjectURL(renderedBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = `top5-buy-zone-${Date.now()}.mp4`
    a.click()
    URL.revokeObjectURL(url)
  }

  function metaTxtDownload() {
    if (!plan) return
    const blob = new Blob([formatTop5YoutubeMetaTxt(plan)], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `top5-buy-zone-meta.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function zuYoutubeHochladen() {
    if (!plan || !renderedBlob) return
    setUploading(true)
    try {
      const initRes = await fetch('/api/youtube/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: plan.youtubeMeta.title.trim().slice(0, 100),
          description: plan.youtubeMeta.description,
          tags: plan.youtubeMeta.tags,
          privacy: plan.youtubeMeta.privacy,
          dateigroesse: renderedBlob.size,
        }),
      })
      const initJson = (await initRes.json()) as { uploadUrl?: string; error?: string }
      if (!initRes.ok || !initJson.uploadUrl) {
        throw new Error(initJson.error || 'Upload-Init fehlgeschlagen.')
      }
      const id = await ladeMp4ZuYoutube(initJson.uploadUrl, renderedBlob)
      setUploadedVideoId(id)
      toast.success('Auf YouTube hochgeladen!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'YouTube-Upload fehlgeschlagen.')
    } finally {
      setUploading(false)
    }
  }

  const previewPlan = plan ?? DEFAULT_TOP5_PLAN
  const voicedCount = plan ? plan.chapters.filter((c) => Boolean(chapterBlobUrls[c.id] || c.audioPath)).length : 0

  return (
    <div className="space-y-4">
      {/* Schritt-Navigation */}
      <div className="flex flex-wrap gap-2">
        {SCHRITTE.map((s) => {
          const active = schritt === s.id
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSchritt(s.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
              }`}
            >
              {s.label}
            </button>
          )
        })}
        <span className="ml-auto inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
          Clean Voice · Ohne Musik · YPP-Safe
        </span>
      </div>

      {/* SCHRITT 1: 5 Aktien manuell auswählen (#5 -> #1) */}
      {schritt === 'auswahl' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">
              1 · Wähle deine 5 Wide-Moat Aktien (Countdown #5 → #1)
            </h2>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            <p className="text-xs text-[var(--app-text-muted)]">
              Du entscheidest selbst über die 5 Titel und Reihenfolge. Die optionale <strong>persönliche Note</strong> pro Aktie
              fließt direkt ins Skript ein und macht jedes Video redaktionell einzigartig (bester YPP-Schutz).
            </p>

            <div className="space-y-2.5">
              {inputs.map((inp, idx) => (
                <div
                  key={inp.rank}
                  className="grid items-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 md:grid-cols-12"
                >
                  <div className="flex items-center gap-2 md:col-span-1">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-sm font-bold ${
                        inp.rank === 1 ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-800 text-zinc-200'
                      }`}
                    >
                      #{inp.rank}
                    </span>
                  </div>
                  <div className="md:col-span-3">
                    <PaAktienSucheInput
                      placeholder={`Aktie #${inp.rank} suchen…`}
                      onAuswahl={(a) => uebernehmeSuche(idx, a)}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      placeholder="Ticker (z. B. MSFT)"
                      value={inp.ticker}
                      onChange={(e) => updateInput(idx, { ticker: e.target.value.toUpperCase() })}
                      className={LF_FELD}
                    />
                  </div>
                  <div className="md:col-span-5">
                    <input
                      type="text"
                      placeholder="Optionale eigene Note (z. B. 'Fokus auf Cloud-CapEx & Burggraben')"
                      value={inp.userNote ?? ''}
                      onChange={(e) => updateInput(idx, { userNote: e.target.value })}
                      className={LF_FELD}
                    />
                  </div>
                  <div className="flex justify-end gap-1 md:col-span-1">
                    <button type="button" onClick={() => swapRows(idx, idx - 1)} disabled={idx === 0} className="rounded border border-[var(--app-border)] px-1.5 py-1 text-xs disabled:opacity-30">
                      ↑
                    </button>
                    <button type="button" onClick={() => swapRows(idx, idx + 1)} disabled={idx === inputs.length - 1} className="rounded border border-[var(--app-border)] px-1.5 py-1 text-xs disabled:opacity-30">
                      ↓
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--app-text-muted)]">Optionales Video-Thema / Leitfrage</span>
              <input
                type="text"
                placeholder="z. B. Quality compounders sold off on AI capex fears — which ones are real bargains?"
                value={themeNote}
                onChange={(e) => setThemeNote(e.target.value)}
                className={LF_FELD}
              />
            </label>

            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" disabled={loadingData} onClick={() => void datenLaden()} className={LF_KNOPF_PRIMAER}>
                {loadingData ? 'Lade Fundamentaldaten & 1Y-Kurse…' : 'Daten für 5 Aktien laden'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputs([
                    { rank: 5, ticker: 'V', firmenname: 'Visa', userNote: '' },
                    { rank: 4, ticker: 'SPGI', firmenname: 'S&P Global', userNote: '' },
                    { rank: 3, ticker: 'AMZN', firmenname: 'Amazon', userNote: '' },
                    { rank: 2, ticker: 'ASML', firmenname: 'ASML Holding', userNote: '' },
                    { rank: 1, ticker: 'MSFT', firmenname: 'Microsoft', userNote: '' },
                  ])
                }}
                className={LF_KNOPF}
              >
                Beispiel-5er laden
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* SCHRITT 2: Fakten, Drawdown, Bear Case & visuelle Linsen prüfen */}
      {schritt === 'fakten' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">
              2 · Fakten &amp; Moat-Argumente prüfen
            </h2>
            <button
              type="button"
              disabled={!plan || generatingScript}
              onClick={() => void skriptGenerieren()}
              className={LF_KNOPF_PRIMAER}
            >
              {generatingScript ? 'Schreibe 7-Kapitel-Skript…' : 'YPP-Skript generieren →'}
            </button>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            {!plan ? (
              <p className="text-sm text-[var(--app-text-muted)]">Bitte zuerst in Schritt 1 fünf Aktien laden.</p>
            ) : (
              plan.comparison.stocks
                .slice()
                .sort((a, b) => b.rank - a.rank)
                .map((s) => (
                  <div key={s.ticker} className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md px-2 py-0.5 font-mono text-xs font-bold text-black" style={{ background: s.brandColor }}>
                          #{s.rank}
                        </span>
                        <strong className="text-sm text-[var(--app-text)]">
                          {s.companyName} ({s.ticker})
                        </strong>
                        <span className="rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 font-mono text-[11px] text-red-200">
                          {s.drawdownPct.toFixed(1)}%
                        </span>
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                          {s.valuation.buyZoneStatus}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <label className="flex items-center gap-1.5 text-[var(--app-text-muted)]">
                          <input
                            type="checkbox"
                            checked={Boolean(s.owned)}
                            onChange={(e) => updateStockField(s.rank, (cur) => ({ ...cur, owned: e.target.checked }))}
                          />
                          Im Depot (Disclosure)
                        </label>
                        <select
                          value={s.moatVisualVariant}
                          onChange={(e) =>
                            updateStockField(s.rank, (cur) => ({
                              ...cur,
                              moatVisualVariant: e.target.value as Top5MoatVisualVariant,
                            }))
                          }
                          className="rounded-lg border border-[var(--app-border)] bg-black/30 px-2 py-1 text-xs text-[var(--app-text)]"
                        >
                          {TOP5_MOAT_VISUAL_VARIANTS.map((v) => (
                            <option key={v} value={v}>
                              {VISUAL_LABELS[v]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-2 text-xs md:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-amber-200">Bear Case / Marktangst</span>
                        <textarea
                          rows={2}
                          value={s.bearCaseSummary}
                          onChange={(e) => updateStockField(s.rank, (cur) => ({ ...cur, bearCaseSummary: e.target.value }))}
                          className={LF_FELD}
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-red-300">Ehrliches Hauptrisiko</span>
                        <textarea
                          rows={2}
                          value={s.keyRisk}
                          onChange={(e) => updateStockField(s.rank, (cur) => ({ ...cur, keyRisk: e.target.value }))}
                          className={LF_FELD}
                        />
                      </label>
                    </div>

                    <div className="grid gap-2 text-xs md:grid-cols-3">
                      {s.moatArguments.slice(0, 3).map((arg, i) => (
                        <label key={i} className="block space-y-1">
                          <span className="text-emerald-300">Moat-Argument {i + 1}</span>
                          <textarea
                            rows={2}
                            value={arg}
                            onChange={(e) =>
                              updateStockField(s.rank, (cur) => {
                                const args = [...cur.moatArguments]
                                args[i] = e.target.value
                                return { ...cur, moatArguments: args }
                              })
                            }
                            className={LF_FELD}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))
            )}
          </div>
        </section>
      ) : null}

      {/* SCHRITT 3: Skript & YPP-Compliance-Check */}
      {schritt === 'skript' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">
              3 · Skript &amp; YPP-Monetarisierungs-Prüfung
            </h2>
            <div className="flex gap-2">
              <button type="button" disabled={!plan || generatingScript} onClick={() => void skriptGenerieren()} className={LF_KNOPF}>
                {generatingScript ? 'Schreibt…' : 'Komplett neu generieren'}
              </button>
              <button type="button" onClick={() => setSchritt('stimme')} className={LF_KNOPF_PRIMAER}>
                Weiter zur Stimme →
              </button>
            </div>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            {validation ? (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  validation.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                    : 'border-red-500/40 bg-red-500/10 text-red-100'
                }`}
              >
                <p className="font-semibold">
                  YPP-Qualitäts-Score: {validation.yppScore}/100 · {validation.totalWords} Wörter · ~{validation.estimatedMinutes} Min. (bei {plan?.wiedergabeTempo ?? 1.1}×)
                </p>
                {validation.errors.length > 0 ? (
                  <ul className="mt-1 list-disc pl-4 text-red-200">
                    {validation.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                ) : null}
                {validation.warnings.length > 0 ? (
                  <ul className="mt-1 list-disc pl-4 text-amber-200">
                    {validation.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {/* Pre-Voice-Critic (Agent 3 — vor teurer ElevenLabs-Vertonung) */}
            {plan ? (
              <div
                className={`space-y-2 rounded-xl border p-3 text-xs ${
                  plan.criticReport
                    ? plan.criticReport.readyForVoice
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--app-text)]">
                      Pre-Voice-Critic (vor ElevenLabs){' '}
                      {plan.criticReport
                        ? `· ${plan.criticReport.overallScore}/100 · ${
                            plan.criticReport.readyForVoice ? 'Bereit für ElevenLabs' : 'Vor Vertonung nachbessern'
                          }`
                        : '· noch nicht geprüft'}
                    </p>
                    {plan.criticReport?.summary ? (
                      <p className="mt-0.5 text-[var(--app-text-muted)]">{plan.criticReport.summary}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={runningCritic || !plan}
                    onClick={() => void preVoiceCriticPruefen()}
                    className={LF_KNOPF}
                  >
                    {runningCritic ? 'Prüft…' : 'Pre-Voice-Critic prüfen'}
                  </button>
                </div>
                {plan.criticReport?.findings?.length ? (
                  <ul className="space-y-1.5 pt-1">
                    {plan.criticReport.findings.map((f, i) => (
                      <li
                        key={`${f.chapterId}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5"
                      >
                        <div className="space-y-0.5">
                          <span
                            className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              f.severity === 'blocker'
                                ? 'bg-red-500/20 text-red-300'
                                : f.severity === 'warn'
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : 'bg-sky-500/20 text-sky-200'
                            }`}
                          >
                            {f.severity}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--app-text-muted)]">{f.chapterId}</span>{' '}
                          <span className="text-[var(--app-text)]">{f.issue}</span>
                        </div>
                        <button
                          type="button"
                          disabled={revisingId === f.chapterId}
                          onClick={() => void kapitelUeberarbeiten(f.chapterId, f.fixInstruction)}
                          className={`${LF_KNOPF} shrink-0 text-[11px]`}
                        >
                          {revisingId === f.chapterId ? 'Fixt…' : 'Mit KI fixen'}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {(plan?.chapters ?? []).map((ch) => (
              <div key={ch.id} className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="text-[var(--app-text)]">
                    {ch.nummer}. {ch.titel}
                  </strong>
                  <span className="font-mono text-[var(--app-text-muted)]">
                    {zaehleTop5Woerter(ch.scriptText)} / {ch.targetWords[0]}–{ch.targetWords[1]} Wörter
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={ch.scriptText}
                  onChange={(e) => updateChapterScript(ch.id, e.target.value)}
                  className={LF_FELD}
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Optional: KI-Änderungswunsch für dieses Kapitel…"
                    value={revisionText[ch.id] ?? ''}
                    onChange={(e) => setRevisionText((p) => ({ ...p, [ch.id]: e.target.value }))}
                    className={LF_FELD}
                  />
                  <button
                    type="button"
                    disabled={revisingId === ch.id}
                    onClick={() => void kapitelUeberarbeiten(ch.id)}
                    className={`${LF_KNOPF} shrink-0`}
                  >
                    {revisingId === ch.id ? 'Überarbeitet…' : 'KI umschreiben'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* SCHRITT 4: ElevenLabs v4 Stimme (OHNE Musik!) */}
      {schritt === 'stimme' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">
              4 · Stimme (ElevenLabs v4 · {voicedCount}/7 fertig · ohne Musik)
            </h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void cloudStimmenLaden()} className={LF_KNOPF}>
                Cloud-Cache laden
              </button>
              <button type="button" disabled={!plan || speakingAll} onClick={() => void alleStimmenErzeugen()} className={LF_KNOPF_PRIMAER}>
                {speakingAll ? 'Vertont…' : 'Alle 7 Kapitel sprechen'}
              </button>
            </div>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            <div className="grid gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs sm:grid-cols-2">
              <label className="block space-y-1">
                <span>Stability: <strong>{stability.toFixed(2)}</strong></span>
                <input
                  type="range"
                  min={ELEVENLABS_V4_STABILITY_MIN}
                  max={ELEVENLABS_V4_STABILITY_MAX}
                  step={0.05}
                  value={stability}
                  onChange={(e) => setStability(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <label className="block space-y-1">
                <span>Similarity Boost: <strong>{similarity.toFixed(2)}</strong></span>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.05}
                  value={similarity}
                  onChange={(e) => setSimilarity(Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>

            {(plan?.chapters ?? []).map((ch) => {
              const audioUrl = chapterBlobUrls[ch.id] ?? ch.audioPath
              return (
                <div key={ch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--app-text)]">
                      {ch.nummer}. {ch.titel}
                    </p>
                    <p className="text-[11px] text-[var(--app-text-muted)]">
                      {ch.durationMs ? `${(ch.durationMs / 1000).toFixed(1)} s` : 'Noch nicht vertont'}
                    </p>
                  </div>
                  {audioUrl ? <audio controls src={audioUrl} className="h-8 max-w-[260px]" /> : null}
                  <div className="flex gap-2">
                    {ch.id === 'ch01_hook' ? (
                      <button
                        type="button"
                        disabled={speakingId === `${ch.id}-hook`}
                        onClick={() => void stimmeFuerKapitel(ch, true)}
                        className={LF_KNOPF}
                      >
                        Hook-Test
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={Boolean(speakingId) || speakingAll}
                      onClick={async () => {
                        const res = await stimmeFuerKapitel(ch, false)
                        if (res && plan) {
                          const next = {
                            ...plan,
                            chapters: plan.chapters.map((c) => (c.id === res.id ? res : c)),
                          }
                          persistPlan(next)
                          toast.success(`Kapitel ${ch.nummer} vertont.`)
                        }
                      }}
                      className={LF_KNOPF}
                    >
                      {speakingId === ch.id ? 'Spricht…' : 'Sprechen'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      {/* SCHRITT 5: Vorschau, MP4-Export & YouTube Upload */}
      {schritt === 'video' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">
              5 · Vorschau, MP4-Export &amp; YouTube-Upload (ohne Musik)
            </h2>
          </div>
          <div className="space-y-4 px-4 py-4 sm:px-5">
            <Top5Preview
              plan={{
                ...previewPlan,
                chapters: previewPlan.chapters.map((c) => ({
                  ...c,
                  audioPath: chapterBlobUrls[c.id] ?? c.audioPath,
                })),
              }}
            />

            {plan ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5">
                      <span className="text-[var(--app-text-muted)]">Tempo:</span>
                      <select
                        value={plan.wiedergabeTempo ?? TOP5_STANDARD_TEMPO}
                        onChange={(e) =>
                          persistPlan({ ...plan, wiedergabeTempo: Number(e.target.value) as 1 | 1.1 | 1.12 })
                        }
                        className="rounded border border-[var(--app-border)] bg-black/30 px-2 py-1"
                      >
                        <option value={1}>1.0×</option>
                        <option value={1.1}>1.1× (Standard)</option>
                        <option value={1.12}>1.12×</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5 text-[var(--app-text-muted)]">
                      <input
                        type="checkbox"
                        checked={Boolean(plan.uiSfxEnabled)}
                        onChange={(e) => persistPlan({ ...plan, uiSfxEnabled: e.target.checked })}
                      />
                      Dezente UI-SFX (keine Musik)
                    </label>
                    <select
                      value={plan.youtubeMeta.privacy}
                      onChange={(e) =>
                        persistPlan({
                          ...plan,
                          youtubeMeta: { ...plan.youtubeMeta, privacy: e.target.value as YoutubePrivacy },
                        })
                      }
                      className="rounded border border-[var(--app-border)] bg-black/30 px-2 py-1"
                    >
                      <option value="private">Privat</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="public">Öffentlich</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={rendering || voicedCount < 7} onClick={() => void imBrowserRendern()} className={LF_KNOPF_PRIMAER}>
                      {rendering ? `Rendert… ${renderProgress}%` : 'MP4 im Browser rendern'}
                    </button>
                    {renderedBlob ? (
                      <>
                        <button type="button" onClick={mp4Download} className={LF_KNOPF}>
                          MP4 herunterladen
                        </button>
                        <button type="button" disabled={uploading} onClick={() => void zuYoutubeHochladen()} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50">
                          {uploading ? 'Lädt hoch…' : 'Auf YouTube hochladen'}
                        </button>
                      </>
                    ) : null}
                    <button type="button" onClick={metaTxtDownload} className={LF_KNOPF}>
                      Meta (.txt)
                    </button>
                  </div>

                  {uploadedVideoId ? (
                    <div className="flex gap-3 text-xs text-emerald-300">
                      <a href={youtubeStudioUrl(uploadedVideoId)} target="_blank" rel="noreferrer" className="underline">
                        YouTube Studio öffnen
                      </a>
                      <a href={youtubeWatchUrl(uploadedVideoId)} target="_blank" rel="noreferrer" className="underline">
                        Video ansehen
                      </a>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-xs">
                  <VidiqPackagingWidget
                    contextType="top5"
                    ticker={plan.comparison.stocks.map((s) => s.ticker).join(', ')}
                    companyName="Top 5 Wide-Moat Buy Zone Stocks"
                    baseTitle={plan.youtubeMeta.title}
                    baseDescription={plan.youtubeMeta.description}
                    baseTags={plan.youtubeMeta.tags}
                    onApply={(patch) => {
                      const nextMeta = { ...plan.youtubeMeta }
                      if (patch.title) nextMeta.title = patch.title.slice(0, 100)
                      if (patch.tags) nextMeta.tags = patch.tags
                      if (patch.descriptionLead && !nextMeta.description.startsWith(patch.descriptionLead)) {
                        nextMeta.description = `${patch.descriptionLead}\n\n${nextMeta.description}`.slice(0, 4900)
                      }
                      persistPlan({ ...plan, youtubeMeta: nextMeta })
                    }}
                  />
                  <label className="block space-y-1">
                    <span className="text-[var(--app-text-muted)]">YouTube-Titel</span>
                    <input
                      type="text"
                      value={plan.youtubeMeta.title}
                      onChange={(e) =>
                        persistPlan({
                          ...plan,
                          youtubeMeta: { ...plan.youtubeMeta, title: e.target.value },
                        })
                      }
                      className={LF_FELD}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--app-text-muted)]">Beschreibung &amp; Kapitel</span>
                    <textarea
                      rows={5}
                      value={plan.youtubeMeta.description}
                      onChange={(e) =>
                        persistPlan({
                          ...plan,
                          youtubeMeta: { ...plan.youtubeMeta, description: e.target.value },
                        })
                      }
                      className={LF_FELD}
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  )
}
