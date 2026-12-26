'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { VidiqEarningsDemandItem } from '@/lib/youtube/vidiq/vidiq-types'

function fmtNum(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

export function VidiqEarningsDemandTab({ onSwitchToQueue }: { onSwitchToQueue?: () => void }) {
  const [tickersInput, setTickersInput] = useState('')
  const [tickers, setTickers] = useState<string[]>([])
  const [items, setItems] = useState<VidiqEarningsDemandItem[]>([])
  const [scannedAt, setScannedAt] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'scan' | string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube/vidiq/earnings-demand', { cache: 'no-store' })
      if (!res.ok) return
      const j = (await res.json()) as {
        tickers?: string[]
        items?: VidiqEarningsDemandItem[]
        scannedAt?: string | null
      }
      const list = j.tickers ?? []
      setTickers(list)
      setTickersInput(list.join(', '))
      setItems(j.items ?? [])
      setScannedAt(j.scannedAt ?? null)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function saveTickers() {
    setBusy('save')
    try {
      const res = await fetch('/api/youtube/vidiq/earnings-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_tickers', tickers: tickersInput }),
      })
      const j = (await res.json()) as { tickers?: string[]; error?: string }
      if (!res.ok) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setTickers(j.tickers ?? [])
      setTickersInput((j.tickers ?? []).join(', '))
      toast.success(`${j.tickers?.length ?? 0} Stamm-Aktien gespeichert.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusy(null)
    }
  }

  async function runScan() {
    setBusy('scan')
    try {
      const res = await fetch('/api/youtube/vidiq/earnings-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scan', tickers: tickersInput }),
      })
      const j = (await res.json()) as {
        tickers?: string[]
        items?: VidiqEarningsDemandItem[]
        scannedAt?: string
        warnings?: string[]
        error?: string
      }
      if (!res.ok) throw new Error(j.error || 'Earnings-Scan fehlgeschlagen.')
      setTickers(j.tickers ?? [])
      setItems(j.items ?? [])
      setScannedAt(j.scannedAt ?? null)
      toast.success(`${j.items?.length ?? 0} Stamm-Aktien nach Earnings-Nachfrage gerankt.`)
      if (j.warnings?.length) toast(j.warnings[0])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusy(null)
    }
  }

  async function queueEarnings(item: VidiqEarningsDemandItem) {
    setBusy(item.ticker)
    try {
      const res = await fetch('/api/youtube/vidiq/earnings-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'queue_earnings',
          ticker: item.ticker,
          companyName: item.companyName,
          recommendedTitle: item.recommendedTitle,
          topQuestions: item.topQuestions,
        }),
      })
      const j = (await res.json()) as { message?: string; error?: string }
      if (!res.ok) throw new Error(j.error || 'Einplanung fehlgeschlagen.')
      toast.success(j.message || 'Eingeplant!')
      onSwitchToQueue?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="app-section-shell">
      <div className="app-surface-card-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--app-text)]">
            Earnings-Demand Scanner ({tickers.length} Stamm-Aktien)
          </h3>
          <p className="text-[11px] text-[var(--app-text-muted)]">
            Kein Kalender — zeigt exakt, wo deine Earnings-Results-Videos gerade gesucht werden und welche Fragen brennen.
          </p>
        </div>
        {scannedAt ? (
          <span className="text-[11px] text-[var(--app-text-muted)]">
            Stand: {new Date(scannedAt).toLocaleString('de-DE')}
          </span>
        ) : null}
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap gap-2">
          <input
            value={tickersInput}
            onChange={(e) => setTickersInput(e.target.value)}
            placeholder="z. B. MSFT, ASML, NVDA, GOOGL, V, MA, COST, SPGI, ..."
            className="min-w-72 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-text)]"
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void saveTickers()}
            className="rounded-lg border border-[var(--app-border)] px-3 py-2 text-xs hover:bg-[var(--app-surface-muted)]"
          >
            {busy === 'save' ? 'Speichert…' : 'Liste speichern'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void runScan()}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {busy === 'scan' ? 'Scanne Nachfrage…' : 'Earnings-Nachfrage scannen'}
          </button>
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-[var(--app-text-muted)]">
            Passe oben deine ~15 Stamm-Aktien an und klicke auf <strong>„Earnings-Nachfrage scannen“</strong> (nutzt 48h/72h Cache &amp; Credit-Guard).
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((item, idx) => (
              <div
                key={item.ticker}
                className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                          #{idx + 1}
                        </span>
                        <span className="font-mono text-sm font-bold text-[var(--app-text)]">{item.ticker}</span>
                        <span className="text-[var(--app-text-muted)]">{item.companyName}</span>
                      </div>
                      <p className="mt-1 font-medium text-[var(--app-text)]">{item.recommendedTitle}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-bold text-amber-300">{Math.round(item.attentionScore)}</div>
                      <div className="text-[10px] text-[var(--app-text-muted)]">Attention</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-[var(--app-text-muted)]">
                    <span>Volumen/Mo: <strong className="text-[var(--app-text)]">{fmtNum(item.earningsSearchVolume)}</strong></span>
                    <span>Wettbewerb: <strong className="text-[var(--app-text)]">{item.competitionScore !== null ? Math.round(item.competitionScore) : '—'}</strong></span>
                    <span>
                      Trend:{' '}
                      <strong className={item.growthPct !== null && item.growthPct > 0 ? 'text-emerald-300' : item.growthPct !== null && item.growthPct < -10 ? 'text-red-300' : 'text-[var(--app-text)]'}>
                        {item.growthPct !== null ? `${item.growthPct > 0 ? '+' : ''}${item.growthPct}%` : '—'}
                      </strong>
                    </span>
                  </div>

                  {item.topQuestions.length > 0 ? (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--app-text-muted)]">Gesuchte Fragen</p>
                      <ul className="mt-0.5 list-inside list-disc space-y-0.5 text-[11px] text-[var(--app-text)]">
                        {item.topQuestions.slice(0, 3).map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {item.matchingOutliers.length > 0 ? (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2 text-[11px]">
                      <span className="font-semibold text-emerald-300">
                        {item.matchingOutliers.length} aktive Earnings-Outlier:
                      </span>{' '}
                      <span className="text-[var(--app-text-muted)]">{item.matchingOutliers[0].title}</span>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={busy === item.ticker}
                  onClick={() => void queueEarnings(item)}
                  className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {busy === item.ticker ? 'Plane ein…' : 'Als Quarterly Earnings in Wochenplan'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
