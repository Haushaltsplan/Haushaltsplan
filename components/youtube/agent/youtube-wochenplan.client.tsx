'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PaAktienSucheInput, type AktienSucheAuswahl } from '@/components/portfolio-analyse/pa-aktien-suche-input'
import type { YoutubeKanalStatus } from '@/components/youtube/youtube-hub.client'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import { VidiqRadarStrip } from '@/components/youtube/vidiq/vidiq-radar-strip.client'
import { istManuellGestoppt, parseWochenplanText } from '@/lib/youtube/agent/qa-logik'
import type {
  AgentAuftrag,
  AgentAutomatikStatus,
  AgentLongformModell,
  AgentWorkerHeartbeat,
} from '@/lib/youtube/agent/types'
import {
  AGENT_STANDARD_ZEITZONE,
  AGENT_WOCHENTAGE,
  berechneNaechstenStartIso,
  formatCountdown,
  type AgentWochentag,
} from '@/lib/youtube/agent/zeitplan'
import { formatDauerKurz } from '@/lib/youtube/render-progress'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  YOUTUBE_LANGUAGES,
  kombiniereDatumZeitZuIso,
  validierePublishAt,
  zerlegeIsoInLokalDatumZeit,
  type YoutubePlaylistSummary,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

const PRIVACY_LABEL: Record<YoutubePrivacy, string> = {
  private: 'Privat',
  unlisted: 'Unlisted',
  public: 'Öffentlich',
}

const MODELL_META: Record<
  AgentLongformModell,
  {
    titel: string
    dauer: string
    beschreibung: string
    badgeKlasse: string
    themaPlaceholder: string
    hinweisePlaceholder: string
  }
> = {
  aktienanalyse: {
    titel: 'Aktienanalyse (Deep-Dive)',
    dauer: '13–15 Min · 7 Kapitel',
    beschreibung: '10Y-Realitätscheck, Geschäftsmodell, 4-Säulen-Moat, Cash-Maschine, Kapitalallokation, Bewertungskorridor & Kaufzone.',
    badgeKlasse: 'border-red-500/40 bg-red-500/10 text-red-200',
    themaPlaceholder: 'z. B. Preismacht im Zahlungsnetzwerk & ob die aktuelle Bewertung überzogen ist',
    hinweisePlaceholder: 'Optionale Hinweise (z. B. Fokus auf AI-CapEx, Margin-Expansion vs. SBC, oder Insider-Verkäufe einordnen)',
  },
  aktienduell: {
    titel: 'Aktienduell (Head-to-Head)',
    dauer: '13–15 Min · 7 Kapitel',
    beschreibung: 'Direkter Vergleich zweier Rivalen (Aktie A vs. Aktie B) inkl. 10Y-Backtest, Return Attribution, Moat-Duell & 100-Punkte-Scorecard.',
    badgeKlasse: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
    themaPlaceholder: 'z. B. Wer liefert die bessere 5-Jahres-Rendite ab heutigem Multiple?',
    hinweisePlaceholder: 'Optionale Hinweise (z. B. "Bruttomarge weglassen" bei Zahlungsnetzwerken, Fokus auf Cloud-Wachstum)',
  },
  quarterly_earnings: {
    titel: 'Quarterly Earnings',
    dauer: '6,5–8 Min · 4 Kapitel',
    beschreibung: 'Autonomer Live-Abruf von 8-K/10-Q, Earnings Call Q&A & Konsens: Beat/Miss-Check, Focus-KPIs, Guidance & Thesis Guardrails.',
    badgeKlasse: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    themaPlaceholder: 'z. B. Warum fiel die Aktie trotz EPS-Beat? Fokus auf Cloud-Auftragsbestand & Ausblick',
    hinweisePlaceholder: 'Optionale Hinweise (z. B. "-4.5% After-Hours", "Non-GAAP Basis", oder Fokus auf CapEx-Guidance)',
  },
}

const SCHNELL_ZEITEN = ['07:00', '10:00', '14:00', '18:00', '21:00'] as const

const BEISPIEL_PLAN = `Montag 18:00 | Aktienanalyse | SPGI | Monopol-Preismacht & Bewertung | Fokus auf Ratings-Zyklus
Mittwoch 18:00 | Aktienduell | MSFT vs GOOGL | Cloud & KI-Marge im 5-Jahres-Check | Bruttomarge einbeziehen
Freitag 16:30 | Earnings | ASML | Q4 2025 Net Bookings & Guidance | -3.2% After-Hours`

function statusAnzeige(a: AgentAuftrag, jetztMs: number): { text: string; klasse: string } {
  switch (a.status) {
    case 'wartend': {
      const cd = formatCountdown(a.startAm, jetztMs)
      return {
        text: cd === 'Sofort fällig' ? 'Startbereit (sofort fällig)' : `Geplant (${cd})`,
        klasse: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
      }
    }
    case 'laeuft':
      return {
        text: `Produziert… ${a.fortschritt}%`,
        klasse: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
      }
    case 'fertig':
      return {
        text: a.privacy === 'private' ? 'Privat auf YouTube' : 'Hochgeladen',
        klasse: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
      }
    case 'qa_warnung':
      return {
        text: 'Hochgeladen (mit Hinweis)',
        klasse: 'border-amber-400/50 bg-amber-400/15 text-amber-200',
      }
    case 'qa_fehler':
      return {
        text: 'Gestoppt (QA/Analyst)',
        klasse: 'border-red-500/60 bg-red-500/15 text-red-300',
      }
    case 'fehler':
      if (istManuellGestoppt(a)) {
        return {
          text: 'Manuell gestoppt',
          klasse: 'border-zinc-500/50 bg-zinc-500/15 text-zinc-200',
        }
      }
      return {
        text: 'Fehlgeschlagen',
        klasse: 'border-red-500/60 bg-red-500/15 text-red-300',
      }
  }
}

function LiveRenderFortschritt({
  auftrag,
  jetztMs,
  trackKlasse,
  labelKlasse,
}: {
  auftrag: AgentAuftrag
  jetztMs: number
  trackKlasse: string
  labelKlasse: string
}) {
  const startIso = auftrag.gestartetAm || auftrag.aktualisiertAm
  const startMs = Date.parse(startIso)
  const updateMs = Date.parse(auftrag.aktualisiertAm)
  const laufSek = Number.isFinite(startMs) ? Math.max(0, Math.floor((jetztMs - startMs) / 1000)) : null
  const heartbeatSek = Number.isFinite(updateMs) ? Math.max(0, Math.floor((jetztMs - updateMs) / 1000)) : null
  const veraltet = heartbeatSek != null && heartbeatSek > 90

  return (
    <div className="space-y-1.5">
      <div className={`flex flex-wrap items-center justify-between gap-2 text-xs ${labelKlasse}`}>
        <span className="font-medium">{auftrag.schritt}</span>
        <span className="font-mono font-semibold">{auftrag.fortschritt}%</span>
      </div>
      <div className={`h-2 overflow-hidden rounded-full ${trackKlasse}`}>
        <div className="h-full bg-amber-400 transition-[width] duration-300" style={{ width: `${Math.max(4, auftrag.fortschritt)}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] opacity-85">
        {laufSek != null ? <span>Läuft seit: {formatDauerKurz(laufSek)}</span> : null}
        {heartbeatSek != null ? (
          <span className={`inline-flex items-center gap-1.5 ${veraltet ? 'font-medium text-red-300' : ''}`}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${veraltet ? 'bg-red-400' : 'animate-pulse bg-emerald-400'}`} />
            {veraltet ? `Kein Live-Update seit ${formatDauerKurz(heartbeatSek)}` : `Live-Update vor ${formatDauerKurz(heartbeatSek)}`}
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function YoutubeWochenplan({ ytStatus }: { ytStatus?: YoutubeKanalStatus }) {
  const [auftraege, setAuftraege] = useState<AgentAuftrag[]>([])
  const [heartbeat, setHeartbeat] = useState<AgentWorkerHeartbeat | null>(null)
  const [automatik, setAutomatik] = useState<AgentAutomatikStatus | null>(null)
  const [autostartBusy, setAutostartBusy] = useState(false)
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)
  const [stoppendId, setStoppendId] = useState<string | null>(null)

  // Schritt 1: Longform-Modell
  const [modell, setModell] = useState<AgentLongformModell>('aktienanalyse')

  // Schritt 2: Aktien, Thema, Hinweise
  const [gewaehlt, setGewaehlt] = useState<{ ticker: string; firmenname: string; isin: string | null } | null>(null)
  const [gewaehltB, setGewaehltB] = useState<{ ticker: string; firmenname: string; isin: string | null } | null>(null)
  const [sucheFehler, setSucheFehler] = useState<string | null>(null)
  const [sucheFehlerB, setSucheFehlerB] = useState<string | null>(null)
  const [quartal, setQuartal] = useState('')
  const [thema, setThema] = useState('')
  const [hinweise, setHinweise] = useState('')

  // Schritt 3: Exakter Produktionsstart
  const [startModus, setStartModus] = useState<'termin' | 'sofort'>('termin')
  const [wochentag, setWochentag] = useState<AgentWochentag>('Montag')
  const [uhrzeit, setUhrzeit] = useState('18:00')
  const [privacy, setPrivacy] = useState<YoutubePrivacy>('private')
  const [publishOptionenOffen, setPublishOptionenOffen] = useState(false)
  const [publishConfig, setPublishConfig] = useState<YoutubePublishSettings>(DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  const [publishGeplant, setPublishGeplant] = useState(false)
  const [publishDatum, setPublishDatum] = useState(() => zerlegeIsoInLokalDatumZeit(null).date)
  const [publishZeit, setPublishZeit] = useState(() => zerlegeIsoInLokalDatumZeit(null).time)
  const [ytPlaylists, setYtPlaylists] = useState<YoutubePlaylistSummary[]>([])

  // Batch & UI-States
  const [planText, setPlanText] = useState('')
  const [offenBericht, setOffenBericht] = useState<Record<string, boolean>>({})
  const [editId, setEditId] = useState<string | null>(null)
  const [editThema, setEditThema] = useState('')
  const [editHinweise, setEditHinweise] = useState('')
  const [editQuartal, setEditQuartal] = useState('')
  const [editWochentag, setEditWochentag] = useState<AgentWochentag>('Montag')
  const [editUhrzeit, setEditUhrzeit] = useState('18:00')
  const [editPrivacy, setEditPrivacy] = useState<YoutubePrivacy>('private')
  const [jetztMs, setJetztMs] = useState(() => Date.now())

  const geparsterPlan = useMemo(() => parseWochenplanText(planText), [planText])

  const berechneterStart = useMemo(() => {
    if (startModus === 'sofort') return null
    return berechneNaechstenStartIso({
      wochentag,
      uhrzeit,
      zeitzone: AGENT_STANDARD_ZEITZONE,
      jetzt: new Date(jetztMs),
    })
  }, [startModus, wochentag, uhrzeit, jetztMs])

  const ladeAuftraege = useCallback(async (leise = false) => {
    if (!leise) setLaedt(true)
    try {
      const r = await lfApi<{
        ok: true
        auftraege: AgentAuftrag[]
        heartbeat: AgentWorkerHeartbeat | null
        automatik?: AgentAutomatikStatus | null
      }>('/api/youtube/agent')
      setAuftraege(r.auftraege)
      setHeartbeat(r.heartbeat ?? null)
      if (r.automatik !== undefined) setAutomatik(r.automatik ?? null)
      setFehler(null)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Produktionsplan konnte nicht geladen werden.')
    } finally {
      if (!leise) setLaedt(false)
    }
  }, [])

  useEffect(() => {
    void ladeAuftraege()
    void fetch('/api/youtube/publish-defaults', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { defaults?: Partial<YoutubePublishSettings> } | null) => {
        if (j?.defaults) {
          setPublishConfig((prev) => ({ ...prev, ...j.defaults }))
          if (j.defaults.privacy) setPrivacy(j.defaults.privacy)
        }
      })
      .catch(() => undefined)
    void fetch('/api/youtube/playlists', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { playlists?: YoutubePlaylistSummary[] } | null) => {
        if (Array.isArray(j?.playlists)) setYtPlaylists(j.playlists)
      })
      .catch(() => undefined)
  }, [ladeAuftraege])

  const wartende = useMemo(() => auftraege.filter((a) => a.status === 'wartend'), [auftraege])
  const laufender = useMemo(() => auftraege.find((a) => a.status === 'laeuft') ?? null, [auftraege])
  const hatAktive = wartende.length > 0 || laufender != null

  useEffect(() => {
    const intervallMs = laufender != null ? 4_000 : hatAktive ? 8_000 : 20_000
    const timer = window.setInterval(() => {
      void ladeAuftraege(true)
    }, intervallMs)
    return () => window.clearInterval(timer)
  }, [hatAktive, laufender, ladeAuftraege])

  useEffect(() => {
    const tick = window.setInterval(() => {
      setJetztMs(Date.now())
    }, laufender ? 1_000 : 15_000)
    return () => window.clearInterval(tick)
  }, [laufender])

  const sortierteAuftraege = useMemo(() => {
    const rang = (a: AgentAuftrag) => {
      if (a.status === 'laeuft') return 0
      if (a.status === 'wartend') return 1
      if (a.status === 'qa_fehler' || a.status === 'fehler') return 2
      return 3
    }
    return [...auftraege].sort((a, b) => {
      const ra = rang(a)
      const rb = rang(b)
      if (ra !== rb) return ra - rb
      if (a.status === 'wartend' && b.status === 'wartend') {
        if (a.startAm && b.startAm) return a.startAm.localeCompare(b.startAm)
        if (!a.startAm && b.startAm) return -1
        if (a.startAm && !b.startAm) return 1
      }
      return b.erstelltAm.localeCompare(a.erstelltAm)
    })
  }, [auftraege])

  function zuAuswahl(auswahl: AktienSucheAuswahl) {
    const rohSym = auswahl.meta.symbolYahoo?.trim() || auswahl.meta.name
    const ticker = rohSym.split('.')[0]?.trim().toUpperCase() || rohSym.toUpperCase()
    return {
      ticker,
      firmenname: auswahl.meta.name,
      isin: auswahl.isin ?? null,
    }
  }

  async function kopiereText(text: string, erfolg: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(erfolg)
    } catch {
      toast.error('Kopieren fehlgeschlagen.')
    }
  }

  async function toggleWindowsAutostart(install: boolean) {
    setAutostartBusy(true)
    try {
      const res = await lfApi<{ ok: true; meldung?: string; automatik?: AgentAutomatikStatus }>('/api/youtube/agent', {
        method: 'PATCH',
        json: { aktion: install ? 'install_autostart' : 'remove_autostart' },
      })
      if (res.automatik) setAutomatik(res.automatik)
      toast.success(res.meldung || (install ? 'Windows-Autostart aktiviert.' : 'Windows-Autostart deaktiviert.'))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Windows-Autostart fehlgeschlagen.')
    } finally {
      setAutostartBusy(false)
    }
  }

  async function videoEinplanen() {
    if (!gewaehlt) {
      toast.error('Bitte zuerst eine Aktie auswählen.')
      return
    }
    if (modell === 'aktienduell') {
      if (!gewaehltB) {
        toast.error('Bitte auch Aktie B (Gegner) für das Aktienduell auswählen.')
        return
      }
      if (gewaehlt.ticker === gewaehltB.ticker) {
        toast.error('Aktie A und Aktie B müssen unterschiedlich sein.')
        return
      }
    }

    setSpeichert(true)
    try {
      const zeitPayload =
        startModus === 'sofort'
          ? {
              geplantFuer: 'Sofort',
              startAm: new Date().toISOString(),
              wochentag: null,
              uhrzeit: null,
            }
          : {
              geplantFuer: berechneterStart?.geplantFuerKurz ?? `${wochentag} · ${uhrzeit}`,
              startAm: berechneterStart?.startAmIso ?? null,
              wochentag,
              uhrzeit,
              zeitzone: AGENT_STANDARD_ZEITZONE,
            }

      let targetPublishAt: string | null = null
      if (publishGeplant) {
        const iso = kombiniereDatumZeitZuIso(publishDatum, publishZeit)
        const check = validierePublishAt(iso, 15)
        if (!check.ok) {
          toast.error(check.fehler)
          setSpeichert(false)
          return
        }
        targetPublishAt = check.iso
      }

      await lfApi('/api/youtube/agent', {
        json: {
          ...zeitPayload,
          typ: modell,
          ticker: gewaehlt.ticker,
          isin: gewaehlt.isin,
          firmenname: gewaehlt.firmenname,
          tickerB: modell === 'aktienduell' ? gewaehltB?.ticker ?? null : null,
          isinB: modell === 'aktienduell' ? gewaehltB?.isin ?? null : null,
          firmennameB: modell === 'aktienduell' ? gewaehltB?.firmenname ?? null : null,
          thema: thema.trim(),
          hinweise: hinweise.trim(),
          quartal: modell === 'quarterly_earnings' ? quartal.trim() || null : null,
          privacy: publishGeplant ? 'private' : privacy,
          publishConfig: {
            ...publishConfig,
            privacy: publishGeplant ? 'private' : privacy,
            publishAt: targetPublishAt,
          },
        },
      })

      toast.success(
        startModus === 'sofort'
          ? `${gewaehlt.ticker} zum Sofortstart eingereiht.`
          : `${gewaehlt.ticker} für ${berechneterStart?.anzeigeLabel ?? `${wochentag} ${uhrzeit}`} geplant.`,
      )
      setGewaehlt(null)
      setGewaehltB(null)
      setThema('')
      setHinweise('')
      setQuartal('')
      await ladeAuftraege(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Einplanen fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function batchEinreihen() {
    if (!geparsterPlan.length) {
      toast.error('Keine gültigen Zeilen erkannt.')
      return
    }
    setSpeichert(true)
    try {
      const r = await lfApi<{ ok: true; auftraege: AgentAuftrag[] }>('/api/youtube/agent', {
        json: { eintraege: geparsterPlan.map((e) => ({ ...e, privacy })) },
      })
      setPlanText('')
      await ladeAuftraege(true)
      toast.success(`${r.auftraege.length} Longform-Videos eingereiht.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Batch-Planung fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function produktionStoppen(id: string) {
    setStoppendId(id)
    try {
      await lfApi('/api/youtube/agent', { method: 'PATCH', json: { id, aktion: 'stop' } })
      await ladeAuftraege(true)
      toast.success('Produktion gestoppt.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Stoppen fehlgeschlagen.')
    } finally {
      setStoppendId(null)
    }
  }

  async function sofortStarten(id: string) {
    try {
      await lfApi('/api/youtube/agent', { method: 'PATCH', json: { id, aktion: 'start_now' } })
      await ladeAuftraege(true)
      toast.success('Auftrag auf Sofortstart umgestellt.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Sofortstart fehlgeschlagen.')
    }
  }

  async function erneutStarten(id: string, sofort = false) {
    try {
      await lfApi('/api/youtube/agent', { method: 'PATCH', json: { id, aktion: 'retry', sofort } })
      await ladeAuftraege(true)
      toast.success(sofort ? 'Sofortstart angefordert.' : 'Wieder eingereiht.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Retry fehlgeschlagen.')
    }
  }

  function oeffneEditor(a: AgentAuftrag) {
    setEditId(a.id)
    setEditThema(a.thema)
    setEditHinweise(a.hinweise)
    setEditQuartal(a.quartal ?? '')
    setEditWochentag(a.wochentag ?? 'Montag')
    setEditUhrzeit(a.uhrzeit ?? '18:00')
    setEditPrivacy(a.privacy)
  }

  async function speichereEdit(id: string) {
    setSpeichert(true)
    try {
      await lfApi('/api/youtube/agent', {
        method: 'PATCH',
        json: {
          id,
          thema: editThema,
          hinweise: editHinweise,
          quartal: editQuartal || null,
          wochentag: editWochentag,
          uhrzeit: editUhrzeit,
          zeitzone: AGENT_STANDARD_ZEITZONE,
          privacy: editPrivacy,
        },
      })
      setEditId(null)
      await ladeAuftraege(true)
      toast.success('Auftrag aktualisiert.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function auftragLoeschen(id: string) {
    try {
      await lfApi(`/api/youtube/agent?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      setAuftraege((liste) => liste.filter((x) => x.id !== id))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Löschen fehlgeschlagen.')
    }
  }

  const metaAktiv = MODELL_META[modell]

  return (
    <div className="space-y-4">
      {/* Vollautomatik-Banner (Zero-Touch) */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-semibold ${
                  automatik?.aktiv || heartbeat?.online
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    automatik?.aktiv || heartbeat?.online ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {automatik?.label ??
                  (heartbeat?.online
                    ? `Vollautomatik aktiv (${heartbeat.mode} · Ping vor ${heartbeat.sekundenHer}s)`
                    : 'Vollautomatik bereit')}
              </span>

              {ytStatus ? (
                <span
                  className={`rounded-full border px-2.5 py-1 font-medium ${
                    ytStatus.connected
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-red-500/40 bg-red-500/10 text-red-300'
                  }`}
                >
                  {ytStatus.connected ? `YouTube: ${ytStatus.channelTitle || 'Verbunden'}` : 'YouTube noch nicht verbunden'}
                </span>
              ) : null}
            </div>

            <div className="text-[11px] text-[var(--app-text-muted)]">
              <strong className="font-medium text-[var(--app-text)]">
                Kein manueller Start nötig — der Agent startet, prüft, korrigiert, rendert und lädt automatisch hoch.
              </strong>{' '}
              {automatik?.hinweis ?? ''}
            </div>

            {automatik ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                <span
                  className={`rounded-md border px-2 py-0.5 ${
                    automatik.lambdaBereit
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900/60 text-zinc-400'
                  }`}
                >
                  {automatik.lambdaBereit ? '✓ Remotion Lambda' : 'Lokaler Render'}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 ${
                    automatik.elevenLabsBereit
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/30 bg-red-500/10 text-red-300'
                  }`}
                >
                  {automatik.elevenLabsBereit ? '✓ ElevenLabs' : 'ElevenLabs fehlt'}
                </span>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-200">
                  ✓ Auto-Retry
                </span>
                {heartbeat ? (
                  <span className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-0.5 text-[var(--app-text-muted)]">
                    Letzter Ping: {heartbeat.mode} vor {heartbeat.sekundenHer}s
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {automatik && !automatik.istVercel && automatik.windowsAutostartAktiv !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              {automatik.windowsAutostartAktiv ? (
                <>
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-200">
                    ✓ Windows-Autostart aktiv
                  </span>
                  <button
                    type="button"
                    disabled={autostartBusy}
                    className={LF_KNOPF}
                    onClick={() => void toggleWindowsAutostart(false)}
                  >
                    Deaktivieren
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={autostartBusy}
                  className={LF_KNOPF_PRIMAER}
                  onClick={() => void toggleWindowsAutostart(true)}
                >
                  {autostartBusy ? 'Richte ein…' : 'Windows-Autostart aktivieren'}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <VidiqRadarStrip onQueued={() => void ladeAuftraege(true)} />

      {/* Laufender Auftrag */}
      {laufender ? (
        <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-amber-200">
              Agent produziert gerade ({MODELL_META[laufender.typ].titel}):{' '}
              {laufender.firmenname ?? laufender.ticker}
              {laufender.tickerB ? ` vs. ${laufender.firmennameB ?? laufender.tickerB}` : ''}
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-semibold text-amber-200">
                {laufender.fortschritt}%
              </span>
              <button
                type="button"
                disabled={stoppendId === laufender.id}
                onClick={() => void produktionStoppen(laufender.id)}
                className="rounded-lg border border-red-500/50 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
              >
                {stoppendId === laufender.id ? 'Stoppt…' : 'Produktion stoppen'}
              </button>
            </div>
          </div>
          <LiveRenderFortschritt
            auftrag={laufender}
            jetztMs={jetztMs}
            trackKlasse="bg-black/35"
            labelKlasse="text-amber-100/90"
          />
        </div>
      ) : null}

      {/* Neuer Produktionsauftrag */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            Neues Longform-Video autonom planen
          </h2>
          <span className="text-xs text-[var(--app-text-muted)]">
            Selbstkontrolle: Daten-Audit &amp; Auto-Repair · 2-stufiges Analysten-Review · Audio- &amp; Vision-QA
          </span>
        </div>

        <div className="space-y-5 px-4 py-4 sm:px-5">
          {/* 1. Modell wählen */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              1. Longform-Modell wählen
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(['aktienanalyse', 'aktienduell', 'quarterly_earnings'] as AgentLongformModell[]).map((id) => {
                const m = MODELL_META[id]
                const aktiv = modell === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setModell(id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      aktiv
                        ? 'border-red-500 bg-red-500/10 text-[var(--app-text)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--app-text)]">{m.titel}</span>
                      <span className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 text-[10px]">
                        {m.dauer}
                      </span>
                    </div>
                    <div className="mt-1 text-xs leading-relaxed opacity-85">{m.beschreibung}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2. Aktie(n), Thema & Hinweise */}
          <div className="space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              2. {modell === 'aktienduell' ? 'Beide Duell-Aktien, Thema & Hinweise' : 'Aktie, Thema & Hinweise'}
            </div>

            <div className={modell === 'aktienduell' ? 'grid gap-3 sm:grid-cols-2' : undefined}>
              <div>
                {modell === 'aktienduell' ? (
                  <div className="mb-1 text-[11px] font-medium text-[var(--app-text-muted)]">Aktie A</div>
                ) : null}
                {gewaehlt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5">
                    <div>
                      <div className="text-sm font-semibold text-[var(--app-text)]">
                        {gewaehlt.firmenname} <span className="text-emerald-300">({gewaehlt.ticker})</span>
                      </div>
                      <div className="text-xs text-[var(--app-text-muted)]">
                        {gewaehlt.isin ? `ISIN: ${gewaehlt.isin} · ` : ''}Live-Daten &amp; SEC-Filings werden beim Start frisch geladen
                      </div>
                    </div>
                    <button type="button" className={LF_KNOPF} onClick={() => setGewaehlt(null)}>
                      Ändern
                    </button>
                  </div>
                ) : (
                  <PaAktienSucheInput
                    nurSuche
                    kompakt
                    fehler={sucheFehler}
                    onFehler={setSucheFehler}
                    placeholder="Firmenname, Ticker oder ISIN suchen (z. B. Visa, S&P Global, ASML)…"
                    onAuswahl={(a) => {
                      setGewaehlt(zuAuswahl(a))
                      setSucheFehler(null)
                    }}
                  />
                )}
              </div>

              {modell === 'aktienduell' ? (
                <div>
                  <div className="mb-1 text-[11px] font-medium text-[var(--app-text-muted)]">Aktie B (Gegner)</div>
                  {gewaehltB ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5">
                      <div>
                        <div className="text-sm font-semibold text-[var(--app-text)]">
                          {gewaehltB.firmenname} <span className="text-sky-300">({gewaehltB.ticker})</span>
                        </div>
                        <div className="text-xs text-[var(--app-text-muted)]">Direkter Duell-Gegner</div>
                      </div>
                      <button type="button" className={LF_KNOPF} onClick={() => setGewaehltB(null)}>
                        Ändern
                      </button>
                    </div>
                  ) : (
                    <PaAktienSucheInput
                      nurSuche
                      kompakt
                      fehler={sucheFehlerB}
                      onFehler={setSucheFehlerB}
                      placeholder="Zweite Aktie suchen (z. B. Mastercard, Alphabet, Moody's)…"
                      onAuswahl={(a) => {
                        setGewaehltB(zuAuswahl(a))
                        setSucheFehlerB(null)
                      }}
                    />
                  )}
                </div>
              ) : null}
            </div>

            {modell === 'quarterly_earnings' ? (
              <label className="block text-xs text-[var(--app-text-muted)]">
                Quartal (optional — leer lassen für automatische Erkennung des neuesten Berichts)
                <input
                  value={quartal}
                  onChange={(e) => setQuartal(e.target.value)}
                  placeholder="z. B. Q4 2025 oder Q1 2026"
                  className={`${LF_FELD} mt-1`}
                />
              </label>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-[var(--app-text-muted)]">
                Thema / Leitfrage
                <input
                  value={thema}
                  onChange={(e) => setThema(e.target.value)}
                  placeholder={metaAktiv.themaPlaceholder}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="block text-xs text-[var(--app-text-muted)]">
                Optionale Hinweise für den Analysten-Agenten
                <textarea
                  value={hinweise}
                  onChange={(e) => setHinweise(e.target.value)}
                  rows={2}
                  placeholder={metaAktiv.hinweisePlaceholder}
                  className={`${LF_FELD} mt-1`}
                />
              </label>
            </div>
          </div>

          {/* 3. Exakter Produktionsstart (Wochentag + Uhrzeit) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
                3. Wann soll der Agent exakt mit der Produktion beginnen?
              </span>
              <div className="inline-flex rounded-xl border border-[var(--app-border)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setStartModus('termin')}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    startModus === 'termin' ? 'bg-red-600 text-white' : 'text-[var(--app-text-muted)]'
                  }`}
                >
                  Wochentag &amp; Uhrzeit
                </button>
                <button
                  type="button"
                  onClick={() => setStartModus('sofort')}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    startModus === 'sofort' ? 'bg-red-600 text-white' : 'text-[var(--app-text-muted)]'
                  }`}
                >
                  Sofort starten
                </button>
              </div>
            </div>

            {startModus === 'termin' ? (
              <div className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-7">
                  {AGENT_WOCHENTAGE.map((tag) => {
                    const aktiv = wochentag === tag
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setWochentag(tag)}
                        className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                          aktiv
                            ? 'bg-red-600 text-white'
                            : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                        }`}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>

                <div className="grid gap-3 sm:grid-cols-[200px_1fr_240px] sm:items-end">
                  <label className="block text-xs text-[var(--app-text-muted)]">
                    Genaue Uhrzeit ({AGENT_STANDARD_ZEITZONE})
                    <input
                      type="time"
                      value={uhrzeit}
                      onChange={(e) => setUhrzeit(e.target.value || '18:00')}
                      className={`${LF_FELD} mt-1 font-mono`}
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SCHNELL_ZEITEN.map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setUhrzeit(z)}
                        className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs ${
                          uhrzeit === z
                            ? 'border-red-500 bg-red-500/15 text-red-200'
                            : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                        }`}
                      >
                        {z}
                      </button>
                    ))}
                  </div>
                  <label className="block text-xs text-[var(--app-text-muted)]">
                    YouTube-Sichtbarkeit
                    <select
                      value={privacy}
                      onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
                      className={`${LF_FELD} mt-1`}
                    >
                      <option value="private">Privat (Empfohlen)</option>
                      <option value="unlisted">Unlisted — nur mit Link</option>
                      <option value="public">Öffentlich</option>
                    </select>
                  </label>
                </div>

                {berechneterStart ? (
                  <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
                    Produktion startet exakt am <strong>{berechneterStart.anzeigeLabel}</strong> ({AGENT_STANDARD_ZEITZONE}) ·{' '}
                    <span className="font-mono text-sky-300">{formatCountdown(berechneterStart.startAmIso, jetztMs)}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="grid gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 sm:grid-cols-[1fr_240px] sm:items-center">
                <p className="text-xs text-emerald-100">
                  Der Auftrag wird sofort als fällig markiert und startet beim nächsten Durchlauf des PC-Workers.
                </p>
                <label className="block text-xs text-[var(--app-text-muted)]">
                  YouTube-Sichtbarkeit
                  <select
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
                    className={`${LF_FELD} mt-1`}
                  >
                    <option value="private">Privat (Empfohlen)</option>
                    <option value="unlisted">Unlisted — nur mit Link</option>
                    <option value="public">Öffentlich</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* 4. Erweiterte YouTube-Veröffentlichungs-Einstellungen */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            <button
              type="button"
              onClick={() => setPublishOptionenOffen((o) => !o)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--app-text)]"
            >
              <span>
                YouTube-Veröffentlichung (Termin, Playlists, Compliance)
                {publishGeplant ? ` · Geplant: ${publishDatum} ${publishZeit}` : ''}
                {publishConfig.playlistIds.length > 0 ? ` · ${publishConfig.playlistIds.length} Playlist(s)` : ''}
              </span>
              <span className="text-[var(--app-text-muted)]">{publishOptionenOffen ? '▲ Weniger' : '▼ Konfigurieren'}</span>
            </button>
            {publishOptionenOffen ? (
              <div className="space-y-3 border-t border-[var(--app-border)] p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--app-text)]">
                    <input
                      type="checkbox"
                      checked={publishGeplant}
                      onChange={(e) => setPublishGeplant(e.target.checked)}
                    />
                    Exakten Veröffentlichungszeitpunkt planen (YouTube publishAt)
                  </label>
                  {publishGeplant ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="date"
                        value={publishDatum}
                        onChange={(e) => setPublishDatum(e.target.value)}
                        className={`${LF_FELD} max-w-[155px] font-mono text-xs`}
                      />
                      <input
                        type="time"
                        value={publishZeit}
                        onChange={(e) => setPublishZeit(e.target.value)}
                        className={`${LF_FELD} max-w-[115px] font-mono text-xs`}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-2 sm:grid-cols-4">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2">
                    <input
                      type="checkbox"
                      checked={publishConfig.selfDeclaredMadeForKids}
                      onChange={(e) => setPublishConfig((c) => ({ ...c, selfDeclaredMadeForKids: e.target.checked }))}
                    />
                    Für Kinder (COPPA)
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2">
                    <input
                      type="checkbox"
                      checked={publishConfig.containsSyntheticMedia}
                      onChange={(e) => setPublishConfig((c) => ({ ...c, containsSyntheticMedia: e.target.checked }))}
                    />
                    KI-Inhalt (Standard: Ja)
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2">
                    <input
                      type="checkbox"
                      checked={publishConfig.autoPostComment}
                      onChange={(e) => setPublishConfig((c) => ({ ...c, autoPostComment: e.target.checked }))}
                    />
                    Erster Kommentar auto
                  </label>
                  <select
                    value={publishConfig.defaultAudioLanguage}
                    onChange={(e) =>
                      setPublishConfig((c) => ({ ...c, defaultAudioLanguage: e.target.value, defaultLanguage: e.target.value }))
                    }
                    className={`${LF_FELD} text-xs`}
                  >
                    {YOUTUBE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>{l.label}</option>
                    ))}
                  </select>
                </div>

                {ytPlaylists.length > 0 ? (
                  <div className="space-y-1">
                    <div className="text-[var(--app-text-muted)]">Automatisch diesen Playlists zuordnen:</div>
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {ytPlaylists.map((pl) => {
                        const checked = publishConfig.playlistIds.includes(pl.id)
                        return (
                          <label key={pl.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPublishConfig((c) => ({
                                  ...c,
                                  playlistIds: c.playlistIds.includes(pl.id)
                                    ? c.playlistIds.filter((x) => x !== pl.id)
                                    : [...c.playlistIds, pl.id],
                                }))
                              }
                            />
                            <span className="truncate">{pl.title}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--app-text-muted)]">
              {gewaehlt
                ? `${metaAktiv.titel} · ${gewaehlt.ticker}${modell === 'aktienduell' && gewaehltB ? ` vs ${gewaehltB.ticker}` : ''} · ${PRIVACY_LABEL[privacy]}`
                : 'Oben Modell, Aktie(n) und Startzeitpunkt festlegen.'}
            </span>
            <button
              type="button"
              className={LF_KNOPF_PRIMAER}
              disabled={speichert || !gewaehlt || (modell === 'aktienduell' && !gewaehltB)}
              onClick={() => void videoEinplanen()}
            >
              {speichert
                ? 'Speichert…'
                : startModus === 'sofort'
                  ? '+ Sofort einreihen'
                  : `+ Für ${wochentag} ${uhrzeit} planen`}
            </button>
          </div>

          <details className="border-t border-[var(--app-border)] pt-3 text-xs">
            <summary className="cursor-pointer select-none text-[var(--app-text-muted)] hover:text-[var(--app-text)]">
              Profi-Option: Mehrere Longform-Videos per Text-Liste planen
            </summary>
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[var(--app-text)]">Erkannte Einträge: {geparsterPlan.length}</span>
                <button
                  type="button"
                  className="text-xs text-[var(--app-text-muted)] underline hover:text-[var(--app-text)]"
                  onClick={() => setPlanText(BEISPIEL_PLAN)}
                >
                  Beispiel einfügen
                </button>
              </div>
              <textarea
                value={planText}
                onChange={(e) => setPlanText(e.target.value)}
                rows={4}
                placeholder={BEISPIEL_PLAN}
                className={`${LF_FELD} font-mono text-xs`}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  className={LF_KNOPF}
                  disabled={speichert || geparsterPlan.length === 0}
                  onClick={() => void batchEinreihen()}
                >
                  Liste einreihen ({geparsterPlan.length})
                </button>
              </div>
            </div>
          </details>
        </div>
      </section>

      {/* Produktions-Queue */}
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
          <h3 className="text-base font-semibold tracking-tight text-[var(--app-text)]">
            Produktionsplan &amp; Analysten-Berichte ({auftraege.length})
          </h3>
          <button type="button" className={`${LF_KNOPF} ml-auto`} disabled={laedt} onClick={() => void ladeAuftraege()}>
            {laedt ? 'Lädt…' : 'Aktualisieren'}
          </button>
        </div>

        <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
          {fehler ? (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{fehler}</p>
          ) : null}
          {!laedt && !fehler && sortierteAuftraege.length === 0 ? (
            <p className="text-sm text-[var(--app-text-muted)]">
              Noch keine Videos eingeplant. Wähle oben ein Longform-Modell, Thema und genauen Produktionsstart.
            </p>
          ) : null}

          {sortierteAuftraege.map((a) => {
            const st = statusAnzeige(a, jetztMs)
            const mMeta = MODELL_META[a.typ]
            const qa = a.qaBericht
            const ab = a.analystBericht
            const zeigeBericht = Boolean(offenBericht[a.id])
            const displayTicker = a.tickerB ? `${a.ticker} vs ${a.tickerB}` : a.ticker
            const displayName = a.tickerB
              ? `${a.firmenname ?? a.ticker} vs. ${a.firmennameB ?? a.tickerB}`
              : a.firmenname
                ? `${a.firmenname} (${a.ticker})`
                : a.ticker
            const kannWiederholen =
              a.status === 'fehler' || a.status === 'qa_fehler' || a.status === 'fertig' || a.status === 'qa_warnung'

            return (
              <div key={a.id} className="space-y-2 rounded-xl border border-[var(--app-border)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-32 text-xs font-semibold text-[var(--app-text)]">{a.geplantFuer}</span>
                  <span className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${mMeta.badgeKlasse}`}>
                    {mMeta.titel}
                  </span>
                  <span className="text-sm font-semibold text-[var(--app-text)]">
                    {displayName}
                    {a.tickerB ? <span className="ml-1.5 text-xs text-[var(--app-text-muted)]">({displayTicker})</span> : null}
                  </span>
                  {a.quartal ? (
                    <span className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 text-[11px] text-[var(--app-text-muted)]">
                      {a.quartal}
                    </span>
                  ) : null}
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${st.klasse}`}>
                    {st.text}
                  </span>
                  <span className="text-xs text-[var(--app-text-muted)]">· {PRIVACY_LABEL[a.privacy]}</span>

                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {a.status === 'wartend' && a.startAm && Date.parse(a.startAm) > jetztMs ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void sofortStarten(a.id)}>
                        Jetzt starten
                      </button>
                    ) : null}
                    {a.status === 'wartend' ? (
                      <button
                        type="button"
                        className={LF_KNOPF}
                        onClick={() => (editId === a.id ? setEditId(null) : oeffneEditor(a))}
                      >
                        {editId === a.id ? 'Abbrechen' : 'Bearbeiten'}
                      </button>
                    ) : null}
                    {a.studioUrl ? (
                      <a
                        href={a.studioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
                      >
                        Im YouTube Studio prüfen
                      </a>
                    ) : null}
                    {a.youtubeUrl ? (
                      <a href={a.youtubeUrl} target="_blank" rel="noreferrer" className="text-xs text-red-300 underline">
                        Video öffnen
                      </a>
                    ) : null}
                    {ab?.packaging?.pinnedComment ? (
                      <button
                        type="button"
                        className={LF_KNOPF}
                        onClick={() => void kopiereText(ab.packaging!.pinnedComment!, 'Pinned Comment kopiert')}
                      >
                        Pinned Comment
                      </button>
                    ) : null}
                    {qa || ab ? (
                      <button
                        type="button"
                        className={LF_KNOPF}
                        onClick={() => setOffenBericht((p) => ({ ...p, [a.id]: !p[a.id] }))}
                      >
                        Experten-Bericht
                        {ab?.scriptReview ? ` · Analyst ${ab.scriptReview.gesamtScore}/100` : ''}
                        {qa ? ` · QA ${qa.gesamtStatus}` : ''}
                      </button>
                    ) : null}
                    {kannWiederholen ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void erneutStarten(a.id, true)}>
                        Neu produzieren
                      </button>
                    ) : null}
                    {a.status === 'laeuft' ? (
                      <button
                        type="button"
                        disabled={stoppendId === a.id}
                        onClick={() => void produktionStoppen(a.id)}
                        className="rounded-lg border border-red-500/50 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
                      >
                        {stoppendId === a.id ? 'Stoppt…' : 'Produktion stoppen'}
                      </button>
                    ) : null}
                    {a.status !== 'laeuft' ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void auftragLoeschen(a.id)}>
                        Entfernen
                      </button>
                    ) : null}
                  </div>
                </div>

                {a.thema ? <p className="text-xs text-[var(--app-text)]">Thema: {a.thema}</p> : null}
                {a.hinweise ? <p className="text-xs text-[var(--app-text-muted)]">Hinweise: {a.hinweise}</p> : null}

                {editId === a.id ? (
                  <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-[var(--app-text-muted)]">
                        Thema
                        <input
                          value={editThema}
                          onChange={(e) => setEditThema(e.target.value)}
                          className={`${LF_FELD} mt-1`}
                        />
                      </label>
                      <label className="block text-[var(--app-text-muted)]">
                        Hinweise
                        <input
                          value={editHinweise}
                          onChange={(e) => setEditHinweise(e.target.value)}
                          className={`${LF_FELD} mt-1`}
                        />
                      </label>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <label className="block text-[var(--app-text-muted)]">
                        Wochentag
                        <select
                          value={editWochentag}
                          onChange={(e) => setEditWochentag(e.target.value as AgentWochentag)}
                          className={`${LF_FELD} mt-1`}
                        >
                          {AGENT_WOCHENTAGE.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-[var(--app-text-muted)]">
                        Uhrzeit
                        <input
                          type="time"
                          value={editUhrzeit}
                          onChange={(e) => setEditUhrzeit(e.target.value || '18:00')}
                          className={`${LF_FELD} mt-1 font-mono`}
                        />
                      </label>
                      <label className="block text-[var(--app-text-muted)]">
                        Sichtbarkeit
                        <select
                          value={editPrivacy}
                          onChange={(e) => setEditPrivacy(e.target.value as YoutubePrivacy)}
                          className={`${LF_FELD} mt-1`}
                        >
                          <option value="private">Privat</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="public">Öffentlich</option>
                        </select>
                      </label>
                      {a.typ === 'quarterly_earnings' ? (
                        <label className="block text-[var(--app-text-muted)]">
                          Quartal
                          <input
                            value={editQuartal}
                            onChange={(e) => setEditQuartal(e.target.value)}
                            className={`${LF_FELD} mt-1`}
                          />
                        </label>
                      ) : null}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" className={LF_KNOPF} onClick={() => setEditId(null)}>
                        Abbrechen
                      </button>
                      <button
                        type="button"
                        className={LF_KNOPF_PRIMAER}
                        disabled={speichert}
                        onClick={() => void speichereEdit(a.id)}
                      >
                        Änderungen speichern
                      </button>
                    </div>
                  </div>
                ) : null}

                {a.status === 'laeuft' ? (
                  <LiveRenderFortschritt
                    auftrag={a}
                    jetztMs={jetztMs}
                    trackKlasse="bg-[var(--app-surface-muted)]"
                    labelKlasse="text-[var(--app-text-muted)]"
                  />
                ) : a.status === 'wartend' ? (
                  <p className="text-xs text-[var(--app-text-muted)]">{a.schritt}</p>
                ) : null}

                {a.fehler ? <p className="text-xs text-red-300">{a.fehler}</p> : null}

                {(qa || ab) && zeigeBericht ? (
                  <div className="space-y-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
                    {ab ? (
                      <div className="space-y-2 border-b border-[var(--app-border)] pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--app-text)]">
                            Daten-Audit &amp; Selbstreparatur ({ab.datenAuditVorher.score} → {ab.datenAuditNachher.score}/100)
                          </span>
                          {ab.quellenLog?.length ? (
                            <span className="text-[11px] text-[var(--app-text-muted)]">
                              Quellen: {ab.quellenLog.slice(0, 4).join(' · ')}
                            </span>
                          ) : null}
                        </div>

                        {ab.reparaturen.length > 0 ? (
                          <div className="space-y-1">
                            {ab.reparaturen.map((r, i) => (
                              <div key={i} className={r.erfolgreich ? 'text-emerald-300' : 'text-amber-300'}>
                                [Auto-Fix · {r.aktion}] {r.problem} → {r.loesung}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[var(--app-text-muted)]">Keine Daten-Reparaturen nötig.</div>
                        )}

                        {ab.analystBriefing.length > 0 ? (
                          <div className="space-y-0.5 text-[var(--app-text-muted)]">
                            <div className="font-medium text-[var(--app-text)]">Analysten-Pre-Flight-Briefing:</div>
                            {ab.analystBriefing.map((b, i) => (
                              <div key={i}>• {b}</div>
                            ))}
                          </div>
                        ) : null}

                        {ab.scriptReview ? (
                          <div className="space-y-1.5 pt-1">
                            <div className="font-semibold text-[var(--app-text)]">
                              Senior-Analyst Skript-Review: {ab.scriptReview.gesamtScore}/100 (Runden:{' '}
                              {ab.scriptReview.revisionsRunden})
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-6">
                              <div>Zahlen: {ab.scriptReview.dimensionen.zahlenIntegritaet}</div>
                              <div>Tiefe: {ab.scriptReview.dimensionen.boersenTiefe}</div>
                              <div>Thema/Hinw.: {ab.scriptReview.dimensionen.themaHinweise}</div>
                              <div>Spannung: {ab.scriptReview.dimensionen.spannungsbogen}</div>
                              <div>TTS: {ab.scriptReview.dimensionen.ttsSprechbarkeit}</div>
                              <div>Visuals: {ab.scriptReview.dimensionen.visualSync}</div>
                            </div>
                            {ab.scriptReview.behobeneProbleme.length > 0 ? (
                              <div className="text-emerald-300">
                                Selbstkorrektur behoben: {ab.scriptReview.behobeneProbleme.join(' | ')}
                              </div>
                            ) : null}
                            <div className="text-[var(--app-text-muted)]">{ab.scriptReview.fazit}</div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {qa ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-4 text-[var(--app-text-muted)]">
                          <span>Datenstand: {new Date(qa.datenStand).toLocaleString('de-DE')}</span>
                          <span>Dauer: {qa.audio.messung.dauerSek.toFixed(1)}s</span>
                          <span>
                            Lautstärke:{' '}
                            {qa.audio.messung.meanVolumeDb != null ? `${qa.audio.messung.meanVolumeDb.toFixed(1)} dB` : 'n/a'}
                          </span>
                          <span>Stille-Lücken: {qa.audio.messung.stilleLuecken.length}</span>
                        </div>
                        {qa.content.kritischeFehler.concat(qa.audio.kritischeFehler).map((err, i) => (
                          <div key={i} className="text-red-300">
                            Kritisch: {err}
                          </div>
                        ))}
                        {qa.content.warnungen.concat(qa.audio.warnungen).map((w, i) => (
                          <div key={i} className="text-amber-300">
                            Hinweis: {w}
                          </div>
                        ))}
                        <div className="text-[var(--app-text)]">{qa.vision.zusammenfassung}</div>
                        {qa.vision.befunde.filter((b) => b.status !== 'ok').length ? (
                          <div className="space-y-1">
                            {qa.vision.befunde
                              .filter((b) => b.status !== 'ok')
                              .map((b) => (
                                <div key={b.frameId} className={b.status === 'fehler' ? 'text-red-300' : 'text-amber-200'}>
                                  [{b.sekunden}s · {b.label} · {b.problemtyp}] {b.beschreibung}
                                </div>
                              ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
