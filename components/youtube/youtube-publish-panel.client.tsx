'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { YoutubeEigeneTags } from '@/components/youtube/youtube-eigene-tags'
import { VidiqPackagingWidget } from '@/components/youtube/vidiq/vidiq-packaging-widget.client'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import { tagsSichtbar } from '@/lib/youtube/youtube-tags'
import { ladeMp4ZuYoutube } from '@/lib/youtube/youtube-upload-client'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  YOUTUBE_CATEGORIES,
  YOUTUBE_LANGUAGES,
  formatPublishCountdown,
  kombiniereDatumZeitZuIso,
  schaetzeYoutubeQuota,
  validierePublishAt,
  validiereYoutubeKapitel,
  youtubeStudioDeepLinks,
  zerlegeIsoInLokalDatumZeit,
  type YoutubeFinalizeResult,
  type YoutubeLicense,
  type YoutubePlaylistSummary,
  type YoutubePrivacy,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

type YtStatus = { configured: boolean; connected: boolean; channelTitle: string | null }

export type BrandThumbnailContext = {
  format: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
  ticker: string
  tickerB?: string | null
  companyName?: string
}

export type VidiqWidgetContext = {
  contextType: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
  ticker: string
  tickerB?: string | null
  companyName?: string
}

export type YoutubePublishPanelProps = {
  heading?: string
  /** Schlüssel zum Resetten der Vorlage beim Projektwechsel. */
  projectKey: string
  initialTitle: string
  initialDescription: string
  autoTags?: string[]
  titleOptions?: string[]
  pinnedCommentSuggestion?: string
  autoSrtContent?: string | null
  renderedBlob?: { blob: Blob; dateiname: string } | null
  brandThumbnailContext?: BrandThumbnailContext | null
  vidiqContext?: VidiqWidgetContext | null
  onResetTemplate?: () => void
  onUploaded?: (videoId: string, result: YoutubeFinalizeResult | null) => void
  disabled?: boolean
}

type ThumbnailModus = 'none' | 'brand' | 'custom'
type SichtbarkeitsModus = YoutubePrivacy | 'scheduled'

const SCHNELL_ZEITEN = ['14:00', '16:00', '18:00', '20:00'] as const

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

function buildBrandPreviewUrl(ctx: BrandThumbnailContext, variant: 'A' | 'B' | 'C', title: string): string {
  const sp = new URLSearchParams({
    format: ctx.format,
    variant,
    ticker: ctx.ticker || 'STOCK',
  })
  if (ctx.tickerB) sp.set('tickerB', ctx.tickerB)
  if (ctx.companyName) sp.set('companyName', ctx.companyName)
  if (title.trim()) sp.set('title', title.trim().slice(0, 100))
  return `/api/youtube/thumbnail/render?${sp.toString()}`
}

export function YoutubePublishPanel({
  heading = 'Direkt zu YouTube (Publish Center)',
  projectKey,
  initialTitle,
  initialDescription,
  autoTags = [],
  titleOptions = [],
  pinnedCommentSuggestion = '',
  autoSrtContent = null,
  renderedBlob = null,
  brandThumbnailContext = null,
  vidiqContext = null,
  onResetTemplate,
  onUploaded,
  disabled = false,
}: YoutubePublishPanelProps) {
  const [yt, setYt] = useState<YtStatus>({ configured: true, connected: false, channelTitle: null })
  const [ytLaedt, setYtLaedt] = useState(false)

  const [titel, setTitel] = useState(initialTitle)
  const [beschreibung, setBeschreibung] = useState(initialDescription)
  const [eigeneTags, setEigeneTags] = useState<string[]>([])
  const [ohneTags, setOhneTags] = useState<string[]>([])

  const [settings, setSettings] = useState<YoutubePublishSettings>(DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  const [sichtbarkeitsModus, setSichtbarkeitsModus] = useState<SichtbarkeitsModus>('private')
  const [planDatum, setPlanDatum] = useState(() => zerlegeIsoInLokalDatumZeit(null).date)
  const [planZeit, setPlanZeit] = useState(() => zerlegeIsoInLokalDatumZeit(null).time)

  const [playlists, setPlaylists] = useState<YoutubePlaylistSummary[]>([])
  const [playlistsLaedt, setPlaylistsLaedt] = useState(false)
  const [neuePlaylistOffen, setNeuePlaylistOffen] = useState(false)
  const [neuePlaylistTitel, setNeuePlaylistTitel] = useState('')
  const [neuePlaylistPrivacy, setNeuePlaylistPrivacy] = useState<YoutubePrivacy>('public')
  const [playlistErstellt, setPlaylistErstellt] = useState(false)

  const [thumbModus, setThumbModus] = useState<ThumbnailModus>(brandThumbnailContext ? 'brand' : 'none')
  const [brandVariant, setBrandVariant] = useState<'A' | 'B' | 'C'>('A')
  const [customThumb, setCustomThumb] = useState<{
    dataUrl: string
    name: string
    size: number
    contentType: 'image/png' | 'image/jpeg'
  } | null>(null)

  const [nutzeAutoSrt, setNutzeAutoSrt] = useState(false)
  const [customSrt, setCustomSrt] = useState<{ name: string; content: string } | null>(null)
  const [erweitertOffen, setErweitertOffen] = useState(false)

  const [lokaleDatei, setLokaleDatei] = useState<{ blob: Blob; dateiname: string } | null>(null)
  const [uploadPhase, setUploadPhase] = useState<'idle' | 'uploading' | 'finalizing'>('idle')
  const [uploadProzent, setUploadProzent] = useState(0)
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([])
  const [videoId, setVideoId] = useState<string | null>(null)
  const [finalizeResult, setFinalizeResult] = useState<YoutubeFinalizeResult | null>(null)
  const [statusCheckLaedt, setStatusCheckLaedt] = useState(false)
  const [defaultsSpeichert, setDefaultsSpeichert] = useState(false)

  const mp4Eingabe = useRef<HTMLInputElement>(null)
  const thumbEingabe = useRef<HTMLInputElement>(null)
  const srtEingabe = useRef<HTMLInputElement>(null)
  const initKeyRef = useRef<string | null>(null)

  const sichtbareTags = useMemo(() => tagsSichtbar(autoTags, eigeneTags, ohneTags), [autoTags, eigeneTags, ohneTags])
  const kapitelCheck = useMemo(() => validiereYoutubeKapitel(beschreibung), [beschreibung])
  const aktivesVideo = lokaleDatei ?? renderedBlob

  const scheduledIso = useMemo(() => {
    if (sichtbarkeitsModus !== 'scheduled') return null
    return kombiniereDatumZeitZuIso(planDatum, planZeit)
  }, [sichtbarkeitsModus, planDatum, planZeit])

  const scheduledCheck = useMemo(() => {
    if (sichtbarkeitsModus !== 'scheduled') return null
    return validierePublishAt(scheduledIso, 15)
  }, [sichtbarkeitsModus, scheduledIso])

  const hasCaptions = Boolean((customSrt && customSrt.content.trim()) || (nutzeAutoSrt && autoSrtContent?.trim()))
  const hasThumbnail =
    (thumbModus === 'brand' && Boolean(brandThumbnailContext)) || (thumbModus === 'custom' && Boolean(customThumb))
  const estimatedQuota = useMemo(
    () =>
      schaetzeYoutubeQuota({
        hasThumbnail,
        playlistCount: settings.playlistIds.length,
        hasCaptions,
        hasComment: settings.autoPostComment && Boolean(settings.pinnedCommentText.trim()),
      }),
    [hasThumbnail, settings.playlistIds.length, hasCaptions, settings.autoPostComment, settings.pinnedCommentText],
  )

  const ladePlaylists = useCallback(async () => {
    setPlaylistsLaedt(true)
    try {
      const res = await fetch('/api/youtube/playlists', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as { playlists?: YoutubePlaylistSummary[] }
      if (Array.isArray(j.playlists)) setPlaylists(j.playlists)
    } catch {
      /* optional */
    } finally {
      setPlaylistsLaedt(false)
    }
  }, [])

  const ladeYtStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/auth/status', { cache: 'no-store' })
      const j = (await res.json()) as Partial<YtStatus>
      const connected = Boolean(j.connected)
      setYt({
        configured: Boolean(j.configured),
        connected,
        channelTitle: j.channelTitle ?? null,
      })
      if (connected) {
        void ladePlaylists()
      }
    } catch {
      /* optional */
    }
  }, [ladePlaylists])

  const ladeDefaults = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/publish-defaults', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as { defaults?: Partial<YoutubePublishSettings> }
      if (j.defaults) {
        const d = j.defaults
        setSettings((prev) => ({
          ...prev,
          ...d,
          // Video-spezifische Vorschläge niemals mit leerem Default überschreiben
          pinnedCommentText: prev.pinnedCommentText || d.pinnedCommentText || '',
        }))
        if (d.privacy) {
          setSichtbarkeitsModus(d.privacy)
        }
      }
    } catch {
      /* fail-open */
    }
  }, [])

  useEffect(() => {
    void ladeYtStatus()
    void ladeDefaults()
  }, [ladeYtStatus, ladeDefaults])

  // Projektwechsel: Vorlage neu laden
  useEffect(() => {
    if (initKeyRef.current === projectKey) return
    initKeyRef.current = projectKey
    setTitel(initialTitle)
    setBeschreibung(initialDescription)
    setEigeneTags([])
    setOhneTags([])
    setVideoId(null)
    setFinalizeResult(null)
    setUploadWarnings([])
    setUploadProzent(0)
    setLokaleDatei(null)
    setThumbModus(brandThumbnailContext ? 'brand' : 'none')
    if (pinnedCommentSuggestion) {
      setSettings((s) => ({ ...s, pinnedCommentText: pinnedCommentSuggestion }))
    }
  }, [projectKey, initialTitle, initialDescription, pinnedCommentSuggestion, brandThumbnailContext])

  function vorlageNeuFuellen() {
    onResetTemplate?.()
    setTitel(initialTitle)
    setBeschreibung(initialDescription)
    setEigeneTags([])
    setOhneTags([])
    if (pinnedCommentSuggestion) {
      setSettings((s) => ({ ...s, pinnedCommentText: pinnedCommentSuggestion }))
    }
    toast.success('Vorlage neu geladen.')
  }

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

  async function speichereAlsStandard() {
    setDefaultsSpeichert(true)
    try {
      const res = await fetch('/api/youtube/publish-defaults', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...settings,
          privacy: sichtbarkeitsModus === 'scheduled' ? 'private' : sichtbarkeitsModus,
          publishAt: null,
          pinnedCommentText: '',
        }),
      })
      const j = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !j.ok) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      toast.success('Kanal-Upload-Defaults gespeichert!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Defaults konnten nicht gespeichert werden.')
    } finally {
      setDefaultsSpeichert(false)
    }
  }

  async function playlistErstellen() {
    const name = neuePlaylistTitel.trim()
    if (!name) {
      toast.error('Bitte einen Playlist-Titel eingeben.')
      return
    }
    setPlaylistErstellt(true)
    try {
      const res = await fetch('/api/youtube/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name, privacyStatus: neuePlaylistPrivacy }),
      })
      const j = (await res.json()) as { ok?: boolean; playlist?: YoutubePlaylistSummary; error?: string }
      if (!res.ok || !j.playlist) throw new Error(j.error || 'Erstellen fehlgeschlagen.')
      setPlaylists((prev) => [j.playlist!, ...prev])
      setSettings((s) => ({ ...s, playlistIds: [...new Set([...s.playlistIds, j.playlist!.id])] }))
      setNeuePlaylistTitel('')
      setNeuePlaylistOffen(false)
      toast.success(`Playlist „${j.playlist.title}“ angelegt und ausgewählt.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Playlist fehlgeschlagen.')
    } finally {
      setPlaylistErstellt(false)
    }
  }

  function togglePlaylist(id: string) {
    setSettings((s) => ({
      ...s,
      playlistIds: s.playlistIds.includes(id) ? s.playlistIds.filter((x) => x !== id) : [...s.playlistIds, id],
    }))
  }

  async function waehleThumbnailDatei(file: File) {
    if (!/^image\/(png|jpe?g)$/i.test(file.type) && !/\.(png|jpe?g)$/i.test(file.name)) {
      toast.error('Bitte PNG oder JPEG wählen.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error(`Thumbnail ist ${(file.size / (1024 * 1024)).toFixed(2)} MB — YouTube erlaubt maximal 2 MB.`)
      return
    }
    try {
      const dataUrl = await fileToBase64(file)
      const contentType: 'image/png' | 'image/jpeg' =
        file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name) ? 'image/jpeg' : 'image/png'
      setCustomThumb({ dataUrl, name: file.name, size: file.size, contentType })
      setThumbModus('custom')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Bild konnte nicht geladen werden.')
    }
  }

  async function waehleSrtDatei(file: File) {
    if (!/\.(srt|vtt|sbv|txt)$/i.test(file.name)) {
      toast.error('Bitte eine .srt-, .vtt- oder .sbv-Untertiteldatei wählen.')
      return
    }
    try {
      const content = await file.text()
      setCustomSrt({ name: file.name, content })
      setNutzeAutoSrt(false)
    } catch {
      toast.error('Untertiteldatei konnte nicht gelesen werden.')
    }
  }

  async function kopiereText(txt: string, meldung: string) {
    try {
      await navigator.clipboard.writeText(txt)
      toast.success(meldung)
    } catch {
      toast.error('Kopieren fehlgeschlagen.')
    }
  }

  async function statusPruefen() {
    if (!videoId) return
    setStatusCheckLaedt(true)
    try {
      const res = await fetch(`/api/youtube/videos/${encodeURIComponent(videoId)}`, { cache: 'no-store' })
      const j = (await res.json()) as {
        privacyStatus?: YoutubePrivacy | null
        publishAt?: string | null
        processing?: { processingStatus?: string | null; uploadStatus?: string | null; progressPercentage?: number | null }
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Status-Abruf fehlgeschlagen.')
      setFinalizeResult((prev) =>
        prev
          ? {
              ...prev,
              actualPrivacy: j.privacyStatus ?? prev.actualPrivacy,
              actualPublishAt: j.publishAt ?? prev.actualPublishAt,
              processingStatus: j.processing?.processingStatus ?? prev.processingStatus,
              uploadStatus: j.processing?.uploadStatus ?? prev.uploadStatus,
            }
          : prev,
      )
      toast.success(
        `Status: ${j.processing?.processingStatus ?? j.processing?.uploadStatus ?? 'unbekannt'}${
          j.processing?.progressPercentage != null ? ` (${j.processing.progressPercentage}%)` : ''
        }`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Status konnte nicht geladen werden.')
    } finally {
      setStatusCheckLaedt(false)
    }
  }

  async function nachYoutubeHochladen() {
    if (!aktivesVideo) {
      toast.error('Bitte zuerst das Video rendern oder eine lokale MP4 auswählen.')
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
    if (sichtbarkeitsModus === 'scheduled' && (!scheduledCheck || !scheduledCheck.ok)) {
      toast.error(scheduledCheck?.fehler || 'Bitte einen gültigen Veröffentlichungszeitpunkt wählen.')
      return
    }

    const effectivePublishAt = sichtbarkeitsModus === 'scheduled' && scheduledCheck?.ok ? scheduledCheck.iso : null
    const targetPrivacy: YoutubePrivacy = sichtbarkeitsModus === 'scheduled' ? 'private' : sichtbarkeitsModus

    setUploadPhase('uploading')
    setUploadProzent(0)
    setVideoId(null)
    setFinalizeResult(null)
    setUploadWarnings([])

    try {
      // Phase 1: Resumable Upload-Session starten
      const initRes = await fetch('/api/youtube/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...settings,
          title: sauberTitel,
          description: beschreibung,
          tags: sichtbareTags,
          privacy: targetPrivacy,
          publishAt: effectivePublishAt,
          dateigroesse: aktivesVideo.blob.size,
        }),
      })
      const initJson = (await initRes.json()) as {
        uploadUrl?: string
        warnings?: string[]
        error?: string
      }
      if (!initRes.ok || !initJson.uploadUrl) {
        throw new Error(initJson.error || 'Upload-Init fehlgeschlagen.')
      }

      const combinedWarnings = [...(initJson.warnings ?? [])]

      // MP4 in 5-MB-Chunks direkt vom Browser zu Google
      const id = await ladeMp4ZuYoutube(initJson.uploadUrl, aktivesVideo.blob, setUploadProzent)
      setVideoId(id)

      // Phase 2: Post-Upload-Finalisierung (Thumbnail, Playlists, Untertitel, Kommentar, Status-Check)
      setUploadPhase('finalizing')
      const srtToUpload = customSrt?.content?.trim()
        ? { srtContent: customSrt.content, language: settings.defaultAudioLanguage || 'en', name: customSrt.name.replace(/\.[^.]+$/, '') }
        : nutzeAutoSrt && autoSrtContent?.trim()
          ? { srtContent: autoSrtContent, language: settings.defaultAudioLanguage || 'en', name: `${settings.defaultAudioLanguage || 'en'} Auto Chapters` }
          : null

      const finRes = await fetch('/api/youtube/upload/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: id,
          thumbnailBase64: thumbModus === 'custom' && customThumb ? customThumb.dataUrl : null,
          thumbnailContentType: thumbModus === 'custom' && customThumb ? customThumb.contentType : 'image/png',
          brandThumbnail:
            thumbModus === 'brand' && brandThumbnailContext
              ? {
                  ...brandThumbnailContext,
                  variant: brandVariant,
                  title: sauberTitel,
                }
              : null,
          playlistIds: settings.playlistIds,
          captions: srtToUpload,
          commentText: settings.pinnedCommentText,
          autoPostComment: settings.autoPostComment,
          expectedPrivacy: targetPrivacy,
          publishAt: effectivePublishAt,
          containsSyntheticMedia: settings.containsSyntheticMedia,
        }),
      })

      let finData: YoutubeFinalizeResult | null = null
      if (finRes.ok) {
        finData = (await finRes.json()) as YoutubeFinalizeResult
        setFinalizeResult(finData)
        combinedWarnings.push(...(finData.warnings ?? []))
      } else {
        const errJ = (await finRes.json().catch(() => ({}))) as { error?: string }
        combinedWarnings.push(`Nachbearbeitung teilweise fehlgeschlagen: ${errJ.error ?? `HTTP ${finRes.status}`}`)
      }

      setUploadWarnings(combinedWarnings)
      onUploaded?.(id, finData)

      if (effectivePublishAt) {
        toast.success(`Video hochgeladen & für ${new Date(effectivePublishAt).toLocaleString('de-DE')} geplant!`)
      } else if (targetPrivacy === 'public') {
        toast.success('Video erfolgreich veröffentlicht!')
      } else if (targetPrivacy === 'unlisted') {
        toast.success('Video als „Nicht gelistet“ hochgeladen!')
      } else {
        toast.success('Video als „Privat“ auf YouTube hochgeladen!')
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Upload fehlgeschlagen.'
      if (/erneut verbinden/i.test(msg)) {
        setYt((s) => ({ ...s, connected: false, channelTitle: null }))
      }
      toast.error(msg)
    } finally {
      setUploadPhase('idle')
    }
  }

  const busy = uploadPhase !== 'idle'
  const deepLinks = videoId ? youtubeStudioDeepLinks(videoId) : null

  return (
    <section className="app-section-shell">
      <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
        <h3 className="text-base font-semibold tracking-tight text-[var(--app-text)]">{heading}</h3>
        <span className="text-xs text-[var(--app-text-muted)]">
          {!yt.configured
            ? 'YouTube OAuth nicht konfiguriert'
            : yt.connected
              ? `Verbunden: ${yt.channelTitle ?? 'YouTube-Kanal'}`
              : 'Noch nicht verbunden'}
        </span>
        <span
          className="rounded-full border border-[var(--app-border)] px-2 py-0.5 text-[11px] font-mono text-[var(--app-text-muted)]"
          title="Geschätzter Tages-Quota-Verbrauch (Google Standard: 10.000 Units/Tag)"
        >
          ~{estimatedQuota.toLocaleString('de-DE')} / 10.000 Quota
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={LF_KNOPF}
            disabled={busy || defaultsSpeichert}
            onClick={() => void speichereAlsStandard()}
            title="Speichert Kategorie, Sprachen, KI-/Kinder-Flags, Playlists, Lizenz & Einbetten als Standard für alle zukünftigen Uploads"
          >
            {defaultsSpeichert ? 'Speichere…' : 'Als Standard speichern'}
          </button>
          <button type="button" className={LF_KNOPF} disabled={busy} onClick={vorlageNeuFuellen}>
            Vorlage neu füllen
          </button>
          {yt.configured && !yt.connected ? (
            <button type="button" className={LF_KNOPF_PRIMAER} disabled={ytLaedt || busy} onClick={() => void youtubeVerbinden()}>
              {ytLaedt ? 'Verbinde…' : 'YouTube verbinden'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 px-4 py-3.5 sm:px-5 sm:py-4">
        {/* 1. Videoquelle */}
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
              setFinalizeResult(null)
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
              'Noch keine MP4 ausgewählt. Entweder im Studio rendern oder hier eine lokale MP4-Datei wählen.'
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {lokaleDatei && renderedBlob ? (
              <button type="button" className={LF_KNOPF} disabled={busy} onClick={() => setLokaleDatei(null)}>
                Gerendertes Video nutzen
              </button>
            ) : null}
            <button type="button" className={LF_KNOPF} disabled={busy} onClick={() => mp4Eingabe.current?.click()}>
              Lokale MP4 wählen
            </button>
          </div>
        </div>

        {/* 2. Optionales vidIQ Packaging Widget */}
        {vidiqContext ? (
          <VidiqPackagingWidget
            contextType={vidiqContext.contextType}
            ticker={vidiqContext.ticker}
            tickerB={vidiqContext.tickerB}
            companyName={vidiqContext.companyName}
            baseTitle={titel || initialTitle}
            baseDescription={beschreibung}
            baseTags={sichtbareTags}
            onApply={(patch) => {
              if (patch.title) setTitel(patch.title.slice(0, 100))
              if (patch.tags) setEigeneTags(patch.tags)
              if (patch.descriptionLead) {
                setBeschreibung((prev) =>
                  prev.startsWith(patch.descriptionLead!) ? prev : `${patch.descriptionLead}\n\n${prev}`.slice(0, 4950),
                )
              }
            }}
          />
        ) : null}

        {/* 3. Titel & Titel-Optionen */}
        <div className="space-y-2">
          {titleOptions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {titleOptions.map((opt, idx) => (
                <button
                  key={`${idx}-${opt}`}
                  type="button"
                  onClick={() => setTitel(opt.slice(0, 100))}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                    titel === opt
                      ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                      : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  Titel {idx + 1}: {opt}
                </button>
              ))}
            </div>
          ) : null}
          <label className="block text-xs font-medium text-[var(--app-text)]">
            Titel ({titel.trim().length}/100)
            <input
              value={titel}
              maxLength={100}
              onChange={(e) => setTitel(e.target.value)}
              className={`${LF_FELD} mt-1`}
              placeholder="Video-Titel (max. 100 Zeichen)"
            />
          </label>
        </div>

        {/* 4. Beschreibung + Live-Kapitel-Validator */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-[var(--app-text)]">
              Beschreibung &amp; Kapitel ({beschreibung.length}/4950)
            </label>
            <div className="flex items-center gap-3">
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] ${
                  kapitelCheck.valid
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                {kapitelCheck.valid
                  ? `✓ ${kapitelCheck.count} gültige Kapitel`
                  : kapitelCheck.count === 0
                    ? 'Keine Kapitel-Timestamps'
                    : `${kapitelCheck.count} Kapitel (prüfen)`}
              </span>
              <button
                type="button"
                className="text-xs text-[var(--app-text-muted)] underline hover:text-[var(--app-text)]"
                onClick={() => void kopiereText(beschreibung, 'Beschreibung kopiert.')}
              >
                Kopieren
              </button>
            </div>
          </div>
          <textarea
            value={beschreibung}
            maxLength={4950}
            rows={8}
            onChange={(e) => setBeschreibung(e.target.value)}
            className={`${LF_FELD} font-mono text-xs`}
          />
          {!kapitelCheck.valid && kapitelCheck.count > 0 ? (
            <p className="text-[11px] text-amber-300">{kapitelCheck.hinweise.join(' · ')}</p>
          ) : null}
        </div>

        {/* 5. Thumbnail-Auswahl */}
        <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--app-text)]">Thumbnail (1280×720, max. 2 MB)</span>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {brandThumbnailContext ? (
                <button
                  type="button"
                  onClick={() => setThumbModus('brand')}
                  className={`rounded-lg px-2.5 py-1 ${
                    thumbModus === 'brand' ? 'bg-red-600 text-white' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
                >
                  Brand A/B/C
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setThumbModus('custom')}
                className={`rounded-lg px-2.5 py-1 ${
                  thumbModus === 'custom' ? 'bg-red-600 text-white' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                }`}
              >
                Eigenes Bild
              </button>
              <button
                type="button"
                onClick={() => setThumbModus('none')}
                className={`rounded-lg px-2.5 py-1 ${
                  thumbModus === 'none' ? 'bg-red-600 text-white' : 'border border-[var(--app-border)] text-[var(--app-text-muted)]'
                }`}
              >
                Später
              </button>
            </div>
          </div>

          {thumbModus === 'brand' && brandThumbnailContext ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(['A', 'B', 'C'] as const).map((v) => {
                const active = brandVariant === v
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setBrandVariant(v)}
                    className={`overflow-hidden rounded-xl border text-left transition ${
                      active ? 'border-emerald-500 ring-2 ring-emerald-500/40' : 'border-[var(--app-border)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={buildBrandPreviewUrl(brandThumbnailContext, v, titel || initialTitle)}
                      alt={`Thumbnail Variante ${v}`}
                      className="aspect-video w-full object-cover"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                      <span className="font-semibold text-[var(--app-text)]">Variante {v}</span>
                      {active ? <span className="text-emerald-300">✓ Aktiv</span> : null}
                    </div>
                  </button>
                )
              })}
            </div>
          ) : null}

          {thumbModus === 'custom' ? (
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={thumbEingabe}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void waehleThumbnailDatei(f)
                }}
              />
              {customThumb ? (
                <img src={customThumb.dataUrl} alt="Thumbnail Vorschau" className="h-20 aspect-video rounded-lg border border-[var(--app-border)] object-cover" />
              ) : null}
              <div className="space-y-1 text-xs">
                <button type="button" className={LF_KNOPF} onClick={() => thumbEingabe.current?.click()}>
                  {customThumb ? 'Anderes Bild wählen' : 'PNG / JPEG auswählen'}
                </button>
                {customThumb ? (
                  <div className="text-[var(--app-text-muted)]">
                    {customThumb.name} ({(customThumb.size / 1024).toFixed(0)} KB)
                  </div>
                ) : (
                  <div className="text-[var(--app-text-muted)]">Empfohlen: 1280×720 px (16:9), ≤ 2 MB.</div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* 6. Tags */}
        <YoutubeEigeneTags
          eigene={eigeneTags}
          onEigene={setEigeneTags}
          automatisch={autoTags}
          ohne={ohneTags}
          onOhne={setOhneTags}
        />

        {/* 7. Playlists */}
        <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--app-text)]">
              Playlists ({settings.playlistIds.length} ausgewählt)
            </span>
            <div className="flex gap-2">
              {yt.connected ? (
                <>
                  <button
                    type="button"
                    className="text-xs text-[var(--app-text-muted)] underline hover:text-[var(--app-text)]"
                    onClick={() => void ladePlaylists()}
                  >
                    {playlistsLaedt ? 'Lädt…' : 'Aktualisieren'}
                  </button>
                  <button
                    type="button"
                    className="text-xs text-sky-300 underline hover:text-sky-200"
                    onClick={() => setNeuePlaylistOffen((o) => !o)}
                  >
                    + Neue Playlist
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {neuePlaylistOffen ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5">
              <input
                value={neuePlaylistTitel}
                onChange={(e) => setNeuePlaylistTitel(e.target.value)}
                placeholder="Name der neuen Playlist…"
                className={`${LF_FELD} min-w-[200px] flex-1 text-xs`}
              />
              <select
                value={neuePlaylistPrivacy}
                onChange={(e) => setNeuePlaylistPrivacy(e.target.value as YoutubePrivacy)}
                className={`${LF_FELD} max-w-[140px] text-xs`}
              >
                <option value="public">Öffentlich</option>
                <option value="unlisted">Nicht gelistet</option>
                <option value="private">Privat</option>
              </select>
              <button type="button" disabled={playlistErstellt} className={LF_KNOPF_PRIMAER} onClick={() => void playlistErstellen()}>
                {playlistErstellt ? 'Lege an…' : 'Erstellen'}
              </button>
            </div>
          ) : null}

          {!yt.connected ? (
            <p className="text-xs text-[var(--app-text-muted)]">YouTube verbinden, um deine Kanal-Playlists auszuwählen.</p>
          ) : playlists.length === 0 ? (
            <p className="text-xs text-[var(--app-text-muted)]">Noch keine Playlists gefunden (oben neu erstellen).</p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {playlists.map((pl) => {
                const checked = settings.playlistIds.includes(pl.id)
                return (
                  <label
                    key={pl.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-[var(--app-text)]'
                        : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    <input type="checkbox" checked={checked} onChange={() => togglePlaylist(pl.id)} />
                    <span className="truncate font-medium">{pl.title}</span>
                    <span className="ml-auto shrink-0 font-mono text-[10px] opacity-70">{pl.itemCount}</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        {/* 8. Sichtbarkeit & Veröffentlichungszeitpunkt */}
        <div className="space-y-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
          <span className="block text-xs font-semibold text-[var(--app-text)]">Sichtbarkeit &amp; Veröffentlichung</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(
              [
                { id: 'private', label: 'Privat' },
                { id: 'unlisted', label: 'Nicht gelistet' },
                { id: 'public', label: 'Öffentlich' },
                { id: 'scheduled', label: 'Geplant (Termin)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => setSichtbarkeitsModus(opt.id)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  sichtbarkeitsModus === opt.id
                    ? opt.id === 'scheduled'
                      ? 'border-sky-500 bg-sky-500/20 text-sky-100'
                      : opt.id === 'public'
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-100'
                        : 'border-red-500 bg-red-600 text-white'
                    : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {sichtbarkeitsModus === 'scheduled' ? (
            <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-sky-100">
                  Datum
                  <input
                    type="date"
                    value={planDatum}
                    onChange={(e) => setPlanDatum(e.target.value)}
                    className={`${LF_FELD} mt-1 font-mono text-xs`}
                  />
                </label>
                <label className="text-xs text-sky-100">
                  Uhrzeit (lokal)
                  <input
                    type="time"
                    value={planZeit}
                    onChange={(e) => setPlanZeit(e.target.value)}
                    className={`${LF_FELD} mt-1 font-mono text-xs`}
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {SCHNELL_ZEITEN.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPlanZeit(t)}
                      className={`rounded-lg border px-2 py-1.5 font-mono text-xs ${
                        planZeit === t ? 'border-sky-400 bg-sky-400/25 text-white' : 'border-sky-500/30 text-sky-200'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              {scheduledCheck?.ok ? (
                <p className="text-[11px] text-sky-200">
                  ✓ YouTube schaltet das Video automatisch am{' '}
                  <strong>{new Date(scheduledCheck.iso).toLocaleString('de-DE')}</strong> frei (
                  {formatPublishCountdown(scheduledCheck.iso)}). Vorher bleibt es auf YouTube privat.
                </p>
              ) : (
                <p className="text-[11px] text-amber-300">{scheduledCheck?.fehler ?? 'Bitte Datum & Uhrzeit wählen.'}</p>
              )}
            </div>
          ) : null}
        </div>

        {/* 9. Pflichtangaben & Compliance */}
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.selfDeclaredMadeForKids}
              onChange={(e) => setSettings((s) => ({ ...s, selfDeclaredMadeForKids: e.target.checked }))}
            />
            <span>
              <strong className="block text-[var(--app-text)]">Speziell für Kinder (COPPA)</strong>
              <span className="text-[var(--app-text-muted)]">Standard: Nein</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.containsSyntheticMedia}
              onChange={(e) => setSettings((s) => ({ ...s, containsSyntheticMedia: e.target.checked }))}
            />
            <span>
              <strong className="block text-[var(--app-text)]">KI / Veränderte Inhalte</strong>
              <span className="text-[var(--app-text-muted)]">Standard: Ja (ElevenLabs-Stimme)</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.hasPaidProductPlacement}
              onChange={(e) => setSettings((s) => ({ ...s, hasPaidProductPlacement: e.target.checked }))}
            />
            <span>
              <strong className="block text-[var(--app-text)]">Bezahlte Werbung / Placement</strong>
              <span className="text-[var(--app-text-muted)]">Sponsoring oder Affiliate-Video</span>
            </span>
          </label>
        </div>

        {/* 10. Erweiterte Einstellungen (aufklappbar) */}
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
          <button
            type="button"
            onClick={() => setErweitertOffen((o) => !o)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--app-text)]"
          >
            <span>Erweiterte Einstellungen (Kategorie, Sprache, Lizenz, Untertitel, Kommentar)</span>
            <span className="text-[var(--app-text-muted)]">{erweitertOffen ? '▲ Weniger' : '▼ Mehr anzeigen'}</span>
          </button>

          {erweitertOffen ? (
            <div className="space-y-4 border-t border-[var(--app-border)] p-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-[var(--app-text-muted)]">
                  Kategorie
                  <select
                    value={settings.categoryId}
                    onChange={(e) => setSettings((s) => ({ ...s, categoryId: e.target.value }))}
                    className={`${LF_FELD} mt-1 text-xs`}
                  >
                    {YOUTUBE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[var(--app-text-muted)]">
                  Videosprache (Audio)
                  <select
                    value={settings.defaultAudioLanguage}
                    onChange={(e) => setSettings((s) => ({ ...s, defaultAudioLanguage: e.target.value }))}
                    className={`${LF_FELD} mt-1 text-xs`}
                  >
                    {YOUTUBE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[var(--app-text-muted)]">
                  Titel- &amp; Beschreibungs-Sprache
                  <select
                    value={settings.defaultLanguage}
                    onChange={(e) => setSettings((s) => ({ ...s, defaultLanguage: e.target.value }))}
                    className={`${LF_FELD} mt-1 text-xs`}
                  >
                    {YOUTUBE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[var(--app-text-muted)]">
                  Lizenz
                  <select
                    value={settings.license}
                    onChange={(e) => setSettings((s) => ({ ...s, license: e.target.value as YoutubeLicense }))}
                    className={`${LF_FELD} mt-1 text-xs`}
                  >
                    <option value="youtube">Standard-YouTube-Lizenz</option>
                    <option value="creativeCommon">Creative Commons – Namensnennung</option>
                  </select>
                </label>
                <label className="block text-[var(--app-text-muted)]">
                  Aufnahmedatum (optional)
                  <input
                    type="date"
                    value={settings.recordingDate ?? ''}
                    onChange={(e) => setSettings((s) => ({ ...s, recordingDate: e.target.value || null }))}
                    className={`${LF_FELD} mt-1 font-mono text-xs`}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={settings.embeddable}
                    onChange={(e) => setSettings((s) => ({ ...s, embeddable: e.target.checked }))}
                  />
                  Einbetten erlauben
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={settings.publicStatsViewable}
                    onChange={(e) => setSettings((s) => ({ ...s, publicStatsViewable: e.target.checked }))}
                  />
                  Likes &amp; Statistiken anzeigen
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text)]">
                  <input
                    type="checkbox"
                    checked={settings.notifySubscribers}
                    onChange={(e) => setSettings((s) => ({ ...s, notifySubscribers: e.target.checked }))}
                  />
                  Abonnenten benachrichtigen
                </label>
              </div>

              {/* Untertitel / Captions */}
              <div className="space-y-2 rounded-lg border border-[var(--app-border)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--app-text)]">Untertitel (.srt / .vtt · +400 Quota)</span>
                  <input
                    ref={srtEingabe}
                    type="file"
                    accept=".srt,.vtt,.sbv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void waehleSrtDatei(f)
                    }}
                  />
                  <button type="button" className={LF_KNOPF} onClick={() => srtEingabe.current?.click()}>
                    Eigene .srt wählen
                  </button>
                </div>
                {autoSrtContent?.trim() ? (
                  <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text-muted)]">
                    <input
                      type="checkbox"
                      checked={nutzeAutoSrt && !customSrt}
                      onChange={(e) => {
                        setNutzeAutoSrt(e.target.checked)
                        if (e.target.checked) setCustomSrt(null)
                      }}
                    />
                    Automatische Kapitel-Untertitel (.srt) aus dem Skript mit hochladen
                  </label>
                ) : null}
                {customSrt ? (
                  <div className="flex items-center justify-between text-emerald-300">
                    <span>✓ Datei gewählt: {customSrt.name}</span>
                    <button type="button" className="underline" onClick={() => setCustomSrt(null)}>
                      Entfernen
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Erster Kommentar / Pinned Comment Vorschlag */}
              <div className="space-y-2 rounded-lg border border-[var(--app-border)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--app-text)]">Erster Kommentar (Pinned Comment)</span>
                  {settings.pinnedCommentText.trim() ? (
                    <button
                      type="button"
                      className="text-[var(--app-text-muted)] underline hover:text-[var(--app-text)]"
                      onClick={() => void kopiereText(settings.pinnedCommentText, 'Kommentar kopiert.')}
                    >
                      Kopieren
                    </button>
                  ) : null}
                </div>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={settings.pinnedCommentText}
                  onChange={(e) => setSettings((s) => ({ ...s, pinnedCommentText: e.target.value }))}
                  placeholder="Frage an die Community, Disclaimer oder Link…"
                  className={`${LF_FELD} text-xs`}
                />
                <label className="flex cursor-pointer items-center gap-2 text-[var(--app-text-muted)]">
                  <input
                    type="checkbox"
                    checked={settings.autoPostComment}
                    onChange={(e) => setSettings((s) => ({ ...s, autoPostComment: e.target.checked }))}
                  />
                  Direkt nach Upload als Kommentar posten
                </label>
                {settings.autoPostComment && (sichtbarkeitsModus === 'private' || sichtbarkeitsModus === 'scheduled') ? (
                  <p className="text-[11px] text-amber-300">
                    Hinweis: YouTube blockt Kommentare auf privaten/geplanten Videos. Du kannst ihn nach dem Livegang mit 1 Klick im „Mein Studio“-Tab posten (oder hier kopieren).
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* 11. Upload-Aktion & Fortschritt */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[var(--app-text-muted)]">
            Upload läuft in 5-MB-Chunks direkt aus dem Browser zu Google (bis 4 GB, nicht über Vercel).
          </p>
          <button
            type="button"
            disabled={disabled || busy || !aktivesVideo || !yt.connected || (sichtbarkeitsModus === 'scheduled' && !scheduledCheck?.ok)}
            onClick={() => void nachYoutubeHochladen()}
            className={LF_KNOPF_PRIMAER}
          >
            {uploadPhase === 'uploading'
              ? `Lade Video hoch… ${uploadProzent}%`
              : uploadPhase === 'finalizing'
                ? 'Setze Thumbnail, Playlists & Status…'
                : !yt.connected
                  ? 'Zuerst YouTube verbinden'
                  : !aktivesVideo
                    ? 'Zuerst MP4 wählen oder rendern'
                    : sichtbarkeitsModus === 'scheduled'
                      ? 'Hochladen & Termin planen'
                      : sichtbarkeitsModus === 'public'
                        ? 'Hochladen & veröffentlichen'
                        : 'Auf YouTube hochladen'}
          </button>
        </div>

        {busy ? (
          <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
            <div
              className="h-full bg-red-600 transition-[width]"
              style={{ width: `${uploadPhase === 'finalizing' ? 100 : uploadProzent}%` }}
            />
          </div>
        ) : null}

        {/* 12. Post-Upload-Cockpit & 1-Klick-Deep-Links für API-gesperrte Studio-Optionen */}
        {videoId && deepLinks ? (
          <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-emerald-200">
                ✓ Video auf YouTube hochgeladen (ID: <span className="font-mono">{videoId}</span>)
              </div>
              <button type="button" className={LF_KNOPF} disabled={statusCheckLaedt} onClick={() => void statusPruefen()}>
                {statusCheckLaedt ? 'Prüfe…' : 'Verarbeitungsstatus prüfen'}
              </button>
            </div>

            {finalizeResult ? (
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                  Sichtbarkeit: {finalizeResult.actualPublishAt ? `Geplant (${new Date(finalizeResult.actualPublishAt).toLocaleString('de-DE')})` : finalizeResult.actualPrivacy ?? '—'}
                </span>
                {finalizeResult.processingStatus ? (
                  <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-sky-200">
                    Verarbeitung: {finalizeResult.processingStatus}
                  </span>
                ) : null}
                {finalizeResult.thumbnailStatus !== 'skipped' ? (
                  <span className={`rounded-full border px-2 py-0.5 ${finalizeResult.thumbnailStatus === 'ok' ? 'border-emerald-500/40 text-emerald-200' : 'border-amber-500/40 text-amber-200'}`}>
                    Thumbnail: {finalizeResult.thumbnailStatus === 'ok' ? '✓ gesetzt' : '⚠ Fehler'}
                  </span>
                ) : null}
                {finalizeResult.playlistsAdded.length > 0 ? (
                  <span className="rounded-full border border-emerald-500/40 px-2 py-0.5 text-emerald-200">
                    Playlists: +{finalizeResult.playlistsAdded.length}
                  </span>
                ) : null}
                {finalizeResult.captionsStatus !== 'skipped' ? (
                  <span className={`rounded-full border px-2 py-0.5 ${finalizeResult.captionsStatus === 'ok' ? 'border-emerald-500/40 text-emerald-200' : 'border-amber-500/40 text-amber-200'}`}>
                    Untertitel: {finalizeResult.captionsStatus === 'ok' ? '✓ hochgeladen' : '⚠ Fehler'}
                  </span>
                ) : null}
                {finalizeResult.commentStatus === 'ok' ? (
                  <span className="rounded-full border border-emerald-500/40 px-2 py-0.5 text-emerald-200">
                    Kommentar: ✓ gepostet
                  </span>
                ) : finalizeResult.commentStatus === 'skipped_private' ? (
                  <span className="rounded-full border border-amber-500/40 px-2 py-0.5 text-amber-200">
                    Kommentar: nach Livegang posten
                  </span>
                ) : null}
              </div>
            ) : null}

            {uploadWarnings.length > 0 ? (
              <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-200">
                {uploadWarnings.map((w, i) => (
                  <div key={i}>⚠ {w}</div>
                ))}
              </div>
            ) : null}

            {/* 1-Klick-Deep-Links für die einzigen Dinge, die Google nicht per API freigibt */}
            <div className="space-y-1.5 rounded-lg border border-[var(--app-border)] bg-black/25 p-2.5">
              <div className="font-medium text-[var(--app-text)]">
                Optional in 10 Sek. in YouTube Studio (von Google nicht per API freigegeben):
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={deepLinks.editor} target="_blank" rel="noreferrer" className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-sky-200 hover:bg-sky-500/25">
                  Abspann &amp; Infokarten (aus Video importieren) ↗
                </a>
                <a href={deepLinks.monetization} target="_blank" rel="noreferrer" className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-amber-200 hover:bg-amber-500/25">
                  Monetarisierung / Mid-Rolls ↗
                </a>
                <a href={deepLinks.edit} target="_blank" rel="noreferrer" className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]">
                  Studio-Details ↗
                </a>
                <a href={deepLinks.watch} target="_blank" rel="noreferrer" className="rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-red-200 hover:bg-red-500/25">
                  Auf YouTube öffnen ↗
                </a>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
