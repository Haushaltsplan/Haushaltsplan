'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import type { VidiqPackagingResult } from '@/lib/youtube/vidiq/vidiq-types'

export function VidiqPackagingWidget({
  contextType,
  ticker,
  tickerB,
  companyName,
  baseTitle,
  baseDescription,
  baseTags,
  onApply,
}: {
  contextType: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5' | 'manual'
  ticker: string
  tickerB?: string | null
  companyName?: string
  baseTitle: string
  baseDescription?: string
  baseTags?: string[]
  onApply: (patch: { title?: string; descriptionLead?: string; tags?: string[] }) => void
}) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<VidiqPackagingResult | null>(null)
  const [open, setOpen] = useState(false)

  async function optimize() {
    if (!ticker.trim() || !baseTitle.trim()) {
      toast.error('Ticker oder Titel fehlt noch.')
      return
    }
    setLoading(true)
    setOpen(true)
    try {
      const res = await fetch('/api/youtube/vidiq/packaging', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contextType,
          ticker,
          tickerB: tickerB || null,
          companyName,
          baseTitle,
          baseDescription,
          baseTags: baseTags ?? [],
          fetchCommentInsights: false,
          generateThumbnailConcept: false,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; result?: VidiqPackagingResult; error?: string }
      if (!res.ok || !json.result) {
        throw new Error(json.error || 'vidIQ-Optimierung fehlgeschlagen.')
      }
      setResult(json.result)
      if (json.result.usedVidiq) {
        toast.success(`vidIQ fertig (~${json.result.creditsEstimated} Credits).`)
      } else {
        toast(json.result.fallbackReason || 'Fallback genutzt (VIDIQ_API_KEY fehlt).')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehler bei vidIQ.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--app-text-muted)]">
          <span className="font-semibold text-indigo-200">vidIQ Packaging & CTR Booster</span>{' '}
          <span>— Live Keywords, Titel-Scoring & High-Intent Tags</span>
        </div>
        <div className="flex items-center gap-2">
          {result ? (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded-lg border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
            >
              {open ? 'Ausblenden' : 'Anzeigen'}
            </button>
          ) : null}
          <button
            type="button"
            disabled={loading}
            onClick={() => void optimize()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? 'Optimiere…' : 'Mit vidIQ optimieren'}
          </button>
        </div>
      </div>

      {open && result ? (
        <div className="mt-3 space-y-3 border-t border-[var(--app-border)] pt-3 text-xs">
          {!result.usedVidiq && result.fallbackReason ? (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">
              {result.fallbackReason}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--app-text)]">Titel-Varianten</span>
              {result.baseTitleScore !== null ? (
                <span className="text-[11px] text-[var(--app-text-muted)]">
                  Aktuell: {result.baseTitleScore}/100
                </span>
              ) : null}
            </div>
            {result.titleCandidates.map((c, idx) => (
              <div
                key={`${c.title}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1 text-[var(--app-text)]">{c.title}</span>
                <div className="flex items-center gap-2">
                  {c.score !== null ? (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        c.score >= 80
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : c.score >= 60
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-zinc-500/20 text-zinc-300'
                      }`}
                    >
                      {c.score}/100
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      onApply({ title: c.title })
                      toast.success('Titel übernommen.')
                    }}
                    className="rounded border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-200 hover:bg-indigo-500/25"
                  >
                    Übernehmen
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onApply({
                  title: result.selectedTitle,
                  descriptionLead: result.seoDescriptionLead,
                  tags: result.optimizedTags,
                })
                toast.success('Top-Titel, SEO-Einstieg & Tags übernommen.')
              }}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Komplettpaket übernehmen ({result.optimizedTags.length} Tags)
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({ tags: result.optimizedTags })
                toast.success('vidIQ-Tags übernommen.')
              }}
              className="rounded-lg border border-[var(--app-border)] px-3 py-1.5 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
            >
              Nur Tags übernehmen
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({ descriptionLead: result.seoDescriptionLead })
                toast.success('SEO-Einleitung vorangestellt.')
              }}
              className="rounded-lg border border-[var(--app-border)] px-3 py-1.5 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)]"
            >
              Nur SEO-Intro
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
