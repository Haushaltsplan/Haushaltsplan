/**
 * Reine Hilfsfunktionen zum Parsen & Formatieren von Remotion-Render-Fortschritt und Restzeit (ETA).
 * Ohne `server-only`, damit Worker, Server und Client-UI denselben Code nutzen.
 */

export type RenderPhase = 'bundling' | 'rendering' | 'encoding'

export type RenderFortschritt = {
  phase: RenderPhase
  prozent: number
  gerendertFrames: number | null
  gesamtFrames: number | null
  restSekunden: number | null
  verstrichenSekunden: number
}

const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g

/** Parst Remotion-Strings wie `"25s"`, `"12m 30s"`, `"1h 14m"`, `"1h 2m 5s"` in Sekunden. */
export function parseRestzeitSekunden(raw: string | null | undefined): number | null {
  if (!raw) return null
  const text = raw.replace(ANSI_RE, '').trim().toLowerCase()
  if (!text) return null
  let summe = 0
  let treffer = false
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|m|min|s|sec)\b/g)) {
    const val = Number(m[1])
    if (!Number.isFinite(val)) continue
    treffer = true
    const unit = m[2]!
    if (unit.startsWith('h')) summe += val * 3600
    else if (unit.startsWith('m')) summe += val * 60
    else summe += val
  }
  return treffer ? Math.max(0, Math.round(summe)) : null
}

/** Formatiert eine Dauer in Sekunden kompakt auf Deutsch (z. B. `"42 Min"`, `"4 Min 20 Sek"`, `"1 Std 18 Min"`). */
export function formatDauerKurz(sekundenRaw: number | null | undefined): string {
  if (sekundenRaw == null || !Number.isFinite(sekundenRaw)) return '—'
  const sek = Math.max(0, Math.round(sekundenRaw))
  if (sek < 60) return `${sek} Sek`
  const gesamtMin = Math.floor(sek / 60)
  const restSek = sek % 60
  if (sek < 600) {
    return restSek > 0 ? `${gesamtMin} Min ${restSek} Sek` : `${gesamtMin} Min`
  }
  if (sek < 3600) {
    return `${Math.round(sek / 60)} Min`
  }
  const std = Math.floor(sek / 3600)
  const min = Math.round((sek % 3600) / 60)
  if (min === 60) return `${std + 1} Std`
  return min > 0 ? `${std} Std ${min} Min` : `${std} Std`
}

/**
 * Liest den neuesten Fortschrittsstand aus einem stdout/stderr-Chunk von `remotion render`.
 * Gibt `null` zurück, wenn der Chunk keine Fortschrittszeile enthält.
 */
export function parseRemotionProgressChunk(
  chunk: string,
  prev: RenderFortschritt | null,
  gestartetMs: number,
  nowMs = Date.now(),
): RenderFortschritt | null {
  const clean = chunk.replace(ANSI_RE, '')
  if (!clean) return null

  const verstrichenSekunden = Math.max(0, Math.floor((nowMs - gestartetMs) / 1000))

  const encMatches = [...clean.matchAll(/Encoded\s+(\d+)\s*\/\s*(\d+)/gi)]
  if (encMatches.length > 0) {
    const last = encMatches[encMatches.length - 1]!
    const cur = Number(last[1])
    const total = Number(last[2])
    if (total > 0) {
      const prozent = Math.min(100, Math.max(0, Math.round((cur / total) * 100)))
      return {
        phase: 'encoding',
        prozent,
        gerendertFrames: cur,
        gesamtFrames: total,
        restSekunden: cur >= total ? 0 : null,
        verstrichenSekunden,
      }
    }
  }

  const renMatches = [...clean.matchAll(/Rendered\s+(\d+)\s*\/\s*(\d+)(?:,\s*time remaining:\s*([^\r\n]+))?/gi)]
  if (renMatches.length > 0) {
    const last = renMatches[renMatches.length - 1]!
    const cur = Number(last[1])
    const total = Number(last[2])
    if (total > 0) {
      const ratio = cur / total
      const prozent = Math.min(100, Math.max(0, Math.round(ratio * 100)))
      const geparsteRest = parseRestzeitSekunden(last[3])
      const fallbackRest =
        geparsteRest != null
          ? geparsteRest
          : cur >= 30 && verstrichenSekunden >= 5 && ratio > 0 && ratio < 1
            ? Math.max(0, Math.round(verstrichenSekunden / ratio - verstrichenSekunden))
            : cur >= total
              ? 0
              : null
      return {
        phase: 'rendering',
        prozent,
        gerendertFrames: cur,
        gesamtFrames: total,
        restSekunden: fallbackRest,
        verstrichenSekunden,
      }
    }
  }

  const bundleMatches = [...clean.matchAll(/Bundling\s+(\d+)%/gi)]
  if (bundleMatches.length > 0) {
    const last = bundleMatches[bundleMatches.length - 1]!
    return {
      phase: 'bundling',
      prozent: Math.min(100, Math.max(0, Number(last[1]))),
      gerendertFrames: null,
      gesamtFrames: null,
      restSekunden: null,
      verstrichenSekunden,
    }
  }

  return prev ? null : null
}

/** Formatiert den Live-Statustext für Agent-Log und Supabase-`schritt`. */
export function formatiereRenderSchritt(p: RenderFortschritt, prefix: string): string {
  const laufTxt = `läuft ${formatDauerKurz(p.verstrichenSekunden)}`
  if (p.phase === 'bundling') {
    return `${prefix}: Bündle Remotion-Projekt (${p.prozent}%) · ${laufTxt}`
  }
  const framesTxt = p.gerendertFrames != null && p.gesamtFrames != null ? ` · Frame ${p.gerendertFrames}/${p.gesamtFrames}` : ''
  const restTxt = p.restSekunden != null ? ` · noch ca. ${formatDauerKurz(p.restSekunden)}` : ''
  if (p.phase === 'encoding') {
    return `${prefix}: Encodiere MP4 ${p.prozent}%${framesTxt}${restTxt} · ${laufTxt}`
  }
  return `${prefix}: ${p.prozent}%${framesTxt}${restTxt} · ${laufTxt}`
}

/** Bildet 0–100 % Render-/Encoding-Fortschritt glatt auf das Agent-Fortschrittsfenster (z. B. 68–86 %) ab. */
export function berechneAgentGesamtFortschritt(p: RenderFortschritt, startPct = 68, endPct = 86): number {
  const span = Math.max(4, endPct - startPct)
  const encSpan = Math.min(3, Math.max(1, Math.floor(span * 0.18)))
  const renSpan = span - encSpan
  if (p.phase === 'bundling') return startPct
  if (p.phase === 'encoding') {
    return Math.min(endPct, Math.round(startPct + renSpan + (p.prozent / 100) * encSpan))
  }
  return Math.min(startPct + renSpan, Math.round(startPct + (p.prozent / 100) * renSpan))
}
