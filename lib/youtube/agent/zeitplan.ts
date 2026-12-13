/**
 * Zeitzonen-sichere Zeitplan-Logik (Wochentag + Uhrzeit -> nächster exakter UTC-Startzeitpunkt).
 * Ohne `server-only`, damit Browser-UI, API-Routen, Worker und Unit-Tests identisch rechnen.
 */

export const AGENT_WOCHENTAGE = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
] as const

export type AgentWochentag = (typeof AGENT_WOCHENTAGE)[number]

export const AGENT_STANDARD_ZEITZONE = 'Europe/Berlin'

const WOCHENTAG_INDEX: Record<AgentWochentag, number> = {
  Montag: 1,
  Dienstag: 2,
  Mittwoch: 3,
  Donnerstag: 4,
  Freitag: 5,
  Samstag: 6,
  Sonntag: 0,
}

const WOCHENTAG_KURZ: Record<AgentWochentag, string> = {
  Montag: 'Mo.',
  Dienstag: 'Di.',
  Mittwoch: 'Mi.',
  Donnerstag: 'Do.',
  Freitag: 'Fr.',
  Samstag: 'Sa.',
  Sonntag: 'So.',
}

export function normalisiereUhrzeit(raw: string | null | undefined): string | null {
  const s = String(raw ?? '').trim()
  const m = s.match(/^(\d{1,2}):(\d{2})(?:\s*(?:uhr)?)?$/i)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function normalisiereWochentag(raw: string | null | undefined): AgentWochentag | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
  if (!s) return null
  if (s === 'mo' || s.startsWith('mon')) return 'Montag'
  if (s === 'di' || s.startsWith('dien') || s.startsWith('tue')) return 'Dienstag'
  if (s === 'mi' || s.startsWith('mitt') || s.startsWith('wed')) return 'Mittwoch'
  if (s === 'do' || s.startsWith('donn') || s.startsWith('thu')) return 'Donnerstag'
  if (s === 'fr' || s.startsWith('frei') || s.startsWith('fri')) return 'Freitag'
  if (s === 'sa' || s.startsWith('sams') || s.startsWith('sat')) return 'Samstag'
  if (s === 'so' || s.startsWith('sonn') || s.startsWith('sun')) return 'Sonntag'
  return null
}

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  weekday: number
}

const EN_WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  })
  const parts = fmt.formatToParts(date)
  const map: Record<string, string> = {}
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value
  }
  const hourRaw = Number(map.hour ?? '0')
  const wdKey = (map.weekday ?? 'mon').slice(0, 3).toLowerCase()
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: EN_WEEKDAY_MAP[wdKey] ?? 1,
  }
}

/**
 * Konvertiert eine lokale Wanduhrzeit `(year, month, day, hour, minute)` in `timeZone`
 * exakt in ein UTC-`Date` (DST-fest durch iterative Offset-Auflösung).
 */
function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const targetUtcAsNaive = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  let guess = targetUtcAsNaive
  for (let i = 0; i < 4; i++) {
    const p = getZonedParts(new Date(guess), timeZone)
    const renderedAsNaive = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0)
    const diffMs = targetUtcAsNaive - renderedAsNaive
    if (Math.abs(diffMs) < 1000) break
    guess += diffMs
  }
  return new Date(guess)
}

function addDaysToYmd(year: number, month: number, day: number, addDays: number): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + addDays, 12, 0, 0, 0))
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  }
}

/**
 * Berechnet den nächsten zukünftigen exakten Produktionsstart für Wochentag + Uhrzeit.
 * Liegt der Zielzeitpunkt heute mindestens 60 Sekunden in der Zukunft, wird heute gewählt,
 * ansonsten derselbe Wochentag nächste Woche (+7 Tage).
 */
export function berechneNaechstenStartIso(opts: {
  wochentag: AgentWochentag
  uhrzeit: string
  zeitzone?: string
  jetzt?: Date
}): { startAmIso: string; anzeigeLabel: string; geplantFuerKurz: string } {
  const zeitzone = opts.zeitzone?.trim() || AGENT_STANDARD_ZEITZONE
  const normZeit = normalisiereUhrzeit(opts.uhrzeit) ?? '18:00'
  const [hhStr, mmStr] = normZeit.split(':')
  const hh = Number(hhStr)
  const mm = Number(mmStr)
  const jetzt = opts.jetzt ?? new Date()
  const nowParts = getZonedParts(jetzt, zeitzone)
  const zielWd = WOCHENTAG_INDEX[opts.wochentag]

  let deltaDays = (zielWd - nowParts.weekday + 7) % 7
  const ymd = addDaysToYmd(nowParts.year, nowParts.month, nowParts.day, deltaDays)
  let targetUtc = zonedWallTimeToUtc(ymd.year, ymd.month, ymd.day, hh, mm, zeitzone)

  if (targetUtc.getTime() < jetzt.getTime() + 60_000) {
    deltaDays += 7
    const nextYmd = addDaysToYmd(nowParts.year, nowParts.month, nowParts.day, deltaDays)
    targetUtc = zonedWallTimeToUtc(nextYmd.year, nextYmd.month, nextYmd.day, hh, mm, zeitzone)
  }

  const finalParts = getZonedParts(targetUtc, zeitzone)
  const dd = String(finalParts.day).padStart(2, '0')
  const mo = String(finalParts.month).padStart(2, '0')
  const yyyy = String(finalParts.year)

  return {
    startAmIso: targetUtc.toISOString(),
    anzeigeLabel: `${WOCHENTAG_KURZ[opts.wochentag]} ${dd}.${mo}.${yyyy} · ${normZeit} Uhr`,
    geplantFuerKurz: `${opts.wochentag} (${dd}.${mo}.) · ${normZeit}`,
  }
}

export function istAuftragFaellig(
  auftrag: { status: string; startAm: string | null },
  jetzt: Date = new Date(),
): boolean {
  if (auftrag.status !== 'wartend') return false
  if (!auftrag.startAm) return true
  const ts = Date.parse(auftrag.startAm)
  if (!Number.isFinite(ts)) return true
  return ts <= jetzt.getTime()
}

export function formatCountdown(startAm: string | null, jetztMs: number = Date.now()): string {
  if (!startAm) return 'Sofort fällig'
  const ts = Date.parse(startAm)
  if (!Number.isFinite(ts)) return 'Sofort fällig'
  const diffSek = Math.floor((ts - jetztMs) / 1000)
  if (diffSek <= 30) return 'Sofort fällig'
  const tage = Math.floor(diffSek / 86_400)
  const std = Math.floor((diffSek % 86_400) / 3_600)
  const min = Math.max(1, Math.floor((diffSek % 3_600) / 60))
  if (tage > 0) return `in ${tage} Tg. ${std} Std.`
  if (std > 0) return `in ${std} Std. ${min} Min.`
  return `in ${min} Min.`
}
