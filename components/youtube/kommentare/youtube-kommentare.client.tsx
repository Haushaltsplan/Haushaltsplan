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
  KommentarEntwurfKey,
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

const ENTWUERFE: Array<{ key: KommentarEntwurfKey; label: string }> = [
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
  const [ytStatus, setYtStatus] = useState<{ configured: boolean; connected: boolean; channelTitle: string | null } | null>(null)
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editedDrafts, setEditedDrafts] = useState<Record<string, string>>({})
  const [postingKey, setPostingKey] = useState<string | null>(null)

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
    void fetch('/api/youtube/auth/status', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ configured?: boolean; connected?: boolean; channelTitle?: string | null }>)
      .then((j) =>
        setYtStatus({
          configured: Boolean(j.configured),
          connected: Boolean(j.connected),
          channelTitle: j.channelTitle ?? null,
        }),
      )
      .catch(() => setYtStatus(null))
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

  async function verbindeYoutube() {
    try {
      const res = await fetch('/api/youtube/auth/start', { method: 'POST' })
      const j = (await res.json()) as { url?: string; error?: string }
      if (!res.ok || !j.url) throw new Error(j.error || 'OAuth-Start fehlgeschlagen.')
      window.location.href = j.url
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'YouTube-Verbindung fehlgeschlagen.')
    }
  }

  async function aufYoutubePosten(video: KommentarVideo, variantKey: KommentarEntwurfKey, text: string) {
    const key = `${video.videoId}:${variantKey}`
    setPostingKey(key)
    try {
      const res = await fetch('/api/youtube/kommentare/posten', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: video.videoId, variantKey, text }),
      })
      const json = (await lies(res)) as { ok?: boolean; fehler?: string; video?: KommentarVideo }
      if (!res.ok || !json.ok || !json.video) {
        throw new Error(json.fehler || 'Kommentar konnte nicht gepostet werden.')
      }
      setAnsicht((a) =>
        a ? { ...a, videos: a.videos.map((v) => (v.videoId === video.videoId ? json.video! : v)) } : a,
      )
      setEditingKey((cur) => (cur === key ? null : cur))
      toast.success('Kommentar gepostet & als „Kommentiert“ vermerkt!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Kommentar-Versand fehlgeschlagen.')
    } finally {
      setPostingKey(null)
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
        <div className="flex flex-wrap items-center gap-2">
          {ytStatus?.connected ? (
            <span className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300">
              YouTube: {ytStatus.channelTitle || 'Verbunden'}
            </span>
          ) : ytStatus?.configured ? (
            <button
              type="button"
              onClick={() => void verbindeYoutube()}
              className="rounded-xl border border-sky-500/50 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/10"
            >
              YouTube verbinden (für 1-Klick-Posten)
            </button>
          ) : null}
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
          {sichtbar.map((video, videoIdx) => {
            const ent = video.entwuerfe
            const recommendedKey: KommentarEntwurfKey | null = ent
              ? (ent.recommended_key ?? ENTWUERFE[videoIdx % ENTWUERFE.length]!.key)
              : null
            const posted = ent?.posted ?? null
            return (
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
                {video.fehler && !ent ? (
                  <p className="mt-3 text-sm text-red-600">{video.fehler}</p>
                ) : null}
                {posted ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    <span>
                      ✓ Auf YouTube gepostet ({ENTWUERFE.find((e) => e.key === posted.variantKey)?.label ?? posted.variantKey} ·{' '}
                      {formatZeit(posted.postedAt)})
                    </span>
                    <a
                      href={`https://www.youtube.com/watch?v=${video.videoId}&lc=${encodeURIComponent(posted.commentId)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-emerald-300 underline"
                    >
                      Kommentar auf YouTube ansehen
                    </a>
                  </div>
                ) : null}
                {ent ? (
                  <div className="mt-3 space-y-3">
                    {ENTWUERFE.map((feld) => {
                      const key = `${video.videoId}:${feld.key}`
                      const rawText = ent[feld.key] ?? ''
                      const currentText = editedDrafts[key] ?? rawText
                      const isRecommended = recommendedKey === feld.key
                      const isEditing = editingKey === key
                      const isPostingThis = postingKey === key
                      const isBusyAny = Boolean(postingKey)
                      return (
                        <div
                          key={feld.key}
                          className={`rounded-xl border p-3 ${
                            isRecommended
                              ? 'border-emerald-500/50 bg-emerald-500/5'
                              : 'border-[var(--app-border)]/70'
                          }`}
                        >
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--app-text-muted)]">
                                {feld.label}
                              </h3>
                              {isRecommended ? (
                                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  Empfohlen{ent.recommended_reason ? ` · ${ent.recommended_reason}` : ''}
                                </span>
                              ) : null}
                              {posted?.variantKey === feld.key ? (
                                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                                  Gepostet
                                </span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!posted ? (
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(isEditing ? null : key)}
                                  className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
                                >
                                  {isEditing ? 'Fertig' : 'Bearbeiten'}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => void kopiere(video.videoId, feld.key, currentText)}
                                className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
                              >
                                {kopiert === key ? 'Kopiert' : 'Kopieren'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusyAny || Boolean(posted) || !ytStatus?.connected}
                                title={
                                  posted
                                    ? 'Für dieses Video wurde bereits ein Kommentar gepostet.'
                                    : !ytStatus?.connected
                                      ? 'Bitte oben zuerst YouTube verbinden.'
                                      : 'Diesen Kommentar über die offizielle YouTube Data API posten'
                                }
                                onClick={() => void aufYoutubePosten(video, feld.key, currentText)}
                                className={`rounded-lg px-3 py-1 text-xs font-medium disabled:opacity-45 ${
                                  isRecommended
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                    : 'bg-red-600 text-white hover:bg-red-500'
                                }`}
                              >
                                {isPostingThis ? 'Poste…' : 'Auf YouTube posten'}
                              </button>
                            </div>
                          </div>
                          {isEditing ? (
                            <textarea
                              rows={3}
                              value={currentText}
                              onChange={(e) => setEditedDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2 text-sm leading-relaxed text-[var(--app-text)]"
                            />
                          ) : (
                            <p className="text-sm leading-relaxed break-words text-[var(--app-text)]">{currentText}</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </article>
            )
          })}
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
