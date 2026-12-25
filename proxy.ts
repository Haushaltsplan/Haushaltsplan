import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { gastApiErlaubt, omniaRolleAusUser } from '@/lib/zugriff-rollen'

/**
 * Zentrale Absicherung ALLER /api-Routen (Next.js 16 „Proxy", früher Middleware):
 *   - verlangt einen gültigen, angemeldeten Supabase-Nutzer (Bearer-Token),
 *   - optional eingeschränkt auf erlaubte E-Mail(s) via APP_ALLOWED_EMAILS,
 *   - reicht die geprüfte Nutzer-ID/-E-Mail als x-user-* an die Route weiter
 *     (clientseitig gesetzte x-user-* werden entfernt → kein Spoofing).
 *
 * So kann niemand ohne Login die KI-/Server-Routen aufrufen (Kosten/Datenschutz),
 * selbst wenn er die öffentliche URL kennt.
 */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
const SUPABASE_ANON = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()

const TOKEN_CACHE_TTL_MS = 30_000
const TOKEN_CACHE_MAX = 64
type CachedUser = {
  userId: string
  email: string
  appMetadata: Record<string, unknown>
  expiresAt: number
}
const verifiedTokenCache = new Map<string, CachedUser>()

function cacheKeyForToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function readTokenCache(key: string, now: number): CachedUser | null {
  const entry = verifiedTokenCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    verifiedTokenCache.delete(key)
    return null
  }
  return entry
}

function writeTokenCache(key: string, value: Omit<CachedUser, 'expiresAt'>, now: number): void {
  if (verifiedTokenCache.size >= TOKEN_CACHE_MAX) {
    const oldest = verifiedTokenCache.keys().next().value
    if (oldest) verifiedTokenCache.delete(oldest)
  }
  verifiedTokenCache.set(key, { ...value, expiresAt: now + TOKEN_CACHE_TTL_MS })
}

function erlaubteEmails(): string[] {
  return (process.env.APP_ALLOWED_EMAILS || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

/** OAuth-Callbacks, Pings, Vercel-Crons & Token-Exports (Auth prüft die Route selbst). */
function oeffentlicheApi(pathname: string): boolean {
  return (
    pathname === '/api/fitnessdaten/whoop/auth' ||
    pathname === '/api/fitnessdaten/whoop/auth/start' ||
    pathname === '/api/fitnessdaten/whoop/callback' ||
    pathname === '/api/fitnessdaten/whoop/ping' ||
    pathname === '/api/strava/auth/start' ||
    pathname === '/api/strava/callback' ||
    pathname === '/api/strava/ping' ||
    pathname === '/api/strava/cron-sync' ||
    pathname === '/api/etsy/auth/start' ||
    pathname === '/api/etsy/callback' ||
    pathname === '/api/etsy/seo-cron' ||
    pathname === '/api/etsy/tages-cron' ||
    pathname === '/api/etsy/wochen-cron' ||
    pathname === '/api/portfolio-analyse/nachkaeufe/cron-scan' ||
    pathname === '/api/portfolio-analyse/screener/cron' ||
    pathname === '/api/portfolio-analyse/alerts/cron' ||
    pathname === '/api/portfolio-analyse/quartals-auto-ki/cron' ||
    pathname === '/api/export-data' ||
    pathname.startsWith('/api/youtube/musik/datei/') ||
    pathname === '/api/youtube/musik' ||
    pathname === '/api/youtube/logo' ||
    pathname === '/api/youtube/auth/callback' ||
    pathname === '/api/youtube/agent/cron' ||
    pathname === '/api/youtube/analytics/cron' ||
    pathname === '/api/inngest' ||
    pathname === '/api/shop-ueberwachung/cron'
  )
}

export async function proxy(req: NextRequest) {
  if (oeffentlicheApi(req.nextUrl.pathname)) {
    return NextResponse.next()
  }

  // Ohne Supabase-Konfiguration kann nicht geprüft werden — App ist dann ohnehin
  // funktionslos; nicht künstlich aussperren.
  if (!SUPABASE_URL || !SUPABASE_ANON) return NextResponse.next()

  const auth = req.headers.get('authorization') || ''
  const token = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim()
  if (!token) {
    return jsonError('Anmeldung erforderlich.', 401)
  }

  let email = ''
  let userId = ''
  let appMetadata: Record<string, unknown> = {}
  const now = Date.now()
  const tokenKey = cacheKeyForToken(token)
  const cached = readTokenCache(tokenKey, now)

  if (cached) {
    userId = cached.userId
    email = cached.email
    appMetadata = cached.appMetadata
  } else {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) {
        return jsonError('Sitzung ungültig oder abgelaufen.', 401)
      }
      const user = (await res.json()) as {
        id?: string
        email?: string
        app_metadata?: Record<string, unknown>
      }
      userId = String(user.id || '')
      email = String(user.email || '').toLowerCase()
      appMetadata = user.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {}
      if (!userId) {
        return jsonError('Sitzung ungültig.', 401)
      }
      writeTokenCache(tokenKey, { userId, email, appMetadata }, now)
    } catch {
      return jsonError('Authentifizierung fehlgeschlagen.', 401)
    }
  }

  const rolle = omniaRolleAusUser({ id: userId, email, app_metadata: appMetadata }, erlaubteEmails())
  if (rolle === 'none') {
    return jsonError('Kein Zugriff für dieses Konto.', 403)
  }
  if (rolle === 'portfolio_gast' && !gastApiErlaubt(req.nextUrl.pathname)) {
    return jsonError('Dieser Bereich ist für den Portfolio-Gast nicht verfügbar.', 403)
  }

  // Bereinigte Header weiterreichen (potenzielles Client-Spoofing entfernen).
  const headers = new Headers(req.headers)
  headers.delete('x-user-id')
  headers.delete('x-user-email')
  headers.delete('x-user-rolle')
  headers.set('x-user-id', userId)
  headers.set('x-user-rolle', rolle)
  if (email) headers.set('x-user-email', email)

  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/api/:path*'],
}
