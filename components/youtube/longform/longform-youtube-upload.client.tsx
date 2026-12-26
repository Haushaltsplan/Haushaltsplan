'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import type { LongformMusikTrack } from '@/lib/youtube/longform/longform-musik'
import type { LongformProjektZustand } from '@/lib/youtube/longform/longform-types'
import {
  baueLongformYoutubeBeschreibung,
  baueLongformYoutubeTags,
  baueLongformYoutubeTitel,
} from '@/lib/youtube/longform/longform-youtube-meta'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { tagsSichtbar } from '@/lib/youtube/youtube-tags'
import { ladeMp4ZuYoutube, youtubeStudioUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import { YoutubeEigeneTags } from '@/components/youtube/youtube-eigene-tags'
import { VidiqPackagingWidget } from '@/components/youtube/vidiq/vidiq-packaging-widget.client'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from './longform-api'

type YtStatus = { configured: boolean; connected: boolean; channelTitle: string | null }

export function LongformYoutubeUpload({
  projektId,
  zustand,
  katalog,
  gerendertesBlob,
  disabled = false,
}: {
  projektId: string
  zustand: LongformProjektZustand
  katalog: LongformMusikTrack[]
  gerendertesBlob: { blob: Blob; dateiname: string } | null
  disabled?: boolean
}) {
  const [yt, setYt] = useState<YtStatus>({ configured: true, connected: false, channelTitle: null })
  const [ytLaedt, setYtLaedt] = useState(false)
  const [titel, setTitel] = useState('')
  const [beschreibung, setBeschreibung] = useState('')
  const [eigeneTags, setEigeneTags] = useState<string[]>([])
  const [ohneTags, setOhneTags] = useState<string[]>([])
  const [privacy, setPrivacy] = useState<YoutubePrivacy>('private')
  const [lokaleDatei, setLokaleDatei] = useState<{ blob: Blob; dateiname: string } | null>(null)
  const [uploadLaedt, setUploadLaedt] = useState(false)
  const [uploadProzent, setUploadProzent] = useState(0)
  const [videoId, setVideoId] = useState<string | null>(null)
  const mp4Eingabe = useRef<HTMLInputElement>(null)
  const initialisiertFuer = useRef<string | null>(null)

  const autoTags = useMemo(() => baueLongformYoutubeTags(zustand), [zustand])
  const sichtbareTags = useMemo(() => tagsSichtbar(autoTags, eigeneTags, ohneTags), [autoTags, eigeneTags, ohneTags])

  const vorlageFuellen = useCallback(() => {
    setTitel(baueLongformYoutubeTitel(zustand))
    setBeschreibung(baueLongformYoutubeBeschreibung(zustand, katalog))
    setEigeneTags([])
    setOhneTags([])
  }, [zustand, katalog])

  const ladeYtStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/auth/status', { cache: 'no-store' })
      const j = (await res.json()) as Partial<YtStatus>
      setYt({
        configured: Boolean(j.configured),
        connected: Boolean(j.connected),
        channelTitle: j.channelTitle ?? null,
      })
    } catch {
      /* Status-Abruf optional */
    }
  }, [])

  useEffect(() => {
    void ladeYtStatus()
  }, [ladeYtStatus])

  useEffect(() => {
    if (initialisiertFuer.current === projektId) return
    initialisiertFuer.current = projektId
    vorlageFuellen()
    setLokaleDatei(null)
    setVideoId(null)
    setUploadProzent(0)
  }, [projektId, vorlageFuellen])

  const aktivesVideo = lokaleDatei ?? gerendertesBlob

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

  async function kopiereBeschreibung() {
    try {
      await navigator.clipboard.writeText(beschreibung)
      toast.success('Beschreibung kopiert.')
    } catch {
      toast.error('Kopieren fehlgeschlagen.')
    }
  }

  async function nachYoutube() {
    if (!aktivesVideo) {
      toast.error('Zuerst „Ganzes Video laden“ ausführen oder eine lokale MP4 auswählen.')
      return
    }
    if (!yt.connected) {
      toast.error('Zuerst YouTube verbinden.')
      return
    }
    const sauberTitel = titel.trim()
    if (!sauberTitel || sauberTitel.length > 100) {
      toast.error('Titel fehlt oder ist länger als 100 Zeichen.')
      return
    }
    setUploadLaedt(true)
    setUploadProzent(0)
    setVideoId(null)
    try {
      const res = await fetch('/api/youtube/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: sauberTitel,
          description: beschreibung,
          tags: sichtbareTags,
          privacy,
          dateigroesse: aktivesVideo.blob.size,
        }),
      })
      const j = (await res.json()) as { uploadUrl?: string; error?: string }
      if (!res.ok || !j.uploadUrl) throw new Error(j.error || 'Upload-Init fehlgeschlagen.')
      const id = await ladeMp4ZuYoutube(j.uploadUrl, aktivesVideo.blob, setUploadProzent)
      setVideoId(id)
      toast.success(
        privacy === 'private'
          ? 'Als Privat auf YouTube hochgeladen.'
          : privacy === 'unlisted'
            ? 'Unlisted auf YouTube hochgeladen.'
            : 'Auf YouTube veröffentlicht.',
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Upload fehlgeschlagen.'
      if (/erneut verbinden/i.test(msg)) setYt((s) => ({ ...s, connected: false, channelTitle: null }))
      toast.error(msg)
    } finally {
      setUploadLaedt(false)
    }
  }

  return (
    <section className="app-section-shell">
      <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
        <h3 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Direkt zu YouTube</h3>
        <span className="text-xs text-[var(--app-text-muted)]">
          {!yt.configured
            ? 'YouTube OAuth nicht konfiguriert (YOUTUBE_CLIENT_ID/SECRET).'
            : yt.connected
              ? `Verbunden: ${yt.channelTitle ?? 'YouTube-Kanal'}`
              : 'Noch kein YouTube-Kanal verbunden'}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" className={LF_KNOPF} disabled={uploadLaedt} onClick={vorlageFuellen}>
            Vorlage neu füllen
          </button>
          {yt.configured ? (
            yt.connected ? (
              <button type="button" className={LF_KNOPF} disabled={ytLaedt || uploadLaedt} onClick={() => void youtubeTrennen()}>
                Trennen
              </button>
            ) : (
              <button type="button" className={LF_KNOPF_PRIMAER} disabled={ytLaedt || uploadLaedt} onClick={() => void youtubeVerbinden()}>
                {ytLaedt ? 'Verbinde…' : 'Mit YouTube verbinden'}
              </button>
            )
          ) : null}
        </div>
      </div>

      <div className="space-y-4 px-4 py-3 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--app-border)] px-3 py-2.5">
          <input
            ref={mp4Eingabe}
            type="file"
            accept="video/mp4"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              if (file.type && !file.type.includes('mp4') && !file.name.toLowerCase().endsWith('.mp4')) {
                toast.error('Bitte eine MP4-Datei wählen.')
                return
              }
              setLokaleDatei({ blob: file, dateiname: file.name })
              setVideoId(null)
              setUploadProzent(0)
            }}
          />
          <div className="text-xs text-[var(--app-text-muted)]">
            {aktivesVideo ? (
              <>
                Videoquelle: <code className="text-[var(--app-text)]">{aktivesVideo.dateiname}</code> (
                {(aktivesVideo.blob.size / (1024 * 1024)).toFixed(1)} MB)
              </>
            ) : (
              'Noch keine MP4 im Tab. Entweder oben „Ganzes Video laden“ ausführen oder hier eine lokale MP4 wählen.'
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {lokaleDatei && gerendertesBlob ? (
              <button
                type="button"
                className={LF_KNOPF}
                disabled={uploadLaedt}
                onClick={() => setLokaleDatei(null)}
              >
                Gerendertes Video nutzen
              </button>
            ) : null}
            <button
              type="button"
              className={LF_KNOPF}
              disabled={uploadLaedt}
              onClick={() => mp4Eingabe.current?.click()}
            >
              Lokale MP4 wählen
            </button>
          </div>
        </div>

        <VidiqPackagingWidget
          contextType="aktienanalyse"
          ticker={zustand.faktenblatt.ticker}
          companyName={zustand.faktenblatt.firmenname}
          baseTitle={titel || baueLongformYoutubeTitel(zustand)}
          baseDescription={beschreibung}
          baseTags={sichtbareTags}
          onApply={(patch) => {
            if (patch.title) setTitel(patch.title.slice(0, 100))
            if (patch.tags) setEigeneTags(patch.tags)
            if (patch.descriptionLead) {
              setBeschreibung((prev) =>
                prev.startsWith(patch.descriptionLead!)
                  ? prev
                  : `${patch.descriptionLead}\n\n${prev}`.slice(0, 4900),
              )
            }
          }}
        />

        <label className="block text-xs font-medium text-[var(--app-text)]">
          Titel ({titel.trim().length}/100)
          <input
            value={titel}
            maxLength={100}
            onChange={(e) => setTitel(e.target.value)}
            className={`${LF_FELD} mt-1`}
            placeholder="Company (TICKER) Stock Analysis — 10-Year Return, Moat & Fair Value"
          />
        </label>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-[var(--app-text)]">
              Beschreibung & Kapitel-Timestamps ({beschreibung.length}/4900)
            </label>
            <button type="button" className="text-xs text-[var(--app-text-muted)] underline hover:text-[var(--app-text)]" onClick={() => void kopiereBeschreibung()}>
              Beschreibung kopieren
            </button>
          </div>
          <textarea
            value={beschreibung}
            maxLength={4900}
            rows={9}
            onChange={(e) => setBeschreibung(e.target.value)}
            className={`${LF_FELD} mt-1 font-mono text-xs`}
          />
        </div>

        <YoutubeEigeneTags
          eigene={eigeneTags}
          onEigene={setEigeneTags}
          automatisch={autoTags}
          ohne={ohneTags}
          onOhne={setOhneTags}
        />

        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-60 flex-1 text-xs font-medium text-[var(--app-text-muted)]">
            Sichtbarkeit
            <select
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
              disabled={uploadLaedt}
              className={`${LF_FELD} mt-1`}
            >
              <option value="private">Privat — zuerst im YouTube Studio prüfen</option>
              <option value="unlisted">Unlisted — nur mit Link</option>
              <option value="public">Öffentlich</option>
            </select>
          </label>
          <button
            type="button"
            disabled={disabled || uploadLaedt || !aktivesVideo || !yt.connected}
            onClick={() => void nachYoutube()}
            className={LF_KNOPF_PRIMAER}
          >
            {uploadLaedt
              ? `YouTube lädt… ${uploadProzent}%`
              : !yt.connected
                ? 'Zuerst YouTube verbinden'
                : !aktivesVideo
                  ? 'Zuerst MP4 laden oder wählen'
                  : 'Auf YouTube hochladen'}
          </button>
        </div>

        {uploadLaedt ? (
          <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
            <div className="h-full bg-red-600 transition-[width]" style={{ width: `${uploadProzent}%` }} />
          </div>
        ) : null}

        {videoId ? (
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
            <span className="text-emerald-300">Video hochgeladen (ID: {videoId})</span>
            <a
              href={youtubeStudioUrl(videoId)}
              target="_blank"
              rel="noreferrer"
              className="text-emerald-200 underline hover:text-white"
            >
              Im YouTube Studio öffnen
            </a>
            <a
              href={youtubeWatchUrl(videoId)}
              target="_blank"
              rel="noreferrer"
              className="text-red-300 underline hover:text-white"
            >
              Auf YouTube öffnen
            </a>
          </div>
        ) : null}

        <p className="text-xs text-[var(--app-text-muted)]">
          Der Upload läuft in 5-MB-Chunks direkt aus dem Browser zu Google (bis 4 GB, nicht über Vercel) — derselbe Kanal wie bei den Shorts.
        </p>
      </div>
    </section>
  )
}
