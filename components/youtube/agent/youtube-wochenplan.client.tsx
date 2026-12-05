'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PaAktienSucheInput, type AktienSucheAuswahl } from '@/components/portfolio-analyse/pa-aktien-suche-input'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import { parseWochenplanText } from '@/lib/youtube/agent/qa-logik'
import type { AgentAuftrag, AgentAuftragStatus, AgentVideoTyp } from '@/lib/youtube/agent/types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

const WOCHENTAGE = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
] as const

const PRIVACY_LABEL: Record<YoutubePrivacy, string> = {
  private: 'Privat',
  unlisted: 'Unlisted',
  public: 'Öffentlich',
}

function statusAnzeige(a: AgentAuftrag): { text: string; klasse: string } {
  switch (a.status) {
    case 'wartend':
      return {
        text: 'Bereit (wartet auf PC)',
        klasse: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
      }
    case 'laeuft':
      return {
        text: `Wird produziert… ${a.fortschritt}%`,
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
        text: 'Gestoppt (QA-Problem)',
        klasse: 'border-red-500/60 bg-red-500/15 text-red-300',
      }
    case 'fehler':
      return {
        text: 'Fehlgeschlagen',
        klasse: 'border-red-500/60 bg-red-500/15 text-red-300',
      }
  }
}

function tagSortierRang(tag: string): number {
  const idx = WOCHENTAGE.findIndex((w) => w.toLowerCase() === tag.trim().toLowerCase())
  return idx >= 0 ? idx : 99
}

const BEISPIEL_PLAN = `Montag | Short | MSFT
Mittwoch | Longform | V | Fokus auf Netzwerkeffekt und Preismacht
Freitag | Short | ASML`

export function YoutubeWochenplan() {
  const [auftraege, setAuftraege] = useState<AgentAuftrag[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sucheFehler, setSucheFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const [geplantFuer, setGeplantFuer] = useState<string>('Montag')
  const [typ, setTyp] = useState<AgentVideoTyp>('longform')
  const [gewaehlt, setGewaehlt] = useState<{
    ticker: string
    firmenname: string
    isin: string | null
  } | null>(null)
  const [thema, setThema] = useState('')
  const [privacy, setPrivacy] = useState<YoutubePrivacy>('private')
  const [planText, setPlanText] = useState('')
  const [offenQa, setOffenQa] = useState<Record<string, boolean>>({})

  const geparsterPlan = useMemo(() => parseWochenplanText(planText), [planText])

  const ladeAuftraege = useCallback(async (leise = false) => {
    if (!leise) setLaedt(true)
    try {
      const r = await lfApi<{ ok: true; auftraege: AgentAuftrag[] }>('/api/youtube/agent')
      setAuftraege(r.auftraege)
      setFehler(null)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Wochenplan konnte nicht geladen werden.')
    } finally {
      if (!leise) setLaedt(false)
    }
  }, [])

  useEffect(() => {
    void ladeAuftraege()
  }, [ladeAuftraege])

  const wartende = useMemo(() => auftraege.filter((a) => a.status === 'wartend'), [auftraege])
  const laufender = useMemo(() => auftraege.find((a) => a.status === 'laeuft') ?? null, [auftraege])
  const hatAktive = wartende.length > 0 || laufender != null

  useEffect(() => {
    if (!hatAktive) return
    const timer = window.setInterval(() => {
      void ladeAuftraege(true)
    }, 8_000)
    return () => window.clearInterval(timer)
  }, [hatAktive, ladeAuftraege])

  const sortierteAuftraege = useMemo(() => {
    return [...auftraege].sort((a, b) => {
      const diffTag = tagSortierRang(a.geplantFuer) - tagSortierRang(b.geplantFuer)
      if (diffTag !== 0) return diffTag
      return b.erstelltAm.localeCompare(a.erstelltAm)
    })
  }, [auftraege])

  function uebernehmeAktie(auswahl: AktienSucheAuswahl) {
    const rohSym = auswahl.meta.symbolYahoo?.trim() || auswahl.meta.name
    const ticker = rohSym.split('.')[0]?.trim().toUpperCase() || rohSym.toUpperCase()
    setGewaehlt({
      ticker,
      firmenname: auswahl.meta.name,
      isin: auswahl.isin ?? null,
    })
    setSucheFehler(null)
  }

  async function kopiereBefehl(befehl: string) {
    try {
      await navigator.clipboard.writeText(befehl)
      toast.success(`Kopiert: ${befehl}`)
    } catch {
      toast.error('Kopieren fehlgeschlagen.')
    }
  }

  async function aktieEinplanen() {
    if (!gewaehlt) {
      toast.error('Bitte zuerst in Schritt 3 eine Aktie suchen und anklicken.')
      return
    }
    setSpeichert(true)
    try {
      await lfApi('/api/youtube/agent', {
        json: {
          geplantFuer,
          typ,
          ticker: gewaehlt.ticker,
          isin: gewaehlt.isin,
          firmenname: gewaehlt.firmenname,
          thema,
          privacy,
        },
      })
      toast.success(`${gewaehlt.firmenname} (${gewaehlt.ticker}) für ${geplantFuer} eingeplant.`)
      setGewaehlt(null)
      setThema('')
      await ladeAuftraege(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Einplanen fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function wochenplanEinreihen() {
    if (!geparsterPlan.length) {
      toast.error('Keine gültigen Zeilen erkannt (Format: Tag | Short/Longform | TICKER).')
      return
    }
    setSpeichert(true)
    try {
      const r = await lfApi<{ ok: true; auftraege: AgentAuftrag[] }>('/api/youtube/agent', {
        json: {
          eintraege: geparsterPlan.map((e) => ({ ...e, privacy })),
        },
      })
      setPlanText('')
      await ladeAuftraege(true)
      toast.success(`${r.auftraege.length} Videos für den Wochenplan gespeichert.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Wochenplan fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function erneutStarten(id: string) {
    try {
      await lfApi('/api/youtube/agent', { method: 'PATCH', json: { id, aktion: 'retry' } })
      await ladeAuftraege(true)
      toast.success('Auftrag wieder in die Warteschlange gesetzt.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Retry fehlgeschlagen.')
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

  return (
    <div className="space-y-4">
      {laufender ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-amber-200">
              Agent produziert gerade: {laufender.firmenname ?? laufender.ticker} ({laufender.typ.toUpperCase()} · {laufender.geplantFuer})
            </div>
            <span className="text-xs font-semibold text-amber-300">{laufender.fortschritt}%</span>
          </div>
          <p className="mt-1 text-xs text-amber-100/80">{laufender.schritt}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/30">
            <div className="h-full bg-amber-400 transition-[width]" style={{ width: `${Math.max(4, laufender.fortschritt)}%` }} />
          </div>
        </div>
      ) : wartende.length > 0 ? (
        <div className="rounded-2xl border border-sky-500/35 bg-sky-500/10 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-sky-100">
                {wartende.length} {wartende.length === 1 ? 'Video ist bereit' : 'Videos sind bereit'} für die Produktion
              </div>
              <p className="mt-0.5 text-xs text-sky-100/80">
                Dein Wochenplan ist gespeichert. Starte jetzt den Agenten im Terminal auf deinem PC — er holt frische Daten, rendert, prüft alles und lädt als Privat hoch.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-sky-400"
                onClick={() => void kopiereBefehl('npm run youtube:agent')}
              >
                Start-Befehl kopieren (npm run youtube:agent)
              </button>
              <button
                type="button"
                className={LF_KNOPF}
                onClick={() => void kopiereBefehl('npm run youtube:agent:watch')}
              >
                Dauerbetrieb kopieren
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Neues Video einplanen (3 Klicks)</h2>
          <span className="text-xs text-[var(--app-text-muted)]">
            Frische Live-Daten · automatischer Content-, Audio- & Vision-Check · ElevenLabs Spar-Modus aktiv (Musik-Bibliothek wird einmalig erstellt & wiederverwendet)
          </span>
        </div>

        <div className="space-y-5 px-4 py-4 sm:px-5">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              1. Wochentag wählen
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-7">
              {WOCHENTAGE.map((tag) => {
                const aktiv = geplantFuer === tag
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setGeplantFuer(tag)}
                    className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                      aktiv
                        ? 'bg-red-600 text-white'
                        : 'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              2. Video-Format wählen
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setTyp('longform')}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  typ === 'longform'
                    ? 'border-red-500 bg-red-500/10 text-[var(--app-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <div className="text-sm font-semibold">Longform (ca. 15 Min · 16:9)</div>
                <div className="mt-0.5 text-xs opacity-80">Komplette 7-Kapitel-Analyse inkl. Moat, Bewertung & Kaufzone</div>
              </button>
              <button
                type="button"
                onClick={() => setTyp('short')}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  typ === 'short'
                    ? 'border-red-500 bg-red-500/10 text-[var(--app-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <div className="text-sm font-semibold">Short (ca. 35 Sek · 9:16)</div>
                <div className="mt-0.5 text-xs opacity-80">Schneller Moat-Check mit Score, Crack & Loop</div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">
              3. Aktie auswählen
            </div>
            {gewaehlt ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5">
                <div>
                  <div className="text-sm font-semibold text-[var(--app-text)]">
                    {gewaehlt.firmenname} <span className="text-emerald-300">({gewaehlt.ticker})</span>
                  </div>
                  <div className="text-xs text-[var(--app-text-muted)]">
                    {gewaehlt.isin ? `ISIN: ${gewaehlt.isin} · ` : ''}Live-Daten werden beim Produktionsstart frisch geholt
                  </div>
                </div>
                <button type="button" className={LF_KNOPF} onClick={() => setGewaehlt(null)}>
                  Andere Aktie
                </button>
              </div>
            ) : (
              <PaAktienSucheInput
                nurSuche
                kompakt
                fehler={sucheFehler}
                onFehler={setSucheFehler}
                placeholder="Firmenname, Ticker oder ISIN tippen (z. B. Cintas, Visa, Microsoft)…"
                onAuswahl={(auswahl) => {
                  uebernehmeAktie(auswahl)
                }}
              />
            )}
          </div>

          <details className="rounded-xl border border-[var(--app-border)] px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)]">
              Optionale Einstellungen (Fokus/Thema & Sichtbarkeit: {PRIVACY_LABEL[privacy]})
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-[var(--app-text-muted)]">
                Fokus / Winkel (optional)
                <input
                  value={thema}
                  onChange={(e) => setThema(e.target.value)}
                  placeholder="z. B. Fokus auf Preismacht & Bewertung"
                  className={`${LF_FELD} mt-1`}
                />
              </label>
              <label className="block text-xs text-[var(--app-text-muted)]">
                YouTube-Sichtbarkeit nach Upload
                <select
                  value={privacy}
                  onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
                  className={`${LF_FELD} mt-1`}
                >
                  <option value="private">Privat (Empfohlen — erst prüfen, dann freischalten)</option>
                  <option value="unlisted">Unlisted — nur mit Link</option>
                  <option value="public">Öffentlich</option>
                </select>
              </label>
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--app-text-muted)]">
              {gewaehlt
                ? `Auswahl: ${geplantFuer} · ${typ === 'short' ? 'Short' : 'Longform'} · ${gewaehlt.firmenname} (${gewaehlt.ticker})`
                : 'Oben Tag, Format und Aktie wählen — dann einplanen.'}
            </span>
            <button
              type="button"
              className={LF_KNOPF_PRIMAER}
              disabled={speichert || !gewaehlt}
              onClick={() => void aktieEinplanen()}
            >
              {speichert ? 'Speichert…' : `+ Für ${geplantFuer} einplanen`}
            </button>
          </div>

          <details className="border-t border-[var(--app-border)] pt-3 text-xs">
            <summary className="cursor-pointer select-none text-[var(--app-text-muted)] hover:text-[var(--app-text)]">
              Profi-Option: Mehrere Videos gleichzeitig per Text-Liste einfügen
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
                  onClick={() => void wochenplanEinreihen()}
                >
                  Liste einreihen ({geparsterPlan.length})
                </button>
              </div>
            </div>
          </details>
        </div>
      </section>

      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
          <h3 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Dein Wochenplan ({auftraege.length})</h3>
          <button type="button" className={`${LF_KNOPF} ml-auto`} disabled={laedt} onClick={() => void ladeAuftraege()}>
            {laedt ? 'Lädt…' : 'Aktualisieren'}
          </button>
        </div>
        <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
          {fehler ? <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{fehler}</p> : null}
          {!laedt && !fehler && sortierteAuftraege.length === 0 ? (
            <p className="text-sm text-[var(--app-text-muted)]">
              Dein Wochenplan ist noch leer. Wähle oben Wochentag, Format und Aktie aus.
            </p>
          ) : null}

          {sortierteAuftraege.map((a) => {
            const st = statusAnzeige(a)
            const qa = a.qaBericht
            const zeigeQa = Boolean(offenQa[a.id])
            const kannWiederholen =
              a.status === 'fehler' || a.status === 'qa_fehler' || a.status === 'fertig' || a.status === 'qa_warnung'
            return (
              <div key={a.id} className="space-y-2 rounded-xl border border-[var(--app-border)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-20 text-xs font-semibold text-[var(--app-text)]">{a.geplantFuer}</span>
                  <span className="rounded-md border border-[var(--app-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--app-text-muted)]">
                    {a.typ === 'short' ? 'Short' : 'Longform'}
                  </span>
                  <span className="text-sm font-semibold text-[var(--app-text)]">
                    {a.firmenname ? `${a.firmenname} (${a.ticker})` : a.ticker}
                  </span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${st.klasse}`}>{st.text}</span>
                  <span className="text-xs text-[var(--app-text-muted)]">· {PRIVACY_LABEL[a.privacy]}</span>

                  <div className="ml-auto flex flex-wrap items-center gap-2">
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
                    {qa ? (
                      <button
                        type="button"
                        className={LF_KNOPF}
                        onClick={() => setOffenQa((p) => ({ ...p, [a.id]: !p[a.id] }))}
                      >
                        Prüfbericht: {qa.gesamtStatus} ({qa.vision.uebersprungen ? 'ohne Vision' : `${qa.vision.score}/100`})
                      </button>
                    ) : null}
                    {kannWiederholen ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void erneutStarten(a.id)}>
                        Nochmal versuchen
                      </button>
                    ) : null}
                    {a.status !== 'laeuft' ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void auftragLoeschen(a.id)}>
                        Entfernen
                      </button>
                    ) : null}
                  </div>
                </div>

                {a.thema ? <p className="text-xs text-[var(--app-text-muted)]">Fokus: {a.thema}</p> : null}

                {a.status === 'laeuft' ? (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[var(--app-text-muted)]">
                      <span>{a.schritt}</span>
                      <span>{a.fortschritt}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                      <div className="h-full bg-amber-400 transition-[width]" style={{ width: `${Math.max(4, a.fortschritt)}%` }} />
                    </div>
                  </div>
                ) : a.status === 'wartend' ? (
                  <p className="text-xs text-[var(--app-text-muted)]">
                    Gespeichert — startet automatisch, sobald <code>npm run youtube:agent</code> auf deinem PC läuft.
                  </p>
                ) : null}

                {a.fehler ? <p className="text-xs text-red-300">{a.fehler}</p> : null}

                {qa && zeigeQa ? (
                  <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 text-xs">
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
            )
          })}
        </div>
      </section>
    </div>
  )
}
