/**
 * Kapitel 2 ("How they make money") — Hochwertige, branchenspezifische Dark-UI-Visuals:
 * 1) GeschaeftArchetyp: 7 erkennbare Geschäftsmodell-Archetypen (SVG-Ikonografie, Logo-Engine, Margen-Kaskade)
 * 2) SegmentSankeyAnsicht: Animierter Income-Statement-Sankey (Segmente -> Gesamtumsatz -> Gross -> Operating -> Net)
 * 3) GeografieWeltkarte: Stilisierte Dark-UI-Weltkarte mit pulsierenden Regionen-Pins & Callout-Badges
 *
 * 100 % Browser-/Webpack-sicher (keine Node-Module, keine server-only-Imports).
 */
import type { ReactNode } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { dollarImText, pct } from '../../lib/youtube/longform/longform-format'
import { bereinigeAktienklassenImText, bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { aktiverSatz, ein, type SatzLauf, type SzeneProps } from './long-bausteine'
import { LongCompanyLogo } from './LongCompanyLogo'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from './long-look'

export const SEG_PALETTE = ['#E9B44C', '#6FD39A', '#7FB3FF', '#C49BFF', '#F48C72', '#64D2FF', '#9EA3B0']

export type GeschaeftsArchetypId =
  | 'fabless_silicon'
  | 'payment_tollbooth'
  | 'cloud_saas'
  | 'marketplace_ads'
  | 'pharma_medtech'
  | 'luxury_brand'
  | 'compounder_platform'

export type ArchetypMeta = {
  id: GeschaeftsArchetypId
  badge: string
  demandTitle: string
  demandColor: string
  engineCaption: string
  defaultDrivers: string[]
}

const ARCHETYP_META: Record<GeschaeftsArchetypId, ArchetypMeta> = {
  fabless_silicon: {
    id: 'fabless_silicon',
    badge: 'FABLESS CHIP STACK',
    demandTitle: 'Hyperscale & AI Compute',
    demandColor: '#7FB3FF',
    engineCaption: 'FABLESS DESIGN  ↔  FOUNDRY PARTNERS',
    defaultDrivers: ['AI cloud clusters & full-rack systems', 'Software lock-in & developer tooling', 'Zero foundry capex on balance sheet'],
  },
  payment_tollbooth: {
    id: 'payment_tollbooth',
    badge: 'NETWORK TOLLBOOTH',
    demandTitle: 'Global Transaction Flows',
    demandColor: '#7FB3FF',
    engineCaption: 'CARDHOLDERS  ↔  MERCHANTS & BANKS',
    defaultDrivers: ['High-margin fee per transaction', 'Two-sided merchant & issuer network', 'Data, fraud & clearing services'],
  },
  cloud_saas: {
    id: 'cloud_saas',
    badge: 'RECURRING SAAS ENGINE',
    demandTitle: 'Enterprise Workflows',
    demandColor: '#7FB3FF',
    engineCaption: 'MULTI-YEAR SUBSCRIPTIONS  ·  CLOUD',
    defaultDrivers: ['Sticky mission-critical software seats', 'High net retention & tier expansion', 'Predictable recurring cash billing'],
  },
  marketplace_ads: {
    id: 'marketplace_ads',
    badge: 'PLATFORM & AD FLYWHEEL',
    demandTitle: 'Users & Advertisers',
    demandColor: '#7FB3FF',
    engineCaption: 'TRAFFIC  ↔  MONETIZED DEMAND',
    defaultDrivers: ['Massive distribution & user intent', 'Targeted ads or marketplace take-rate', 'Scale lowers unit fulfillment costs'],
  },
  pharma_medtech: {
    id: 'pharma_medtech',
    badge: 'PATENTED PIPELINE',
    demandTitle: 'Hospitals & Patients',
    demandColor: '#7FB3FF',
    engineCaption: 'R&D PIPELINE  →  PROTECTED IP',
    defaultDrivers: ['Recurring clinical & therapy demand', 'High-margin patent-protected IP', 'Global regulatory distribution moat'],
  },
  luxury_brand: {
    id: 'luxury_brand',
    badge: 'SCARCITY & BRAND MOAT',
    demandTitle: 'Loyal Global Buyers',
    demandColor: '#7FB3FF',
    engineCaption: 'CONTROLLED SUPPLY  ·  PRICING POWER',
    defaultDrivers: ['Direct-to-consumer retail control', 'Multi-decade heritage & brand equity', 'Durable pricing power above inflation'],
  },
  compounder_platform: {
    id: 'compounder_platform',
    badge: 'OPERATING PLATFORM',
    demandTitle: 'Core Customer Base',
    demandColor: '#7FB3FF',
    engineCaption: 'SCALE  ·  CAPITAL EFFICIENCY',
    defaultDrivers: ['Focused category leadership', 'Recurring replacement & service demand', 'Disciplined cost & margin execution'],
  },
}

export function erkenneGeschaeftsArchetyp(opts: {
  branche?: string | null
  geschaeftsmodell?: string | null
  segmente?: string[]
  saetzeText?: string
}): GeschaeftsArchetypId {
  const hay = [
    opts.branche ?? '',
    opts.geschaeftsmodell ?? '',
    ...(opts.segmente ?? []),
    opts.saetzeText ?? '',
  ]
    .join(' ')
    .toLowerCase()

  if (/\b(semiconductor|gpu|gpus|chip|chips|fabless|foundry|wafer|silicon|ai server|cuda|accelerator|lithography|blackwell|rubin)\b/.test(hay)) {
    return 'fabless_silicon'
  }
  if (/\b(payment|card network|cardholder|merchant|interchange|credit rating|bond rating|market index|stock exchange|tollbooth|clearing|acquirer)\b/.test(hay)) {
    return 'payment_tollbooth'
  }
  if (/\b(saas|subscription|enterprise workflow|service management|cloud software|cybersecurity|erp|crm|office suite|seat license|copilot|rpo)\b/.test(hay)) {
    return 'cloud_saas'
  }
  if (/\b(marketplace|e-commerce|advertising|advertiser|search engine|social media|ad network|take rate|fulfillment|prime member|youtube ads)\b/.test(hay)) {
    return 'marketplace_ads'
  }
  if (/\b(pharma|biotech|therapeutic|drug|medicine|medical device|surgical|diagnostics|laboratory|life science|hospital|clinical|glp-1|insulin)\b/.test(hay)) {
    return 'pharma_medtech'
  }
  if (/\b(luxury|fashion|leather|handbag|apparel|cosmetics|fragrance|jewelry|watch|beverage|spirit|warehouse club|membership fee|retail brand)\b/.test(hay)) {
    return 'luxury_brand'
  }
  return 'compounder_platform'
}

/** Kurze, saubere Dollar-Formatierung für Sankey & Chips (z. B. 193.4e9 -> "$193.4B"). */
function formatUsdKurz(wert: number | null | undefined): string | null {
  if (wert == null || !Number.isFinite(wert)) return null
  const abs = Math.abs(wert)
  const sign = wert < 0 ? '-' : ''
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(abs >= 100e9 ? 1 : 1)}B`
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(0)}M`
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`
}

function holeLetztenReihenPunkt(
  sp: SzeneProps,
  id: string,
  linieRegex?: RegExp,
): number | null {
  const r = sp.p.reihen.find((x) => x.id === id)
  if (!r?.linien.length) return null
  const linie = linieRegex ? r.linien.find((l) => linieRegex.test(l.label)) ?? r.linien[0]! : r.linien[0]!
  const ist = linie.punkte.filter((p) => !p.schaetzung && p.wert != null && Number.isFinite(p.wert))
  if (ist.length) return ist[ist.length - 1]!.wert
  const alle = linie.punkte.filter((p) => p.wert != null && Number.isFinite(p.wert))
  return alle.length ? alle[alle.length - 1]!.wert : null
}

function holeFinanzSnapshot(sp: SzeneProps): {
  umsatzUsd: number | null
  umsatzText: string | null
  bruttoPct: number | null
  ebitPct: number | null
  nettoPct: number | null
} {
  const umsatzRaw = sp.p.fakten['km.umsatz']?.wert ?? sp.p.fakten['reihe.umsatz']?.wert ?? holeLetztenReihenPunkt(sp, 'umsatz')
  const umsatzText =
    formatUsdKurz(umsatzRaw) ??
    (sp.p.fakten['reihe.umsatz'] ? dollarImText(sp.p.fakten['reihe.umsatz'].text, sp.p.fakten['reihe.umsatz'].wert) : null)

  const bruttoPct =
    sp.p.fakten['km.brutto_marge']?.wert ??
    sp.p.fakten['reihe.marge.brutto']?.wert ??
    holeLetztenReihenPunkt(sp, 'marge', /gross|brutto/i)
  const ebitPct =
    sp.p.fakten['km.ebit_marge']?.wert ??
    sp.p.fakten['reihe.marge.ebit']?.wert ??
    holeLetztenReihenPunkt(sp, 'marge', /operat|ebit/i)
  const nettoPct =
    sp.p.fakten['km.netto_marge']?.wert ??
    sp.p.fakten['reihe.marge.netto']?.wert ??
    holeLetztenReihenPunkt(sp, 'marge', /net/i)

  const clampPct = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? Math.round(v * 10) / 10 : null)
  return {
    umsatzUsd: umsatzRaw != null && Number.isFinite(umsatzRaw) && umsatzRaw > 0 ? umsatzRaw : null,
    umsatzText,
    bruttoPct: clampPct(bruttoPct),
    ebitPct: clampPct(ebitPct),
    nettoPct: clampPct(nettoPct),
  }
}

function kuerzeSauber(text: string, max = 110): string {
  const sauber = bereinigeAktienklassenImText(text).replace(/\s+/g, ' ').trim()
  if (sauber.length <= max) return sauber
  const cut = sauber.slice(0, max - 1)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > 35 ? cut.slice(0, sp) : cut).trim()}…`
}

/* -------------------------------------------------------------------------- */
/* ARCHETYP-SPEZIFISCHE VEKTOR-IKONEN & ZENTRAL-MOTIVE                        */
/* -------------------------------------------------------------------------- */

function ArchetypDemandIcon({ id, color }: { id: GeschaeftsArchetypId; color: string }) {
  return (
    <svg width={56} height={56} viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <rect x={2} y={2} width={52} height={52} rx={14} fill={mitAlpha(color, 0.14)} stroke={mitAlpha(color, 0.5)} strokeWidth={1.5} />
      {id === 'fabless_silicon' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round">
          <rect x={14} y={14} width={28} height={9} rx={2} />
          <rect x={14} y={26} width={28} height={9} rx={2} />
          <rect x={14} y={38} width={28} height={6} rx={2} />
          <circle cx={20} cy={18.5} r={1.5} fill={color} stroke="none" />
          <circle cx={20} cy={30.5} r={1.5} fill={color} stroke="none" />
          <line x1={27} y1={18.5} x2={37} y2={18.5} />
          <line x1={27} y1={30.5} x2={37} y2={30.5} />
        </g>
      ) : id === 'payment_tollbooth' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x={12} y={18} width={32} height={20} rx={3.5} />
          <line x1={12} y1={24} x2={44} y2={24} />
          <line x1={17} y1={31} x2={25} y2={31} />
          <circle cx={36} cy={31} r={2.5} />
        </g>
      ) : id === 'cloud_saas' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 36h21a7 7 0 0 0 1-13.9A9 9 0 0 0 22.8 20a6.5 6.5 0 0 0-4.8 16Z" />
          <line x1={24} y1={30} x2={32} y2={30} />
          <line x1={28} y1={26} x2={28} y2={34} />
        </g>
      ) : id === 'marketplace_ads' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx={20} cy={22} r={4} />
          <circle cx={36} cy={22} r={4} />
          <path d="M13 38c0-4 3-7 7-7s7 3 7 7" />
          <path d="M29 38c0-4 3-7 7-7s7 3 7 7" />
          <path d="M24 19l8 0" strokeDasharray="2 2" />
        </g>
      ) : id === 'pharma_medtech' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x={14} y={14} width={28} height={28} rx={7} />
          <line x1={28} y1={21} x2={28} y2={35} />
          <line x1={21} y1={28} x2={35} y2={28} />
        </g>
      ) : id === 'luxury_brand' ? (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 22l5-7h16l5 7-13 18-13-18Z" />
          <path d="M15 22h26" />
          <path d="M28 15l-4 7 4 18 4-18-4-7" />
        </g>
      ) : (
        <g stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx={28} cy={28} r={12} />
          <circle cx={28} cy={28} r={4} fill={color} stroke="none" />
          <line x1={28} y1={12} x2={28} y2={16} />
          <line x1={28} y1={40} x2={28} y2={44} />
          <line x1={12} y1={28} x2={16} y2={28} />
          <line x1={40} y1={28} x2={44} y2={28} />
        </g>
      )}
    </svg>
  )
}

function ArchetypEngineMotif({
  id,
  color,
  frame,
  ticker,
  companyName,
  logoUrl,
}: {
  id: GeschaeftsArchetypId
  color: string
  frame: number
  ticker: string
  companyName: string
  logoUrl?: string | null
}) {
  const rotSlow = (frame * 0.4) % 360
  const pulse = 0.72 + 0.28 * Math.sin(frame * 0.09)
  return (
    <div style={{ position: 'relative', width: 224, height: 184, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '6px auto 0' }}>
      <svg width={224} height={184} viewBox="0 0 224 184" style={{ position: 'absolute', inset: 0 }}>
        {id === 'fabless_silicon' ? (
          <g>
            {/* Microchip pins on all 4 sides */}
            {[62, 84, 106, 128, 150].map((px) => (
              <g key={`vx-${px}`}>
                <line x1={px} y1={14} x2={px} y2={34} stroke={mitAlpha(color, 0.45)} strokeWidth={3} strokeLinecap="round" />
                <line x1={px} y1={150} x2={px} y2={170} stroke={mitAlpha(color, 0.45)} strokeWidth={3} strokeLinecap="round" />
                <circle cx={px} cy={14} r={2.8} fill={color} opacity={pulse} />
                <circle cx={px} cy={170} r={2.8} fill={color} opacity={pulse} />
              </g>
            ))}
            {[54, 78, 102, 126].map((py) => (
              <g key={`hy-${py}`}>
                <line x1={26} y1={py} x2={48} y2={py} stroke={mitAlpha(color, 0.45)} strokeWidth={3} strokeLinecap="round" />
                <line x1={176} y1={py} x2={198} y2={py} stroke={mitAlpha(color, 0.45)} strokeWidth={3} strokeLinecap="round" />
                <circle cx={26} cy={py} r={2.8} fill={color} opacity={pulse} />
                <circle cx={198} cy={py} r={2.8} fill={color} opacity={pulse} />
              </g>
            ))}
            {/* Die outer frame */}
            <rect x={48} y={34} width={128} height={116} rx={20} fill={mitAlpha(color, 0.08)} stroke={color} strokeWidth={2.2} />
            <rect x={58} y={44} width={108} height={96} rx={14} fill="rgba(12,12,14,0.75)" stroke={mitAlpha(color, 0.35)} strokeWidth={1.2} strokeDasharray="5 5" />
          </g>
        ) : id === 'payment_tollbooth' ? (
          <g>
            <circle cx={112} cy={92} r={76} fill="none" stroke={mitAlpha(color, 0.25)} strokeWidth={1.5} strokeDasharray="6 6" transform={`rotate(${rotSlow} 112 92)`} />
            <circle cx={112} cy={92} r={58} fill={mitAlpha(color, 0.08)} stroke={color} strokeWidth={2} />
            {[0, 90, 180, 270].map((deg) => {
              const rad = ((deg + rotSlow * 0.6) * Math.PI) / 180
              return <circle key={deg} cx={112 + Math.cos(rad) * 76} cy={92 + Math.sin(rad) * 76} r={5} fill={color} opacity={pulse} />
            })}
          </g>
        ) : id === 'cloud_saas' || id === 'marketplace_ads' ? (
          <g>
            <circle cx={112} cy={92} r={74} fill="none" stroke={mitAlpha(color, 0.38)} strokeWidth={3} strokeDasharray="48 16" strokeLinecap="round" transform={`rotate(${rotSlow * 1.4} 112 92)`} />
            <circle cx={112} cy={92} r={56} fill={mitAlpha(color, 0.09)} stroke={color} strokeWidth={1.8} />
          </g>
        ) : id === 'luxury_brand' ? (
          <g>
            <polygon points="112,12 184,92 112,172 40,92" fill={mitAlpha(color, 0.08)} stroke={color} strokeWidth={2} />
            <polygon points="112,26 170,92 112,158 54,92" fill="rgba(12,12,14,0.7)" stroke={mitAlpha(color, 0.35)} strokeWidth={1.2} />
          </g>
        ) : (
          <g>
            <circle cx={112} cy={92} r={70} fill={mitAlpha(color, 0.08)} stroke={mitAlpha(color, 0.3)} strokeWidth={1.5} strokeDasharray="8 6" transform={`rotate(${rotSlow} 112 92)`} />
            <circle cx={112} cy={92} r={54} fill="rgba(12,12,14,0.75)" stroke={color} strokeWidth={2} />
          </g>
        )}
      </svg>
      <div style={{ position: 'relative', zIndex: 2 }}>
        <LongCompanyLogo ticker={ticker} companyName={companyName} logoUrl={logoUrl} color={color} size={74} variant="hero" />
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* 1. GESCHÄFTSMODELL-ARCHETYP (moat_geschaeft)                               */
/* -------------------------------------------------------------------------- */

export function GeschaeftArchetyp({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const frame = local + lauf.from
  const { p } = sp
  const firma = bereinigeFirmenname(p.firmenname)
  const akzent = p.varianten.akzent
  const i = aktiverSatz(sp, frame)
  const z = sp.t.saetze[i]
  const satzStart = z ? z.from - sp.block.from : 0
  const geschaeftSaetze = sp.block.saetze.filter((k) => sp.p.saetze[k]?.visual.szene === 'moat_geschaeft')
  const satzDauer = Math.max(30, z?.dauer ?? 90)
  const schritt = Math.max(0, geschaeftSaetze.indexOf(i))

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

  const alleGeschaeftText = geschaeftSaetze.map((k) => p.saetze[k]?.text ?? '').join(' ')
  const archetypId = erkenneGeschaeftsArchetyp({
    branche: p.branche,
    geschaeftsmodell: p.moat?.geschaeftsmodell,
    segmente: p.segmente?.eintraege.map((e) => e.name),
    saetzeText: alleGeschaeftText,
  })
  const meta = ARCHETYP_META[archetypId]
  const snap = holeFinanzSnapshot(sp)
  const chips = (p.segmente?.eintraege ?? [])
    .filter((e) => e.name.toLowerCase() !== 'other')
    .slice(0, 3)
    .map((e) => e.name)

  const aktuellerSatz = p.saetze[i]
  const liveTakeaway = aktuellerSatz ? kuerzeSauber(aktuellerSatz.text, 118) : ''

  const marginBars: { label: string; value: number; color: string }[] = []
  if (snap.bruttoPct != null) marginBars.push({ label: 'Gross Margin', value: snap.bruttoPct, color: '#7FB3FF' })
  if (snap.ebitPct != null) marginBars.push({ label: 'Operating Margin', value: snap.ebitPct, color: LONG_GRUEN })
  if (snap.nettoPct != null) marginBars.push({ label: 'Net Margin', value: snap.nettoPct, color: akzent })
  if (!marginBars.length) {
    marginBars.push({ label: 'Scale Leverage', value: 72, color: LONG_GRUEN })
    marginBars.push({ label: 'Cash Conversion', value: 58, color: akzent })
  }

  const dashOffset = -(frame * 1.8)
  const dot1 = (frame % 48) / 48
  const dot2 = ((frame + 24) % 48) / 48
  const cardIn = (idx: number) => ein(local, idx * 7, 15)
  const stageAlpha = (idx: 0 | 1 | 2) => cardIn(idx) * (phase === idx ? 1 : 0.48)

  return (
    <AbsoluteFill style={{ padding: '78px 92px 62px', justifyContent: 'space-between' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: ein(local, 0, 12) }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3.5, color: akzent }}>BUSINESS MODEL</span>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                background: mitAlpha(akzent, 0.14),
                border: `1px solid ${mitAlpha(akzent, 0.42)}`,
                fontFamily: LONG_MONO,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 1.8,
                color: akzent,
              }}
            >
              {meta.badge}
            </span>
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, marginTop: 8 }}>
            How {firma} Actually Makes Money
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={p.ticker} companyName={firma} logoUrl={p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{p.ticker}</span>
        </div>
      </div>

      {/* Main 3-Stage Visual Architecture */}
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: '1fr 1.12fr 1fr', gap: 62, alignItems: 'stretch', height: 500, marginTop: 6 }}>
        {/* STAGE 01: WHO PAYS (archetype icon + structured drivers) */}
        <div
          style={{
            background: LONG_PANEL,
            borderRadius: 28,
            border: `2px solid ${phase === 0 ? meta.demandColor : 'rgba(243,241,236,0.10)'}`,
            boxShadow: phase === 0 ? `0 22px 60px ${mitAlpha(meta.demandColor, 0.18)}` : 'none',
            padding: '28px 30px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: stageAlpha(0),
            transform: `translateY(${(1 - cardIn(0)) * 18}px) scale(${phase === 0 ? 1.02 : 0.99})`,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.5, color: meta.demandColor }}>01 · WHO PAYS</span>
              <ArchetypDemandIcon id={archetypId} color={meta.demandColor} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 38, lineHeight: 1.14, color: LONG_TEXT, marginTop: 18 }}>
              {meta.demandTitle}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 22 }}>
              {meta.defaultDrivers.map((d, k) => (
                <div key={d} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 4, background: meta.demandColor, marginTop: 9, flexShrink: 0, opacity: ein(local, 10 + k * 5, 10) }} />
                  <div style={{ fontFamily: LONG_SANS, fontSize: 21, lineHeight: 1.32, color: LONG_TEXT, opacity: 0.9 }}>{d}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: LONG_MUTED, paddingTop: 14, borderTop: '1px solid rgba(243,241,236,0.08)' }}>
            REVENUE DEMAND DRIVER
          </div>
        </div>

        {/* STAGE 02: CORE ENGINE (bespoke SVG motif around prominent company logo) */}
        <div
          style={{
            background: 'rgba(18,18,22,0.96)',
            borderRadius: 28,
            border: `2px solid ${phase === 1 ? akzent : 'rgba(243,241,236,0.12)'}`,
            boxShadow: phase === 1 ? `0 24px 66px ${mitAlpha(akzent, 0.22)}` : 'none',
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            alignItems: 'center',
            textAlign: 'center',
            opacity: stageAlpha(1),
            transform: `translateY(${(1 - cardIn(1)) * 18}px) scale(${phase === 1 ? 1.03 : 0.99})`,
          }}
        >
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.5, color: akzent }}>02 · CORE ENGINE</span>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.5, color: akzent, padding: '3px 10px', borderRadius: 8, background: mitAlpha(akzent, 0.14) }}>
              {p.ticker}
            </span>
          </div>

          <ArchetypEngineMotif
            id={archetypId}
            color={akzent}
            frame={frame}
            ticker={p.ticker}
            companyName={firma}
            logoUrl={p.logoUrl}
          />

          <div style={{ width: '100%' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED, marginBottom: 12 }}>
              {meta.engineCaption}
            </div>
            {chips.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
                {chips.map((c) => (
                  <span
                    key={c}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 10,
                      background: 'rgba(243,241,236,0.06)',
                      border: `1px solid ${phase === 1 ? mitAlpha(akzent, 0.45) : 'rgba(243,241,236,0.10)'}`,
                      fontFamily: LONG_SANS,
                      fontWeight: 600,
                      fontSize: 16,
                      color: LONG_TEXT,
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>
            ) : null}
            {snap.umsatzText ? (
              <div
                style={{
                  display: 'inline-block',
                  padding: '9px 20px',
                  borderRadius: 12,
                  background: mitAlpha(akzent, 0.15),
                  border: `1px solid ${mitAlpha(akzent, 0.5)}`,
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 20,
                  color: akzent,
                }}
              >
                {snap.umsatzText} REVENUE
              </div>
            ) : null}
          </div>
        </div>

        {/* STAGE 03: PROFIT OUTPUT (animated margin cascade bars) */}
        <div
          style={{
            background: LONG_PANEL,
            borderRadius: 28,
            border: `2px solid ${phase === 2 ? LONG_GRUEN : 'rgba(243,241,236,0.10)'}`,
            boxShadow: phase === 2 ? `0 22px 60px ${mitAlpha(LONG_GRUEN, 0.18)}` : 'none',
            padding: '28px 30px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: stageAlpha(2),
            transform: `translateY(${(1 - cardIn(2)) * 18}px) scale(${phase === 2 ? 1.02 : 0.99})`,
          }}
        >
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.5, color: LONG_GRUEN }}>03 · PROFIT ENGINE</div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 38, lineHeight: 1.14, color: LONG_TEXT, marginTop: 14 }}>
              Margin Cascade
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 32 }}>
              {marginBars.map((bar, k) => {
                const prog = ein(local, 10 + k * 7, 22)
                const widthPct = Math.max(4, Math.min(100, Math.abs(bar.value))) * prog
                return (
                  <div key={bar.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.4, color: LONG_MUTED }}>
                        {bar.label.toUpperCase()}
                      </span>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: bar.color, fontVariantNumeric: 'tabular-nums' }}>
                        {snap.bruttoPct != null || snap.ebitPct != null || snap.nettoPct != null ? pct(bar.value) : 'HIGH'}
                      </span>
                    </div>
                    <div style={{ height: 14, borderRadius: 7, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                      <div style={{ width: `${widthPct}%`, height: '100%', borderRadius: 7, background: bar.color }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: LONG_GRUEN, paddingTop: 14, borderTop: '1px solid rgba(243,241,236,0.08)' }}>
            PROFIT PER $1 OF SALES
          </div>
        </div>

        {/* SVG Curved Flow Connectors between Stages */}
        <svg width={1736} height={500} viewBox="0 0 1736 500" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {/* 01 -> 02 */}
          <line x1={528} y1={250} x2={586} y2={250} stroke={akzent} strokeWidth={4} strokeDasharray="7 6" strokeDashoffset={dashOffset} opacity={phase <= 1 ? 0.95 : 0.4} />
          <polygon points="582,241 596,250 582,259" fill={akzent} opacity={phase <= 1 ? 0.95 : 0.4} />
          <circle cx={528 + 58 * dot1} cy={250} r={5.5} fill={akzent} />
          {/* 02 -> 03 */}
          <line x1={1150} y1={250} x2={1208} y2={250} stroke={LONG_GRUEN} strokeWidth={4} strokeDasharray="7 6" strokeDashoffset={dashOffset} opacity={phase >= 1 ? 0.95 : 0.4} />
          <polygon points="1204,241 1218,250 1204,259" fill={LONG_GRUEN} opacity={phase >= 1 ? 0.95 : 0.4} />
          <circle cx={1150 + 58 * dot2} cy={250} r={5.5} fill={LONG_GRUEN} />
        </svg>
      </div>

      {/* Bottom Live Narrative Strip + 3-Step Indicator */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 28,
          padding: '16px 26px',
          borderRadius: 18,
          background: 'rgba(243,241,236,0.035)',
          border: '1px solid rgba(243,241,236,0.09)',
        }}
      >
        <div style={{ flex: 1, minWidth: 0, fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT, opacity: 0.88, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {liveTakeaway}
        </div>
        <div style={{ display: 'flex', gap: 18, flexShrink: 0, fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.4 }}>
          <span style={{ color: phase === 0 ? meta.demandColor : LONG_MUTED, fontWeight: phase === 0 ? 800 : 500 }}>01 DEMAND</span>
          <span style={{ color: phase === 1 ? akzent : LONG_MUTED, fontWeight: phase === 1 ? 800 : 500 }}>02 ENGINE</span>
          <span style={{ color: phase === 2 ? LONG_GRUEN : LONG_MUTED, fontWeight: phase === 2 ? 800 : 500 }}>03 MARGIN</span>
        </div>
      </div>
    </AbsoluteFill>
  )
}

/* -------------------------------------------------------------------------- */
/* 2. QUARTR-STYLE INCOME-STATEMENT SANKEY (Segmente -> Profit)               */
/* -------------------------------------------------------------------------- */

function sankeyRibbonPath(x1: number, y1a: number, y1b: number, x2: number, y2a: number, y2b: number): string {
  const cx = (x1 + x2) / 2
  return `M ${x1.toFixed(1)} ${y1a.toFixed(1)} C ${cx.toFixed(1)} ${y1a.toFixed(1)}, ${cx.toFixed(1)} ${y2a.toFixed(1)}, ${x2.toFixed(1)} ${y2a.toFixed(1)} L ${x2.toFixed(1)} ${y2b.toFixed(1)} C ${cx.toFixed(1)} ${y2b.toFixed(1)}, ${cx.toFixed(1)} ${y1b.toFixed(1)}, ${x1.toFixed(1)} ${y1b.toFixed(1)} Z`
}

function kubischerPunkt(x1: number, y1: number, x2: number, y2: number, t: number): { x: number; y: number } {
  const cx = (x1 + x2) / 2
  const mt = 1 - t
  const x = mt * mt * mt * x1 + 3 * mt * mt * t * cx + 3 * mt * t * t * cx + t * t * t * x2
  const y = mt * mt * mt * y1 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y2
  return { x, y }
}

export function SegmentSankeyAnsicht({
  sp,
  seg,
  idx,
  aktiv,
  modus,
  fort,
  gewachsen,
  karte,
  karteMenge,
  filingInsight,
  local,
  frame,
  akzent,
}: {
  sp: SzeneProps
  seg: { art: 'produkt' | 'geo'; jahr: number | null; eintraege: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null }[] }
  idx: number | null
  aktiv: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null } | null | undefined
  modus: 'share' | 'marge' | 'wachstum' | null
  fort: number
  gewachsen: number
  karte: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null } | null
  karteMenge: number
  filingInsight: { direction: 'gegenwind' | 'rueckenwind'; calloutText: string; alpha: number } | null
  local: number
  frame: number
  akzent: string
}) {
  const firma = bereinigeFirmenname(sp.p.firmenname)
  const snap = holeFinanzSnapshot(sp)
  const totalPct = seg.eintraege.reduce((s, e) => s + Math.max(0, e.anteilPct), 0) || 100

  // Sankey-Koordinaten im 1720x470 viewBox
  const FLOW_H = 266
  const HUB_X = 684
  const HUB_W = 30
  const HUB_Y = 104
  const SEG_X = 286
  const SEG_W = 24
  const SEG_GAP = seg.eintraege.length > 4 ? 14 : 22

  // Linke Segment-Knoten (proportional mit Mindest-Höhe für kleine Segmente)
  const rawHeights = seg.eintraege.map((e) => Math.max(22, (Math.max(0, e.anteilPct) / totalPct) * FLOW_H))
  const sumRaw = rawHeights.reduce((a, b) => a + b, 0) || FLOW_H
  const segScale = Math.min(1, (FLOW_H + 12) / sumRaw)
  const segHeights = rawHeights.map((h) => h * segScale)
  const totalLeftBlockH = segHeights.reduce((a, b) => a + b, 0) + SEG_GAP * Math.max(0, seg.eintraege.length - 1)
  let leftCursor = Math.max(66, HUB_Y + FLOW_H / 2 - totalLeftBlockH / 2)
  let hubInCursor = HUB_Y

  const segNodes = seg.eintraege.map((e, k) => {
    const h = segHeights[k]!
    const y0 = leftCursor
    const y1 = y0 + h
    leftCursor = y1 + SEG_GAP
    const share = Math.max(0, e.anteilPct) / totalPct
    const hubH = share * FLOW_H
    const hy0 = hubInCursor
    const hy1 = hy0 + hubH
    hubInCursor = hy1
    const usdVal = snap.umsatzUsd != null ? snap.umsatzUsd * share : null
    return { e, k, y0, y1, hy0, hy1, color: SEG_PALETTE[k % SEG_PALETTE.length]!, usdText: formatUsdKurz(usdVal) }
  })

  // Prüfe, ob eine vollständige 3-Stufen-Margen-Kaskade (Gross -> EBIT -> Net) sinnvoll darstellbar ist
  const hatGrossCascade =
    snap.bruttoPct != null &&
    snap.ebitPct != null &&
    snap.nettoPct != null &&
    snap.bruttoPct > 5 &&
    snap.bruttoPct <= 99 &&
    snap.ebitPct > 0 &&
    snap.ebitPct <= snap.bruttoPct + 0.5 &&
    snap.nettoPct > 0

  const hatNurNet = !hatGrossCascade && snap.nettoPct != null && snap.nettoPct > 0 && snap.nettoPct < 99

  // Rechte Kaskaden-Geometrie
  const grossH = hatGrossCascade ? Math.max(24, (snap.bruttoPct! / 100) * FLOW_H) : 0
  const costH = hatGrossCascade ? Math.max(20, FLOW_H - grossH) : 0
  const grossY = 84
  const costY = grossY + grossH + 34

  const ebitRatio = hatGrossCascade ? Math.min(1, snap.ebitPct! / Math.max(1, snap.bruttoPct!)) : 0
  const ebitH = hatGrossCascade ? Math.max(24, (snap.ebitPct! / 100) * FLOW_H) : 0
  const opexH = hatGrossCascade ? Math.max(14, grossH - ebitH) : 0
  const ebitY = 74
  const opexY = ebitY + ebitH + 32

  const netPctClamped = hatGrossCascade ? Math.min(snap.nettoPct!, snap.ebitPct!) : snap.nettoPct ?? 0
  const netH = hatGrossCascade ? Math.max(22, (netPctClamped / 100) * FLOW_H) : hatNurNet ? Math.max(24, (snap.nettoPct! / 100) * FLOW_H) : 0
  const netY = hatGrossCascade ? 80 : HUB_Y
  const otherOutH = hatNurNet ? Math.max(20, FLOW_H - netH) : 0
  const otherOutY = HUB_Y + netH + 26

  const grossUsd = hatGrossCascade && snap.umsatzUsd ? formatUsdKurz(snap.umsatzUsd * (snap.bruttoPct! / 100)) : null
  const costUsd = hatGrossCascade && snap.umsatzUsd ? formatUsdKurz(snap.umsatzUsd * ((100 - snap.bruttoPct!) / 100)) : null
  const ebitUsd = hatGrossCascade && snap.umsatzUsd ? formatUsdKurz(snap.umsatzUsd * (snap.ebitPct! / 100)) : null
  const opexPct = hatGrossCascade ? Math.max(0, Math.round((snap.bruttoPct! - snap.ebitPct!) * 10) / 10) : 0
  const opexUsd = hatGrossCascade && snap.umsatzUsd ? formatUsdKurz(snap.umsatzUsd * (opexPct / 100)) : null
  const netUsd = (hatGrossCascade || hatNurNet) && snap.umsatzUsd ? formatUsdKurz(snap.umsatzUsd * (snap.nettoPct! / 100)) : null
  const taxAndOtherPct = hatGrossCascade ? Math.max(0, Math.round((snap.ebitPct! - netPctClamped) * 10) / 10) : 0
  const taxH = hatGrossCascade ? Math.max(10, ebitH - netH) : 0
  const taxY = netY + netH + 24

  const flowProgress = Math.max(0.05, Math.min(1, gewachsen))
  const spotlightSeg = karte ?? aktiv ?? seg.eintraege[0] ?? null
  const spotlightIdx = spotlightSeg ? seg.eintraege.findIndex((e) => e.name === spotlightSeg.name) : -1
  const spotlightColor = spotlightIdx >= 0 ? SEG_PALETTE[spotlightIdx % SEG_PALETTE.length]! : akzent

  return (
    <AbsoluteFill style={{ padding: '74px 92px 54px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: ein(local, 0, 12) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3.5, color: akzent }}>
            REVENUE-TO-PROFIT FLOW{seg.jahr ? ` · FISCAL ${seg.jahr}` : ''}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 6 }}>
            {snap.umsatzText ? `How ${firma}'s ${snap.umsatzText} Turns Into Profit` : `What ${firma} Actually Sells`}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{sp.p.ticker}</span>
        </div>
      </div>

      {/* Main Sankey SVG Canvas */}
      <div style={{ width: '100%', height: 486, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width={1736} height={470} viewBox="0 0 1736 470" style={{ overflow: 'visible' }}>
          {/* Hub Header Badge (Logo + Total Revenue) */}
          <g opacity={ein(local, 2, 12)}>
            <text x={HUB_X + HUB_W / 2} y={44} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13} letterSpacing={2.2}>
              TOTAL REVENUE
            </text>
            <text x={HUB_X + HUB_W / 2} y={76} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={32} fontWeight={900}>
              {snap.umsatzText ?? '100%'}
            </text>
          </g>

          {/* Left -> Center Segment Ribbons */}
          {segNodes.map(({ e, k, y0, y1, hy0, hy1, color, usdText }) => {
            const isAct = aktiv == null || idx === k
            const ribbonOp = isAct ? 0.44 : 0.14
            const ptT = ((frame + k * 19) % 60) / 60
            const dot = kubischerPunkt(SEG_X + SEG_W, (y0 + y1) / 2, HUB_X, (hy0 + hy1) / 2, ptT)
            const textMid = (y0 + y1) / 2
            return (
              <g key={e.name} opacity={flowProgress}>
                <path
                  d={sankeyRibbonPath(SEG_X + SEG_W, y0, y1, HUB_X, hy0, hy1)}
                  fill={color}
                  opacity={ribbonOp}
                />
                {isAct ? (
                  <circle cx={dot.x} cy={dot.y} r={5} fill={color} opacity={0.95} />
                ) : null}
                {/* Segment Node Bar */}
                <rect
                  x={SEG_X}
                  y={y0}
                  width={SEG_W}
                  height={Math.max(4, y1 - y0)}
                  rx={6}
                  fill={color}
                  opacity={isAct ? 1 : 0.35}
                />
                {/* Left Labels (right-aligned, guaranteed clearance) */}
                <text
                  x={SEG_X - 18}
                  y={textMid - 6}
                  textAnchor="end"
                  fill={isAct ? LONG_TEXT : LONG_MUTED}
                  fontFamily={LONG_SANS}
                  fontSize={isAct ? 22 : 19}
                  fontWeight={isAct ? 800 : 600}
                >
                  {e.name.length > 24 ? `${e.name.slice(0, 22)}…` : e.name}
                </text>
                <text
                  x={SEG_X - 18}
                  y={textMid + 20}
                  textAnchor="end"
                  fill={isAct ? color : LONG_MUTED}
                  fontFamily={LONG_MONO}
                  fontSize={18}
                  fontWeight={700}
                >
                  {usdText ? `${usdText} · ${pct(e.anteilPct)}` : pct(e.anteilPct)}
                </text>
              </g>
            )
          })}

          {/* Center Revenue Hub Bar */}
          <rect
            x={HUB_X}
            y={HUB_Y}
            width={HUB_W}
            height={FLOW_H}
            rx={8}
            fill={akzent}
            opacity={ein(local, 4, 14)}
          />

          {/* Center -> Right Waterfall (3-stage when Gross/EBIT/Net exist) */}
          {hatGrossCascade ? (
            <g opacity={ein(local, 10, 18)}>
              {/* Hub -> Gross Profit */}
              <path d={sankeyRibbonPath(HUB_X + HUB_W, HUB_Y, HUB_Y + grossH, 1010, grossY, grossY + grossH)} fill={LONG_GRUEN} opacity={0.34} />
              {/* Hub -> Cost of Revenue */}
              <path d={sankeyRibbonPath(HUB_X + HUB_W, HUB_Y + grossH, HUB_Y + FLOW_H, 1010, costY, costY + costH)} fill={LONG_ROT} opacity={0.28} />

              {/* Gross Profit Node */}
              <rect x={1010} y={grossY} width={22} height={grossH} rx={6} fill={LONG_GRUEN} />
              <text x={1021} y={grossY - 34} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={12} letterSpacing={1.5}>
                GROSS PROFIT
              </text>
              <text x={1021} y={grossY - 12} textAnchor="middle" fill={LONG_GRUEN} fontFamily={LONG_MONO} fontSize={18} fontWeight={800}>
                {grossUsd ? `${grossUsd} (${pct(snap.bruttoPct!)})` : pct(snap.bruttoPct!)}
              </text>

              {/* Cost of Revenue Node */}
              <rect x={1010} y={costY} width={22} height={costH} rx={6} fill={LONG_ROT} opacity={0.85} />
              <text x={1044} y={costY + costH / 2 - 4} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13} letterSpacing={1.3}>
                COST OF REVENUE
              </text>
              <text x={1044} y={costY + costH / 2 + 18} fill={LONG_ROT} fontFamily={LONG_MONO} fontSize={18} fontWeight={700}>
                {costUsd ? `${costUsd} · ${pct(100 - snap.bruttoPct!)}` : pct(100 - snap.bruttoPct!)}
              </text>

              {/* Gross -> Operating Profit */}
              <path d={sankeyRibbonPath(1032, grossY, grossY + grossH * ebitRatio, 1280, ebitY, ebitY + ebitH)} fill={LONG_GRUEN} opacity={0.42} />
              {/* Gross -> OpEx */}
              {opexPct > 0.4 ? (
                <path d={sankeyRibbonPath(1032, grossY + grossH * ebitRatio, grossY + grossH, 1280, opexY, opexY + opexH)} fill="#F59E0B" opacity={0.28} />
              ) : null}

              {/* Operating Profit Node */}
              <rect x={1280} y={ebitY} width={22} height={ebitH} rx={6} fill="#34D399" />
              <text x={1291} y={ebitY - 34} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={12} letterSpacing={1.5}>
                OPERATING
              </text>
              <text x={1291} y={ebitY - 12} textAnchor="middle" fill="#34D399" fontFamily={LONG_MONO} fontSize={18} fontWeight={800}>
                {ebitUsd ? `${ebitUsd} (${pct(snap.ebitPct!)})` : pct(snap.ebitPct!)}
              </text>

              {/* OpEx Node */}
              {opexPct > 0.4 ? (
                <g>
                  <rect x={1280} y={opexY} width={22} height={opexH} rx={5} fill="#F59E0B" opacity={0.85} />
                  <text x={1314} y={opexY + opexH / 2 - 2} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={12} letterSpacing={1.2}>
                    OPEX &amp; R&amp;D
                  </text>
                  <text x={1314} y={opexY + opexH / 2 + 18} fill="#F59E0B" fontFamily={LONG_MONO} fontSize={17} fontWeight={700}>
                    {opexUsd ? `${opexUsd} · ${pct(opexPct)}` : pct(opexPct)}
                  </text>
                </g>
              ) : null}

              {/* Operating -> Net Profit */}
              <path d={sankeyRibbonPath(1302, ebitY, ebitY + ebitH * Math.min(1, netPctClamped / Math.max(1, snap.ebitPct!)), 1530, netY, netY + netH)} fill="#6FD39A" opacity={0.55} />
              {taxAndOtherPct > 0.4 ? (
                <path d={sankeyRibbonPath(1302, ebitY + ebitH * Math.min(1, netPctClamped / Math.max(1, snap.ebitPct!)), ebitY + ebitH, 1530, taxY, taxY + taxH)} fill="#9EA3B0" opacity={0.28} />
              ) : null}

              {/* Net Profit Node */}
              <rect x={1530} y={netY} width={26} height={netH} rx={7} fill={LONG_GRUEN} />
              <text x={1570} y={netY + netH / 2 - 24} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14} letterSpacing={2}>
                NET PROFIT
              </text>
              <text x={1570} y={netY + netH / 2 + 12} fill={LONG_GRUEN} fontFamily={LONG_DISPLAY} fontSize={40} fontWeight={900}>
                {pct(snap.nettoPct!)}
              </text>
              {netUsd ? (
                <text x={1570} y={netY + netH / 2 + 38} fill={LONG_TEXT} fontFamily={LONG_MONO} fontSize={19} fontWeight={700}>
                  {netUsd}
                </text>
              ) : null}

              {taxAndOtherPct > 0.4 ? (
                <g>
                  <rect x={1530} y={taxY} width={26} height={taxH} rx={5} fill="#9EA3B0" opacity={0.7} />
                  <text x={1570} y={taxY + taxH / 2 + 6} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14}>
                    TAX / OTHER · {pct(taxAndOtherPct)}
                  </text>
                </g>
              ) : null}
            </g>
          ) : hatNurNet ? (
            <g opacity={ein(local, 10, 18)}>
              <path d={sankeyRibbonPath(HUB_X + HUB_W, HUB_Y, HUB_Y + netH, 1280, netY, netY + netH)} fill={LONG_GRUEN} opacity={0.5} />
              <path d={sankeyRibbonPath(HUB_X + HUB_W, HUB_Y + netH, HUB_Y + FLOW_H, 1280, otherOutY, otherOutY + otherOutH)} fill={LONG_ROT} opacity={0.28} />
              <rect x={1280} y={netY} width={28} height={netH} rx={7} fill={LONG_GRUEN} />
              <text x={1324} y={netY + netH / 2 - 12} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14} letterSpacing={2}>
                NET PROFIT
              </text>
              <text x={1324} y={netY + netH / 2 + 24} fill={LONG_GRUEN} fontFamily={LONG_DISPLAY} fontSize={40} fontWeight={900}>
                {pct(snap.nettoPct!)} {netUsd ? `· ${netUsd}` : ''}
              </text>
              <rect x={1280} y={otherOutY} width={28} height={otherOutH} rx={6} fill={LONG_ROT} opacity={0.75} />
              <text x={1324} y={otherOutY + otherOutH / 2 + 6} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={16}>
                TOTAL COSTS · {pct(100 - snap.nettoPct!)}
              </text>
            </g>
          ) : null}
        </svg>

        {/* Centered Company Logo sitting cleanly below Total Revenue hub bar */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            marginLeft: -(868 - (HUB_X + HUB_W / 2)) - 26,
            top: HUB_Y + FLOW_H + 18,
            opacity: ein(local, 6, 14),
          }}
        >
          <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={50} variant="hero" />
        </div>
      </div>

      {/* Bottom Active Segment Spotlight Bar (never overlaps Sankey) */}
      {spotlightSeg ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 32,
            padding: '24px 32px',
            borderRadius: 24,
            background: LONG_PANEL,
            border: `1.5px solid ${mitAlpha(spotlightColor, 0.55)}`,
            boxShadow: `0 18px 46px ${mitAlpha(spotlightColor, 0.12)}`,
            opacity: Math.max(0.85, karteMenge > 0.05 ? karteMenge : ein(local, 6, 14)),
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, minWidth: 0 }}>
            <div style={{ width: 8, height: 68, borderRadius: 4, background: spotlightColor, flexShrink: 0 }} />
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2.2, color: spotlightColor }}>
                ACTIVE SEGMENT
              </div>
              <div style={{ fontFamily: LONG_SERIF, fontSize: 38, color: LONG_TEXT, lineHeight: 1.1, marginTop: 4 }}>
                {spotlightSeg.name}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 42, flexShrink: 0 }}>
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>SHARE</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: modus === 'share' ? 48 : 38, color: spotlightColor, lineHeight: 1.05 }}>
                {pct(spotlightSeg.anteilPct)}
              </div>
            </div>
            {spotlightSeg.margePct != null ? (
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>OP. MARGIN</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: modus === 'marge' ? 48 : 38, color: spotlightSeg.margePct >= 15 ? LONG_GRUEN : LONG_TEXT, lineHeight: 1.05 }}>
                  {pct(spotlightSeg.margePct)}
                </div>
              </div>
            ) : null}
            {spotlightSeg.wachstumPct != null ? (
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>YOY GROWTH</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: modus === 'wachstum' ? 48 : 38, color: spotlightSeg.wachstumPct >= 0 ? LONG_GRUEN : LONG_ROT, lineHeight: 1.05 }}>
                  {spotlightSeg.wachstumPct >= 0 ? '▲ ' : '▼ '}
                  {pct(spotlightSeg.wachstumPct, { vorzeichen: true })}
                </div>
              </div>
            ) : null}
          </div>

          {filingInsight && filingInsight.alpha > 0.01 ? (
            <div
              style={{
                maxWidth: 420,
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.07)',
                borderLeft: `3px solid ${filingInsight.direction === 'gegenwind' ? '#F59E0B' : LONG_GRUEN}`,
                padding: '10px 16px',
                opacity: filingInsight.alpha,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 11, fontWeight: 800, letterSpacing: 1.8, color: filingInsight.direction === 'gegenwind' ? '#F59E0B' : LONG_GRUEN }}>
                FILING INSIGHT
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 17, lineHeight: 1.3, color: LONG_TEXT, marginTop: 3 }}>
                {filingInsight.calloutText}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </AbsoluteFill>
  )
}

/* -------------------------------------------------------------------------- */
/* 3. DARK-UI SVG WELTKARTE FÜR GEOGRAFISCHE UMSATZVERTEILUNG                 */
/* -------------------------------------------------------------------------- */

export type MapZoneId =
  | 'us'
  | 'canada'
  | 'mexico_latam'
  | 'uk'
  | 'europe'
  | 'africa_me'
  | 'china'
  | 'taiwan'
  | 'south_korea'
  | 'japan'
  | 'india'
  | 'sea_oceania'

export type FlagCode =
  | 'us'
  | 'cn'
  | 'eu'
  | 'jp'
  | 'gb'
  | 'de'
  | 'fr'
  | 'ch'
  | 'ca'
  | 'in'
  | 'tw'
  | 'kr'
  | 'br'
  | 'au'
  | 'globe'

type ZoneDef = {
  id: MapZoneId
  d: string
  bbox: { x: number; y: number; w: number; h: number }
  ax: number
  ay: number
}

const WORLD_ZONES: readonly ZoneDef[] = [
  {
    id: 'canada',
    // Canada (strictly north of US border y=132) + Greenland
    d: 'M98,132 L98,92 L120,66 L154,56 L192,60 L218,52 L242,66 L264,62 L278,78 L254,94 L274,104 L298,98 L314,114 L296,126 L278,128 L248,142 L232,132 Z M304,42 L342,34 L378,44 L392,66 L368,86 L338,92 L314,78 L298,60 Z',
    bbox: { x: 96, y: 54, w: 218, h: 86 },
    ax: 196,
    ay: 94,
  },
  {
    id: 'us',
    // Contiguous 48 states (y=128..208) + Alaska (top-left x=42..98, y=74..122)
    d: 'M110,132 L232,132 L248,142 L262,134 L278,128 L280,144 L268,154 L262,168 L254,180 L258,202 L246,204 L242,188 L220,188 L206,196 L196,210 L184,196 L160,188 L124,186 L108,162 Z M44,98 L66,80 L96,76 L98,122 L80,114 L60,118 L44,112 Z',
    bbox: { x: 108, y: 128, w: 174, h: 82 },
    ax: 186,
    ay: 162,
  },
  {
    id: 'mexico_latam',
    // Mexico + Central America + South America
    d: 'M124,186 L160,188 L184,196 L196,210 L182,218 L194,228 L186,238 L174,238 L158,224 L140,208 L124,196 Z M246,242 L268,236 L296,244 L322,256 L342,272 L366,288 L374,310 L360,336 L346,356 L330,378 L314,398 L298,424 L282,434 L270,420 L264,396 L260,368 L254,340 L242,318 L230,296 L224,274 L234,254 Z',
    bbox: { x: 224, y: 236, w: 150, h: 198 },
    ax: 298,
    ay: 320,
  },
  {
    id: 'uk',
    // Great Britain + Ireland
    d: 'M502,114 L516,108 L524,124 L518,138 L504,138 Z M488,124 L498,120 L500,134 L488,136 Z',
    bbox: { x: 486, y: 106, w: 40, h: 34 },
    ax: 508,
    ay: 124,
  },
  {
    id: 'europe',
    // Continental Europe + Scandinavia
    d: 'M516,148 L530,144 L538,128 L554,122 L568,108 L586,102 L614,104 L636,112 L646,128 L636,144 L622,150 L608,162 L592,154 L584,166 L576,162 L570,152 L556,154 L544,158 L534,166 L516,168 L510,158 Z M556,102 L562,76 L584,60 L612,56 L624,70 L610,82 L594,84 L582,98 L568,104 Z',
    bbox: { x: 510, y: 56, w: 138, h: 112 },
    ax: 576,
    ay: 132,
  },
  {
    id: 'africa_me',
    // Africa + Horn + Madagascar + Arabian Peninsula
    d: 'M512,184 L542,176 L574,178 L604,186 L628,188 L646,204 L658,230 L674,242 L666,262 L648,278 L642,304 L632,334 L616,364 L596,386 L576,384 L562,356 L552,324 L542,296 L526,274 L506,258 L496,236 L498,210 Z M654,326 L664,320 L668,348 L658,360 L650,348 Z M636,174 L662,170 L688,190 L702,216 L686,230 L664,226 L646,206 Z',
    bbox: { x: 496, y: 170, w: 206, h: 216 },
    ax: 582,
    ay: 268,
  },
  {
    id: 'china',
    // Mainland China + Hong Kong
    d: 'M748,138 L788,126 L834,122 L878,128 L912,120 L930,136 L918,158 L906,176 L914,196 L896,218 L864,226 L834,222 L804,224 L778,212 L754,196 L740,174 L738,154 Z',
    bbox: { x: 738, y: 120, w: 192, h: 106 },
    ax: 842,
    ay: 176,
  },
  {
    id: 'south_korea',
    d: 'M926,160 L938,156 L942,178 L932,184 Z',
    bbox: { x: 924, y: 156, w: 20, h: 28 },
    ax: 934,
    ay: 170,
  },
  {
    id: 'taiwan',
    d: 'M918,210 L926,208 L928,224 L920,226 Z',
    bbox: { x: 916, y: 206, w: 14, h: 22 },
    ax: 923,
    ay: 217,
  },
  {
    id: 'japan',
    d: 'M956,144 L972,138 L978,154 L966,174 L956,192 L944,198 L942,184 L954,166 Z',
    bbox: { x: 942, y: 138, w: 36, h: 60 },
    ax: 960,
    ay: 168,
  },
  {
    id: 'india',
    d: 'M746,204 L778,208 L798,226 L788,256 L770,282 L756,262 L744,232 Z',
    bbox: { x: 744, y: 204, w: 54, h: 78 },
    ax: 770,
    ay: 238,
  },
  {
    id: 'sea_oceania',
    // SE Asia + Indonesia + Australia + NZ
    d: 'M814,224 L848,224 L868,242 L862,272 L846,282 L832,262 L818,248 Z M876,278 L918,284 L926,296 L882,298 Z M930,318 L966,306 L1006,308 L1038,326 L1054,354 L1044,386 L1018,406 L986,408 L956,392 L928,390 L912,372 L914,344 Z M1076,386 L1088,378 L1094,394 L1076,412 L1068,404 Z',
    bbox: { x: 912, y: 306, w: 144, h: 104 },
    ax: 984,
    ay: 356,
  },
]

function shortRegionLabel(name: string): string {
  const s = name.trim()
  if (/china\s+including\s+hong\s+kong/i.test(s)) return 'China & HK'
  if (/united\s+states\s+of\s+america/i.test(s)) return 'United States'
  if (/rest\s+of\s+(?:the\s+)?world/i.test(s)) return 'Rest of World'
  return s.length > 18 ? `${s.slice(0, 16).trim()}…` : s
}

export function resolveGeoFlagCode(name: string): FlagCode {
  const s = name.toLowerCase().trim()
  if (/\b(united states|u\.s\.|usa|us\b)\b/.test(s)) return 'us'
  if (/\b(china|hong kong|greater china|prc)\b/.test(s)) return 'cn'
  if (/\btaiwan\b/.test(s)) return 'tw'
  if (/\bjapan\b/.test(s)) return 'jp'
  if (/\b(south korea|korea)\b/.test(s)) return 'kr'
  if (/\b(united kingdom|uk\b|britain|england)\b/.test(s)) return 'gb'
  if (/\bgermany\b/.test(s)) return 'de'
  if (/\bfrance\b/.test(s)) return 'fr'
  if (/\bswitzerland\b/.test(s)) return 'ch'
  if (/\bcanada\b/.test(s)) return 'ca'
  if (/\bindia\b/.test(s)) return 'in'
  if (/\bbrazil\b/.test(s)) return 'br'
  if (/\baustralia\b/.test(s)) return 'au'
  if (/\b(europe|emea)\b/.test(s)) return 'eu'
  return 'globe'
}

export function mapRegionToMapZones(name: string): MapZoneId[] {
  const s = name.toLowerCase().trim()
  if (/\b(united states|u\.s\.|usa|us\b)\b/.test(s)) return ['us']
  if (/\bnorth america\b/.test(s)) return ['us', 'canada']
  if (/\bcanada\b/.test(s)) return ['canada']
  if (/\b(americas|western hemisphere)\b/.test(s)) return ['us', 'canada', 'mexico_latam']
  if (/\b(latin america|south america|brazil|latam|mexico)\b/.test(s)) return ['mexico_latam']
  if (/\b(china|hong kong|greater china|prc)\b/.test(s)) return ['china']
  if (/\btaiwan\b/.test(s)) return ['taiwan']
  if (/\b(south korea|korea)\b/.test(s)) return ['south_korea']
  if (/\bjapan\b/.test(s)) return ['japan']
  if (/\b(united kingdom|uk\b|britain|england)\b/.test(s)) return ['uk']
  if (/\bemea\b/.test(s)) return ['europe', 'uk', 'africa_me']
  if (/\b(europe|germany|france|switzerland|netherlands|nordic|italy|spain)\b/.test(s)) return ['europe', 'uk']
  if (/\b(middle east|africa|israel|saudi|uae)\b/.test(s)) return ['africa_me']
  if (/\bindia\b/.test(s)) return ['india']
  if (/\b(asia|apac|pacific|singapore|australia|oceania|southeast)\b/.test(s)) return ['sea_oceania']
  return ['europe', 'africa_me', 'india', 'sea_oceania', 'mexico_latam']
}

/** Authentische, Dark-UI-harmonische Vektorflaggen (für SVG <clipPath> in Ländern & runde Mini-Badges). */
function FlagGraphic({ code, x, y, w, h, zoneId }: { code: FlagCode; x: number; y: number; w: number; h: number; zoneId?: MapZoneId }) {
  if (code === 'us') {
    const stripeH = h / 13
    const cw = w * 0.42
    const ch = stripeH * 7
    const stars: { sx: number; sy: number }[] = []
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        stars.push({ sx: x + cw * (0.12 + c * 0.155), sy: y + ch * (0.14 + r * 0.18) })
      }
    }
    return (
      <g>
        {/* Contiguous US stripes + navy canton */}
        {Array.from({ length: 13 }).map((_, idx) => (
          <rect
            key={idx}
            x={x}
            y={y + idx * stripeH}
            width={w}
            height={stripeH + 0.4}
            fill={idx % 2 === 0 ? '#C8373E' : '#ECEEF2'}
          />
        ))}
        <rect x={x} y={y} width={cw} height={ch} fill="#18366B" />
        {stars.map((st, idx) => (
          <circle key={idx} cx={st.sx} cy={st.sy} r={Math.max(1.1, Math.min(2.1, h * 0.022))} fill="#F4F6FA" />
        ))}
        {/* Alaska (upper-left polygon) filled cleanly with US navy + white stars when clipped on world map */}
        {zoneId === 'us' ? (
          <g>
            <rect x={40} y={70} width={64} height={56} fill="#18366B" />
            <circle cx={62} cy={98} r={2.2} fill="#F4F6FA" />
            <circle cx={72} cy={90} r={1.8} fill="#F4F6FA" />
            <circle cx={80} cy={96} r={1.8} fill="#F4F6FA" />
            <circle cx={84} cy={104} r={1.8} fill="#F4F6FA" />
            <circle cx={74} cy={108} r={1.8} fill="#F4F6FA" />
          </g>
        ) : null}
      </g>
    )
  }

  if (code === 'cn') {
    const bigX = zoneId === 'china' ? x + w * 0.28 : x + w * 0.24
    const bigY = zoneId === 'china' ? y + h * 0.42 : y + h * 0.34
    const sr = Math.max(2.2, h * 0.1)
    const smallStars = [
      { cx: bigX + sr * 2.1, cy: bigY - sr * 1.15 },
      { cx: bigX + sr * 2.65, cy: bigY - sr * 0.25 },
      { cx: bigX + sr * 2.5, cy: bigY + sr * 0.78 },
      { cx: bigX + sr * 1.85, cy: bigY + sr * 1.55 },
    ]
    const starPath = (cx: number, cy: number, r: number) => {
      const pts: string[] = []
      for (let i = 0; i < 10; i++) {
        const ang = (-Math.PI / 2) + (i * Math.PI) / 5
        const rad = i % 2 === 0 ? r : r * 0.4
        pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`)
      }
      return `M${pts.join(' L')} Z`
    }
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#C92A2A" />
        <path d={starPath(bigX, bigY, sr)} fill="#F5C542" />
        {smallStars.map((st, idx) => (
          <path key={idx} d={starPath(st.cx, st.cy, sr * 0.38)} fill="#F5C542" />
        ))}
      </g>
    )
  }

  if (code === 'eu') {
    const cx = x + w / 2
    const cy = y + h / 2
    const r = Math.min(w, h) * 0.28
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#1B438A" />
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * Math.PI) / 6
          return <circle key={i} cx={cx + Math.cos(ang) * r} cy={cy + Math.sin(ang) * r} r={Math.max(1.2, r * 0.14)} fill="#F5C542" />
        })}
      </g>
    )
  }

  if (code === 'jp') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#F2F3F5" />
        <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) * 0.3} fill="#C92A2A" />
      </g>
    )
  }

  if (code === 'gb') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#18366B" />
        <line x1={x} y1={y} x2={x + w} y2={y + h} stroke="#F2F3F5" strokeWidth={h * 0.18} />
        <line x1={x + w} y1={y} x2={x} y2={y + h} stroke="#F2F3F5" strokeWidth={h * 0.18} />
        <line x1={x} y1={y} x2={x + w} y2={y + h} stroke="#C8373E" strokeWidth={h * 0.08} />
        <line x1={x + w} y1={y} x2={x} y2={y + h} stroke="#C8373E" strokeWidth={h * 0.08} />
        <rect x={x} y={y + h * 0.36} width={w} height={h * 0.28} fill="#F2F3F5" />
        <rect x={x + w * 0.38} y={y} width={w * 0.24} height={h} fill="#F2F3F5" />
        <rect x={x} y={y + h * 0.42} width={w} height={h * 0.16} fill="#C8373E" />
        <rect x={x + w * 0.43} y={y} width={w * 0.14} height={h} fill="#C8373E" />
      </g>
    )
  }

  if (code === 'de') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h / 3 + 0.5} fill="#1A1A1D" />
        <rect x={x} y={y + h / 3} width={w} height={h / 3 + 0.5} fill="#C92A2A" />
        <rect x={x} y={y + (2 * h) / 3} width={w} height={h / 3 + 0.5} fill="#F5C542" />
      </g>
    )
  }

  if (code === 'fr') {
    return (
      <g>
        <rect x={x} y={y} width={w / 3 + 0.5} height={h} fill="#1B438A" />
        <rect x={x + w / 3} y={y} width={w / 3 + 0.5} height={h} fill="#F2F3F5" />
        <rect x={x + (2 * w) / 3} y={y} width={w / 3 + 0.5} height={h} fill="#C92A2A" />
      </g>
    )
  }

  if (code === 'ch') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#C92A2A" />
        <rect x={x + w * 0.42} y={y + h * 0.2} width={w * 0.16} height={h * 0.6} fill="#F2F3F5" />
        <rect x={x + w * 0.24} y={y + h * 0.39} width={w * 0.52} height={h * 0.22} fill="#F2F3F5" />
      </g>
    )
  }

  if (code === 'ca') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#F2F3F5" />
        <rect x={x} y={y} width={w * 0.26} height={h} fill="#C92A2A" />
        <rect x={x + w * 0.74} y={y} width={w * 0.26} height={h} fill="#C92A2A" />
        <polygon points={`${x + w * 0.5},${y + h * 0.24} ${x + w * 0.58},${y + h * 0.5} ${x + w * 0.52},${y + h * 0.76} ${x + w * 0.48},${y + h * 0.76} ${x + w * 0.42},${y + h * 0.5}`} fill="#C92A2A" />
      </g>
    )
  }

  if (code === 'in') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h / 3 + 0.5} fill="#E67E22" />
        <rect x={x} y={y + h / 3} width={w} height={h / 3 + 0.5} fill="#F2F3F5" />
        <rect x={x} y={y + (2 * h) / 3} width={w} height={h / 3 + 0.5} fill="#2E7D32" />
        <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) * 0.12} fill="none" stroke="#18366B" strokeWidth={1.6} />
      </g>
    )
  }

  if (code === 'tw') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#C92A2A" />
        <rect x={x} y={y} width={w * 0.5} height={h * 0.5} fill="#18366B" />
        <circle cx={x + w * 0.25} cy={y + h * 0.25} r={Math.min(w, h) * 0.12} fill="#F2F3F5" />
      </g>
    )
  }

  if (code === 'kr') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#F2F3F5" />
        <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) * 0.24} fill="#C92A2A" />
        <path d={`M${x + w / 2 - Math.min(w, h) * 0.24},${y + h / 2} A${Math.min(w, h) * 0.24},${Math.min(w, h) * 0.24} 0 0 0 ${x + w / 2 + Math.min(w, h) * 0.24},${y + h / 2} Z`} fill="#18366B" />
      </g>
    )
  }

  if (code === 'br') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#1E7D4A" />
        <polygon points={`${x + w / 2},${y + h * 0.16} ${x + w * 0.84},${y + h / 2} ${x + w / 2},${y + h * 0.84} ${x + w * 0.16},${y + h / 2}`} fill="#F5C542" />
        <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) * 0.18} fill="#18366B" />
      </g>
    )
  }

  if (code === 'au') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#18366B" />
        <rect x={x} y={y} width={w * 0.45} height={h * 0.45} fill="#10254B" />
        <line x1={x} y1={y + h * 0.22} x2={x + w * 0.45} y2={y + h * 0.22} stroke="#F2F3F5" strokeWidth={h * 0.1} />
        <line x1={x + w * 0.22} y1={y} x2={x + w * 0.22} y2={y + h * 0.45} stroke="#F2F3F5" strokeWidth={h * 0.1} />
        <circle cx={x + w * 0.72} cy={y + h * 0.65} r={Math.max(1.5, h * 0.08)} fill="#F2F3F5" />
        <circle cx={x + w * 0.65} cy={y + h * 0.35} r={Math.max(1.2, h * 0.06)} fill="#F2F3F5" />
      </g>
    )
  }

  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#4E6580" />
    </g>
  )
}

function MiniFlagBadge({ code, size = 22, color }: { code: FlagCode; size?: number; color: string }) {
  const clipId = `mini-flag-${code}-${size}`
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0, display: 'block' }}>
      <defs>
        <clipPath id={clipId}>
          <circle cx={size / 2} cy={size / 2} r={size / 2 - 1} />
        </clipPath>
      </defs>
      {code === 'globe' ? (
        <g>
          <circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill={mitAlpha(color, 0.2)} stroke={color} strokeWidth={1.4} />
          <ellipse cx={size / 2} cy={size / 2} rx={size * 0.2} ry={size / 2 - 2} fill="none" stroke={color} strokeWidth={1} />
          <line x1={2} y1={size / 2} x2={size - 2} y2={size / 2} stroke={color} strokeWidth={1} />
        </g>
      ) : (
        <g>
          <g clipPath={`url(#${clipId})`}>
            <FlagGraphic code={code} x={0} y={0} w={size} h={size} />
          </g>
          <circle cx={size / 2} cy={size / 2} r={size / 2 - 0.8} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth={1.2} />
        </g>
      )}
    </svg>
  )
}

export function GeografieWeltkarte({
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
  const firma = bereinigeFirmenname(sp.p.firmenname)

  // Mappe jede Zone auf die erst-stärkste zugeordnete Region + deren Flagge
  const zoneMatch = new Map<MapZoneId, { geoIdx: number; color: string; share: number; name: string; flag: FlagCode }>()
  geos.forEach((g, idx) => {
    const zones = mapRegionToMapZones(g.name)
    const flag = resolveGeoFlagCode(g.name)
    for (const zId of zones) {
      const prev = zoneMatch.get(zId)
      if (!prev || g.anteilPct > prev.share) {
        zoneMatch.set(zId, { geoIdx: idx, color: SEG_PALETTE[idx % SEG_PALETTE.length]!, share: g.anteilPct, name: g.name, flag })
      }
    }
  })

  // Bestimme für jede Region einen klaren Pin-Anker (ohne Überlappung)
  const pinAnker = geos.slice(0, 5).map((g, idx) => {
    const zones = mapRegionToMapZones(g.name)
    const primaryZone = WORLD_ZONES.find((z) => z.id === zones[0]) ?? WORLD_ZONES[5]!
    const color = SEG_PALETTE[idx % SEG_PALETTE.length]!
    const flag = resolveGeoFlagCode(g.name)
    const isOther = /\bother|rest of world|international\b/i.test(g.name)
    const ax = isOther ? 582 : primaryZone.ax
    const ay = isOther ? 228 : primaryZone.ay
    return { g, idx, color, flag, ax, ay, isOther }
  })

  const pulseR = 14 + (frame % 42) * 0.55
  const pulseOp = 0.65 * (1 - (frame % 42) / 42)

  return (
    <AbsoluteFill style={{ padding: '74px 92px 54px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: ein(local, 0, 12) }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3.5, color: akzent }}>
            GEOGRAPHIC REVENUE MAP{sp.p.segmente?.jahr ? ` · FISCAL ${sp.p.segmente.jahr}` : ''}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 6 }}>
            Where {firma}&apos;s Revenue Comes From
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px 8px 8px', borderRadius: 999, background: 'rgba(243,241,236,0.04)', border: '1px solid rgba(243,241,236,0.12)' }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.5, color: LONG_TEXT }}>{sp.p.ticker}</span>
        </div>
      </div>

      {/* Stylized Dark-UI SVG World Map with Country-Clipped Vector Flags */}
      <div
        style={{
          width: '100%',
          height: 500,
          borderRadius: 28,
          background: 'radial-gradient(ellipse at 50% 45%, rgba(30,36,46,0.58) 0%, rgba(12,12,16,0.96) 72%)',
          border: '1px solid rgba(243,241,236,0.10)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <svg width={1560} height={490} viewBox="0 0 1160 460">
          <defs>
            {WORLD_ZONES.map((z) => (
              <clipPath key={`cp-${z.id}`} id={`zone-clip-${z.id}`}>
                <path d={z.d} />
              </clipPath>
            ))}
          </defs>

          {/* Subtle latitude / longitude grid */}
          {[90, 180, 270, 360].map((y) => (
            <line key={`lat-${y}`} x1={20} y1={y} x2={1140} y2={y} stroke="rgba(243,241,236,0.045)" strokeWidth={1} strokeDasharray="4 8" />
          ))}
          {[220, 440, 660, 880].map((x) => (
            <line key={`lon-${x}`} x1={x} y1={20} x2={x} y2={440} stroke="rgba(243,241,236,0.045)" strokeWidth={1} strokeDasharray="4 8" />
          ))}

          {/* Russia / Northern Eurasia background silhouette for recognizable world shape */}
          <path
            d="M622,74 L658,60 L712,52 L774,48 L842,46 L916,52 L986,62 L1044,76 L1068,94 L1032,112 L994,116 L954,126 L912,120 L878,128 L834,122 L788,126 L748,138 L712,142 L684,132 L646,128 L636,112 L620,96 Z"
            fill="rgba(243,241,236,0.065)"
            stroke="rgba(243,241,236,0.14)"
            strokeWidth={1.1}
            strokeLinejoin="round"
          />

          {/* Interactive Region Landmasses + Country-Clipped Flags */}
          {WORLD_ZONES.map((z) => {
            const match = zoneMatch.get(z.id)
            const isAct = match != null && (aktivIdx == null || aktivIdx === match.geoIdx)
            const hasFlag = match != null && match.flag !== 'globe'
            const stroke = match ? (isAct ? match.color : mitAlpha(match.color, 0.45)) : 'rgba(243,241,236,0.14)'
            return (
              <g key={z.id}>
                {hasFlag ? (
                  <>
                    <g clipPath={`url(#zone-clip-${z.id})`} opacity={isAct ? 0.9 * grow : 0.44}>
                      <FlagGraphic code={match.flag} x={z.bbox.x} y={z.bbox.y} w={z.bbox.w} h={z.bbox.h} zoneId={z.id} />
                      <path d={z.d} fill="rgba(10,12,18,0.14)" />
                    </g>
                    <path d={z.d} fill="none" stroke={stroke} strokeWidth={isAct ? 2.4 : 1.3} strokeLinejoin="round" />
                  </>
                ) : (
                  <path
                    d={z.d}
                    fill={match ? match.color : 'rgba(243,241,236,0.095)'}
                    fillOpacity={match ? (isAct ? 0.62 * grow : 0.24) : 0.68}
                    stroke={stroke}
                    strokeWidth={isAct ? 2.2 : 1.0}
                    strokeLinejoin="round"
                  />
                )}
              </g>
            )
          })}

          {/* Glowing Pins & Non-Overlapping Flag Callout Badges */}
          {pinAnker.map(({ g, idx, color, flag, ax, ay, isOther }) => {
            const isAct = aktivIdx == null || aktivIdx === idx
            const boxW = 214
            const boxX = isOther
              ? 414
              : ax > 720
                ? Math.min(924, ax - 18)
                : ax < 300
                  ? Math.max(24, ax - 84)
                  : ax - boxW / 2
            const boxY = isOther
              ? 294
              : ay > 280
                ? ay - 96
                : ay < 140
                  ? ay + 36
                  : ax > 720
                    ? ay + 66
                    : ay + 54
            const badgeLabel = shortRegionLabel(g.name)
            return (
              <g key={g.name} opacity={ein(local, 6 + idx * 4, 12) * (isAct ? 1 : 0.66)}>
                {/* Leader line */}
                <line x1={ax} y1={ay} x2={boxX + boxW / 2} y2={boxY + 29} stroke={color} strokeWidth={1.6} strokeDasharray="3 3" opacity={0.85} />
                {/* Pulsing radar ring */}
                {isAct ? <circle cx={ax} cy={ay} r={pulseR} fill="none" stroke={color} strokeWidth={2} opacity={pulseOp} /> : null}
                <circle cx={ax} cy={ay} r={isAct ? 7.5 : 5} fill={color} stroke="#0C0C0E" strokeWidth={2.2} />

                {/* Floating Callout Badge with Mini Flag */}
                <rect
                  x={boxX}
                  y={boxY}
                  width={boxW}
                  height={60}
                  rx={13}
                  fill="rgba(12,13,18,0.95)"
                  stroke={isAct ? color : mitAlpha(color, 0.45)}
                  strokeWidth={isAct ? 2 : 1.2}
                />
                <foreignObject x={boxX + 12} y={boxY + 17} width={26} height={26}>
                  <MiniFlagBadge code={flag} size={24} color={color} />
                </foreignObject>
                <text x={boxX + 44} y={boxY + 24} fill={LONG_TEXT} fillOpacity={0.82} fontFamily={LONG_SANS} fontSize={14} fontWeight={600}>
                  {badgeLabel}
                </text>
                <text x={boxX + 44} y={boxY + 48} fill={color} fontFamily={LONG_DISPLAY} fontSize={23} fontWeight={900}>
                  {pct(g.anteilPct)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      {/* Bottom Compact Ranked Breakdown Cards with Circular Mini Flags */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, geos.length))}, 1fr)`,
          gap: 22,
        }}
      >
        {geos.slice(0, 4).map((g, k) => {
          const col = SEG_PALETTE[k % SEG_PALETTE.length]!
          const flag = resolveGeoFlagCode(g.name)
          const isAct = aktivIdx == null || aktivIdx === k
          const barW = Math.max(2, Math.min(100, g.anteilPct)) * grow
          return (
            <div
              key={g.name}
              style={{
                background: LONG_PANEL,
                border: `2px solid ${aktivIdx === k ? col : 'rgba(243,241,236,0.10)'}`,
                borderRadius: 20,
                padding: '20px 24px',
                opacity: isAct ? ein(local, 4 + k * 4, 12) : 0.42,
                transform: `scale(${aktivIdx === k ? 1.02 : 1})`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <MiniFlagBadge code={flag} size={26} color={col} />
                  <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {g.name}
                  </span>
                </div>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: aktivIdx === k ? col : LONG_TEXT, whiteSpace: 'nowrap' }}>
                  {pct(g.anteilPct)}
                </span>
              </div>
              <div style={{ marginTop: 14, height: 10, borderRadius: 5, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                <div style={{ width: `${barW}%`, height: '100%', borderRadius: 5, background: col }} />
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
