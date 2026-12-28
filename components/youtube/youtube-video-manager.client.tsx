'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import type { YoutubeKanalStatus } from '@/components/youtube/youtube-hub.client'
import { YoutubePublishPanel } from '@/components/youtube/youtube-publish-panel.client'
import { YoutubeEigeneTags } from '@/components/youtube/youtube-eigene-tags'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER } from '@/components/youtube/longform/longform-api'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  YOUTUBE_CATEGORIES,
  YOUTUBE_LANGUAGES,
  formatPublishCountdown,
  kombiniereDatumZeitZuIso,
  validierePublishAt,
  validiereYoutubeKapitel,
  youtubeStudioDeepLinks,
  zerlegeIsoInLokalDatumZeit,
  type YoutubeLicense,
  type YoutubeManagedVideo,
  type YoutubePlaylistSummary,
  type YoutubePrivacy,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

type SubTab = 'videos' | 'upload' | 'defaults'
type FilterModus = 'alle' | 'scheduled' | 'private' | 'unlisted' | 'public'

function formatDurationIso(iso: string | null): string {
  if (!iso) return '—'
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso)
  if (!m) return iso
  const h = Number(m[1] ?? 0)
  const min = Number(m[2] ?? 0)
  const sec = Number(m[3] ?? 0)
  if (h > 0) return `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${min}:${String(sec).padStart(2, '0')}`
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result ?? ''))
    r.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
    r.readAsDataURL(file)
  })
}

export function YoutubeVideoManager({ ytStatus }: { ytStatus: YoutubeKanalStatus }) {
  const [subTab, setSubTab] = useState<SubTab>('videos')
  const [videos, setVideos] = useState<YoutubeManagedVideo[]>([])
  const [playlists, setPlaylists] = useState<YoutubePlaylistSummary[]>([])
  const [laedt, setLaedt] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterModus>('alle')
  const [suche, setSuche] = useState('')

  // Editor-State
  const [aktivVideo, setAktivVideo] = useState<YoutubeManagedVideo | null>(null)
  const [edTitle, setEdTitle] = useState('')
  const [edDesc, setEdDesc] = useState('')
  const [edTags, setEdTags] = useState<string[]>([])
  const [edOhneTags, setEdOhneTags] = useState<string[]>([])
  const [edCategory, setEdCategory] = useState('27')
  const [edDefLang, setEdDefLang] = useState('en')
  const [edAudioLang, setEdAudioLang] = useState('en')
  const [edSichtbarkeit, setEdSichtbarkeit] = useState<YoutubePrivacy | 'scheduled'>('private')
  const [edPlanDatum, setEdPlanDatum] = useState('')
  const [edPlanZeit, setEdPlanZeit] = useState('')
  const [edMadeForKids, setEdMadeForKids] = useState(false)
  const [edSynthetic, setEdSynthetic] = useState(true)
  const [edPaidPlacement, setEdPaidPlacement] = useState(false)
  const [edLicense, setEdLicense] = useState<YoutubeLicense>('youtube')
  const [edEmbeddable, setEdEmbeddable] = useState(true)
  const [edPublicStats, setEdPublicStats] = useState(true)
  const [edRecordingDate, setEdRecordingDate] = useState('')
  const [edPlaylists, setEdPlaylists] = useState<string[]>([])
  const [edThumb, setEdThumb] = useState<{ dataUrl: string; contentType: 'image/png' | 'image/jpeg'; name: string } | null>(null)
  const [edSrt, setEdSrt] = useState<{ name: string; content: string } | null>(null)
  const [edComment, setEdComment] = useState('')
  const [edPostComment, setEdPostComment] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const [loescht, setLoescht] = useState(false)

  // Kanal-Defaults State
  const [defaults, setDefaults] = useState<YoutubePublishSettings>(DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  const [defaultsLaedt, setDefaultsLaedt] = useState(false)
  const [defaultsSpeichert, setDefaultsSpeichert] = useState(false)

  const thumbInput = useRef<HTMLInputElement>(null)
  const srtInput = useRef<HTMLInputElement>(null)

  const ladeVideos = useCallback(async () => {
    if (!ytStatus.connected) return
    setLaedt(true)
    setFehler(null)
    try {
      const res = await fetch('/api/youtube/videos?limit=25', { cache: 'no-store' })
      const j = (await res.json()) as {
        videos?: YoutubeManagedVideo[]
        playlists?: YoutubePlaylistSummary[]
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Videos konnten nicht geladen werden.')
      setVideos(j.videos ?? [])
      setPlaylists(j.playlists ?? [])
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.')
    } finally {
      setLaedt(false)
    }
  }, [ytStatus.connected])

  const ladeDefaults = useCallback(async () => {
    setDefaultsLaedt(true)
    try {
      const res = await fetch('/api/youtube/publish-defaults', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as { defaults?: YoutubePublishSettings }
      if (j.defaults) setDefaults(j.defaults)
    } finally {
      setDefaultsLaedt(false)
    }
  }, [])

  useEffect(() => {
    void ladeVideos()
    void ladeDefaults()
  }, [ladeVideos, ladeDefaults])

  function oeffneEditor(v: YoutubeManagedVideo) {
    setAktivVideo(v)
    setEdTitle(v.title)
    setEdDesc(v.description)
    setEdTags(v.tags)
    setEdOhneTags([])
    setEdCategory(v.categoryId || '27')
    setEdDefLang(v.defaultLanguage || 'en')
    setEdAudioLang(v.defaultAudioLanguage || 'en')
    if (v.publishAt) {
      setEdSichtbarkeit('scheduled')
      const split = zerlegeIsoInLokalDatumZeit(v.publishAt)
      setEdPlanDatum(split.date)
      setEdPlanZeit(split.time)
    } else {
      setEdSichtbarkeit(v.privacyStatus)
      const split = zerlegeIsoInLokalDatumZeit(null)
      setEdPlanDatum(split.date)
      setEdPlanZeit(split.time)
    }
    setEdMadeForKids(v.selfDeclaredMadeForKids)
    setEdSynthetic(v.containsSyntheticMedia ?? true)
    setEdPaidPlacement(v.hasPaidProductPlacement)
    setEdLicense(v.license)
    setEdEmbeddable(v.embeddable)
    setEdPublicStats(v.publicStatsViewable)
    setEdRecordingDate(v.recordingDate ?? '')
    setEdPlaylists(v.playlistIds)
    setEdThumb(null)
    setEdSrt(null)
    setEdComment('')
    setEdPostComment(false)
  }

  async function speichereVideo() {
    if (!aktivVideo) return
    const sauberTitel = edTitle.trim()
    if (!sauberTitel || sauberTitel.length > 100) {
      toast.error('Titel fehlt oder ist länger als 100 Zeichen.')
      return
    }
    let publishAt: string | null = null
    if (edSichtbarkeit === 'scheduled') {
      const iso = kombiniereDatumZeitZuIso(edPlanDatum, edPlanZeit)
      const check = validierePublishAt(iso, 2)
      if (!check.ok) {
        toast.error(check.fehler)
        return
      }
      publishAt = check.iso
    }

    const aktiveTags = edTags.filter((t) => !edOhneTags.some((o) => o.toLowerCase() === t.toLowerCase()))

    setSpeichert(true)
    try {
      const res = await fetch(`/api/youtube/videos/${encodeURIComponent(aktivVideo.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: sauberTitel,
          description: edDesc,
          tags: aktiveTags,
          categoryId: edCategory,
          defaultLanguage: edDefLang,
          defaultAudioLanguage: edAudioLang,
          privacy: edSichtbarkeit === 'scheduled' ? 'private' : edSichtbarkeit,
          publishAt,
          selfDeclaredMadeForKids: edMadeForKids,
          containsSyntheticMedia: edSynthetic,
          hasPaidProductPlacement: edPaidPlacement,
          license: edLicense,
          embeddable: edEmbeddable,
          publicStatsViewable: edPublicStats,
          recordingDate: edRecordingDate || null,
          playlistIds: edPlaylists,
          ...(edThumb ? { thumbnailBase64: edThumb.dataUrl, thumbnailContentType: edThumb.contentType } : {}),
          ...(edSrt ? { captions: { srtContent: edSrt.content, language: edAudioLang || 'en', name: edSrt.name.replace(/\.[^.]+$/, '') } } : {}),
          ...(edPostComment && edComment.trim() ? { postCommentText: edComment.trim() } : {}),
        }),
      })
      const j = (await res.json()) as { ok?: boolean; warnings?: string[]; error?: string }
      if (!res.ok || !j.ok) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      if (j.warnings?.length) {
        toast.success(`Gespeichert (Hinweise: ${j.warnings.join(' · ')})`)
      } else {
        toast.success('Video auf YouTube aktualisiert!')
      }
      setAktivVideo(null)
      await ladeVideos()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Update fehlgeschlagen.')
    } finally {
      setSpeichert(false)
    }
  }

  async function loescheVideo(v: YoutubeManagedVideo) {
    if (!window.confirm(`Video „${v.title}“ wirklich unwiderruflich auf YouTube löschen?`)) return
    setLoescht(true)
    try {
      const res = await fetch(`/api/youtube/videos/${encodeURIComponent(v.id)}`, { method: 'DELETE' })
      const j = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !j.ok) throw new Error(j.error || 'Löschen fehlgeschlagen.')
      toast.success('Video auf YouTube gelöscht.')
      setAktivVideo(null)
      await ladeVideos()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Löschen fehlgeschlagen.')
    } finally {
      setLoescht(false)
    }
  }

  async function speichereDefaults() {
    setDefaultsSpeichert(true)
    try {
      const res = await fetch('/api/youtube/publish-defaults', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(defaults),
      })
      const j = (await res.json()) as { ok?: boolean; defaults?: YoutubePublishSettings; error?: string }
      if (!res.ok || !j.ok) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      if (j.defaults) setDefaults(j.defaults)
      toast.success('Kanal-Upload-Defaults gespeichert!')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.')
    } finally {
      setDefaultsSpeichert(false)
    }
  }

  const gefilterteVideos = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return videos.filter((v) => {
      if (filter === 'scheduled' && !v.publishAt) return false
      if (filter === 'private' && (v.privacyStatus !== 'private' || Boolean(v.publishAt))) return false
      if (filter === 'unlisted' && v.privacyStatus !== 'unlisted') return false
      if (filter === 'public' && v.privacyStatus !== 'public') return false
      if (q && !v.title.toLowerCase().includes(q) && !v.id.toLowerCase().includes(q)) return false
      return true
    })
  }, [videos, filter, suche])

  const edKapitelCheck = useMemo(() => validiereYoutubeKapitel(edDesc), [edDesc])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'videos', label: `Meine Videos (${videos.length})` },
            { id: 'upload', label: 'Direkt-Upload (Beliebige MP4)' },
            { id: 'defaults', label: 'Upload-Defaults & Basis-Setup' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === t.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: Bestehende / geplante Videos verwalten */}
      {subTab === 'videos' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">Meine YouTube-Videos</h2>
            <input
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              placeholder="Titel oder Video-ID filtern…"
              className={`${LF_FELD} max-w-[240px] py-1 text-xs`}
            />
            <div className="flex flex-wrap gap-1 text-xs">
              {(['alle', 'scheduled', 'private', 'unlisted', 'public'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-lg border px-2 py-1 ${
                    filter === f ? 'border-sky-500 bg-sky-500/15 text-sky-200' : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
                >
                  {f === 'alle'
                    ? 'Alle'
                    : f === 'scheduled'
                      ? 'Geplant'
                      : f === 'private'
                        ? 'Privat'
                        : f === 'unlisted'
                          ? 'Unlisted'
                          : 'Öffentlich'}
                </button>
              ))}
            </div>
            <button type="button" className={`${LF_KNOPF} ml-auto`} disabled={laedt || !ytStatus.connected} onClick={() => void ladeVideos()}>
              {laedt ? 'Lädt…' : 'Neu laden'}
            </button>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            {!ytStatus.connected ? (
              <p className="text-sm text-[var(--app-text-muted)]">Bitte oben zuerst deinen YouTube-Kanal verbinden.</p>
            ) : fehler ? (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">{fehler}</p>
            ) : gefilterteVideos.length === 0 ? (
              <p className="text-sm text-[var(--app-text-muted)]">{laedt ? 'Lade Videos vom Kanal…' : 'Keine Videos für diesen Filter gefunden.'}</p>
            ) : (
              <div className="grid gap-2.5">
                {gefilterteVideos.map((v) => {
                  const links = youtubeStudioDeepLinks(v.id)
                  return (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3"
                    >
                      {v.thumbnailUrl ? (
                        <img src={v.thumbnailUrl} alt={v.title} className="h-16 aspect-video rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-16 aspect-video items-center justify-center rounded-lg bg-zinc-900 text-[10px] text-zinc-500">
                          Kein Bild
                        </div>
                      )}
                      <div className="min-w-[220px] flex-1 space-y-1">
                        <div className="line-clamp-1 text-sm font-semibold text-[var(--app-text)]">{v.title}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {v.publishAt ? (
                            <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-sky-200">
                              Geplant: {new Date(v.publishAt).toLocaleString('de-DE')} ({formatPublishCountdown(v.publishAt)})
                            </span>
                          ) : (
                            <span
                              className={`rounded-full border px-2 py-0.5 ${
                                v.privacyStatus === 'public'
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                  : v.privacyStatus === 'unlisted'
                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                                    : 'border-zinc-600 bg-zinc-800 text-zinc-200'
                              }`}
                            >
                              {v.privacyStatus === 'public' ? 'Öffentlich' : v.privacyStatus === 'unlisted' ? 'Nicht gelistet' : 'Privat'}
                            </span>
                          )}
                          <span className="font-mono text-[var(--app-text-muted)]">{formatDurationIso(v.durationIso)}</span>
                          <span className="text-[var(--app-text-muted)]">{v.viewCount.toLocaleString('de-DE')} Aufrufe</span>
                          <span className="text-[var(--app-text-muted)]">{v.tags.length} Tags</span>
                          {v.playlistIds.length > 0 ? (
                            <span className="text-[var(--app-text-muted)]">{v.playlistIds.length} Playlist(s)</span>
                          ) : null}
                          {v.processing.processingStatus && v.processing.processingStatus !== 'succeeded' ? (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-200">
                              Processing: {v.processing.processingStatus}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <button type="button" className={LF_KNOPF_PRIMAER} onClick={() => oeffneEditor(v)}>
                          Bearbeiten
                        </button>
                        <a href={links.editor} target="_blank" rel="noreferrer" className={LF_KNOPF}>
                          Abspann/Karten ↗
                        </a>
                        <a href={links.watch} target="_blank" rel="noreferrer" className={LF_KNOPF}>
                          Ansehen ↗
                        </a>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Vollständiger Video-Editor */}
            {aktivVideo ? (
              <div className="mt-4 space-y-4 rounded-2xl border border-sky-500/40 bg-[var(--app-surface)] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--app-text)]">Video bearbeiten</h3>
                    <p className="font-mono text-[11px] text-[var(--app-text-muted)]">ID: {aktivVideo.id}</p>
                  </div>
                  <div className="flex gap-2">
                    <a href={youtubeStudioDeepLinks(aktivVideo.id).editor} target="_blank" rel="noreferrer" className={LF_KNOPF}>
                      Abspann &amp; Infokarten ↗
                    </a>
                    <a href={youtubeStudioDeepLinks(aktivVideo.id).monetization} target="_blank" rel="noreferrer" className={LF_KNOPF}>
                      Monetarisierung ↗
                    </a>
                    <button type="button" className={LF_KNOPF} onClick={() => setAktivVideo(null)}>
                      Schließen
                    </button>
                  </div>
                </div>

                <label className="block text-xs font-medium text-[var(--app-text)]">
                  Titel ({edTitle.trim().length}/100)
                  <input value={edTitle} maxLength={100} onChange={(e) => setEdTitle(e.target.value)} className={`${LF_FELD} mt-1`} />
                </label>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--app-text)]">Beschreibung ({edDesc.length}/4950)</span>
                    <span className={edKapitelCheck.valid ? 'text-emerald-300' : 'text-amber-300'}>
                      {edKapitelCheck.valid ? `✓ ${edKapitelCheck.count} Kapitel` : `${edKapitelCheck.count} Kapitel`}
                    </span>
                  </div>
                  <textarea rows={7} maxLength={4950} value={edDesc} onChange={(e) => setEdDesc(e.target.value)} className={`${LF_FELD} font-mono text-xs`} />
                </div>

                <YoutubeEigeneTags eigene={edTags} onEigene={setEdTags} automatisch={[]} ohne={edOhneTags} onOhne={setEdOhneTags} />

                <div className="grid gap-3 sm:grid-cols-4">
                  <label className="text-xs text-[var(--app-text-muted)]">
                    Sichtbarkeit
                    <select
                      value={edSichtbarkeit}
                      onChange={(e) => setEdSichtbarkeit(e.target.value as YoutubePrivacy | 'scheduled')}
                      className={`${LF_FELD} mt-1 text-xs`}
                    >
                      <option value="private">Privat</option>
                      <option value="unlisted">Nicht gelistet</option>
                      <option value="public">Öffentlich</option>
                      <option value="scheduled">Geplant (Termin)</option>
                    </select>
                  </label>
                  <label className="text-xs text-[var(--app-text-muted)]">
                    Kategorie
                    <select value={edCategory} onChange={(e) => setEdCategory(e.target.value)} className={`${LF_FELD} mt-1 text-xs`}>
                      {YOUTUBE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-[var(--app-text-muted)]">
                    Videosprache
                    <select value={edAudioLang} onChange={(e) => setEdAudioLang(e.target.value)} className={`${LF_FELD} mt-1 text-xs`}>
                      {YOUTUBE_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-[var(--app-text-muted)]">
                    Metadaten-Sprache
                    <select value={edDefLang} onChange={(e) => setEdDefLang(e.target.value)} className={`${LF_FELD} mt-1 text-xs`}>
                      {YOUTUBE_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {edSichtbarkeit === 'scheduled' ? (
                  <div className="flex flex-wrap items-end gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs">
                    <label className="text-sky-100">
                      Datum
                      <input type="date" value={edPlanDatum} onChange={(e) => setEdPlanDatum(e.target.value)} className={`${LF_FELD} mt-1 font-mono text-xs`} />
                    </label>
                    <label className="text-sky-100">
                      Uhrzeit (lokal)
                      <input type="time" value={edPlanZeit} onChange={(e) => setEdPlanZeit(e.target.value)} className={`${LF_FELD} mt-1 font-mono text-xs`} />
                    </label>
                  </div>
                ) : null}

                <div className="grid gap-2 sm:grid-cols-3 text-xs">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                    <input type="checkbox" checked={edMadeForKids} onChange={(e) => setEdMadeForKids(e.target.checked)} />
                    Speziell für Kinder
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                    <input type="checkbox" checked={edSynthetic} onChange={(e) => setEdSynthetic(e.target.checked)} />
                    KI / Veränderte Inhalte
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                    <input type="checkbox" checked={edPaidPlacement} onChange={(e) => setEdPaidPlacement(e.target.checked)} />
                    Bezahlte Werbung
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <label className="text-[var(--app-text-muted)]">
                    Lizenz
                    <select value={edLicense} onChange={(e) => setEdLicense(e.target.value as YoutubeLicense)} className={`${LF_FELD} mt-1 text-xs`}>
                      <option value="youtube">Standard-YouTube-Lizenz</option>
                      <option value="creativeCommon">Creative Commons</option>
                    </select>
                  </label>
                  <label className="text-[var(--app-text-muted)]">
                    Aufnahmedatum
                    <input type="date" value={edRecordingDate} onChange={(e) => setEdRecordingDate(e.target.value)} className={`${LF_FELD} mt-1 font-mono text-xs`} />
                  </label>
                  <div className="flex flex-wrap items-end gap-3 pb-2">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={edEmbeddable} onChange={(e) => setEdEmbeddable(e.target.checked)} />
                      Einbetten
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={edPublicStats} onChange={(e) => setEdPublicStats(e.target.checked)} />
                      Likes zeigen
                    </label>
                  </div>
                </div>

                {playlists.length > 0 ? (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-[var(--app-text)]">Playlists synchronisieren</div>
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {playlists.map((pl) => {
                        const checked = edPlaylists.includes(pl.id)
                        return (
                          <label key={pl.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setEdPlaylists((prev) =>
                                  prev.includes(pl.id) ? prev.filter((x) => x !== pl.id) : [...prev, pl.id],
                                )
                              }
                            />
                            <span className="truncate">{pl.title}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="space-y-1.5 rounded-lg border border-[var(--app-border)] p-3">
                    <div className="font-semibold text-[var(--app-text)]">Thumbnail tauschen (≤ 2 MB)</div>
                    <input
                      ref={thumbInput}
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (!f) return
                        if (f.size > 2 * 1024 * 1024) {
                          toast.error('Max. 2 MB erlaubt.')
                          return
                        }
                        const dataUrl = await fileToBase64(f)
                        setEdThumb({
                          dataUrl,
                          contentType: /jpe?g$/i.test(f.name) ? 'image/jpeg' : 'image/png',
                          name: f.name,
                        })
                      }}
                    />
                    <button type="button" className={LF_KNOPF} onClick={() => thumbInput.current?.click()}>
                      {edThumb ? `✓ ${edThumb.name}` : 'Neues Bild wählen'}
                    </button>
                  </div>
                  <div className="space-y-1.5 rounded-lg border border-[var(--app-border)] p-3">
                    <div className="font-semibold text-[var(--app-text)]">Untertitel nachreichen (.srt / .vtt)</div>
                    <input
                      ref={srtInput}
                      type="file"
                      accept=".srt,.vtt,.sbv,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (!f) return
                        setEdSrt({ name: f.name, content: await f.text() })
                      }}
                    />
                    <button type="button" className={LF_KNOPF} onClick={() => srtInput.current?.click()}>
                      {edSrt ? `✓ ${edSrt.name}` : 'SRT-Datei wählen'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-[var(--app-border)] p-3 text-xs">
                  <div className="font-semibold text-[var(--app-text)]">Kommentar posten (bei Nicht gelistet / Öffentlich)</div>
                  <textarea
                    rows={2}
                    value={edComment}
                    onChange={(e) => setEdComment(e.target.value)}
                    placeholder="Optionaler Top-Level-Kommentar…"
                    className={`${LF_FELD} text-xs`}
                  />
                  <label className="flex items-center gap-2 text-[var(--app-text-muted)]">
                    <input type="checkbox" checked={edPostComment} onChange={(e) => setEdPostComment(e.target.checked)} />
                    Beim Speichern direkt posten
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={loescht || speichert}
                    onClick={() => void loescheVideo(aktivVideo)}
                    className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                  >
                    {loescht ? 'Lösche…' : 'Auf YouTube löschen'}
                  </button>
                  <div className="flex gap-2">
                    <button type="button" className={LF_KNOPF} onClick={() => setAktivVideo(null)}>
                      Abbrechen
                    </button>
                    <button type="button" disabled={speichert} className={LF_KNOPF_PRIMAER} onClick={() => void speichereVideo()}>
                      {speichert ? 'Speichere auf YouTube…' : 'Änderungen speichern'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* SUB-TAB 2: Standalone MP4-Upload */}
      {subTab === 'upload' ? (
        <YoutubePublishPanel
          heading="Neues Video direkt hochladen (ohne YouTube Studio)"
          projectKey="standalone-upload"
          initialTitle=""
          initialDescription=""
          onUploaded={() => void ladeVideos()}
        />
      ) : null}

      {/* SUB-TAB 3: Persistente Kanal-Upload-Defaults & Basis-Checkliste */}
      {subTab === 'defaults' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold text-[var(--app-text)]">Kanal-Upload-Defaults (für Studios &amp; KI-Agent)</h2>
            <span className="text-xs text-[var(--app-text-muted)]">{defaultsLaedt ? 'Lädt…' : 'Supabase-gespeichert'}</span>
          </div>
          <div className="space-y-4 p-4 text-xs sm:p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[var(--app-text-muted)]">
                Standard-Sichtbarkeit
                <select
                  value={defaults.privacy}
                  onChange={(e) => setDefaults((d) => ({ ...d, privacy: e.target.value as YoutubePrivacy }))}
                  className={`${LF_FELD} mt-1 text-xs`}
                >
                  <option value="private">Privat</option>
                  <option value="unlisted">Nicht gelistet</option>
                  <option value="public">Öffentlich</option>
                </select>
              </label>
              <label className="text-[var(--app-text-muted)]">
                Standard-Kategorie
                <select
                  value={defaults.categoryId}
                  onChange={(e) => setDefaults((d) => ({ ...d, categoryId: e.target.value }))}
                  className={`${LF_FELD} mt-1 text-xs`}
                >
                  {YOUTUBE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="text-[var(--app-text-muted)]">
                Standard-Videosprache
                <select
                  value={defaults.defaultAudioLanguage}
                  onChange={(e) =>
                    setDefaults((d) => ({ ...d, defaultAudioLanguage: e.target.value, defaultLanguage: e.target.value }))
                  }
                  className={`${LF_FELD} mt-1 text-xs`}
                >
                  {YOUTUBE_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                <input
                  type="checkbox"
                  checked={defaults.selfDeclaredMadeForKids}
                  onChange={(e) => setDefaults((d) => ({ ...d, selfDeclaredMadeForKids: e.target.checked }))}
                />
                Speziell für Kinder
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                <input
                  type="checkbox"
                  checked={defaults.containsSyntheticMedia}
                  onChange={(e) => setDefaults((d) => ({ ...d, containsSyntheticMedia: e.target.checked }))}
                />
                KI / Veränderte Inhalte (Standard: Ja)
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] p-2.5">
                <input
                  type="checkbox"
                  checked={defaults.hasPaidProductPlacement}
                  onChange={(e) => setDefaults((d) => ({ ...d, hasPaidProductPlacement: e.target.checked }))}
                />
                Bezahlte Werbung
              </label>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={defaults.embeddable}
                  onChange={(e) => setDefaults((d) => ({ ...d, embeddable: e.target.checked }))}
                />
                Einbetten erlauben
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={defaults.publicStatsViewable}
                  onChange={(e) => setDefaults((d) => ({ ...d, publicStatsViewable: e.target.checked }))}
                />
                Likes &amp; Statistiken anzeigen
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={defaults.notifySubscribers}
                  onChange={(e) => setDefaults((d) => ({ ...d, notifySubscribers: e.target.checked }))}
                />
                Abonnenten benachrichtigen
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={defaults.autoPostComment}
                  onChange={(e) => setDefaults((d) => ({ ...d, autoPostComment: e.target.checked }))}
                />
                Ersten Kommentar automatisch posten
              </label>
            </div>

            {playlists.length > 0 ? (
              <div className="space-y-1.5">
                <div className="font-semibold text-[var(--app-text)]">Standard-Playlists für neue Uploads</div>
                <div className="grid gap-1.5 sm:grid-cols-3">
                  {playlists.map((pl) => {
                    const checked = defaults.playlistIds.includes(pl.id)
                    return (
                      <label key={pl.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setDefaults((d) => ({
                              ...d,
                              playlistIds: d.playlistIds.includes(pl.id)
                                ? d.playlistIds.filter((x) => x !== pl.id)
                                : [...d.playlistIds, pl.id],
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

            <button type="button" disabled={defaultsSpeichert} className={LF_KNOPF_PRIMAER} onClick={() => void speichereDefaults()}>
              {defaultsSpeichert ? 'Speichere…' : 'Kanal-Defaults speichern'}
            </button>

            <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-amber-100">
              <div className="font-semibold">Einmaliges 2-Minuten-Setup in YouTube Studio (für API-gesperrte Optionen)</div>
              <p className="text-[11px] leading-relaxed text-amber-100/90">
                Google sperrt per API: <strong>Monetarisierung</strong>, <strong>Kommentar-Moderation</strong>, <strong>Shorts-Remixing</strong>, <strong>Altersbeschränkung</strong> sowie <strong>Abspann &amp; Infokarten</strong>.
                Stelle Kommentare, Remixing &amp; Standard-Monetarisierung einmalig in YouTube Studio unter{' '}
                <em>Einstellungen → Standardeinstellungen für Uploads</em> ein — danach greifen sie bei jedem API-Upload automatisch.
              </p>
              <a
                href="https://studio.youtube.com"
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg border border-amber-400/50 bg-amber-400/20 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-400/30"
              >
                YouTube Studio Einstellungen öffnen ↗
              </a>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  )
}
