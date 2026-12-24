/**
 * Gemeinsame Frame-gesteuerte Bewegungs-, Count-Up- & Puls-Bausteine für Quarterly Earnings.
 * 100 % Remotion-sicher (kein CSS-Transition-Flackern, rein deterministische Frame-Interpolation).
 */
import type React from 'react'

/**
 * Interpoliert jede formatierte Zahl (z. B. "€9.26B", "$14.12B", "+6.4%", "-€0.17") weich von 0 zum Zielwert.
 * Gibt bei `progress >= 0.99` exakt den unveränderten Original-String zurück (Zero-Math-Garantie).
 */
export function formatAnimatedDisplay(display: string, progress: number): string {
  if (!display || progress >= 0.99) return display
  const clamped = Math.max(0, Math.min(1, progress))
  const eased = 1 - Math.pow(1 - clamped, 3)

  const match = display.match(/^([^0-9-]*?)([-+]?)([€$£¥]?\s*)([0-9]+(?:[.,][0-9]+)?)(.*)$/)
  if (!match) return display

  const [, preText, sign, currency, rawNum, suffix] = match
  const normalizedNum = rawNum!.replace(',', '.')
  const target = Number(normalizedNum)
  if (!Number.isFinite(target)) return display

  const decIdx = normalizedNum.indexOf('.')
  const decimals = decIdx >= 0 ? normalizedNum.length - decIdx - 1 : 0
  const val = target * eased
  const formattedNum = val.toFixed(decimals)
  const effectiveSign = eased < 0.04 ? '' : sign ?? ''
  return `${preText}${effectiveSign}${currency}${formattedNum}${suffix}`
}

/**
 * Sanfte Ken-Burns-Kamerabewegung + subtiles Sinus-Atmen, damit keine Szene jemals einfriert.
 */
export function computeLivingCameraStyle(
  frame: number,
  durationInFrames: number,
  maxScale = 1.018,
): React.CSSProperties {
  const safeDur = Math.max(1, durationInFrames)
  const progress = Math.max(0, Math.min(1, frame / safeDur))
  const scale = 1 + (maxScale - 1) * progress + Math.sin(frame * 0.025) * 0.002
  const dx = Math.sin(frame * 0.018) * 3.5
  const dy = Math.cos(frame * 0.014) * 2.5
  return {
    transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
    transformOrigin: 'center center',
  }
}

/**
 * Deterministische Cubic-Ease-Out-Transition (standardmäßig 9 Frames = 300 ms bei 30 fps)
 * ohne Überschwinger oder dauerhaftes Wackeln.
 */
export function easeOutCubic(frame: number, startFrame = 0, durationFrames = 9): number {
  const safeDur = Math.max(1, durationFrames)
  if (frame <= startFrame) return 0
  if (frame >= startFrame + safeDur) return 1
  const t = (frame - startFrame) / safeDur
  return 1 - Math.pow(1 - t, 3)
}

/**
 * Blackscreen-sichere Szenen-Deckkraft: startet niemals bei 0 (verhindert dunkle Blitz-Übergänge
 * zwischen Bumpern, Kapiteln, Akten und Outro) und endet weich bei 1.
 */
export function sceneOpacity(localFrame: number, durationFrames = 6, floor = 0.84): number {
  const safeFloor = Math.max(0, Math.min(1, floor))
  return safeFloor + (1 - safeFloor) * easeOutCubic(localFrame, 0, durationFrames)
}

/**
 * Ruhiger, institutioneller Status-Punkt mit dezentem Halo-Ring (ohne Pulsieren).
 */
export function StaticStatusDot({ color, size = 7 }: { color: string; size?: number }) {
  const outer = Math.round(size * 2)
  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: outer,
        height: outer,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: 'absolute',
          width: outer,
          height: outer,
          borderRadius: '50%',
          background: color,
          opacity: 0.2,
        }}
      />
      <span
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          background: color,
        }}
      />
    </span>
  )
}

export function LivePulseDot({ color, frame, size = 8 }: { color: string; frame: number; size?: number }) {
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.22)
  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size * 2,
        height: size * 2,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: 'absolute',
          width: size * (1.1 + pulse * 0.9),
          height: size * (1.1 + pulse * 0.9),
          borderRadius: '50%',
          background: color,
          opacity: 0.16 + (1 - pulse) * 0.24,
        }}
      />
      <span
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          background: color,
          boxShadow: `0 0 ${Math.round(6 + pulse * 6)}px ${color}`,
        }}
      />
    </span>
  )
}

export function BeatProgressTrack({
  progress,
  color,
  height = 3,
}: {
  progress: number
  color: string
  height?: number
}) {
  const pct = Math.max(0, Math.min(100, progress * 100))
  return (
    <div
      style={{
        width: '100%',
        height,
        borderRadius: height,
        background: 'rgba(243, 241, 236, 0.08)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: height,
          background: `linear-gradient(90deg, ${color}, rgba(243, 241, 236, 0.85))`,
        }}
      />
    </div>
  )
}

/**
 * Einmaliger, dezenter diagonaler Lichtschimmer beim Aktivieren einer Fokus-Karte (Clean-Motion-sicher,
 * kein dauerhaftes Pulsieren oder Wackeln).
 */
export function AccentSheenOverlay({
  localFrame,
  startFrame = 0,
  durationFrames = 26,
  color,
}: {
  localFrame: number
  startFrame?: number
  durationFrames?: number
  color: string
}) {
  const t = (localFrame - startFrame) / Math.max(1, durationFrames)
  if (t <= 0 || t >= 1) return null
  const leftPct = -35 + t * 170
  const alpha = Math.max(0, Math.min(1, t < 0.5 ? t * 2 : (1 - t) * 2)) * 0.14
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        borderRadius: 'inherit',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-25%',
          bottom: '-25%',
          left: `${leftPct.toFixed(1)}%`,
          width: '28%',
          transform: 'rotate(18deg)',
          background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${color} 50%, rgba(255,255,255,0) 100%)`,
          opacity: alpha,
        }}
      />
    </div>
  )
}

/**
 * Kompakte Schritt-Pills für Sub-Phasen innerhalb eines Kapitels (vermittelt laufenden Fortschritt).
 */
export function TimelineStepPills({
  current,
  total,
  color,
}: {
  current: number
  total: number
  color: string
}) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      {Array.from({ length: total }, (_, idx) => {
        const isDone = idx < current
        const isActive = idx === current
        return (
          <div
            key={idx}
            style={{
              height: 5,
              width: isActive ? 22 : 8,
              borderRadius: 99,
              background: isActive ? color : isDone ? color : 'rgba(243,241,236,0.16)',
              opacity: isActive ? 1 : isDone ? 0.55 : 0.45,
            }}
          />
        )
      })}
    </div>
  )
}
