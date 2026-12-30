/**
 * Institutionelle Dark-Mode Like-&-Subscribe-&-Bell Animation für alle 3 Longform-Formate.
 * Synchronisiert 1:1 mit dem gesprochenen Mid-Roll-Übergang (z. B. Ende Moat-Kapitel → Cash Machine)
 * oder als dezenter Fallback-Banner. Ruhige Ease-Out-/Spring-Physik, kein Dauer-Pulsieren.
 */
import { AbsoluteFill, Easing, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { oeffentlichSrc } from '../long-bausteine'
import { LONGFORM_KANAL_LOGO } from '../../../lib/youtube/longform/longform-kanal'
import { LONG_MONO, LONG_SANS, LONG_TEXT, mitAlpha } from '../long-look'

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300] as const

function CursorArrow({ x, y, press }: { x: number; y: number; press: number }) {
  return (
    <svg
      width={34}
      height={34}
      viewBox="0 0 24 24"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: `scale(${1 - press * 0.2})`,
        transformOrigin: '4px 2px',
        filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.72))',
        pointerEvents: 'none',
      }}
    >
      <path
        d="M4 2 L4 19 L8.4 15.1 L11.4 21.4 L13.9 20.3 L10.9 14 L17 14 Z"
        fill="#FFFFFF"
        stroke="#0A0A0C"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ThumbsUpIcon({ filled, color }: { filled: boolean; color: string }) {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
      <path
        d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3m7-2V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function BellIcon({ active, color, angleDeg }: { active: boolean; color: string; angleDeg: number }) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      style={{
        display: 'block',
        flexShrink: 0,
        transform: `rotate(${angleDeg}deg)`,
        transformOrigin: '12px 3px',
      }}
    >
      <path
        d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"
        fill={active ? mitAlpha(color, 0.28) : 'none'}
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CheckIcon({ color }: { color: string }) {
  return (
    <svg width={17} height={17} viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
      <path
        d="M20 6L9 17l-5-5"
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function SilentSubscribeBanner({
  durationInFrames,
  kanalName,
  kanalLogoUrl,
  accentColor,
  nextChapterLabel,
  spokenBridge = false,
}: {
  durationInFrames: number
  kanalName: string
  kanalLogoUrl: string | null
  accentColor: string
  nextChapterLabel?: string
  spokenBridge?: boolean
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const safeDur = Math.max(90, durationInFrames)
  const enter = spring({ frame, fps, config: { damping: 22, stiffness: 185, mass: 0.9 } })
  const exitStart = Math.max(0, safeDur - 14)
  const exit = interpolate(frame, [exitStart, safeDur], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const translateY = (1 - enter) * 44 + exit * 20
  const opacity = Math.min(1, enter * 1.45) * (1 - exit)

  // Synchronisierte Klick-Choreografie proportional zur Einblenddauer
  const likeClickFrame = Math.round(safeDur * 0.28)
  const subClickFrame = Math.round(safeDur * 0.56)
  const cursorFadeIn = interpolate(frame, [Math.round(safeDur * 0.14), Math.round(safeDur * 0.20)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const cursorFadeOut = interpolate(frame, [Math.round(safeDur * 0.68), Math.round(safeDur * 0.75)], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const cursorOpacity = cursorFadeIn * cursorFadeOut

  const liked = frame >= likeClickFrame
  const subscribed = frame >= subClickFrame

  const pressAt = (k: number) =>
    interpolate(frame, [k - 3, k, k + 5], [0, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  const likePress = pressAt(likeClickFrame)
  const subPress = pressAt(subClickFrame)

  // Feiner radialer Burst direkt nach dem Like-Klick
  const sparkProgress = interpolate(frame, [likeClickFrame, likeClickFrame + 14], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const sparkOpacity = frame >= likeClickFrame && frame <= likeClickFrame + 15 ? 1 - sparkProgress : 0

  // Dezenter Lichtschweif über dem Subscribe-Button vor dem Klick
  const sheenX = interpolate(frame, [subClickFrame - 24, subClickFrame - 3], [-120, 220], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  // Einmaliger gedämpfter Ring-Impuls direkt nach Subscribe-Klick
  const subRingProgress = interpolate(frame, [subClickFrame, subClickFrame + 18], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const subRingOpacity = frame >= subClickFrame && frame <= subClickFrame + 18 ? (1 - subRingProgress) * 0.55 : 0

  // Gedämpftes Glocken-Klingeln direkt nach Subscribe, klingt bis ~78% komplett ab
  const bellElapsed = Math.max(0, frame - subClickFrame)
  const bellWindow = Math.max(1, Math.round(safeDur * 0.22))
  const bellAngle =
    subscribed && bellElapsed <= bellWindow
      ? Math.sin(bellElapsed * 0.85) * 20 * Math.exp(-bellElapsed / 10)
      : 0

  // Oben einlaufende feine Akzentlinie
  const hairlineScale = interpolate(frame, [2, 22], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  // Koordinaten des Cursors relativ zum Card-Container (660 x 92 px)
  const likeTargetX = 414
  const likeTargetY = 50
  const subTargetX = 562
  const subTargetY = 50
  const cursorX = interpolate(
    frame,
    [
      Math.round(safeDur * 0.14),
      likeClickFrame - 4,
      likeClickFrame + 10,
      subClickFrame - 4,
      Math.round(safeDur * 0.72),
    ],
    [610, likeTargetX, likeTargetX, subTargetX, subTargetX + 26],
    {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  )
  const cursorY = interpolate(
    frame,
    [
      Math.round(safeDur * 0.14),
      likeClickFrame - 4,
      likeClickFrame + 10,
      subClickFrame - 4,
      Math.round(safeDur * 0.72),
    ],
    [102, likeTargetY, likeTargetY, subTargetY, subTargetY + 12],
    {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  )

  const logoSrc = oeffentlichSrc(kanalLogoUrl || LONGFORM_KANAL_LOGO)
  const kickerText = nextChapterLabel || (spokenBridge ? 'NEXT CHAPTER' : 'EQUITY RESEARCH')
  const emerald = '#22C55E'
  const emeraldLight = '#4ADE80'
  const likeColor = liked ? emeraldLight : LONG_TEXT
  const subWidth = subscribed ? 156 : 138

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 50 }}>
      <div
        style={{
          position: 'absolute',
          right: 64,
          bottom: 56,
          width: 660,
          height: 92,
          transform: `translateY(${translateY}px)`,
          opacity,
          borderRadius: 18,
          background: 'linear-gradient(135deg, rgba(16,18,24,0.96) 0%, rgba(10,11,15,0.98) 100%)',
          border: '1px solid rgba(255,255,255,0.12)',
          boxShadow: '0 22px 54px rgba(0,0,0,0.62), 0 0 0 1px rgba(255,255,255,0.03) inset',
          backdropFilter: 'blur(16px)',
          padding: '0 22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          overflow: 'visible',
        }}
      >
        {/* Animierte Top-Hairline in Markenfarbe */}
        <div
          style={{
            position: 'absolute',
            left: 18,
            right: 18,
            top: 0,
            height: 2,
            borderRadius: 2,
            background: `linear-gradient(90deg, ${accentColor} 0%, ${mitAlpha(accentColor, 0.25)} 100%)`,
            transform: `scaleX(${hairlineScale})`,
            transformOrigin: 'left center',
          }}
        />

        {/* Linke Seite: Kanal-Logo, Name & Kicker */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
          {logoSrc ? (
            <Img
              src={logoSrc}
              style={{
                width: 48,
                height: 48,
                borderRadius: 24,
                objectFit: 'cover',
                border: `1.5px solid ${mitAlpha(accentColor, 0.6)}`,
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 24,
                background: 'rgba(255,255,255,0.05)',
                border: `1.5px solid ${mitAlpha(accentColor, 0.72)}`,
                boxShadow: `0 0 22px ${mitAlpha(accentColor, 0.2)}`,
                color: LONG_TEXT,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                letterSpacing: 0.6,
                flexShrink: 0,
              }}
            >
              {(kanalName || 'DM').slice(0, 2).toUpperCase()}
            </div>
          )}

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: LONG_SANS,
                fontWeight: 700,
                fontSize: 20,
                color: LONG_TEXT,
                lineHeight: 1.15,
                letterSpacing: -0.2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {kanalName}
            </div>
            <div
              style={{
                marginTop: 4,
                fontFamily: LONG_MONO,
                fontWeight: 600,
                fontSize: 11,
                color: mitAlpha(accentColor, 0.92),
                letterSpacing: 1.15,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {kickerText}
            </div>
          </div>
        </div>

        {/* Rechte Seite: Like-Pill + Subscribe-Pill + Glocke */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {/* Like Button */}
          <div style={{ position: 'relative' }}>
            {sparkOpacity > 0 &&
              SPARK_ANGLES.map((deg) => {
                const rad = (deg * Math.PI) / 180
                const dist = 16 + sparkProgress * 22
                return (
                  <div
                    key={deg}
                    style={{
                      position: 'absolute',
                      left: 24 + Math.cos(rad) * dist,
                      top: 22 + Math.sin(rad) * dist,
                      width: 4,
                      height: 4,
                      borderRadius: 99,
                      background: emeraldLight,
                      opacity: sparkOpacity,
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                )
              })}
            <div
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: liked ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.07)',
                border: `1px solid ${liked ? 'rgba(74,222,128,0.58)' : 'rgba(255,255,255,0.14)'}`,
                boxShadow: liked ? '0 0 20px rgba(34,197,94,0.2)' : 'none',
                color: likeColor,
                fontFamily: LONG_SANS,
                fontWeight: 700,
                fontSize: 15,
                transform: `scale(${1 - likePress * 0.08 + (liked && frame < likeClickFrame + 9 ? 0.03 : 0)})`,
              }}
            >
              <ThumbsUpIcon filled={liked} color={likeColor} />
              <span>{liked ? 'Liked' : 'Like'}</span>
            </div>
          </div>

          {/* Subscribe Button */}
          <div style={{ position: 'relative' }}>
            {subRingOpacity > 0 && (
              <div
                style={{
                  position: 'absolute',
                  inset: -Math.round(subRingProgress * 12),
                  borderRadius: 999,
                  border: `1.5px solid ${emeraldLight}`,
                  opacity: subRingOpacity,
                  pointerEvents: 'none',
                }}
              />
            )}
            <div
              style={{
                position: 'relative',
                width: subWidth,
                height: 44,
                padding: '0 16px',
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                background: subscribed ? 'rgba(34,197,94,0.16)' : '#E11D48',
                border: `1px solid ${subscribed ? 'rgba(74,222,128,0.62)' : 'rgba(255,255,255,0.12)'}`,
                boxShadow: subscribed ? '0 0 22px rgba(34,197,94,0.22)' : '0 8px 24px rgba(225,29,72,0.38)',
                color: subscribed ? emeraldLight : '#FFFFFF',
                fontFamily: LONG_SANS,
                fontWeight: 800,
                fontSize: 15,
                letterSpacing: -0.1,
                transform: `scale(${1 - subPress * 0.08 + (subscribed && frame < subClickFrame + 9 ? 0.03 : 0)})`,
                overflow: 'hidden',
              }}
            >
              {!subscribed && (
                <div
                  style={{
                    position: 'absolute',
                    top: -12,
                    bottom: -12,
                    left: sheenX,
                    width: 34,
                    transform: 'rotate(22deg)',
                    background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.28), rgba(255,255,255,0))',
                    pointerEvents: 'none',
                  }}
                />
              )}
              {subscribed ? (
                <>
                  <CheckIcon color={emeraldLight} />
                  <span>Subscribed</span>
                  <BellIcon active color={emeraldLight} angleDeg={bellAngle} />
                </>
              ) : (
                <span>Subscribe</span>
              )}
            </div>
          </div>
        </div>

        {/* Gleitender Vektor-Cursor */}
        {cursorOpacity > 0.01 && <CursorArrow x={cursorX} y={cursorY} press={Math.max(likePress, subPress)} />}
      </div>
    </AbsoluteFill>
  )
}
