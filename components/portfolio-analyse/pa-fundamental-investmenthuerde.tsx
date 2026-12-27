'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  bewerteInvestmenthuerde,
  mergeInvestmenthuerdeMitKi,
  type InvestmentHuerdeGesamtUrteil,
  type InvestmentHuerdeKennzahlChip,
  type InvestmentHuerdePunkt,
  type InvestmentHuerdeStatus,
} from '@/lib/portfolio-analyse/investmenthuerde'
import {
  generiereInvestmenthuerdeKiClient,
  ladeInvestmenthuerdeKiAusLocalCache,
  ladeInvestmenthuerdeKiServerCache,
} from '@/lib/portfolio-analyse/investmenthuerde-ki-client'
import type { InvestmentHuerdeKiAntwort } from '@/lib/portfolio-analyse/investmenthuerde-ki-types'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'

const STATUS_BADGE: Record<
  InvestmentHuerdeStatus,
  { label: string; className: string; dot: string }
> = {
  erfuellt: {
    label: 'Erfüllt',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35',
    dot: 'bg-emerald-400',
  },
  teilweise: {
    label: 'Teilweise',
    className: 'bg-amber-500/15 text-amber-200 ring-amber-500/35',
    dot: 'bg-amber-400',
  },
  nicht_erfuellt: {
    label: 'Nicht erfüllt',
    className: 'bg-red-500/15 text-red-300 ring-red-500/35',
    dot: 'bg-red-400',
  },
  nicht_relevant: {
    label: 'Nicht wichtig',
    className: 'bg-sky-500/15 text-sky-200 ring-sky-500/35',
    dot: 'bg-sky-400',
  },
  keine_daten: {
    label: 'Keine Daten',
    className: 'bg-white/[0.06] text-[var(--app-text-muted)] ring-white/15',
    dot: 'bg-slate-400',
  },
}

const URTEIL_BADGE: Record<InvestmentHuerdeGesamtUrteil, string> = {
  bestanden: 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40',
  watchlist: 'bg-amber-500/20 text-amber-100 ring-amber-400/40',
  nicht_bestanden: 'bg-red-500/20 text-red-200 ring-red-400/40',
  unvollstaendig: 'bg-white/10 text-[var(--app-text-muted)] ring-white/15',
}

const CHIP_TON: Record<NonNullable<InvestmentHuerdeKennzahlChip['ton']>, string> = {
  positiv: 'bg-emerald-500/10 text-emerald-200 ring-emerald-500/25',
  warnung: 'bg-amber-500/10 text-amber-200 ring-amber-500/25',
  negativ: 'bg-red-500/10 text-red-200 ring-red-500/25',
  neutral: 'bg-white/[0.05] text-[var(--app-text)] ring-white/10',
}

function StatusPill({ status }: { status: InvestmentHuerdeStatus }) {
  const meta = STATUS_BADGE[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden />
      {meta.label}
    </span>
  )
}

function ChecklistenZeile({ punkt }: { punkt: InvestmentHuerdePunkt }) {
  const istNichtRelevant = punkt.status === 'nicht_relevant'

  return (
    <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[155px_minmax(250px,1fr)_minmax(280px,1.25fr)] lg:items-start lg:gap-5">
      {/* Spalte 1: Nummer & Status */}
      <div className="flex flex-row items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-xs font-bold tabular-nums text-[var(--app-text)] ring-1 ring-white/10">
            {punkt.nummer}
          </span>
          <span className="text-xs font-semibold text-[var(--app-text)] lg:hidden">{punkt.titel}</span>
        </div>
        <StatusPill status={punkt.status} />
      </div>

      {/* Spalte 2: Frage, Hürde, Kennzahlen */}
      <div className="min-w-0 space-y-1.5">
        <div>
          <p className="hidden text-sm font-semibold text-[var(--app-text)] lg:block">{punkt.titel}</p>
          <p className="text-[12px] text-[var(--app-text-muted)]">{punkt.frage}</p>
        </div>
        <p className="text-[11px] font-medium text-teal-400">Hürde: {punkt.zielText}</p>
        {punkt.kennzahlen.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {punkt.kennzahlen.map((chip) => (
              <span
                key={`${punkt.id}-${chip.label}`}
                className={`inline-flex items-baseline gap-1.5 rounded-md px-2 py-0.5 text-[11px] tabular-nums ring-1 ${
                  CHIP_TON[chip.ton ?? 'neutral']
                }`}
              >
                <span className="opacity-75">{chip.label}:</span>
                <span className="font-semibold">{chip.wert}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* Spalte 3: Kurzer Kommentar / Nicht-wichtig-Erklärung */}
      <div className="min-w-0 space-y-2">
        {istNichtRelevant ? (
          <div className="rounded-lg bg-sky-500/[0.09] px-3 py-2 ring-1 ring-sky-500/25">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-300">
              Warum hier nicht wichtig
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-sky-100/95">
              {punkt.nichtRelevantGrund ?? punkt.kommentar}
            </p>
          </div>
        ) : (
          <p className="text-[12px] leading-relaxed text-[var(--app-text)]/90">{punkt.kommentar}</p>
        )}

        {punkt.id === 'verstaendlichkeit' && punkt.geschaeftsmodell30s ? (
          <div className="rounded-lg bg-[var(--app-bg)]/60 px-3 py-2 ring-1 ring-white/[0.06]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              30-Sekunden-Erklärung
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--app-text)]">
              {punkt.geschaeftsmodell30s}
            </p>
          </div>
        ) : null}

        {punkt.id === 'burggraben' && punkt.moatQuellen && punkt.moatQuellen.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">
              Quellen:
            </span>
            {punkt.moatQuellen.map((quelle) => (
              <span
                key={quelle}
                className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200 ring-1 ring-violet-400/25"
              >
                {quelle}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function PaFundamentalInvestmenthuerde({
  paket,
  isin,
}: {
  paket: FundamentaldatenPaket
  isin?: string | null
}) {
  const basis = useMemo(() => bewerteInvestmenthuerde(paket, isin), [paket, isin])
  const [ki, setKi] = useState<InvestmentHuerdeKiAntwort | null>(null)
  const [kiLaden, setKiLaden] = useState(false)
  const [kiFehler, setKiFehler] = useState<string | null>(null)
  const autoAttemptRef = useRef<string | null>(null)

  const pruefeKi = useCallback(
    async (erzwingen: boolean, signal?: AbortSignal) => {
      const cacheId = `${basis.ticker}::${basis.datenFingerprint}`
      if (!erzwingen) {
        const localHit = ladeInvestmenthuerdeKiAusLocalCache(basis.ticker, basis.datenFingerprint)
        if (localHit) {
          setKi(localHit)
          setKiFehler(null)
          return
        }
        setKiLaden(true)
        setKiFehler(null)
        const serverHit = await ladeInvestmenthuerdeKiServerCache(
          basis.ticker,
          basis.datenFingerprint,
          signal,
        )
        if (signal?.aborted) return
        if (serverHit) {
          setKi(serverHit)
          setKiLaden(false)
          return
        }
      } else {
        setKiLaden(true)
        setKiFehler(null)
      }

      if (!erzwingen && autoAttemptRef.current === cacheId) {
        setKiLaden(false)
        return
      }
      autoAttemptRef.current = cacheId

      const res = await generiereInvestmenthuerdeKiClient({
        basis,
        beschreibung: paket.beschreibung,
        erzwingen,
        signal,
      })
      if (signal?.aborted) return
      setKiLaden(false)
      if (!res.ok) {
        if (res.fehler !== 'aborted') setKiFehler(res.fehler)
        return
      }
      setKi(res.bewertung)
      setKiFehler(null)
    },
    [basis, paket.beschreibung],
  )

  useEffect(() => {
    const controller = new AbortController()
    const localHit = ladeInvestmenthuerdeKiAusLocalCache(basis.ticker, basis.datenFingerprint)
    if (localHit) {
      setKi(localHit)
      setKiFehler(null)
      setKiLaden(false)
      return () => controller.abort()
    }
    setKi(null)
    setKiFehler(null)
    void pruefeKi(false, controller.signal)
    return () => controller.abort()
  }, [basis.ticker, basis.datenFingerprint, pruefeKi])

  const modell = useMemo(() => mergeInvestmenthuerdeMitKi(basis, ki), [basis, ki])
  const { zusammenfassung: z } = modell
  const standText = modell.kiStand
    ? new Date(modell.kiStand).toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : null

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] ring-1 ring-white/[0.03]">
      {/* Kopf-Karte */}
      <div className="space-y-3 border-b border-[var(--app-border)] bg-[var(--app-bg)]/45 px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-[var(--app-text)]">
                Andi&apos;s Investmenthürde
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                  URTEIL_BADGE[modell.gesamtUrteil]
                }`}
              >
                {modell.gesamtLabel}
              </span>
              {kiLaden ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-[var(--app-text-muted)] ring-1 ring-white/10">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" aria-hidden />
                  KI-Kommentare werden geprüft …
                </span>
              ) : null}
            </div>
            <p className="text-[12px] text-[var(--app-text-muted)]">
              7-Fragen-Checkliste vor jedem Aktienkauf — Strenger-Prüfer-Prinzip
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded-md border border-white/[0.08] bg-[var(--app-surface-muted)] px-2 py-1 text-[11px] text-[var(--app-text-muted)]"
              title={modell.kapitalProfilHinweis}
            >
              Profil: <strong className="font-semibold text-[var(--app-text)]">{modell.kapitalProfilLabel}</strong>
            </span>
            <button
              type="button"
              onClick={() => void pruefeKi(true)}
              disabled={kiLaden}
              className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              {kiLaden ? 'Prüfe …' : 'Neu prüfen'}
            </button>
          </div>
        </div>

        {/* Zähler-Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-500/25 tabular-nums">
            {z.erfuellt}/{z.bewertbar} erfüllt
          </span>
          {z.teilweise > 0 ? (
            <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-500/20 tabular-nums">
              {z.teilweise} teilweise
            </span>
          ) : null}
          {z.nichtErfuellt > 0 ? (
            <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-200 ring-1 ring-red-500/20 tabular-nums">
              {z.nichtErfuellt} nicht erfüllt
            </span>
          ) : null}
          {z.nichtRelevant > 0 ? (
            <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-200 ring-1 ring-sky-500/20 tabular-nums">
              {z.nichtRelevant} nicht wichtig
            </span>
          ) : null}
          {z.keineDaten > 0 ? (
            <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[var(--app-text-muted)] ring-1 ring-white/10 tabular-nums">
              {z.keineDaten} ohne Daten
            </span>
          ) : null}
        </div>

        <p className="text-[12px] leading-relaxed text-[var(--app-text)]">
          {modell.kiFazit || modell.gesamtHinweis}
        </p>

        {kiFehler ? (
          <p className="text-[11px] text-amber-200/90">
            KI-Ergänzung derzeit nicht verfügbar ({kiFehler}) — deterministische Checkliste ist vollständig aktiv.
          </p>
        ) : null}
      </div>

      {/* Tabellenkopf (Desktop) */}
      <div className="hidden border-b border-[var(--app-border)] bg-[var(--app-bg)]/30 px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)] lg:grid lg:grid-cols-[155px_minmax(250px,1fr)_minmax(280px,1.25fr)] lg:gap-5">
        <span>Status</span>
        <span>Kriterium &amp; Kennzahlen</span>
        <span>Kommentar / Einordnung</span>
      </div>

      {/* 7 Checklisten-Zeilen */}
      <div className="divide-y divide-[var(--app-border)]">
        {modell.punkte.map((punkt) => (
          <ChecklistenZeile key={punkt.id} punkt={punkt} />
        ))}
      </div>

      {/* Fußzeile */}
      <p className="border-t border-[var(--app-border)] px-4 py-2 text-[10px] text-[var(--app-text-muted)]">
        Kennzahlen &amp; Stati 1–5 werden deterministisch berechnet (Free-Tier-KI ergänzt nur kurze Einordnungen,
        30-Sek.-Pitch und Burggraben-Quellen). Als &bdquo;Nicht wichtig&ldquo; markierte Punkte zählen nicht als
        Fehler im Nenner.
        {standText ? ` · KI-Stand: ${standText}` : ''}
      </p>
    </div>
  )
}
