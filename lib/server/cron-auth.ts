import { timingSafeEqual } from 'node:crypto'

export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; fehler: string }

function istProductionEnv(): boolean {
  return process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production'
}

function safeEqualString(aRaw: string, bRaw: string): boolean {
  const a = Buffer.from(aRaw)
  const b = Buffer.from(bRaw)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/**
 * Zentrale Fail-Closed Cron-Authentifizierung für Vercel- & GitHub-Actions-Crons.
 * - Ohne `CRON_SECRET`: in Production 503 (fail-closed), lokal in Dev erlaubt.
 * - Mit `CRON_SECRET`: prüft `Authorization: Bearer <secret>` per timingSafeEqual.
 */
export function istCronAutorisiert(req: Request): CronAuthResult {
  const secret = (process.env.CRON_SECRET || '').trim()
  if (!secret) {
    if (istProductionEnv()) {
      return { ok: false, status: 503, fehler: 'CRON_SECRET fehlt.' }
    }
    return { ok: true }
  }
  const auth = req.headers.get('authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(auth)
  const token = match?.[1]?.trim() || ''
  if (!token || !safeEqualString(token, secret)) {
    return { ok: false, status: 401, fehler: 'Unauthorized' }
  }
  return { ok: true }
}
