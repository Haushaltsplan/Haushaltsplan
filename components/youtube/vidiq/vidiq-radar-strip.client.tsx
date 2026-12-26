'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { VidiqOpportunity, VidiqSlotPitch } from '@/lib/youtube/vidiq/vidiq-types'

const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as const

export function VidiqRadarStrip({ onQueued }: { onQueued?: () => void }) {
  const [items, setItems] = useState<VidiqOpportunity[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)

  // Kompakter Slot-Assistent
  const [slotDay, setSlotDay] = useState<string>('Sonntag')
  const [slotFormat, setSlotFormat] = useState<'auto' | 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'>('aktienanalyse')
  const [slotBusy, setSlotBusy] = useState(false)
  const [slotPitch, setSlotPitch] = useState<VidiqSlotPitch | null>(null)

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

  async function fetchSlotPitch() {
    setSlotBusy(true)
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_pitches',
          wochentag: slotDay,
          targetFormat: slotFormat,
          includeSocialBuzz: true,
          includeViewForecast: true,
        }),
      })
      const j = (await res.json()) as { pitches?: VidiqSlotPitch[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'Vorschlag fehlgeschlagen.')
      setSlotPitch(j.pitches?.[0] ?? null)
      if (j.pitches?.[0]) toast.success(`Top-Pitch für ${slotDay} bereit!`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setSlotBusy(false)
    }
  }

  async function acceptSlotPitch(pitch: VidiqSlotPitch) {
    setBusyId(pitch.pitchId)
    try {
      const res = await fetch('/api/youtube/vidiq/pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'schedule_pitch', pitch, privacy: 'private' }),
      })
      const j = (await res.json()) as { deepLink?: string | null; message?: string; error?: string }
      if (!res.ok) throw new Error(j.error || 'Einplanung fehlgeschlagen.')
      toast.success(j.message || 'Eingeplant!')
      if (pitch.template === 'top5' && j.deepLink) {
        window.location.href = j.deepLink
        return
      }
      setSlotPitch(null)
      onQueued?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          <span className="font-semibold text-indigo-200">vidIQ Slot-Assistent &amp; Top-Empfehlungen</span>{' '}
          <span className="text-[var(--app-text-muted)]">— Wähle Tag &amp; Format, vidIQ schlägt Aktie, Titel &amp; Uhrzeit vor</span>
        </div>
        <a href="/youtube?modus=vidiq" className="text-[11px] font-medium text-indigo-300 underline hover:text-indigo-200">
          Alle im vidIQ Cockpit →
        </a>
      </div>

      {/* Kompakter Slot-Assistent */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2 text-xs">
        <select
          value={slotDay}
          onChange={(e) => setSlotDay(e.target.value)}
          className="rounded border border-[var(--app-border)] bg-transparent px-2 py-1 text-xs"
        >
          {WOCHENTAGE.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select
          value={slotFormat}
          onChange={(e) => setSlotFormat(e.target.value as typeof slotFormat)}
          className="rounded border border-[var(--app-border)] bg-transparent px-2 py-1 text-xs"
        >
          <option value="aktienanalyse">Aktienanalyse</option>
          <option value="aktienduell">Aktienduell</option>
          <option value="quarterly_earnings">Earnings</option>
          <option value="top5">Top 5</option>
          <option value="auto">Auto</option>
        </select>
        <button
          type="button"
          disabled={slotBusy}
          onClick={() => void fetchSlotPitch()}
          className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {slotBusy ? 'Suche Gewinner…' : 'vidIQ Vorschlag holen'}
        </button>

        {slotPitch ? (
          <div className="mt-1.5 flex w-full flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)] pt-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-indigo-300">
                  {slotPitch.ticker}{slotPitch.tickerB ? ` vs ${slotPitch.tickerB}` : ''}
                </span>
                <span className="text-[var(--app-text)] font-medium">{slotPitch.recommendedTitle}</span>
                {slotPitch.viewForecast?.medianViews ? (
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-200">
                    ~{slotPitch.viewForecast.medianViews} Views Prognose
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-[var(--app-text-muted)]">
                Empfohlene Zeit: <strong>{slotPitch.wochentag} {slotPitch.recommendedTime}</strong>
                {slotPitch.whyNow[0] ? ` · ${slotPitch.whyNow[0]}` : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={busyId === slotPitch.pitchId}
              onClick={() => void acceptSlotPitch(slotPitch)}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              1-Klick einplanen
            </button>
          </div>
        ) : null}
      </div>

      {items.length > 0 ? (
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
      ) : null}
    </section>
  )
}
