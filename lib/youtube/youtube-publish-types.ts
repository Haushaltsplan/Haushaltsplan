/**
 * Client-sichere Typen, Defaults, Validatoren & SRT-/Quota-Helfer
 * für das vollständige YouTube Publish Center & „Mein Studio“.
 * (Kein `server-only` — nutzbar in Browser, API-Routen, CLI & Cloud-Agent.)
 */

export type YoutubePrivacy = 'unlisted' | 'private' | 'public'
export type YoutubeLicense = 'youtube' | 'creativeCommon'

export type YoutubePublishSettings = {
  privacy: YoutubePrivacy
  /** ISO-8601 UTC Zeitpunkt für geplante Veröffentlichung. Erzwingt bei Upload `privacyStatus = 'private'`. */
  publishAt: string | null
  categoryId: string
  defaultLanguage: string
  defaultAudioLanguage: string
  selfDeclaredMadeForKids: boolean
  containsSyntheticMedia: boolean
  hasPaidProductPlacement: boolean
  license: YoutubeLicense
  embeddable: boolean
  publicStatsViewable: boolean
  notifySubscribers: boolean
  /** ISO-Datum `YYYY-MM-DD` oder null. */
  recordingDate: string | null
  playlistIds: string[]
  autoPostComment: boolean
  pinnedCommentText: string
}

export const DEFAULT_YOUTUBE_PUBLISH_SETTINGS: YoutubePublishSettings = {
  privacy: 'private',
  publishAt: null,
  categoryId: '27',
  defaultLanguage: 'en',
  defaultAudioLanguage: 'en',
  selfDeclaredMadeForKids: false,
  containsSyntheticMedia: true,
  hasPaidProductPlacement: false,
  license: 'youtube',
  embeddable: true,
  publicStatsViewable: true,
  notifySubscribers: true,
  recordingDate: null,
  playlistIds: [],
  autoPostComment: false,
  pinnedCommentText: '',
}

export const YOUTUBE_CATEGORIES: ReadonlyArray<{ id: string; label: string }> = [
  { id: '27', label: 'Bildung (Education)' },
  { id: '25', label: 'Nachrichten & Politik' },
  { id: '22', label: 'Menschen & Blogs' },
  { id: '28', label: 'Wissenschaft & Technik' },
  { id: '24', label: 'Unterhaltung' },
  { id: '26', label: 'Tipps & Style' },
  { id: '1', label: 'Film & Animation' },
  { id: '10', label: 'Musik' },
  { id: '17', label: 'Sport' },
  { id: '20', label: 'Gaming' },
]

export const YOUTUBE_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'en', label: 'Englisch (en)' },
  { code: 'en-US', label: 'Englisch US (en-US)' },
  { code: 'en-GB', label: 'Englisch UK (en-GB)' },
  { code: 'de', label: 'Deutsch (de)' },
  { code: 'de-DE', label: 'Deutsch DE (de-DE)' },
  { code: 'es', label: 'Spanisch (es)' },
  { code: 'fr', label: 'Französisch (fr)' },
  { code: 'it', label: 'Italienisch (it)' },
  { code: 'pt', label: 'Portugiesisch (pt)' },
  { code: 'ja', label: 'Japanisch (ja)' },
]

export type YoutubePlaylistSummary = {
  id: string
  title: string
  description: string
  privacyStatus: YoutubePrivacy
  itemCount: number
  thumbnailUrl: string | null
}

export type YoutubeProcessingDetails = {
  processingStatus: string | null
  progressPercentage: number | null
  uploadStatus: string | null
  failureReason: string | null
  rejectionReason: string | null
  madeForKids: boolean | null
}

export type YoutubeManagedVideo = {
  id: string
  title: string
  description: string
  tags: string[]
  categoryId: string
  defaultLanguage: string
  defaultAudioLanguage: string
  thumbnailUrl: string | null
  publishedAt: string | null
  publishAt: string | null
  privacyStatus: YoutubePrivacy
  selfDeclaredMadeForKids: boolean
  containsSyntheticMedia: boolean | null
  hasPaidProductPlacement: boolean
  license: YoutubeLicense
  embeddable: boolean
  publicStatsViewable: boolean
  recordingDate: string | null
  durationIso: string | null
  viewCount: number
  likeCount: number
  commentCount: number
  processing: YoutubeProcessingDetails
  playlistIds: string[]
}

export type YoutubeFinalizeResult = {
  ok: boolean
  videoId: string
  thumbnailStatus: 'ok' | 'skipped' | 'error'
  thumbnailError?: string
  playlistsAdded: string[]
  playlistsFailed: string[]
  captionsStatus: 'ok' | 'skipped' | 'error'
  captionsError?: string
  commentStatus: 'ok' | 'skipped' | 'skipped_private' | 'error'
  commentId?: string | null
  commentError?: string
  syntheticMediaUpdated: boolean
  actualPrivacy: YoutubePrivacy | null
  actualPublishAt: string | null
  processingStatus: string | null
  uploadStatus: string | null
  lockedPrivateWarning: boolean
  warnings: string[]
}

const VALID_PRIVACY = new Set<YoutubePrivacy>(['private', 'unlisted', 'public'])
const VALID_LICENSES = new Set<YoutubeLicense>(['youtube', 'creativeCommon'])
const VALID_CATEGORIES = new Set(YOUTUBE_CATEGORIES.map((c) => c.id))
const VALID_LANG_CODES = new Set(YOUTUBE_LANGUAGES.map((l) => l.code))

function cleanIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const match = /^(\d{4}-\d{2}-\d{2})T/.exec(trimmed)
  return match ? match[1] : null
}

function cleanIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const ms = Date.parse(trimmed)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString()
}

function cleanLang(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  if (VALID_LANG_CODES.has(trimmed)) return trimmed
  if (/^[a-z]{2}(-[A-Z]{2})?$/.test(trimmed)) return trimmed
  return fallback
}

function cleanPlaylistIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    const id = String(item ?? '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= 25) break
  }
  return out
}

export function normalisierePublishSettings(
  raw: unknown,
  base: YoutubePublishSettings = DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
): YoutubePublishSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const privacyRaw = obj.privacy
  const privacy: YoutubePrivacy =
    typeof privacyRaw === 'string' && VALID_PRIVACY.has(privacyRaw as YoutubePrivacy)
      ? (privacyRaw as YoutubePrivacy)
      : base.privacy

  const publishAt = obj.publishAt === undefined ? base.publishAt : cleanIsoTimestamp(obj.publishAt)

  const catRaw = typeof obj.categoryId === 'string' ? obj.categoryId.trim() : ''
  const categoryId = catRaw && (VALID_CATEGORIES.has(catRaw) || /^\d{1,3}$/.test(catRaw)) ? catRaw : base.categoryId

  const licenseRaw = obj.license
  const license: YoutubeLicense =
    typeof licenseRaw === 'string' && VALID_LICENSES.has(licenseRaw as YoutubeLicense)
      ? (licenseRaw as YoutubeLicense)
      : base.license

  const recordingDate = obj.recordingDate === undefined ? base.recordingDate : cleanIsoDate(obj.recordingDate)

  return {
    privacy,
    publishAt,
    categoryId,
    defaultLanguage: obj.defaultLanguage === undefined ? base.defaultLanguage : cleanLang(obj.defaultLanguage, base.defaultLanguage),
    defaultAudioLanguage:
      obj.defaultAudioLanguage === undefined
        ? base.defaultAudioLanguage
        : cleanLang(obj.defaultAudioLanguage, base.defaultAudioLanguage),
    selfDeclaredMadeForKids:
      typeof obj.selfDeclaredMadeForKids === 'boolean' ? obj.selfDeclaredMadeForKids : base.selfDeclaredMadeForKids,
    containsSyntheticMedia:
      typeof obj.containsSyntheticMedia === 'boolean' ? obj.containsSyntheticMedia : base.containsSyntheticMedia,
    hasPaidProductPlacement:
      typeof obj.hasPaidProductPlacement === 'boolean' ? obj.hasPaidProductPlacement : base.hasPaidProductPlacement,
    license,
    embeddable: typeof obj.embeddable === 'boolean' ? obj.embeddable : base.embeddable,
    publicStatsViewable:
      typeof obj.publicStatsViewable === 'boolean' ? obj.publicStatsViewable : base.publicStatsViewable,
    notifySubscribers: typeof obj.notifySubscribers === 'boolean' ? obj.notifySubscribers : base.notifySubscribers,
    recordingDate,
    playlistIds: obj.playlistIds === undefined ? [...base.playlistIds] : cleanPlaylistIds(obj.playlistIds),
    autoPostComment: typeof obj.autoPostComment === 'boolean' ? obj.autoPostComment : base.autoPostComment,
    pinnedCommentText:
      typeof obj.pinnedCommentText === 'string' ? obj.pinnedCommentText.slice(0, 1500) : base.pinnedCommentText,
  }
}

/** Erzwingt `private` sobald ein gültiger Veröffentlichungszeitpunkt (`publishAt`) gesetzt ist. */
export function effektiveYoutubePrivacy(s: Pick<YoutubePublishSettings, 'privacy' | 'publishAt'>): YoutubePrivacy {
  return s.publishAt ? 'private' : s.privacy
}

export function validierePublishAt(
  iso: string | null | undefined,
  minPufferMin = 15,
): { ok: true; iso: string } | { ok: false; fehler: string } {
  if (!iso || !iso.trim()) {
    return { ok: false, fehler: 'Veröffentlichungszeitpunkt fehlt.' }
  }
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) {
    return { ok: false, fehler: 'Ungültiges Datumsformat für den Veröffentlichungszeitpunkt.' }
  }
  const minMs = Date.now() + Math.max(1, minPufferMin) * 60_000
  if (ms < minMs) {
    return {
      ok: false,
      fehler: `Veröffentlichungszeitpunkt muss mindestens ${Math.max(1, minPufferMin)} Minuten in der Zukunft liegen.`,
    }
  }
  const maxMs = Date.now() + 2 * 365 * 24 * 3600_000
  if (ms > maxMs) {
    return { ok: false, fehler: 'Veröffentlichungszeitpunkt liegt mehr als 2 Jahre in der Zukunft.' }
  }
  return { ok: true, iso: new Date(ms).toISOString() }
}

/** Prüft YouTube-Kapitel-Regeln: Start bei 00:00, min. 3 Kapitel, streng aufsteigend, Abstand >= 10 s. */
export function validiereYoutubeKapitel(description: string): {
  valid: boolean
  count: number
  hinweise: string[]
} {
  const hinweise: string[] = []
  const lines = description.split(/\r?\n/)
  const timestamps: Array<{ sec: number; label: string }> = []
  const tsRegex = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—:]?\s*(.+?)\s*$/

  for (const line of lines) {
    const m = tsRegex.exec(line)
    if (!m) continue
    const hrs = m[1] ? Number(m[1]) : 0
    const min = Number(m[2])
    const sec = Number(m[3])
    if (min >= 60 || sec >= 60) continue
    const total = hrs * 3600 + min * 60 + sec
    timestamps.push({ sec: total, label: m[4].trim() })
  }

  if (timestamps.length === 0) {
    return {
      valid: false,
      count: 0,
      hinweise: ['Keine Kapitel-Timestamps erkannt (Format: „00:00 Intro“).'],
    }
  }

  if (timestamps[0].sec !== 0) {
    hinweise.push('Erstes Kapitel muss bei 00:00 starten.')
  }
  if (timestamps.length < 3) {
    hinweise.push(`Mindestens 3 Kapitel erforderlich (aktuell ${timestamps.length}).`)
  }
  for (let i = 1; i < timestamps.length; i++) {
    const diff = timestamps[i].sec - timestamps[i - 1].sec
    if (diff <= 0) {
      hinweise.push(`Kapitel ${i + 1} („${timestamps[i].label}“) liegt nicht nach dem vorherigen Timestamp.`)
      break
    }
    if (diff < 10) {
      hinweise.push(`Kapitel ${i} („${timestamps[i - 1].label}“) ist kürzer als 10 Sekunden (${diff}s).`)
    }
  }

  return {
    valid: hinweise.length === 0,
    count: timestamps.length,
    hinweise,
  }
}

function bereinigeSrtText(raw: string): string {
  return raw
    .replace(/\[[^\]]{1,40}\]/g, ' ') // Inline Audio-Tags wie [pause], [calm, measured] entfernen
    .replace(/<[^>]{1,40}>/g, ' ') // SSML-Tags entfernen
    .replace(/\s+/g, ' ')
    .trim()
}

function formatiereSrtZeit(secTotal: number): string {
  const safe = Math.max(0, secTotal)
  const hrs = Math.floor(safe / 3600)
  const min = Math.floor((safe % 3600) / 60)
  const sec = Math.floor(safe % 60)
  const ms = Math.round((safe - Math.floor(safe)) * 1000)
  const normMs = ms >= 1000 ? 999 : ms
  return `${String(hrs).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(normMs).padStart(3, '0')}`
}

/**
 * Erzeugt eine gültige SRT-Untertiteldatei aus Kapiteln/Abschnitten mit bereinigten
 * ~12-Wort-Cues. Berechnet Zeiten proportional zur Wortanzahl innerhalb jedes Kapitels.
 */
export function baueSrtAusKapiteln(
  entries: Array<{ startSec: number; endSec: number; text: string }>,
  wordsPerCue = 12,
): string {
  const maxWords = Math.max(5, Math.min(20, Math.round(wordsPerCue)))
  const blocks: string[] = []
  let index = 1

  for (const entry of entries) {
    const start = Math.max(0, Number(entry.startSec) || 0)
    const end = Math.max(start + 1, Number(entry.endSec) || start + 1)
    const clean = bereinigeSrtText(entry.text || '')
    if (!clean) continue
    const words = clean.split(' ').filter(Boolean)
    if (!words.length) continue

    const chunks: string[] = []
    for (let i = 0; i < words.length; i += maxWords) {
      chunks.push(words.slice(i, i + maxWords).join(' '))
    }

    const totalWords = words.length
    let cursor = start
    const span = end - start

    for (let i = 0; i < chunks.length; i++) {
      const chunkWords = chunks[i].split(' ').length
      const nextCursor = i === chunks.length - 1 ? end : Math.min(end, cursor + span * (chunkWords / totalWords))
      const cueStart = cursor
      const cueEnd = Math.max(cueStart + 0.5, nextCursor)
      blocks.push(`${index}\n${formatiereSrtZeit(cueStart)} --> ${formatiereSrtZeit(cueEnd)}\n${chunks[i]}`)
      index += 1
      cursor = cueEnd
    }
  }

  return blocks.join('\n\n') + (blocks.length ? '\n' : '')
}

export function schaetzeYoutubeQuota(opts: {
  hasThumbnail?: boolean
  playlistCount?: number
  hasCaptions?: boolean
  hasComment?: boolean
}): number {
  let units = 1600 // videos.insert
  if (opts.hasThumbnail) units += 50 // thumbnails.set
  if (opts.playlistCount && opts.playlistCount > 0) units += opts.playlistCount * 50 // playlistItems.insert
  if (opts.hasCaptions) units += 400 // captions.insert
  if (opts.hasComment) units += 50 // commentThreads.insert
  return units
}

export function youtubeStudioDeepLinks(videoId: string): {
  watch: string
  edit: string
  editor: string
  monetization: string
  comments: string
} {
  const id = encodeURIComponent(videoId.trim())
  return {
    watch: `https://www.youtube.com/watch?v=${id}`,
    edit: `https://studio.youtube.com/video/${id}/edit`,
    editor: `https://studio.youtube.com/video/${id}/editor`,
    monetization: `https://studio.youtube.com/video/${id}/monetization`,
    comments: `https://studio.youtube.com/video/${id}/comments`,
  }
}

export function formatPublishCountdown(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return ''
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  const diffSec = Math.round((ms - nowMs) / 1000)
  if (diffSec <= 0) return 'fällig'
  const days = Math.floor(diffSec / 86400)
  const hrs = Math.floor((diffSec % 86400) / 3600)
  const mins = Math.floor((diffSec % 3600) / 60)
  if (days > 0) return `in ${days} T ${hrs} Std.`
  if (hrs > 0) return `in ${hrs} Std. ${mins} Min.`
  return `in ${Math.max(1, mins)} Min.`
}

export function kombiniereDatumZeitZuIso(dateStr: string, timeStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  const [hh, mm] = timeStr.split(':').map(Number)
  const local = new Date(y, m - 1, d, hh, mm, 0, 0)
  if (!Number.isFinite(local.getTime())) return null
  return local.toISOString()
}

export function zerlegeIsoInLokalDatumZeit(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) {
    const fallback = new Date(Date.now() + 2 * 3600_000)
    fallback.setMinutes(0, 0, 0)
    return {
      date: `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}-${String(fallback.getDate()).padStart(2, '0')}`,
      time: `${String(fallback.getHours()).padStart(2, '0')}:00`,
    }
  }
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return zerlegeIsoInLokalDatumZeit(null)
  return {
    date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  }
}
