/** Burggraben: Geschäft, Pfeiler (Karten oder Balken), Scorecard-Spalte, Umsatzmix. Nur Zahlen und Labels, kein KI-Fließtext. */
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { englischOderLeer } from '../../lib/youtube/longform/longform-en'
import { dollarImText, pct } from '../../lib/youtube/longform/longform-format'
import { ermittleForensicTriggerFrame } from '../../lib/youtube/longform/longform-forensic-logik'
import {
  aktiverMonotonerGeoIndex,
  aktiverMonotonerSegmentIndex,
  berechnePfeilerBulletTimings,
  bereinigeAktienklassenImText,
  bereinigeFirmenname,
  ermittleMoatFinanzKarten,
  findeGeoStartFrame,
  findeSegmentStartFrame,
  moatUrteilAusScore,
  type SyncSatzEingabe,
} from '../../lib/youtube/longform/longform-sync'
import { aktiverSatz, ein, satzLaeufe, zaehleText, type SatzLauf, type SzeneProps } from './long-bausteine'
import { LongCompanyLogo } from './LongCompanyLogo'
import { GeografieWeltkarte, GeschaeftArchetyp, SEG_PALETTE, SegmentSankeyAnsicht } from './LongGeschaeftVisuals'
import { feder } from './long-motion'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_RAND_X,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from './long-look'

const SATZ_WEITER = /^(?:allowing|and|or|which)\b/i

function ganzeSaetze(text: string): string[] {
  const roh = text
    .split(/(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
  const saetze: string[] = []
  for (const teil of roh) {
    const letzter = saetze.length > 0 ? saetze[saetze.length - 1] : null
    if (letzter && (SATZ_WEITER.test(teil) || /^[a-z]/.test(teil))) {
      saetze[saetze.length - 1] = `${letzter} ${teil}`
    } else {
      saetze.push(teil)
    }
  }
  return saetze
}

function stichpunkte(begruendung: string, risiko: string): { punkte: string[]; anzahlGrund: number; anzahlRisiko: number } {
  const grund = englischOderLeer(begruendung)
  const risikoText = englischOderLeer(risiko)
  const ausGrund = grund ? ganzeSaetze(grund).slice(0, 2) : []
  const ausRisiko = risikoText ? ganzeSaetze(risikoText).slice(0, Math.max(1, 3 - ausGrund.length)) : []
  const punkte = [...ausGrund, ...ausRisiko].slice(0, 3)
  const anzahlGrund = Math.min(ausGrund.length, punkte.length)
  return {
    punkte,
    anzahlGrund,
    anzahlRisiko: Math.max(0, punkte.length - anzahlGrund),
  }
}

function istKuerzel(name: string): boolean {
  return /^[A-Z][A-Z0-9]{1,7}$/.test(name.trim())
}

function beifuegung(name: string, satz: string): string | null {
  if (!istKuerzel(name)) return null
  const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s*,\\s*([^.]{8,90})`, 'i')
  const m = satz.match(re)
  const g = m?.[1]?.trim().replace(/[.,;]+$/g, '')
  if (!g || /\d/.test(g)) return null
  return g.length > 64 ? `${g.slice(0, 61).trim()}…` : g
}

function glossAusSkript(sp: SzeneProps, name: string): string | null {
  for (const s of sp.p.saetze) {
    const g = beifuegung(name, s.text)
    if (g) return g
  }
  return null
}

function farbeFuerScore(score: number, akzent: string): string {
  if (score >= 7) return LONG_GRUEN
  if (score < 5) return LONG_ROT
  return akzent
}

function Ueberschrift({ titel, unter, frame }: { titel: string; unter?: string | null; frame: number }) {
  return (
    <div style={{ position: 'absolute', left: LONG_RAND_X, top: 92 }}>
      <div style={{ fontFamily: LONG_SERIF, fontSize: 76, color: LONG_TEXT, opacity: ein(frame, 0, 16) }}>{titel}</div>
      {unter ? <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 1, color: LONG_MUTED, marginTop: 10, opacity: ein(frame, 6, 16) }}>{unter}</div> : null}
    </div>
  )
}

function kundenUeberschrift(triggerText: string, branche: string | null | undefined): string {
  const low = `${triggerText} ${branche ?? ''}`.toLowerCase()
  if (/\badvertis/i.test(low)) return 'Advertiser & User Demand'
  if (/\b(merchant|cardholder|card network|payment network|acquirer|interchange|payment processing)\b/i.test(low)) {
    return 'Merchant & Cardholder Flows'
  }
  if (/\b(patient|hospital|clinic|physician|diagnos|health)\b/i.test(low)) return 'Healthcare Provider Demand'
  if (/\b(developer|enterprise|cloud|software|saas|license|cybersecurity|semiconductor)\b/i.test(low)) {
    return 'Enterprise & Cloud Demand'
  }
  if (/\b(shopper|retail|store|subscriber|consumer|member)\b/i.test(low)) return 'Consumer & Member Demand'
  return 'Customer Demand'
}

function kuerzeSauber(text: string, max = 128): string {
  const sauber = bereinigeAktienklassenImText(text).replace(/\s+/g, ' ').trim()
  if (sauber.length <= max) return sauber
  const cut = sauber.slice(0, max - 1)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > 40 ? cut.slice(0, sp) : cut).trim()}…`
}

/** Produktchips = Top-Segmente aus JSON. */
function produktChips(sp: SzeneProps): string[] {
  const segs = sp.p.segmente?.eintraege ?? []
  if (segs.length) {
    return segs
      .filter((e) => e.name.toLowerCase() !== 'other')
      .slice(0, 4)
      .map((e) => e.name)
  }
  return sp.p.branche ? [sp.p.branche.split('·').pop()?.trim() || 'Products'] : ['What they sell']
}

/**
 * Zusammenhängendes 3-Stufen-Wertschöpfungs-Flussdiagramm:
 * Alle 3 Knoten bleiben gleichzeitig sichtbar; der jeweils aktive Knoten leuchtet auf,
 * dazwischen animierte Pfeile mit kontinuierlichem Umsatz-/Margenfluss.
 * Rein typografisch (ohne Logos), ohne doppelten Text in Box 1.
 */
function Geschaeft({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  return <GeschaeftArchetyp sp={sp} lauf={lauf} />
}

function _LegacyGeschaeftUnused({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const frame = local + lauf.from
  const { p } = sp
  const firma = bereinigeFirmenname(p.firmenname)
  const i = aktiverSatz(sp, frame)
  const z = sp.t.saetze[i]
  const satzStart = z ? z.from - sp.block.from : 0
  const geschaeftSaetze = sp.block.saetze.filter((k) => sp.p.saetze[k]?.visual.szene === 'moat_geschaeft')
  const satzDauer = Math.max(30, z?.dauer ?? 90)
  const schritt = Math.max(0, geschaeftSaetze.indexOf(i))

  // Phase 0 -> 1 -> 2 über alle Sätze von moat_geschaeft hinweg sauber synchronisiert
  const phase: 0 | 1 | 2 =
    geschaeftSaetze.length >= 3
      ? schritt === 0
        ? 0
        : schritt === 1
          ? 1
          : 2
      : geschaeftSaetze.length === 2
        ? schritt === 0
          ? frame - satzStart < satzDauer * 0.55
            ? 0
            : 1
          : 2
        : frame - satzStart < satzDauer * 0.34
          ? 0
          : frame - satzStart < satzDauer * 0.68
            ? 1
            : 2

  const akzent = p.varianten.akzent
  const ersteSatzText = p.saetze[geschaeftSaetze[0] ?? i]?.text ?? ''
  const triggerText = ersteSatzText ? kuerzeSauber(ersteSatzText, 128) : `Customers pay ${firma} for core products and services.`
  const headline = kundenUeberschrift(ersteSatzText, p.branche)
  const chips = produktChips(sp)
  const opMargeFakt = p.fakten['km.ebit_marge'] ?? p.fakten['reihe.marge.ebit'] ?? p.fakten['km.netto_marge']
  const bruttoMargeFakt = p.fakten['km.brutto_marge'] ?? p.fakten['reihe.marge.brutto']
  const nettoMargeFakt = p.fakten['km.netto_marge'] ?? p.fakten['reihe.marge.netto']
  const revFakt = p.fakten['reihe.umsatz'] ?? p.fakten['km.umsatz']

  const outputPills = [
    bruttoMargeFakt ? `${bruttoMargeFakt.text} Gross` : null,
    nettoMargeFakt ? `${nettoMargeFakt.text} Net` : null,
  ].filter((x): x is string => Boolean(x))
  if (!outputPills.length) outputPills.push('High-margin scale', 'Free cash flow')

  const nodes = [
    {
      num: '01',
      kicker: 'WHO PAYS',
      color: '#7FB3FF',
      title: headline,
      subtitle: triggerText,
      items: [] as string[],
      metric: null as string | null,
      tickerBadge: null as string | null,
    },
    {
      num: '02',
      kicker: 'CORE PLATFORM',
      color: akzent,
      title: firma,
      subtitle: null as string | null,
      items: chips.slice(0, 3),
      metric: revFakt ? `${dollarImText(revFakt.text, revFakt.wert)} rev` : p.branche ? p.branche.split('·')[0]?.trim() || null : null,
      tickerBadge: p.ticker,
    },
    {
      num: '03',
      kicker: 'VALUE OUTPUT',
      color: LONG_GRUEN,
      title: 'Operating Result',
      subtitle: 'Scalable earnings and durable cash conversion.',
      items: outputPills,
      metric: opMargeFakt ? `${opMargeFakt.text} op. margin` : 'Recurring cash engine',
      tickerBadge: null as string | null,
    },
  ]

  const dashOffset = -(frame * 1.6)
  const dotT1 = (frame % 54) / 54
  const dotT2 = ((frame + 27) % 54) / 54

  return (
    <AbsoluteFill style={{ padding: '110px 100px 80px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: ein(local, 0, 14) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: akzent }}>VALUE CREATION FLOW</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 66, color: LONG_TEXT, marginTop: 8 }}>
            How {firma} Turns Activity Into Profit
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={p.ticker} companyName={firma} logoUrl={p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{p.ticker}</span>
        </div>
      </div>

      {/* 3-Stufen-Flussdiagramm: alle 3 Knoten bleiben dauerhaft sichtbar */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 76, marginTop: 12 }}>
        {nodes.map((node, idx) => {
          const appear = ein(local, idx * 8, 16)
          const isActive = phase === idx
          const alpha = appear * (isActive ? 1 : 0.44)
          return (
            <div
              key={node.num}
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 400,
                background: LONG_PANEL,
                border: `2px solid ${isActive ? node.color : 'rgba(243,241,236,0.10)'}`,
                borderRadius: 24,
                padding: '30px 30px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: alpha,
                transform: `translateY(${(1 - appear) * 20}px) scale(${isActive ? 1.03 : 0.98})`,
                boxShadow: isActive ? `0 22px 60px ${mitAlpha(node.color, 0.18)}` : 'none',
                transition: 'opacity 0.25s, transform 0.25s',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: node.color }}>
                    {node.num} · {node.kicker}
                  </div>
                  {node.tickerBadge ? (
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 14,
                        letterSpacing: 1.5,
                        padding: '4px 10px',
                        borderRadius: 8,
                        background: mitAlpha(node.color, 0.16),
                        border: `1px solid ${mitAlpha(node.color, 0.45)}`,
                        color: node.color,
                      }}
                    >
                      {node.tickerBadge}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 16 }}>
                  {node.tickerBadge ? (
                    <LongCompanyLogo ticker={p.ticker} companyName={firma} logoUrl={p.logoUrl} color={node.color} size={56} variant="hero" />
                  ) : null}
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 38, lineHeight: 1.14, color: LONG_TEXT }}>
                    {node.title}
                  </div>
                </div>

                {node.subtitle ? (
                  <div style={{ fontFamily: LONG_SANS, fontSize: 21, lineHeight: 1.42, color: LONG_MUTED, marginTop: 16 }}>
                    {node.subtitle}
                  </div>
                ) : null}

                {node.items.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 22 }}>
                    {node.items.slice(0, 3).map((item, k) => (
                      <span
                        key={`${item}-${k}`}
                        style={{
                          padding: '8px 14px',
                          borderRadius: 12,
                          background: 'rgba(243,241,236,0.06)',
                          border: `1px solid ${isActive ? mitAlpha(node.color, 0.45) : 'rgba(243,241,236,0.10)'}`,
                          fontFamily: LONG_SANS,
                          fontWeight: 600,
                          fontSize: 19,
                          color: LONG_TEXT,
                        }}
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {node.metric ? (
                <div
                  style={{
                    marginTop: 22,
                    alignSelf: 'flex-start',
                    padding: '10px 18px',
                    borderRadius: 12,
                    background: mitAlpha(node.color, 0.14),
                    border: `1px solid ${mitAlpha(node.color, 0.45)}`,
                    fontFamily: LONG_MONO,
                    fontWeight: 700,
                    fontSize: 20,
                    color: node.color,
                  }}
                >
                  {node.metric}
                </div>
              ) : (
                <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 1.5, color: LONG_MUTED }}>REVENUE TRIGGER</div>
              )}
            </div>
          )
        })}

        {/* Animierte Fluss-Pfeile zwischen Knoten 1->2 und 2->3 */}
        <svg
          width={1720}
          height={140}
          style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
        >
          {/* Pfeil 1 -> 2 */}
          <line x1={526} y1={70} x2={592} y2={70} stroke={akzent} strokeWidth={4} strokeDasharray="8 6" strokeDashoffset={dashOffset} />
          <polygon points="592,62 606,70 592,78" fill={akzent} />
          <circle cx={526 + 66 * dotT1} cy={70} r={6} fill={akzent} />
          <rect x={534} y={24} width={64} height={24} rx={8} fill="#141417" stroke={mitAlpha(akzent, 0.5)} />
          <text x={566} y={41} textAnchor="middle" fill={akzent} fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
            FLOW
          </text>

          {/* Pfeil 2 -> 3 */}
          <line x1={1126} y1={70} x2={1192} y2={70} stroke={LONG_GRUEN} strokeWidth={4} strokeDasharray="8 6" strokeDashoffset={dashOffset} />
          <polygon points="1192,62 1206,70 1192,78" fill={LONG_GRUEN} />
          <circle cx={1126 + 66 * dotT2} cy={70} r={6} fill={LONG_GRUEN} />
          <rect x={1126} y={24} width={78} height={24} rx={8} fill="#141417" stroke={mitAlpha(LONG_GRUEN, 0.5)} />
          <text x={1165} y={41} textAnchor="middle" fill={LONG_GRUEN} fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
            MARGIN
          </text>
        </svg>
      </div>

      {/* Ruhige Fußleiste mit Marge/Fokus-Fortschritt */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '18px 28px',
          borderRadius: 16,
          background: 'rgba(243,241,236,0.03)',
          border: '1px solid rgba(243,241,236,0.08)',
          fontFamily: LONG_MONO,
          fontSize: 16,
          color: LONG_MUTED,
        }}
      >
        <span style={{ color: phase === 0 ? '#7FB3FF' : LONG_MUTED }}>01. CUSTOMER TRIGGERS REVENUE</span>
        <span style={{ color: phase === 1 ? akzent : LONG_MUTED }}>02. {p.ticker} DELIVERS SCALE</span>
        <span style={{ color: phase === 2 ? LONG_GRUEN : LONG_MUTED }}>03. OPERATING PROFIT & CASH</span>
      </div>
    </AbsoluteFill>
  )
}

function RadarChart4Axis({
  pfeiler,
  activeId,
  progress,
  akzent,
  size = 440,
}: {
  pfeiler: { id: string; label: string; score: number }[]
  activeId: string | null
  progress: number
  akzent: string
  size?: number
}) {
  const cx = size / 2
  const cy = size / 2
  const r = size * 0.34
  const ordered = pfeiler.slice(0, 4)
  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]
  const pt = (idx: number, scoreRatio: number) => {
    const a = angles[idx % 4]!
    return { x: cx + Math.cos(a) * r * scoreRatio, y: cy + Math.sin(a) * r * scoreRatio }
  }

  const polyPoints = ordered
    .map((p, idx) => {
      const pos = pt(idx, (Math.max(0, Math.min(10, p.score)) / 10) * progress)
      return `${pos.x.toFixed(1)},${pos.y.toFixed(1)}`
    })
    .join(' ')

  const gridLevels = [0.25, 0.5, 0.75, 1]
  return (
    <div style={{ position: 'relative', width: size + 160, height: size + 90, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: 'visible' }}>
        {gridLevels.map((lvl) => {
          const ring = ordered.map((_, idx) => {
            const q = pt(idx, lvl)
            return `${q.x.toFixed(1)},${q.y.toFixed(1)}`
          })
          return (
            <polygon
              key={lvl}
              points={ring.join(' ')}
              fill="none"
              stroke={lvl === 1 ? 'rgba(243,241,236,0.2)' : 'rgba(243,241,236,0.08)'}
              strokeWidth={lvl === 1 ? 1.5 : 1}
              strokeDasharray={lvl < 1 ? '4 4' : undefined}
            />
          )
        })}

        {ordered.map((p, idx) => {
          const end = pt(idx, 1)
          const an = !activeId || p.id === activeId
          const farbe = farbeFuerScore(p.score, akzent)
          return (
            <line
              key={p.id}
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke={activeId && an ? farbe : 'rgba(243,241,236,0.16)'}
              strokeWidth={activeId && an ? 2.5 : 1}
              opacity={an ? 1 : 0.35}
            />
          )
        })}

        {ordered.length >= 3 ? (
          <polygon
            points={polyPoints}
            fill={mitAlpha(akzent, 0.22)}
            stroke={akzent}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        ) : null}

        {ordered.map((p, idx) => {
          const pos = pt(idx, (Math.max(0, Math.min(10, p.score)) / 10) * progress)
          const an = !activeId || p.id === activeId
          const farbe = farbeFuerScore(p.score, akzent)
          return (
            <g key={`dot-${p.id}`} opacity={an ? 1 : 0.32}>
              {activeId && an ? <circle cx={pos.x} cy={pos.y} r={14} fill={mitAlpha(farbe, 0.24)} /> : null}
              <circle cx={pos.x} cy={pos.y} r={activeId && an ? 8 : 6} fill={farbe} stroke="#0C0C0E" strokeWidth={2} />
            </g>
          )
        })}
      </svg>

      {/* Achsen-Labels außen herum ohne Clipping */}
      {ordered.map((p, idx) => {
        const an = !activeId || p.id === activeId
        const farbe = farbeFuerScore(p.score, akzent)
        const posStyle: React.CSSProperties =
          idx === 0
            ? { top: 0, left: '50%', transform: 'translateX(-50%)', textAlign: 'center' }
            : idx === 1
              ? { right: 0, top: '50%', transform: 'translateY(-50%)', textAlign: 'left' }
              : idx === 2
                ? { bottom: 0, left: '50%', transform: 'translateX(-50%)', textAlign: 'center' }
                : { left: 0, top: '50%', transform: 'translateY(-50%)', textAlign: 'right' }
        return (
          <div
            key={`lbl-${p.id}`}
            style={{
              position: 'absolute',
              ...posStyle,
              maxWidth: 180,
              opacity: an ? 1 : 0.32,
              transition: 'opacity 0.25s',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: activeId && an ? farbe : LONG_MUTED }}>
              {p.label.toUpperCase()}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: activeId && an ? 28 : 22, color: LONG_TEXT, marginTop: 2 }}>
              {p.score}/10
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Pfeiler({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const m = sp.p.moat
  if (!m) return null
  const akzent = sp.p.varianten.akzent
  const idxSatz = aktiverSatz(sp, frame + lauf.from)
  const fokus = sp.p.saetze[idxSatz]!.visual.fokus ?? null
  const maxPillarIdx = lauf.saetze.reduce((best, si) => {
    if (si > idxSatz) return best
    const fId = sp.p.saetze[si]?.visual.fokus ?? null
    const pIdx = fId != null ? m.pfeiler.findIndex((x) => x.id === fId) : -1
    return pIdx > best ? pIdx : best
  }, -1)
  const rawPillarIdx = fokus != null ? m.pfeiler.findIndex((x) => x.id === fokus) : -1
  const effectivePillarIdx = rawPillarIdx >= 0 ? Math.max(rawPillarIdx, maxPillarIdx) : -1
  const effectiveFokus = effectivePillarIdx >= 0 ? m.pfeiler[effectivePillarIdx]!.id : fokus
  const nur = effectivePillarIdx >= 0 ? m.pfeiler[effectivePillarIdx]! : null
  const radarProg = feder(frame, fps, 2)
  const minScore = Math.min(...m.pfeiler.map((x) => x.score))

  if (nur) {
    const farbe = farbeFuerScore(nur.score, akzent)
    const f = ein(frame, 6, 18)
    const { punkte, anzahlGrund, anzahlRisiko } = stichpunkte(nur.begruendung, nur.risiko)
    const laufFromAbs = sp.block.from + lauf.from
    const laufBisAbs = sp.block.from + lauf.bis
    const bulletStarts = berechnePfeilerBulletTimings({
      anzahlGrund,
      anzahlRisiko,
      saetze: lauf.saetze.map((si) => ({
        from: sp.t.saetze[si]!.from,
        bis: sp.t.saetze[si]!.from + sp.t.saetze[si]!.dauer,
        text: sp.p.saetze[si]!.text,
        woerter: sp.t.saetze[si]!.woerter,
      })),
      laufFrom: laufFromAbs,
      laufBis: laufBisAbs,
    })
    let aktivPunkt = 0
    for (let pk = 0; pk < bulletStarts.length; pk++) {
      if (frame >= bulletStarts[pk]!) aktivPunkt = pk
    }
    return (
      <AbsoluteFill style={{ padding: '92px 96px 68px', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 56 }}>
          {/* Links: 4-Achsen-Radar mit aktiver Säule */}
          <div style={{ flex: '0 0 46%', display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: ein(frame, 0, 12) }}>
            <RadarChart4Axis pfeiler={m.pfeiler} activeId={nur.id} progress={radarProg} akzent={akzent} size={420} />
          </div>

          {/* Rechts: Detail-Karte für die gerade besprochene Säule */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              background: LONG_PANEL,
              borderRadius: 28,
              padding: '38px 42px',
              border: `2px solid ${mitAlpha(farbe, 0.55)}`,
              boxShadow: `0 24px 64px ${mitAlpha(farbe, 0.14)}`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={farbe} size={34} variant="badge" />
                <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: farbe }}>4-PILLAR ECONOMIC MOAT</div>
              </div>
              {nur.score === minScore && minScore <= 8 ? (
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, padding: '5px 12px', borderRadius: 999, background: mitAlpha(farbe, 0.16), color: farbe }}>
                  KEY LIMITATION
                </span>
              ) : null}
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, marginTop: 10, lineHeight: 1.05 }}>{nur.label}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginTop: 18 }}>
              <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 112, color: farbe, lineHeight: 0.9 }}>{nur.score}</span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 28, color: LONG_MUTED }}>/ 10</span>
            </div>
            <div style={{ marginTop: 22, height: 10, width: '100%', borderRadius: 5, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
              <div style={{ width: `${nur.score * 10 * f}%`, height: '100%', borderRadius: 5, background: farbe }} />
            </div>

            {punkte.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 28 }}>
                {punkte.map((zeile, pk) => {
                  const startP = bulletStarts[pk] ?? pk * 30
                  const reveal = ein(frame, startP, 12)
                  const isCur = pk === aktivPunkt
                  const isRisiko = pk >= anzahlGrund
                  return (
                    <div
                      key={`${nur.id}-${pk}`}
                      style={{
                        display: 'flex',
                        gap: 14,
                        alignItems: 'flex-start',
                        opacity: reveal * (punkte.length > 1 && !isCur && frame > startP + 12 ? 0.68 : 1),
                        transform: `translateY(${(1 - reveal) * 12}px)`,
                      }}
                    >
                      <div
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          background: isRisiko && nur.score <= 8 ? akzent : farbe,
                          marginTop: 12,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ fontFamily: LONG_SANS, fontSize: 25, lineHeight: 1.35, color: LONG_TEXT }}>{zeile}</div>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  const hatFokus = effectiveFokus != null && m.pfeiler.some((x) => x.id === effectiveFokus)
  const urteilClean = moatUrteilAusScore(m.score)
  return (
    <AbsoluteFill style={{ padding: '92px 96px 68px', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 56 }}>
        {/* Links: 4-Achsen-Radar-Chart + Gesamturteil */}
        <div style={{ flex: '0 0 46%', display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: ein(frame, 0, 14) }}>
          <RadarChart4Axis pfeiler={m.pfeiler} activeId={hatFokus ? effectiveFokus : null} progress={radarProg} akzent={akzent} size={410} />
          <div
            style={{
              marginTop: 14,
              padding: '10px 22px',
              borderRadius: 999,
              background: mitAlpha(farbeFuerScore(m.score, akzent), 0.16),
              border: `1.5px solid ${mitAlpha(farbeFuerScore(m.score, akzent), 0.5)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: 2,
              color: farbeFuerScore(m.score, akzent),
            }}
          >
            {urteilClean} · {m.score} / 10
          </div>
        </div>

        {/* Rechts: 4 vertikale Score-Säulen + Detail-Zeilen */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: akzent }}>4-PILLAR ECONOMIC MOAT</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6, marginBottom: 32 }}>
            Pillar Breakdown
          </div>

          {/* 4 vertikale Säulen */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, m.pfeiler.length)}, 1fr)`, gap: 18, alignItems: 'end', height: 340, paddingBottom: 16 }}>
            {m.pfeiler.map((x, k) => {
              const barF = ein(frame, 10 + k * 8, 20)
              const aktiv = !hatFokus || x.id === effectiveFokus
              const farbe = farbeFuerScore(x.score, akzent)
              const barH = Math.round((x.score / 10) * 230 * barF)
              return (
                <div
                  key={x.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    height: '100%',
                    justifyContent: 'flex-end',
                    opacity: aktiv ? 1 : 0.34,
                  }}
                >
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: farbe, marginBottom: 10 }}>
                    {x.score}<span style={{ fontSize: 18, color: LONG_MUTED }}>/10</span>
                  </div>
                  <div style={{ width: '72%', height: 230, borderRadius: 14, background: 'rgba(243,241,236,0.06)', display: 'flex', alignItems: 'flex-end', overflow: 'hidden', border: `1px solid ${mitAlpha(farbe, 0.35)}` }}>
                    <div style={{ width: '100%', height: barH, background: farbe, borderRadius: 12 }} />
                  </div>
                  <div style={{ marginTop: 14, fontFamily: LONG_SANS, fontWeight: 700, fontSize: 17, color: LONG_TEXT, textAlign: 'center', lineHeight: 1.2 }}>
                    {x.label}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  )
}

/** Radar + Moat-Gesamtbewertung (moat_scorecard). */
function Scorecard({ sp }: { sp: SzeneProps }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const m = sp.p.moat
  if (!m?.pfeiler.length) return null
  const akzent = sp.p.varianten.akzent
  const radarProg = feder(frame, fps, 4)
  const urteil = moatUrteilAusScore(m.score)
  const badgeColor = farbeFuerScore(m.score, akzent)

  return (
    <AbsoluteFill style={{ padding: '92px 96px 68px', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 56 }}>
        <div style={{ flex: '0 0 46%', display: 'flex', justifyContent: 'center', opacity: ein(frame, 0, 14) }}>
          <RadarChart4Axis pfeiler={m.pfeiler} activeId={null} progress={radarProg} akzent={akzent} size={420} />
        </div>
        <div style={{ flex: 1, minWidth: 0, background: LONG_PANEL, borderRadius: 28, padding: '38px 44px', border: `1px solid ${LONG_LINIE}`, opacity: ein(frame, 4, 16) }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={badgeColor} size={58} variant="hero" />
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: badgeColor }}>MOAT VERDICT · {sp.p.ticker}</div>
                <div style={{ fontFamily: LONG_SERIF, fontSize: 56, color: LONG_TEXT, marginTop: 4 }}>{urteil}</div>
              </div>
            </div>
            <div
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                border: `5px solid ${badgeColor}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: 56,
                color: LONG_TEXT,
              }}
            >
              {m.score}
            </div>
          </div>
          {m.pfeiler.map((p, k) => {
            const f = feder(frame, fps, 8 + k * 4)
            return (
              <div key={p.id} style={{ marginBottom: 22, opacity: ein(frame, 6 + k * 5, 10) }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_SANS, fontWeight: 600, fontSize: 25, color: LONG_TEXT, marginBottom: 8 }}>
                  <span>{p.label}</span>
                  <span style={{ fontFamily: LONG_MONO, color: LONG_MUTED }}>{p.score} / 10</span>
                </div>
                <div style={{ height: 11, borderRadius: 6, background: 'rgba(243,241,236,0.08)' }}>
                  <div style={{ width: `${p.score * 10 * f}%`, height: '100%', borderRadius: 6, background: farbeFuerScore(p.score, akzent) }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}

function Finanzen({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const frameAbs = sp.block.from + lauf.from + frame
  const akzent = sp.p.varianten.akzent

  const alleFinanzIndices = sp.p.saetze
    .map((s, si) => ({ s, si }))
    .filter(
      ({ s }) =>
        s.abschnittId === sp.block.abschnittId &&
        (s.visual.szene === 'moat_finanzen' || s.faktIds.some((id) => id.startsWith('km.'))),
    )
    .map(({ si }) => si)

  const syncSaetze: SyncSatzEingabe[] = (alleFinanzIndices.length ? alleFinanzIndices : lauf.saetze).map((si) => {
    const s = sp.p.saetze[si]!
    const z = sp.t.saetze[si]!
    return {
      index: si,
      text: s.text,
      faktIds: s.faktIds,
      fokus: s.visual.fokus ?? null,
      from: z.from,
      bis: z.from + z.dauer,
      woerter: z.woerter,
    }
  })

  const { karten, aktivIdx } = ermittleMoatFinanzKarten({
    saetze: syncSaetze,
    fakten: sp.p.fakten,
    frameAbs,
  })
  if (!karten.length) return null

  const cols = karten.length <= 2 ? karten.length : karten.length === 4 ? 2 : 3
  return (
    <AbsoluteFill style={{ padding: '110px 100px 80px', justifyContent: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 42, opacity: ein(frame, 0, 14) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: akzent }}>FINANCIAL MOAT EVIDENCE</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, marginTop: 8 }}>
            The Numbers Behind the Moat
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{sp.p.ticker}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 28, alignItems: 'stretch' }}>
        {karten.map((k, idx) => {
          const isAct = aktivIdx === idx
          const alreadySeen = frameAbs >= k.startFrame
          const countProg = alreadySeen ? ein(frameAbs, k.startFrame, 12) : 1
          const cardIn = ein(frame, idx * 4, 14)
          const col = idx === 1 ? '#6FD39A' : idx === 2 ? '#7FB3FF' : akzent
          const barPct = k.wert != null && k.text.includes('%') ? Math.max(0, Math.min(100, Math.abs(k.wert))) : null

          return (
            <div
              key={k.id}
              style={{
                background: LONG_PANEL,
                borderRadius: 26,
                padding: '38px 36px',
                border: `2px solid ${isAct ? col : 'rgba(243,241,236,0.10)'}`,
                boxShadow: isAct ? `0 24px 64px ${mitAlpha(col, 0.18)}` : 'none',
                opacity: cardIn * (isAct ? 1 : alreadySeen ? 0.62 : 0.38),
                transform: `translateY(${(1 - cardIn) * 20}px) scale(${isAct ? 1.03 : 0.99})`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: 270,
              }}
            >
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: isAct ? col : LONG_MUTED }}>
                  {k.label.toUpperCase()}
                </div>
                <div
                  style={{
                    marginTop: 22,
                    fontFamily: LONG_DISPLAY,
                    fontWeight: 900,
                    fontSize: k.text.length > 9 ? 64 : 84,
                    lineHeight: 0.95,
                    color: isAct ? col : LONG_TEXT,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {alreadySeen ? zaehleText(k.text, countProg) : k.text}
                </div>
              </div>

              {barPct != null ? (
                <div style={{ marginTop: 28, height: 10, borderRadius: 5, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${barPct * (alreadySeen ? countProg : 1)}%`,
                      height: '100%',
                      borderRadius: 5,
                      background: isAct ? col : 'rgba(243,241,236,0.28)',
                    }}
                  />
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

function SegmentKarte({
  eintrag,
  gloss,
  beispiel,
  menge,
  modus,
  fort,
  akzent,
  nurBeispiel,
  filingInsight,
}: {
  eintrag: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null }
  gloss: string | null
  beispiel: string | null
  menge: number
  modus: 'share' | 'marge' | 'wachstum'
  fort: number
  akzent: string
  /** Beispielsatz ohne Share — Zahl noch nicht betonen. */
  nurBeispiel?: boolean
  /** Verifizierter Forensic-Filing-Insight für dieses Segment. */
  filingInsight?: { direction: 'gegenwind' | 'rueckenwind'; calloutText: string; alpha: number } | null
}) {
  if (menge <= 0.02) return null
  const zeile = beispiel || gloss
  return (
    <div
      style={{
        width: '100%',
        padding: '32px 34px',
        borderRadius: 24,
        background: 'rgba(20,20,23,0.96)',
        border: `1.5px solid ${mitAlpha(akzent, 0.5)}`,
        opacity: menge,
        transform: `translateX(${(1 - menge) * 24}px)`,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: akzent }}>{eintrag.name.toUpperCase()}</div>
      {zeile ? (
        <div style={{ marginTop: 14, fontFamily: LONG_SERIF, fontSize: 28, lineHeight: 1.3, color: LONG_TEXT }}>{zeile}</div>
      ) : null}
      {!nurBeispiel ? (
        <SegmentZeile label="Share" text={pct(eintrag.anteilPct)} breite={eintrag.anteilPct} laut={modus === 'share'} fort={fort} akzent={akzent} />
      ) : (
        <div style={{ marginTop: 24, fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>IN PRACTICE</div>
      )}
      {!nurBeispiel && eintrag.margePct != null ? (
        <SegmentZeile
          label="Operating margin"
          text={pct(eintrag.margePct)}
          breite={Math.min(100, (eintrag.margePct / Math.max(40, eintrag.margePct)) * 100)}
          laut={modus === 'marge'}
          fort={fort}
          akzent={eintrag.margePct >= 15 ? LONG_GRUEN : akzent}
        />
      ) : null}
      {!nurBeispiel && eintrag.wachstumPct != null ? (
        <div style={{ marginTop: 20, opacity: modus === 'wachstum' ? 1 : 0.65 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>REVENUE VS LAST YEAR</div>
          <div
            style={{
              marginTop: 6,
              fontFamily: LONG_DISPLAY,
              fontWeight: 800,
              fontSize: modus === 'wachstum' ? 56 : 28,
              color: eintrag.wachstumPct >= 0 ? LONG_GRUEN : LONG_ROT,
            }}
          >
            {eintrag.wachstumPct >= 0 ? '▲ ' : '▼ '}
            {modus === 'wachstum' ? zaehleText(pct(eintrag.wachstumPct, { vorzeichen: true }), fort) : pct(eintrag.wachstumPct, { vorzeichen: true })}
          </div>
        </div>
      ) : null}
      {filingInsight && filingInsight.alpha > 0.01 ? (
        <div
          style={{
            marginTop: 22,
            paddingTop: 14,
            borderTop: '1px solid rgba(255,255,255,0.08)',
            opacity: filingInsight.alpha,
          }}
        >
          <div
            style={{
              background: 'rgba(255,255,255,0.04)',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.06)',
              borderLeft: `3px solid ${filingInsight.direction === 'gegenwind' ? '#F59E0B' : LONG_GRUEN}`,
              padding: '10px 14px',
            }}
          >
            <div
              style={{
                fontFamily: LONG_MONO,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 1.8,
                color: filingInsight.direction === 'gegenwind' ? '#F59E0B' : LONG_GRUEN,
              }}
            >
              FILING INSIGHT
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 18, lineHeight: 1.32, color: LONG_TEXT, marginTop: 4 }}>
              {filingInsight.calloutText}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function holeGeografien(sp: SzeneProps): { name: string; anteilPct: number }[] {
  if (sp.p.geografien?.eintraege?.length) {
    return sp.p.geografien.eintraege.map((g) => ({ name: g.name, anteilPct: g.anteilPct }))
  }
  const ausFakten: { idx: number; name: string; anteilPct: number }[] = []
  for (const [id, f] of Object.entries(sp.p.fakten)) {
    const m = /^geo\.(\d+)$/.exec(id)
    if (!m || f.wert == null) continue
    ausFakten.push({
      idx: Number(m[1]),
      name: f.label.replace(/^Region share:\s*/i, '').trim(),
      anteilPct: f.wert,
    })
  }
  return ausFakten.sort((a, b) => a.idx - b.idx).map(({ name, anteilPct }) => ({ name, anteilPct }))
}

function expliziterGeoFallbackIdx(sp: SzeneProps, satzIndex: number, geos: { name: string; anteilPct: number }[]): number | null {
  const s = sp.p.saetze[satzIndex]
  if (!s || !geos.length) return null
  const geoFakten = s.faktIds.map((id) => /^geo\.(\d+)/.exec(id)?.[1]).filter((x): x is string => Boolean(x))
  // Nur eindeutigen Einzel-Fakt als Fallback verwenden, niemals bei Multi-Regionen-Aufzählung
  if (geoFakten.length === 1) return Number(geoFakten[0])
  const fokus = s.visual.fokus?.trim().toLowerCase() ?? ''
  const mf = /^geo\.(\d+)/.exec(fokus)
  if (mf) return Number(mf[1])
  const exact = geos.findIndex((g) => g.name.toLowerCase() === fokus)
  return exact >= 0 ? exact : null
}

function GeografieAnsicht({
  sp,
  geos,
  aktivIdx,
  local,
  frame,
  akzent,
}: {
  sp: SzeneProps
  geos: { name: string; anteilPct: number }[]
  aktivIdx: number | null
  local: number
  frame: number
  akzent: string
}) {
  return (
    <GeografieWeltkarte
      sp={sp}
      geos={geos}
      aktivIdx={aktivIdx}
      local={local}
      frame={frame}
      akzent={akzent}
    />
  )
}

function _LegacyGeografieUnused({
  sp,
  geos,
  aktivIdx,
  local,
  frame,
  akzent,
}: {
  sp: SzeneProps
  geos: { name: string; anteilPct: number }[]
  aktivIdx: number | null
  local: number
  frame: number
  akzent: string
}) {
  const grow = ein(local, 0, 18)
  const total = geos.reduce((s, x) => s + x.anteilPct, 0) || 100
  const cols = geos.length <= 2 ? 2 : geos.length === 3 ? 3 : 2

  return (
    <AbsoluteFill style={{ padding: '96px 100px 64px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 38, opacity: ein(local, 0, 12) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: akzent }}>
            GEOGRAPHIC DISTRIBUTION{sp.p.segmente?.jahr ? ` · FISCAL ${sp.p.segmente.jahr}` : ''}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 68, color: LONG_TEXT, marginTop: 8 }}>
            Where the Revenue Comes From
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{sp.p.ticker}</span>
        </div>
      </div>

      {/* Horizontaler Weltregionen-Stacked-Bar */}
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: 82,
          borderRadius: 20,
          overflow: 'hidden',
          background: 'rgba(243,241,236,0.06)',
          border: '1px solid rgba(243,241,236,0.12)',
          marginBottom: 40,
        }}
      >
        {geos.map((g, k) => {
          const col = SEG_PALETTE[k % SEG_PALETTE.length]!
          const isAct = aktivIdx == null || aktivIdx === k
          return (
            <div
              key={g.name}
              style={{
                width: `${(g.anteilPct / total) * 100 * grow}%`,
                height: '100%',
                background: col,
                opacity: isAct ? 1 : 0.3,
                borderRight: k < geos.length - 1 ? '3px solid #0C0C0E' : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                transition: 'opacity 0.25s',
              }}
            >
              {g.anteilPct >= 10 && grow > 0.65 ? (
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: g.anteilPct >= 14 ? 22 : 18, color: '#0C0C0E', whiteSpace: 'nowrap' }}>
                  {pct(g.anteilPct)}
                </span>
              ) : null}
            </div>
          )
        })}
      </div>

      {/* Welt-Regionen-Cards mit dynamischem Highlight der jeweils genannten Region */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 28, flex: 1, alignContent: 'start' }}>
        {geos.map((g, k) => {
          const col = SEG_PALETTE[k % SEG_PALETTE.length]!
          const an = aktivIdx === k
          const dimmed = aktivIdx != null && !an
          const barW = Math.max(0, Math.min(100, g.anteilPct)) * grow
          return (
            <div
              key={g.name}
              style={{
                background: LONG_PANEL,
                border: `2px solid ${an ? col : 'rgba(243,241,236,0.10)'}`,
                borderRadius: 24,
                padding: '28px 32px',
                opacity: dimmed ? 0.34 : ein(frame, 4 + k * 4, 14),
                transform: `scale(${an ? 1.02 : 1})`,
                boxShadow: an ? `0 20px 52px ${mitAlpha(col, 0.18)}` : 'none',
                transition: 'opacity 0.25s, transform 0.25s, border-color 0.25s',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 16, height: 16, borderRadius: 5, background: col, flexShrink: 0 }} />
                  <span style={{ fontFamily: LONG_SERIF, fontSize: 36, color: LONG_TEXT }}>{g.name}</span>
                </div>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: an ? 58 : 48, color: an ? col : LONG_TEXT, whiteSpace: 'nowrap' }}>
                  {pct(g.anteilPct)}
                </span>
              </div>

              <div style={{ marginTop: 22, height: 14, borderRadius: 7, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                <div style={{ width: `${barW}%`, height: '100%', borderRadius: 7, background: col }} />
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

function istSegmentBeispielSatz(sp: SzeneProps, satzIndex: number): boolean {
  const s = sp.p.saetze[satzIndex]!
  if (s.visual.szene !== 'moat_segmente') return false
  if (s.faktIds.some((id) => id.startsWith('geo.')) || (s.visual.fokus ?? '').startsWith('geo')) return false
  return !s.faktIds.some((id) => id === 'seg.other' || /^seg\.\d+/.test(id))
}

function segmentBeispielText(sp: SzeneProps, satzIndex: number): string | null {
  if (istSegmentBeispielSatz(sp, satzIndex)) {
    const t = sp.p.saetze[satzIndex]!.text.trim()
    return t.length > 120 ? `${t.slice(0, 117).trim()}…` : t
  }
  const pos = sp.block.saetze.indexOf(satzIndex)
  if (pos > 0) {
    const vor = sp.block.saetze[pos - 1]!
    if (istSegmentBeispielSatz(sp, vor)) {
      const t = sp.p.saetze[vor]!.text.trim()
      return t.length > 120 ? `${t.slice(0, 117).trim()}…` : t
    }
  }
  return null
}

function segmentIndexMitBeispiel(sp: SzeneProps, satzIndex: number, namen: string[]): number | null {
  const direkt = segmentIndex(sp, satzIndex, namen)
  if (direkt != null) return direkt
  if (!istSegmentBeispielSatz(sp, satzIndex)) return null
  const pos = sp.block.saetze.indexOf(satzIndex)
  const next = pos >= 0 ? sp.block.saetze[pos + 1] : undefined
  if (next == null) return null
  return segmentIndex(sp, next, namen)
}

function segmentIndex(sp: SzeneProps, satzIndex: number, namen: string[]): number | null {
  const s = sp.p.saetze[satzIndex]!
  for (const id of s.faktIds) {
    if (id === 'seg.other' || id.startsWith('seg.other.')) {
      const o = namen.findIndex((n) => n.toLowerCase() === 'other')
      if (o >= 0) return o
    }
    const m = /^seg\.(\d+)/.exec(id)
    if (m) return Number(m[1])
  }
  const fokus = s.visual.fokus?.trim().toLowerCase()
  if (!fokus) return null
  const alsId = /^seg\.(\d+)/.exec(fokus)
  if (alsId) return Number(alsId[1])
  if (/^\d+$/.test(fokus)) return Number(fokus)
  const name = namen.findIndex((n) => n.toLowerCase() === fokus)
  return name >= 0 ? name : null
}

function Segmente({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const { fps } = useVideoConfig()
  const frame = local + lauf.from
  const frameAbs = sp.block.from + frame
  const seg = sp.p.segmente
  const geos = holeGeografien(sp)
  const akzent = sp.p.varianten.akzent
  const firma = bereinigeFirmenname(sp.p.firmenname)
  const i = aktiverSatz(sp, frame)
  const z = sp.t.saetze[i]!
  const aktuellerSatz = sp.p.saetze[i]!
  const satzStart = z.from - sp.block.from

  // Exakter Audio-zu-Visuell-Switch per ElevenLabs Word-Timestamps (nie vor Ende des letzten Segment-Satzes!)
  const laufSaetze: SyncSatzEingabe[] = lauf.saetze.map((si) => {
    const st = sp.p.saetze[si]!
    const tz = sp.t.saetze[si]!
    return {
      index: si,
      text: st.text,
      faktIds: st.faktIds,
      fokus: st.visual.fokus ?? null,
      from: tz.from,
      bis: tz.from + tz.dauer,
      woerter: tz.woerter,
    }
  })
  const geoStartFrame = findeGeoStartFrame({
    saetze: laufSaetze,
    segmente: seg?.eintraege ?? [],
    geos,
  })
  const zeigeGeo =
    geos.length >= 2 &&
    ((geoStartFrame != null && frameAbs >= geoStartFrame) || seg?.art === 'geo' || (!seg && geos.length >= 2))

  if (zeigeGeo) {
    const geoLocal = geoStartFrame != null ? Math.max(0, frameAbs - geoStartFrame) : local
    const aktivGeo = aktiverMonotonerGeoIndex({
      saetze: laufSaetze,
      frameAbs,
      geos,
      geoStartFrame,
      fallbackFuerSatz: (si) => expliziterGeoFallbackIdx(sp, si, geos),
    })
    return <GeografieAnsicht sp={sp} geos={geos} aktivIdx={aktivGeo} local={geoLocal} frame={frame} akzent={akzent} />
  }

  if (!seg) return null
  const namen = seg.eintraege.map((e) => e.name)
  const idx = aktiverMonotonerSegmentIndex({
    saetze: laufSaetze,
    frameAbs,
    segmente: seg.eintraege,
    fallbackFuerSatz: (si) => segmentIndexMitBeispiel(sp, si, namen),
  })
  const aktiv = idx != null ? seg.eintraege[idx] : null
  const segAktivSeitAbs =
    idx != null
      ? findeSegmentStartFrame({
          saetze: laufSaetze,
          targetIdx: idx,
          segmente: seg.eintraege,
          fallbackFuerSatz: (si) => segmentIndexMitBeispiel(sp, si, namen),
        })
      : null
  const segAktivSeit = segAktivSeitAbs != null ? segAktivSeitAbs - sp.block.from : satzStart
  const fokusId = aktuellerSatz.visual.fokus ?? ''
  const gesprochen = aktuellerSatz.faktIds.find((id) => id.startsWith('seg.')) ?? (fokusId.startsWith('seg.') ? fokusId : '')
  const modus: 'share' | 'marge' | 'wachstum' | null = gesprochen.endsWith('.marge')
    ? 'marge'
    : gesprochen.endsWith('.wachstum')
      ? 'wachstum'
      : aktiv
        ? 'share'
        : null
  const fort = idx != null ? feder(frame, fps, segAktivSeit + 4) : 0
  const flug = ein(frame - segAktivSeit, 0, 14)
  const vorgaenger = (() => {
    const pos = sp.block.saetze.indexOf(i)
    if (pos <= 0) return null
    const vor = sp.block.saetze[pos - 1]!
    if (sp.p.saetze[vor]!.visual.szene !== 'moat_segmente') return null
    const alt = segmentIndexMitBeispiel(sp, vor, namen)
    return alt != null && alt !== idx ? alt : null
  })()
  const gewachsen = ein(local, 6, 18)
  const karte = aktiv && modus ? aktiv : vorgaenger != null ? seg.eintraege[vorgaenger] ?? null : null
  const karteMenge = aktiv && modus ? flug : vorgaenger != null ? 1 - flug : 0
  const hatRechteSpalte = Boolean(karte && karteMenge > 0.02)
  const segInsight = sp.p.forensicInsights?.segmentInsight ?? null
  const filingInsight = (() => {
    if (!segInsight || !karte) return null
    if (karte.name.trim().toLowerCase() !== segInsight.segmentName.trim().toLowerCase()) return null
    const triggerSaetze = laufSaetze.filter((ls) => segAktivSeitAbs == null || ls.from >= segAktivSeitAbs - 2)
    const calloutKeywords = segInsight.calloutText
      .split(/[^a-zA-Z0-9]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 5)
      .slice(0, 4)
    const triggerAbs = ermittleForensicTriggerFrame({
      saetze: triggerSaetze,
      keywords: [...calloutKeywords, segInsight.segmentName.toLowerCase()],
      fallbackFrame: segAktivSeitAbs != null ? segAktivSeitAbs + 6 : satzStart + sp.block.from,
    })
    if (triggerAbs == null || frameAbs < triggerAbs) return null
    return {
      direction: segInsight.direction,
      calloutText: segInsight.calloutText,
      alpha: ein(frameAbs - triggerAbs, 0, 12),
    }
  })()

  return (
    <SegmentSankeyAnsicht
      sp={sp}
      seg={seg}
      idx={idx}
      aktiv={aktiv}
      modus={modus}
      fort={fort}
      gewachsen={gewachsen}
      karte={karte}
      karteMenge={karteMenge}
      filingInsight={filingInsight}
      local={local}
      frame={frame}
      akzent={akzent}
    />
  )
}

function _LegacySegmenteUnused(opts: {
  sp: SzeneProps
  seg: { jahr: number | null; eintraege: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null }[] }
  akzent: string
  firma: string
  local: number
  frame: number
  gewachsen: number
  aktiv: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null } | null
  idx: number | null
  hatRechteSpalte: boolean
  karte: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null } | null
  karteMenge: number
  modus: 'share' | 'marge' | 'wachstum' | null
  fort: number
  filingInsight: { direction: 'gegenwind' | 'rueckenwind'; calloutText: string; alpha: number } | null
}) {
  const { sp, seg, akzent, firma, local, frame, gewachsen, aktiv, idx, hatRechteSpalte, karte, karteMenge, modus, fort, filingInsight } = opts
  return (
    <AbsoluteFill style={{ padding: '86px 100px 64px', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30, opacity: ein(local, 0, 14) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: akzent }}>
            REVENUE MIX{seg.jahr ? ` · FISCAL ${seg.jahr}` : ''}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 66, color: LONG_TEXT, marginTop: 6 }}>
            What {firma} Actually Sells
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{sp.p.ticker}</span>
        </div>
      </div>

      {/* Sauberes 2-Spalten-Layout ohne Überlappung: 58 % Balken+Legende | 36px gap | 39 % Detail-Karte */}
      <div style={{ display: 'flex', gap: 36, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
        <div style={{ flex: hatRechteSpalte ? '0 0 58%' : '1 1 100%', minWidth: 0 }}>
          {/* Horizontaler Stacked Bar */}
          <div
            style={{
              height: 86,
              borderRadius: 18,
              overflow: 'hidden',
              display: 'flex',
              background: 'rgba(243,241,236,0.05)',
              border: '1px solid rgba(243,241,236,0.1)',
            }}
          >
            {seg.eintraege.map((s, k) => {
              const w = s.anteilPct * gewachsen
              const col = SEG_PALETTE[k % SEG_PALETTE.length]!
              const isMuted = aktiv != null && k !== idx
              return (
                <div
                  key={s.name}
                  style={{
                    width: `${w}%`,
                    height: '100%',
                    background: col,
                    opacity: isMuted ? 0.3 : 1,
                    borderRight: k < seg.eintraege.length - 1 ? '2px solid #0C0C0E' : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    transition: 'opacity 0.25s',
                  }}
                >
                  {s.anteilPct >= 10 && gewachsen > 0.7 ? (
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: s.anteilPct >= 14 ? 20 : 17, color: '#0C0C0E', whiteSpace: 'nowrap' }}>
                      {pct(s.anteilPct)}
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>

          {/* Saubere Legende darunter, ohne Kollision */}
          <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {seg.eintraege.map((s, k) => {
              const an = aktiv != null && k === idx
              const col = SEG_PALETTE[k % SEG_PALETTE.length]!
              return (
                <div
                  key={s.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    padding: '10px 16px',
                    borderRadius: 14,
                    background: an ? 'rgba(243,241,236,0.07)' : 'rgba(243,241,236,0.025)',
                    border: `1.5px solid ${an ? col : 'rgba(243,241,236,0.06)'}`,
                    opacity: aktiv && !an ? 0.42 : ein(frame, 8 + k * 3, 10),
                  }}
                >
                  <div style={{ width: 14, height: 14, borderRadius: 4, background: col, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0, fontFamily: LONG_SANS, fontWeight: an ? 800 : 600, fontSize: an ? 28 : 23, color: LONG_TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.name}
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: an ? 34 : 24, color: an ? col : LONG_TEXT, whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {pct(s.anteilPct)}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Rechte Detail-Karte im Flow (nie überlappend) */}
        {hatRechteSpalte && karte ? (
          <div style={{ flex: '0 0 39%', minWidth: 0 }}>
            <SegmentKarte
              eintrag={karte}
              gloss={glossAusSkript(sp, karte.name)}
              beispiel={null}
              menge={karteMenge}
              modus={aktiv && modus ? modus : 'share'}
              fort={aktiv ? fort : 1}
              akzent={akzent}
              nurBeispiel={false}
              filingInsight={filingInsight}
            />
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  )
}

function SegmentZeile({
  label,
  text,
  breite,
  laut,
  fort,
  akzent,
}: {
  label: string
  text: string
  breite: number
  laut: boolean
  fort: number
  akzent: string
}) {
  return (
    <div style={{ marginTop: 18, opacity: laut ? 1 : 0.55 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>
        <span>{label.toUpperCase()}</span>
        <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: laut ? 88 : 28, color: LONG_TEXT, letterSpacing: 0 }}>
          {laut ? zaehleText(text, fort) : text}
        </span>
      </div>
      <div style={{ marginTop: 8, height: laut ? 12 : 6, borderRadius: 6, background: 'rgba(243,241,236,0.08)' }}>
        <div style={{ width: `${Math.max(0, Math.min(100, breite)) * (laut ? fort : 1)}%`, height: '100%', borderRadius: 6, background: akzent }} />
      </div>
    </div>
  )
}

export function LongMoat(sp: SzeneProps) {
  const frame = useCurrentFrame()
  const laeufe = satzLaeufe(sp)
  let lauf = laeufe[0]
  for (const l of laeufe) if (frame >= l.from) lauf = l
  if (!lauf) return null
  const idx = aktiverSatz(sp, frame)
  const satz = sp.p.saetze[idx]
  const zahl = satz?.faktIds.some((id) => id.startsWith('km.')) === true || lauf.szene === 'moat_finanzen'
  const szene = zahl ? 'moat_finanzen' : lauf.szene
  let gezeigt: SatzLauf = lauf
  if (szene === 'moat_finanzen' && lauf.szene !== 'moat_finanzen') {
    const finSaetze = lauf.saetze.filter(
      (si) => sp.p.saetze[si]?.visual.szene === 'moat_finanzen' || sp.p.saetze[si]?.faktIds.some((id) => id.startsWith('km.')),
    )
    const ersteFin = finSaetze[0] ?? idx
    const from = sp.t.saetze[ersteFin] ? sp.t.saetze[ersteFin].from - sp.block.from : lauf.from
    gezeigt = { szene: 'moat_finanzen', from, bis: lauf.bis, saetze: finSaetze.length ? finSaetze : [idx] }
  }
  const catalyst = sp.p.forensicInsights?.catalystInsight ?? null
  const catalystAlpha = (() => {
    if (!catalyst || (szene !== 'moat_geschaeft' && szene !== 'moat_segmente')) return 0
    const saetzeInfo = gezeigt.saetze.map((si) => ({
      from: sp.t.saetze[si]?.from ?? 0,
      text: sp.p.saetze[si]?.text ?? '',
      woerter: sp.t.saetze[si]?.woerter,
    }))
    const keywords = catalyst.headlineMetric
      .split(/[^a-zA-Z0-9]+/)
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 4)
    const trigger = ermittleForensicTriggerFrame({
      saetze: saetzeInfo,
      keywords,
      fallbackFrame: (sp.block.from + gezeigt.from) + 90,
    })
    const nowAbs = sp.block.from + frame
    if (trigger == null || nowAbs < trigger) return 0
    return ein(nowAbs - trigger, 0, 14)
  })()

  return (
    <Sequence from={gezeigt.from} layout="none" durationInFrames={Math.max(1, gezeigt.bis - gezeigt.from)}>
      {szene === 'moat_pfeiler' ? (
        <Pfeiler sp={sp} lauf={gezeigt} />
      ) : szene === 'moat_scorecard' || szene === 'abo_karte' ? (
        <Scorecard sp={sp} />
      ) : szene === 'moat_finanzen' ? (
        <Finanzen sp={sp} lauf={gezeigt} />
      ) : szene === 'moat_segmente' ? (
        <Segmente sp={sp} lauf={gezeigt} />
      ) : (
        <Geschaeft sp={sp} lauf={gezeigt} />
      )}
      {catalyst && catalystAlpha > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: LONG_RAND_X,
            right: LONG_RAND_X,
            bottom: 24,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '9px 18px',
            borderRadius: 12,
            background: 'rgba(14,15,20,0.92)',
            border: `1px solid ${mitAlpha(sp.p.varianten.akzent, 0.45)}`,
            opacity: catalystAlpha,
            pointerEvents: 'none',
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 11, letterSpacing: 1.4, color: sp.p.varianten.akzent, flexShrink: 0 }}>
            NOW · {catalyst.headlineMetric}
          </span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {catalyst.whatIsHappening}
          </span>
        </div>
      ) : null}
    </Sequence>
  )
}
