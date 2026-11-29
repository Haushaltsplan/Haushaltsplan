/** Benachrichtigungen für neue Kommentar-Entwürfe. Laptop: Web Push + Systemhinweis. Handy: natives Plugin. */

import type { KommentarHinweis } from '@/lib/youtube/kommentare/types'

export const KOMMENTAR_HINWEIS_EVENT = 'yt-kommentar-aktivieren'
const FLAG = 'yt-kommentar-hinweis'
const TOKEN = 'yt-kommentar-geraet'
const GESEHEN = 'yt-kommentar-gesehen'
const ABSTAND_MS = 45 * 60_000

let lauf: Promise<void> | null = null

export function hinweiseAktiv(): boolean {
  try {
    return localStorage.getItem(FLAG) === 'an'
  } catch {
    return false
  }
}

export function starteKommentarPruefung(): Promise<void> {
  if (lauf) return lauf
  lauf = pruefeUndMelde().finally(() => {
    lauf = null
  })
  return lauf
}

async function pruefeUndMelde(): Promise<void> {
  const stand = await liesStand()
  if (!stand) return
  const alt = !stand.letzterLauf || Date.now() - Date.parse(stand.letzterLauf) > ABSTAND_MS
  if (alt) {
    await fetch('/api/youtube/kommentare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aktion: 'pruefen' }),
    })
  }
  const danach = alt ? await liesStand() : stand
  if (!danach || !hinweiseAktiv()) return
  const frisch = danach.hinweise.filter((h) => !gesehen().has(h.videoId))
  if (!frisch.length) return
  await zeigeKommentarHinweis(frisch)
  merkeGesehen(frisch.map((h) => h.videoId))
}

async function liesStand(): Promise<{ letzterLauf: string | null; hinweise: KommentarHinweis[] } | null> {
  try {
    const res = await fetch('/api/youtube/kommentare/hinweise', { cache: 'no-store' })
    if (res.status === 401) return null
    const json = (await res.json()) as {
      ok?: boolean
      letzterLauf?: string | null
      hinweise?: KommentarHinweis[]
    }
    if (!json.ok) return null
    return { letzterLauf: json.letzterLauf ?? null, hinweise: json.hinweise ?? [] }
  } catch {
    return null
  }
}

export async function aktiviereKommentarHinweise(): Promise<'an' | 'verweigert' | 'unsupported'> {
  try {
    localStorage.setItem(FLAG, 'an')
  } catch {
    return 'unsupported'
  }
  const token = geraetToken()
  const nativ = await istHandy()
  if (nativ) {
    await registriere(token, 'android', null)
    try {
      const { aktiviereNativ } = await import('@/lib/omnia-native/omnia-kommentar-hinweis')
      await aktiviereNativ(token, window.location.origin)
    } catch {
      /* ältere App ohne Plugin: Hinweis nur, solange Omnia offen ist */
    }
    window.dispatchEvent(new Event(KOMMENTAR_HINWEIS_EVENT))
    return 'an'
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  const erlaubnis = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (erlaubnis !== 'granted') {
    try {
      localStorage.removeItem(FLAG)
    } catch {
      /* ignore */
    }
    return 'verweigert'
  }
  await registriereWeb(token)
  window.dispatchEvent(new Event(KOMMENTAR_HINWEIS_EVENT))
  return 'an'
}

export async function zeigeKommentarHinweis(hinweise: KommentarHinweis[]): Promise<void> {
  if (!hinweise.length) return
  const titel = hinweise.length === 1 ? 'Neuer Kommentar-Entwurf' : `${hinweise.length} neue Kommentar-Entwürfe`
  const text = hinweise
    .slice(0, 3)
    .map((h) => `${h.kanalName}: ${h.titel}`)
    .join('\n')
  if (await istHandy()) {
    try {
      const { zeigeNativ } = await import('@/lib/omnia-native/omnia-kommentar-hinweis')
      if (await zeigeNativ(titel, text)) {
        await fetch('/api/youtube/kommentare/geraet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: geraetToken(), art: 'android', ack: hinweise.map((h) => h.videoId) }),
        })
        return
      }
    } catch {
      /* Web-Hinweis */
    }
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const hinweis = new Notification(titel, { body: text, tag: 'yt-kommentare' })
  hinweis.onclick = () => {
    window.focus()
    window.location.assign('/youtube?modus=kommentare')
  }
}

async function registriereWeb(token: string): Promise<void> {
  let push: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null = null
  try {
    const keyRes = await fetch('/api/youtube/kommentare/push-key', { cache: 'no-store' })
    const keyJson = (await keyRes.json()) as { publicKey?: string | null }
    if (keyJson.publicKey && 'serviceWorker' in navigator) {
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      const bisher = await reg.pushManager.getSubscription()
      const sub =
        bisher ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey) as BufferSource,
        }))
      push = sub.toJSON()
    }
  } catch {
    push = null
  }
  await registriere(token, 'web', push)
}

async function registriere(
  token: string,
  art: 'web' | 'android',
  push: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null,
): Promise<void> {
  await fetch('/api/youtube/kommentare/geraet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, art, push }),
  })
}

function geraetToken(): string {
  try {
    const da = localStorage.getItem(TOKEN)
    if (da && da.length >= 16) return da
  } catch {
    /* neu */
  }
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  try {
    localStorage.setItem(TOKEN, token)
  } catch {
    /* ignore */
  }
  return token
}

function gesehen(): Set<string> {
  try {
    const roh = JSON.parse(localStorage.getItem(GESEHEN) || '[]') as unknown
    return new Set(Array.isArray(roh) ? roh.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function merkeGesehen(ids: string[]) {
  const vereint = [...gesehen(), ...ids].slice(-200)
  try {
    localStorage.setItem(GESEHEN, JSON.stringify(vereint))
  } catch {
    /* ignore */
  }
}

async function istHandy(): Promise<boolean> {
  const { istOmniaHaushaltApp } = await import('@/lib/omnia-native/omnia-native')
  return istOmniaHaushaltApp()
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}
