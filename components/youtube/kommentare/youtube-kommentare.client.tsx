'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  aktiviereKommentarHinweise,
  hinweiseAktiv,
  KOMMENTAR_HINWEIS_EVENT,
  starteKommentarPruefung,
} from '@/lib/youtube/kommentare/hinweis-client'
import type {
  KommentarAnsicht,
  KommentarEntwuerfe,
  KommentarStatusSichtbar,
  KommentarVideo,
  SyncBericht,
} from '@/lib/youtube/kommentare/types'

type Filter = 'alle' | KommentarStatusSichtbar

const FILTER: Array<{ id: Filter; label: string }> = [
  { id: 'offen', label: 'Offen' },
  { id: 'kommentiert', label: 'Kommentiert' },
  { id: 'ignoriert', label: 'Ignoriert' },
  { id: 'alle', label: 'Alle' },
]

const ENTWUERFE: Array<{ key: keyof KommentarEntwuerfe; label: string }> = [
  { key: 'moat_insight', label: 'Burggraben' },
  { key: 'risk_counterpoint', label: 'Gegenpunkt' },
  { key: 'concise_takeaway', label: 'Einordnung' },
]

const STATUS: KommentarStatusSichtbar[] = ['offen', 'kommentiert', 'ignoriert']

export function YoutubeKommentare() {
  const [ansicht, setAnsicht] = useState<KommentarAnsicht | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(true)
  const [prueft, setPrueft] = useState(false)
  const [hinweise, setHinweise] = useState<string[]>([])
  const [filter, setFilter] = useState<Filter>('offen')
  const [kopiert, setKopiert] = useState<string | null>(null)
  const [hinweisAn, setHinweisAn] = useState(false)
  const [hinweisFehler, setHinweisFehler] = useState<string | null>(null)

  const laden = useCallback(async () => {
    setLaedt(true)
    try {
      const res = await fetch('/api/youtube/kommentare', { cache: 'no-store' })
      const json = (await res.json()) as { ok?: boolean; fehler?: string } & Partial<KommentarAnsicht>
      if (!res.ok || !json.ok) throw new Error(json.fehler || 'Laden fehlgeschlagen.')
      setAnsicht({
        kanaele: json.kanaele ?? [],
        videos: json.videos ?? [],
        gesehenAnzahl: json.gesehenAnzahl ?? 0,
      })
      setFehler(null)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.')
    } finally {
      setLaedt(false)
    }
  }, [])

  useEffect(() => {
    void laden()
  }, [laden])

  useEffect(() => {
    const sync = () => setHinweisAn(hinweiseAktiv())
    sync()
    window.addEventListener(KOMMENTAR_HINWEIS_EVENT, sync)
    return () => window.removeEventListener(KOMMENTAR_HINWEIS_EVENT, sync)
  }, [])

  async function pruefen() {
    setPrueft(true)
    setHinweise([])
    try {
      const res = await fetch('/api/youtube/kommentare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktion: 'pruefen' }),
      })
      const json = (await lies(res)) as Partial<SyncBericht> & { fehler?: string }
      if (!res.ok || !json.ok) throw new Error(json.fehler || 'Prüfung fehlgeschlagen.')
      setHinweise(json.hinweise ?? [])
      toast.success(zusammenfassung(json as SyncBericht))
      await laden()
      void starteKommentarPruefung()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Prüfung fehlgeschlagen.')
    } finally {
      setPrueft(false)
    }
  }

  async function statusSetzen(video: KommentarVideo, status: KommentarStatusSichtbar) {
    if (video.status === status) return
    const vorher = video.status
    setAnsicht((a) =>
      a ? { ...a, videos: a.videos.map((v) => (v.videoId === video.videoId ? { ...v, status } : v)) } : a,
    )
    try {
      const res = await fetch('/api/youtube/kommentare', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: video.videoId, status }),
      })
      const json = (await lies(res)) as { ok?: boolean; fehler?: string }
      if (!res.ok || !json.ok) throw new Error(json.fehler || 'Status fehlgeschlagen.')
    } catch (e) {
      setAnsicht((a) =>
        a ? { ...a, videos: a.videos.map((v) => (v.videoId === video.videoId ? { ...v, status: vorher } : v)) } : a,
      )
      toast.error(e instanceof Error ? e.message : 'Status fehlgeschlagen.')
    }
  }

  async function kopiere(videoId: string, feld: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      const key = `${videoId}:${feld}`
      setKopiert(key)
      window.setTimeout(() => setKopiert((aktuell) => (aktuell === key ? null : aktuell)), 1500)
    } catch {
      toast.error('Kopieren fehlgeschlagen.')
    }
  }

  const videos = ansicht?.videos ?? []
  const sichtbar = videos.filter((v) => filter === 'alle' || v.status === filter)

  return (
    <section className="app-section-shell">
      <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Neue Videos</h2>
          <p className="mt-0.5 text-xs text-[var(--app-text-muted)]">
            Long-Form der beobachteten Kanäle, ohne Shorts. Entwürfe über gemini-3.8-flash.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              void aktiviereKommentarHinweise().then((erg) => {
                setHinweisAn(erg === 'an')
                setHinweisFehler(
                  erg === 'verweigert'
                    ? 'Benachrichtigungen sind blockiert. In den Einstellungen von Browser oder App erlauben.'
                    : erg === 'unsupported'
                      ? 'Dieses Gerät kann keine System-Benachrichtigung anzeigen.'
                      : null,
                )
              })
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              hinweisAn
                ? 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                : 'border border-red-600 text-red-600 hover:bg-red-600/10'
            }`}
          >
            {hinweisAn ? 'Benachrichtigungen an' : 'Benachrichtigungen erlauben'}
          </button>
          <button
            type="button"
            disabled={prueft}
            onClick={() => void pruefen()}
            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
          >
            {prueft ? 'Prüfe…' : 'Jetzt prüfen'}
          </button>
        </div>
      </div>
      <div className="space-y-4 px-4 py-3 sm:px-5 sm:py-4">
        <p className="text-sm leading-relaxed text-[var(--app-text-muted)]">
          Nach dem Erlauben prüft das Handy auch bei geschlossener App weiter, etwa alle 20 Minuten, und meldet neue
          Entwürfe. Auf dem Laptop kommt die Meldung auch bei geschlossenem Tab. Der erste Lauf speichert die aktuell
          gelisteten Videos nur als gesehen.
          Kommentar-Entwürfe gibt es für Videos, die danach neu im Feed auftauchen.
          {ansicht ? ` ${ansicht.gesehenAnzahl} bereits gesehen.` : ''}
        </p>
        {prueft ? (
          <p className="text-sm text-[var(--app-text)]">Kanäle werden gelesen. Bei neuen Videos kann das einige Minuten dauern.</p>
        ) : null}
        {fehler ? <p className="text-sm text-red-600">{fehler}</p> : null}
        {hinweisFehler ? <p className="text-sm text-red-600">{hinweisFehler}</p> : null}
        {hinweise.length ? (
          <ul className="space-y-1 text-sm text-[var(--app-text-muted)]">
            {hinweise.map((h, i) => (
              <li key={`${i}:${h}`}>{h}</li>
            ))}
          </ul>
        ) : null}
        {ansicht ? (
          <ul className="flex flex-wrap gap-2">
            {ansicht.kanaele.map((k) => (
              <li
                key={k.id}
                title={k.letzterFehler || k.channelId || k.handle}
                className={`rounded-full border px-2.5 py-1 text-xs ${
                  k.letzterFehler
                    ? 'border-red-400 text-red-600'
                    : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
                }`}
              >
                {k.kanalName || k.handle}
                {k.letzterFehler ? ' · Fehler' : ''}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {FILTER.map((f) => {
            const anzahl =
              f.id === 'alle' ? videos.length : videos.filter((v) => v.status === f.id).length
            const aktiv = filter === f.id
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  aktiv
                    ? 'bg-red-600 text-white'
                    : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
                }`}
              >
                {f.label} {anzahl}
              </button>
            )
          })}
        </div>
        {laedt && !ansicht ? <p className="text-sm text-[var(--app-text-muted)]">Lade Kommentare…</p> : null}
        {!laedt && ansicht && !sichtbar.length ? (
          <p className="text-sm text-[var(--app-text-muted)]">
            {filter === 'offen' ? 'Keine offenen Videos.' : 'Keine Videos in dieser Ansicht.'}
          </p>
        ) : null}
        <div className="space-y-3">
          {sichtbar.map((video) => (
            <article key={video.id} className="rounded-xl border border-[var(--app-border)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[var(--app-text-muted)]">
                    {video.kanalName || 'Kanal'} · {formatZeit(video.veroeffentlichtAm)}
                    {video.quelle === 'rss' ? ' · nur Titel und Beschreibung' : ''}
                  </p>
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 block text-sm font-medium text-[var(--app-text)] underline-offset-2 hover:underline"
                  >
                    {video.titel}
                  </a>
                  <p className="mt-1 text-xs text-[var(--app-text-muted)]">{video.url}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {STATUS.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => void statusSetzen(video, status)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                        video.status === status
                          ? 'bg-red-600 text-white'
                          : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
                      }`}
                    >
                      {statusLabel(status)}
                    </button>
                  ))}
                </div>
              </div>
              {video.fehler && !video.entwuerfe ? (
                <p className="mt-3 text-sm text-red-600">{video.fehler}</p>
              ) : null}
              {video.entwuerfe ? (
                <div className="mt-3 space-y-3">
                  {ENTWUERFE.map((feld) => {
                    const text = video.entwuerfe?.[feld.key] ?? ''
                    const key = `${video.videoId}:${feld.key}`
                    return (
                      <div key={feld.key}>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                            {feld.label}
                          </h3>
                          <button
                            type="button"
                            onClick={() => void kopiere(video.videoId, feld.key, text)}
                            className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
                          >
                            {kopiert === key ? 'Kopiert' : 'Kopieren'}
                          </button>
                        </div>
                        <p className="text-sm leading-relaxed break-words text-[var(--app-text)]">{text}</p>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function statusLabel(status: KommentarStatusSichtbar): string {
  if (status === 'offen') return 'Offen'
  if (status === 'kommentiert') return 'Kommentiert'
  return 'Ignoriert'
}

function formatZeit(iso: string | null): string {
  if (!iso) return 'Zeit unbekannt'
  const datum = new Date(iso)
  if (Number.isNaN(datum.getTime())) return 'Zeit unbekannt'
  return datum.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
}

function zusammenfassung(bericht: SyncBericht): string {
  const teile: string[] = []
  if (bericht.gesehen) teile.push(`${bericht.gesehen} als gesehen markiert`)
  if (bericht.analysiert) teile.push(`${bericht.analysiert} Entwürfe`)
  if (bericht.fehlgeschlagen) teile.push(`${bericht.fehlgeschlagen} fehlgeschlagen`)
  if (bericht.uebrig) teile.push(`${bericht.uebrig} noch offen`)
  return teile.length ? teile.join(' · ') : 'Keine neuen Videos.'
}

async function lies(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text()
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error(res.ok ? 'Unerwartete Antwort.' : `Prüfung fehlgeschlagen (${res.status}).`)
  }
}
