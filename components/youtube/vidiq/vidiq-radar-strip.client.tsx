'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { VidiqOpportunity } from '@/lib/youtube/vidiq/vidiq-types'

export function VidiqRadarStrip({ onQueued }: { onQueued?: () => void }) {
  const [items, setItems] = useState<VidiqOpportunity[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/vidiq/radar?status=open', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as { opportunities?: VidiqOpportunity[] }
      setItems((j.opportunities ?? []).slice(0, 3))
    } catch {
      /* Fail-open */
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (items.length === 0) return null

  async function queueItem(opp: VidiqOpportunity) {
    setBusyId(opp.id)
    try {
      const res = await fetch('/api/youtube/vidiq/radar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: opp.id, action: 'queue', privacy: 'private' }),
      })
      const j = (await res.json()) as { ok?: boolean; deepLink?: string | null; message?: string; error?: string }
      if (!res.ok) throw new Error(j.error || 'Übernahme fehlgeschlagen.')
      toast.success(j.message || 'In Wochenplan übernommen.')
      if (opp.recommendedTemplate === 'top5' && j.deepLink) {
        window.location.href = j.deepLink
        return
      }
      await load()
      onQueued?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          <span className="font-semibold text-indigo-200">vidIQ Top-Empfehlungen</span>{' '}
          <span className="text-[var(--app-text-muted)]">— Trends mit hohem Viral Score aus deinem Universum</span>
        </div>
        <a href="/youtube?modus=vidiq" className="text-[11px] font-medium text-indigo-300 underline hover:text-indigo-200">
          Alle im vidIQ Cockpit →
        </a>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {items.map((o) => (
          <div
            key={o.id}
            className="flex flex-col justify-between rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 text-xs"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-[var(--app-text)]">
                  {o.ticker}
                  {o.tickerB ? ` vs ${o.tickerB}` : ''}
                </span>
                <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                  {Math.round(o.viralScore)}/100
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-[var(--app-text-muted)]">{o.topicTitle}</p>
            </div>
            <button
              type="button"
              disabled={busyId === o.id}
              onClick={() => void queueItem(o)}
              className="mt-2 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busyId === o.id
                ? 'Übernehme…'
                : o.recommendedTemplate === 'top5'
                  ? 'Im Top-5-Studio öffnen'
                  : '1-Klick in Wochenplan'}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
