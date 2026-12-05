'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi } from '@/components/youtube/longform/longform-api'
import { parseWochenplanText } from '@/lib/youtube/agent/qa-logik'
import type { AgentAuftrag, AgentAuftragStatus, AgentVideoTyp } from '@/lib/youtube/agent/types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

const STATUS_LABEL: Record<AgentAuftragStatus, { text: string; klasse: string }> = {
  wartend: { text: 'Wartend', klasse: 'border-neutral-600/60 bg-neutral-800/60 text-neutral-200' },
  laeuft: { text: 'Läuft…', klasse: 'border-amber-500/50 bg-amber-500/15 text-amber-300' },
  qa_warnung: { text: 'Fertig (QA-Hinweis)', klasse: 'border-amber-400/50 bg-amber-400/15 text-amber-200' },
  qa_fehler: { text: 'QA gestoppt', klasse: 'border-red-500/60 bg-red-500/15 text-red-300' },
  fertig: { text: 'Hochgeladen', klasse: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' },
  fehler: { text: 'Fehler', klasse: 'border-red-500/60 bg-red-500/15 text-red-300' },
}

const BEISPIEL_PLAN = `Montag | Short | MSFT
Mittwoch | Longform | V | Fokus auf Netzwerkeffekt und Preismacht
Freitag | Short | ASML`

export function YoutubeWochenplan() {
  const [auftraege, setAuftraege] = useState<AgentAuftrag[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)
  const [geplantFuer, setGeplantFuer] = useState('Mittwoch')
  const [typ, setTyp] = useState<AgentVideoTyp>('longform')
  const [ticker, setTicker] = useState('')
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

  const hatAktive = useMemo(
    () => auftraege.some((a) => a.status === 'wartend' || a.status === 'laeuft'),
    [auftraege],
  )

  useEffect(() => {
    if (!hatAktive) return
    const timer = window.setInterval(() => {
      void ladeAuftraege(true)
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [hatAktive, ladeAuftraege])

  async function einzelnEinplanen() {
    const sauber = ticker.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '')
    if (!sauber) {
      toast.error('Bitte einen gültigen Ticker eingeben (z. B. MSFT oder V).')
      return
    }
    setSpeichert(true)
    try {
      await lfApi('/api/youtube/agent', {
        json: { geplantFuer, typ, ticker: sauber, thema, privacy },
      })
      setTicker('')
      setThema('')
      await ladeAuftraege(true)
      toast.success(`${sauber} (${typ}) eingeplant.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Einplanen fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function wochenplanEinreihen() {
    if (!geparsterPlan.length) {
      toast.error('Keine gültigen Zeilen erkannt (Format: Tag | Short/Longform | TICKER | optional Thema).')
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
      toast.success(`${r.auftraege.length} Videos in die Produktions-Queue eingereiht.`)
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
      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Wochenplan-Eingabe (Autonomer Agent)</h2>
          <span className="text-xs text-[var(--app-text-muted)]">
            Holt pro Lauf immer frische Live-Daten · prüft Content, Audio & Vision · lädt als {privacy} hoch
          </span>
        </div>
        <div className="space-y-4 px-4 py-3 sm:px-5 sm:py-4">
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2.5 text-xs text-[var(--app-text-muted)]">
            <div className="font-medium text-[var(--app-text)]">Lokaler / VPS Worker-Start (nicht auf Vercel):</div>
            <div className="mt-1 flex flex-wrap gap-3">
              <code>npm run youtube:agent</code>
              <span>(alle wartenden Jobs einmal abarbeiten)</span>
              <code>npm run youtube:agent:watch</code>
              <span>(Dauerbetrieb / pollt alle 60s)</span>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-12">
            <label className="text-xs text-[var(--app-text-muted)] sm:col-span-2">
              Wochentag / Slot
              <input value={geplantFuer} onChange={(e) => setGeplantFuer(e.target.value)} className={`${LF_FELD} mt-1`} />
            </label>
            <label className="text-xs text-[var(--app-text-muted)] sm:col-span-2">
              Format
              <select value={typ} onChange={(e) => setTyp(e.target.value as AgentVideoTyp)} className={`${LF_FELD} mt-1`}>
                <option value="longform">Longform (15 Min)</option>
                <option value="short">Short (Moat)</option>
              </select>
            </label>
            <label className="text-xs text-[var(--app-text-muted)] sm:col-span-2">
              Ticker
              <input
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder="z. B. MSFT"
                className={`${LF_FELD} mt-1`}
              />
            </label>
            <label className="text-xs text-[var(--app-text-muted)] sm:col-span-3">
              Fokus / Winkel (optional)
              <input
                value={thema}
                onChange={(e) => setThema(e.target.value)}
                placeholder="z. B. AI-Marge & Bewertung"
                className={`${LF_FELD} mt-1`}
              />
            </label>
            <label className="text-xs text-[var(--app-text-muted)] sm:col-span-2">
              YouTube-Status
              <select
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
                className={`${LF_FELD} mt-1`}
              >
                <option value="private">Privat</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Öffentlich</option>
              </select>
            </label>
            <div className="flex items-end sm:col-span-1">
              <button
                type="button"
                className={`${LF_KNOPF_PRIMAER} w-full`}
                disabled={speichert || !ticker.trim()}
                onClick={() => void einzelnEinplanen()}
              >
                + Plan
              </button>
            </div>
          </div>

          <div className="border-t border-[var(--app-border)] pt-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--app-text)]">
                Kompletten Wochenplan einfügen ({geparsterPlan.length} erkannt)
              </label>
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
              className={`${LF_FELD} mt-1 font-mono text-xs`}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--app-text-muted)]">
                Format je Zeile: <code>Tag | Short oder Longform | TICKER | optional Thema</code>
              </span>
              <button
                type="button"
                className={LF_KNOPF_PRIMAER}
                disabled={speichert || geparsterPlan.length === 0}
                onClick={() => void wochenplanEinreihen()}
              >
                Wochenplan einreihen ({geparsterPlan.length})
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="app-section-shell">
        <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
          <h3 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Produktions-Queue & QA-Berichte</h3>
          <button type="button" className={`${LF_KNOPF} ml-auto`} disabled={laedt} onClick={() => void ladeAuftraege()}>
            {laedt ? 'Lädt…' : 'Aktualisieren'}
          </button>
        </div>
        <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
          {fehler ? <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{fehler}</p> : null}
          {!laedt && !fehler && auftraege.length === 0 ? (
            <p className="text-sm text-[var(--app-text-muted)]">Noch keine Videos im Wochenplan. Oben einplanen und Worker starten.</p>
          ) : null}

          {auftraege.map((a) => {
            const st = STATUS_LABEL[a.status]
            const qa = a.qaBericht
            const zeigeQa = Boolean(offenQa[a.id])
            return (
              <div key={a.id} className="space-y-2 rounded-xl border border-[var(--app-border)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.klasse}`}>{st.text}</span>
                  <span className="text-xs font-medium text-[var(--app-text-muted)]">{a.geplantFuer}</span>
                  <span className="rounded-md border border-[var(--app-border)] px-1.5 py-0.5 text-[11px] uppercase text-[var(--app-text-muted)]">
                    {a.typ}
                  </span>
                  <span className="text-sm font-semibold text-[var(--app-text)]">
                    {a.ticker}
                    {a.firmenname ? ` · ${a.firmenname}` : ''}
                  </span>
                  <span className="text-xs text-[var(--app-text-muted)]">({a.privacy})</span>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {a.studioUrl ? (
                      <a href={a.studioUrl} target="_blank" rel="noreferrer" className="text-xs text-emerald-300 underline">
                        YouTube Studio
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
                        QA: {qa.gesamtStatus} ({qa.vision.uebersprungen ? 'ohne Vision' : `${qa.vision.score}/100`})
                      </button>
                    ) : null}
                    {a.status !== 'laeuft' ? (
                      <button type="button" className={LF_KNOPF} onClick={() => void erneutStarten(a.id)}>
                        Erneut starten
                      </button>
                    ) : null}
                    <button type="button" className={LF_KNOPF} onClick={() => void auftragLoeschen(a.id)}>
                      Löschen
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--app-text-muted)]">
                  <span>{a.schritt}</span>
                  <span>{a.fortschritt}%</span>
                </div>
                {a.status === 'laeuft' ? (
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                    <div className="h-full bg-amber-400 transition-[width]" style={{ width: `${Math.max(4, a.fortschritt)}%` }} />
                  </div>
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
