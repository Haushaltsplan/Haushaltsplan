'use client'

import { useEffect } from 'react'
import { istOmniaWhoopApp } from '@/lib/omnia-native/omnia-native'
import { KOMMENTAR_HINWEIS_EVENT, starteKommentarPruefung } from '@/lib/youtube/kommentare/hinweis-client'

const TICK_MS = 10 * 60_000

/** Prüft im Hintergrund und zeigt neue Entwürfe, sobald Benachrichtigungen erlaubt sind. */
export function YoutubeKommentarHinweisRunner() {
  useEffect(() => {
    if (istOmniaWhoopApp()) return
    const tick = () => {
      void starteKommentarPruefung()
    }
    const start = window.setTimeout(tick, 8_000)
    const timer = window.setInterval(tick, TICK_MS)
    const beiSicht = () => {
      if (document.visibilityState === 'visible') tick()
    }
    window.addEventListener('visibilitychange', beiSicht)
    window.addEventListener(KOMMENTAR_HINWEIS_EVENT, tick)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(timer)
      window.removeEventListener('visibilitychange', beiSicht)
      window.removeEventListener(KOMMENTAR_HINWEIS_EVENT, tick)
    }
  }, [])
  return null
}
