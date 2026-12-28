'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { DuelStudio } from '@/components/youtube/duel/duel-studio.client'
import { EarningsStudio } from '@/components/youtube/earnings/earnings-studio.client'
import { Top5Studio } from '@/components/youtube/top5/top5-studio.client'
import { LongformStudio } from '@/components/youtube/longform/longform-studio.client'
import { YoutubeWochenplan } from '@/components/youtube/agent/youtube-wochenplan.client'
import { YoutubeAnalyticsStudio } from '@/components/youtube/analytics/youtube-analytics-studio.client'
import { YoutubeVidiqStudio } from '@/components/youtube/vidiq/youtube-vidiq-studio.client'
import { YoutubeVideoManager } from '@/components/youtube/youtube-video-manager.client'
import { PageChrome, PageHero } from '@/components/page-shell'

export type YoutubeKanalStatus = {
  configured: boolean
  connected: boolean
  channelTitle: string | null
}

type YoutubeModus = 'wochenplan' | 'analyse' | 'duel' | 'earnings' | 'top5' | 'studio' | 'analytics' | 'vidiq'

const TABS: { id: YoutubeModus; label: string; badge?: string }[] = [
  { id: 'wochenplan', label: 'KI-Agent (Planung)', badge: 'Auto' },
  { id: 'analyse', label: 'Aktienanalyse' },
  { id: 'duel', label: 'Aktienduell' },
  { id: 'earnings', label: 'Quarterly Earnings' },
  { id: 'top5', label: 'Top 5 Buy Zone', badge: 'Neu' },
  { id: 'studio', label: 'Mein Studio', badge: 'Upload' },
  { id: 'analytics', label: 'YouTube Analytics', badge: 'KI' },
  { id: 'vidiq', label: 'vidIQ Growth', badge: 'MCP' },
]

export function YoutubeHubClient() {
  const [modus, setModus] = useState<YoutubeModus>('wochenplan')
  const [yt, setYt] = useState<YoutubeKanalStatus>({ configured: false, connected: false, channelTitle: null })
  const [ytLaedt, setYtLaedt] = useState(false)

  const ladeYtStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/auth/status', { cache: 'no-store' })
      const j = (await res.json()) as YoutubeKanalStatus
      setYt({
        configured: Boolean(j.configured),
        connected: Boolean(j.connected),
        channelTitle: j.channelTitle ?? null,
      })
    } catch {
      setYt({ configured: false, connected: false, channelTitle: null })
    }
  }, [])

  useEffect(() => {
    void ladeYtStatus()
    const sp = new URLSearchParams(window.location.search)
    const modusParam = sp.get('modus')
    if (
      modusParam === 'analyse' ||
      modusParam === 'earnings' ||
      modusParam === 'duel' ||
      modusParam === 'wochenplan' ||
      modusParam === 'top5' ||
      modusParam === 'studio' ||
      modusParam === 'analytics' ||
      modusParam === 'vidiq'
    ) {
      setModus(modusParam)
    } else if (modusParam === 'moat' || modusParam === 'race') {
      setModus('wochenplan')
    }

    if (sp.get('yt') === 'connected') {
      toast.success('YouTube verbunden.')
      const next = new URL(window.location.href)
      next.searchParams.delete('yt')
      window.history.replaceState({}, '', next.pathname + next.search)
      void ladeYtStatus()
    }
    const err = sp.get('yt_error')
    if (err) {
      toast.error(`YouTube: ${err}`)
      const next = new URL(window.location.href)
      next.searchParams.delete('yt_error')
      window.history.replaceState({}, '', next.pathname + next.search)
    }
  }, [ladeYtStatus])

  async function youtubeVerbinden() {
    setYtLaedt(true)
    try {
      const res = await fetch('/api/youtube/auth/start', { method: 'POST' })
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !body.url) {
        toast.error(body.error ?? 'OAuth-Start fehlgeschlagen.')
        return
      }
      window.location.href = body.url
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Verbindung fehlgeschlagen.')
    } finally {
      setYtLaedt(false)
    }
  }

  async function youtubeTrennen() {
    setYtLaedt(true)
    try {
      const res = await fetch('/api/youtube/auth/disconnect', { method: 'POST' })
      if (!res.ok) {
        toast.error('Trennen fehlgeschlagen.')
        return
      }
      toast.success('YouTube getrennt.')
      setYt((s) => ({ ...s, connected: false, channelTitle: null }))
    } finally {
      setYtLaedt(false)
    }
  }

  function wechsleModus(next: YoutubeModus) {
    setModus(next)
    const u = new URL(window.location.href)
    if (next === 'wochenplan') u.searchParams.delete('modus')
    else u.searchParams.set('modus', next)
    window.history.replaceState({}, '', u.pathname + u.search)
  }

  const heroTitle =
    modus === 'wochenplan'
      ? 'Autonomer YouTube-Longform-Agent'
      : modus === 'analyse'
        ? 'Aktienanalyse (Deep-Dive · 13–15 Min.)'
        : modus === 'duel'
          ? 'Aktienduell (Head-to-Head · 13–15 Min.)'
          : modus === 'top5'
            ? 'Top 5 Buy Zone (Countdown · ~12 Min.)'
            : modus === 'studio'
              ? 'Mein Studio — Upload, Zeitplan & Video-Manager'
              : modus === 'analytics'
                ? 'YouTube Analytics & KI-Musteranalyse'
                : modus === 'vidiq'
                  ? 'vidIQ Growth Engine (Trends, Packaging & Outliers)'
                  : 'Quarterly Earnings (6–8 Min. · 5 Kapitel)'

  const heroDescription =
    modus === 'wochenplan'
      ? 'Modell wählen (Aktienanalyse, Aktienduell oder Quarterly Earnings), Thema & Hinweise vorgeben und exakten Produktionsstart (Wochentag + Uhrzeit) planen. Der KI-Analyst prüft & repariert Daten selbstständig, kontrolliert sein eigenes Skript und lädt nach Audio- & Vision-QA hoch.'
      : modus === 'analyse'
        ? 'Fundamentaldaten-Export und Quellen hochladen, Thema beschreiben. Daraus entstehen ein faktengeprüftes englisches Skript, deine Stimme und ein automatisch geschnittenes 16:9-Video.'
        : modus === 'duel'
          ? 'Zwei Aktien (Ticker A vs. Ticker B) im tiefgehenden 7-Kapitel-Parallelvergleich: 10Y-Backtest, Segment-Donuts, Moat-Belege, ROIC vs. WACC, 10Y-Bewertungskorridor, Implied 5Y CAGR & 100-Punkte-Scorecard.'
          : modus === 'top5'
            ? 'Wähle 5 Qualitätsaktien (#5 → #1) mit optionaler eigener Note. Automatisierter Drawdown-Chart, ehrlicher Bear Case, 5 rotierende Moat-Visuals (YPP-Schutz), 10Y-Bewertungskorridor & Master-Vergleichsmatrix — 100 % Clean Voice ohne Musik.'
            : modus === 'analytics'
              ? 'Automatisierter Abruf über YouTube Data API v3 & Analytics API v2 mit Snapshot-Historie, Template-Versionierung, Retention-Drop-Erkennung, harten statistischen Leitplanken und kanalübergreifenden KI-Reports (Human-in-the-Loop).'
              : modus === 'vidiq'
                ? 'Live-Anbindung an den offiziellen vidIQ MCP-Server: Trend→Template Opportunity Radar, Titel-/Tag-/Thumbnail-Booster, Outlier- & Blueprint-Lab sowie dynamischer Credit-Guard.'
                : '2-Spalten-Input (Schätzungen vs. Ergebnisse/Präsentation/Call) + After-Hours-Kursreaktion. 5 Kapitel im 1,1×-Export-Tempo mit deterministischer Finanz-Mathematik & Anti-Halluzinations-Grounding.'

  return (
    <PageChrome>
      <PageHero eyebrow="YouTube Longform Studio" title={heroTitle} description={heroDescription} />

      <div className="mb-4 flex flex-wrap gap-2 px-1">
        {TABS.map((t) => {
          const aktiv = modus === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => wechsleModus(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                aktiv
                  ? 'bg-red-600 text-white'
                  : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
              }`}
            >
              <span>{t.label}</span>
              {t.badge ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    aktiv ? 'bg-white/20 text-white' : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <section className="app-section-shell mb-4">
        <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">YouTube-Kanal</h2>
          {yt.connected ? (
            <span className="text-xs font-medium text-emerald-300">{yt.channelTitle || 'YouTube verbunden'}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5 sm:py-3.5">
          {!yt.configured ? (
            <p className="text-sm text-[var(--app-text-muted)]">
              <code>YOUTUBE_CLIENT_ID</code> und <code>YOUTUBE_CLIENT_SECRET</code> fehlen. Redirect:{' '}
              <code className="text-xs">/api/youtube/auth/callback</code>
            </p>
          ) : yt.connected ? (
            <>
              <p className="text-sm text-[var(--app-text-muted)]">
                Kanal verbunden — der autonome Agent und alle Longform-Studios können direkt als Privat/Unlisted/Öffentlich hochladen.
              </p>
              <button
                type="button"
                disabled={ytLaedt}
                onClick={() => void youtubeTrennen()}
                className="ml-auto rounded-lg border border-[var(--app-border)] px-3 py-1.5 text-sm text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
              >
                Trennen
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-[var(--app-text-muted)]">
                Einmal verbinden — danach laden sowohl der Agent als auch die Studios automatisch auf deinen Kanal hoch.
              </p>
              <button
                type="button"
                disabled={ytLaedt}
                onClick={() => void youtubeVerbinden()}
                className="ml-auto rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {ytLaedt ? 'Weiterleitung…' : 'YouTube verbinden'}
              </button>
            </>
          )}
        </div>
      </section>

      {modus === 'wochenplan' ? <YoutubeWochenplan ytStatus={yt} /> : null}
      {modus === 'analyse' ? <LongformStudio /> : null}
      {modus === 'duel' ? <DuelStudio /> : null}
      {modus === 'earnings' ? <EarningsStudio /> : null}
      {modus === 'top5' ? <Top5Studio /> : null}
      {modus === 'studio' ? <YoutubeVideoManager ytStatus={yt} /> : null}
      {modus === 'analytics' ? <YoutubeAnalyticsStudio ytStatus={yt} /> : null}
      {modus === 'vidiq' ? <YoutubeVidiqStudio ytStatus={yt} onSwitchTab={wechsleModus} /> : null}
    </PageChrome>
  )
}
