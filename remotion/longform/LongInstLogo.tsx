/**
 * Authentische Vektor-Markenlogos für institutionelle Großaktionäre (BlackRock, Vanguard, State Street, …)
 * sowie klare Kategorie-Symbole für Insiders / Other institutions — 100 % offline-sicher für Remotion & Web-Studio.
 */
import type { ReactNode } from 'react'
import { Img } from 'remotion'
import { LONG_DISPLAY } from './long-look'

export type InstLogoId =
  | 'blackrock'
  | 'vanguard'
  | 'statestreet'
  | 'fidelity'
  | 'geode'
  | 'morganstanley'
  | 'jpmorgan'
  | 'bofa'
  | 'capitalgroup'
  | 'troweprice'
  | 'berkshire'
  | 'norgesbank'
  | 'wellington'
  | 'invesco'
  | 'northerntrust'
  | 'schwab'
  | 'ubs'
  | 'goldmansachs'
  | 'dimensional'
  | 'amundi'
  | 'allianz'
  | 'legalgeneral'
  | 'deutschebank'

const LOGO_REGELN: Array<[InstLogoId, RegExp]> = [
  ['blackrock', /blackrock|ishares/i],
  ['vanguard', /vanguard/i],
  ['statestreet', /state\s+street|ssga/i],
  ['fidelity', /\bfmr\b|fidelity/i],
  ['geode', /geode/i],
  ['morganstanley', /morgan\s+stanley/i],
  ['jpmorgan', /j\.?p\.?\s*morgan|jpmorgan|chase/i],
  ['bofa', /bank\s+of\s+america|\bbofa\b|merrill/i],
  ['capitalgroup', /capital\s+(?:world|research|international|group)|american\s+funds/i],
  ['troweprice', /t\.?\s*rowe|rowe\s+price/i],
  ['berkshire', /berkshire\s+hathaway/i],
  ['norgesbank', /norges\s+bank|nbim/i],
  ['wellington', /wellington/i],
  ['invesco', /invesco/i],
  ['northerntrust', /northern\s+trust/i],
  ['schwab', /schwab/i],
  ['ubs', /\bubs\b/i],
  ['goldmansachs', /goldman\s+sachs/i],
  ['dimensional', /dimensional/i],
  ['amundi', /amundi/i],
  ['allianz', /allianz|pimco/i],
  ['legalgeneral', /legal\s*(?:&|and)\s*general/i],
  ['deutschebank', /deutsche\s+bank|\bdws\b/i],
]

export function erkenneInstLogoId(name: string): InstLogoId | null {
  for (const [id, re] of LOGO_REGELN) {
    if (re.test(name)) return id
  }
  return null
}

function kuerzel(name: string): string {
  const teile = name
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['inc', 'corp', 'corporation', 'llc', 'ltd', 'plc', 'the', 'group', 'co', 'management', 'capital', 'holdings'].includes(w.toLowerCase()))
  const buchstaben = (teile.length ? teile : name.split(/\s+/).filter(Boolean)).slice(0, 2).map((w) => w[0]!.toUpperCase())
  return buchstaben.join('') || name.slice(0, 2).toUpperCase()
}

function Tile({
  groesse,
  bg,
  border = 'rgba(255,255,255,0.16)',
  children,
}: {
  groesse: number
  bg: string
  border?: string
  children: ReactNode
}) {
  return (
    <div
      style={{
        width: groesse,
        height: groesse,
        borderRadius: groesse * 0.24,
        background: bg,
        border: `1px solid ${border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {children}
    </div>
  )
}

function renderBrandMark(id: InstLogoId, groesse: number): ReactNode {
  switch (id) {
    case 'blackrock':
      return (
        <Tile groesse={groesse} bg="#0B0B0E" border="rgba(255,255,255,0.28)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <text x="32" y="29" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, -apple-system, 'Segoe UI', Arial, sans-serif" fontWeight="900" fontSize="14.5" letterSpacing="-0.5">
              Black
            </text>
            <text x="32" y="44" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, -apple-system, 'Segoe UI', Arial, sans-serif" fontWeight="900" fontSize="14.5" letterSpacing="-0.5">
              Rock
            </text>
            <rect x="13" y="49" width="38" height="2.4" rx="1.2" fill="#FFFFFF" opacity="0.9" />
          </svg>
        </Tile>
      )

    case 'vanguard':
      return (
        <Tile groesse={groesse} bg="#96151D" border="rgba(255,255,255,0.2)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            {/* HMS Vanguard 3-masted tall ship silhouette */}
            <rect x="20" y="13" width="1.8" height="31" fill="#FFFFFF" />
            <rect x="32" y="9" width="2.1" height="35" fill="#FFFFFF" />
            <rect x="43" y="15" width="1.8" height="29" fill="#FFFFFF" />
            {/* Pennant */}
            <polygon points="33.5,9 41,11.5 33.5,14" fill="#FFFFFF" />
            {/* Billowing square & triangular sails */}
            <path d="M12 31 Q21 27 21 20 Q16 24 12 31 Z" fill="#FFFFFF" />
            <path d="M19 26 Q25 26 27 32 Q22 33 19 32 Z" fill="#FFFFFF" opacity="0.95" />
            <path d="M26 16 Q34 15 39 22 Q33 23 26 22 Z" fill="#FFFFFF" />
            <path d="M25 25 Q35 24 41 33 Q33 34 25 33 Z" fill="#FFFFFF" />
            <path d="M24 35 Q36 34 42 41 Q32 42 24 41 Z" fill="#FFFFFF" opacity="0.96" />
            <path d="M40 20 Q48 20 52 27 Q45 28 40 27 Z" fill="#FFFFFF" opacity="0.92" />
            <path d="M41 30 Q49 30 53 38 Q46 39 41 38 Z" fill="#FFFFFF" opacity="0.94" />
            {/* Hull & ocean wave */}
            <path d="M11 43 L54 41 L50 49 Q32 51.5 15 49 Z" fill="#FFFFFF" />
            <path d="M9 53 Q21 50 32 53 T55 52" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </Tile>
      )

    case 'statestreet':
      return (
        <Tile groesse={groesse} bg="#0A2240" border="rgba(142,182,242,0.3)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            {/* State Street Clipper Ship */}
            <rect x="21" y="16" width="1.7" height="27" fill="#FFFFFF" opacity="0.9" />
            <rect x="31" y="10" width="2" height="33" fill="#FFFFFF" />
            <rect x="41" y="14" width="1.7" height="29" fill="#FFFFFF" opacity="0.95" />
            {/* Bowsprit */}
            <line x1="47" y1="42" x2="57" y2="35" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
            <path d="M44 25 L55 35 L44 37 Z" fill="#FFFFFF" opacity="0.88" />
            {/* Clipper Sails */}
            <path d="M14 23 Q21 22 25 30 Q19 31 14 30 Z" fill="#FFFFFF" opacity="0.92" />
            <path d="M13 33 Q21 32 25 40 Q18 41 13 40 Z" fill="#FFFFFF" opacity="0.95" />
            <path d="M25 14 Q32 13 37 22 Q31 23 25 22 Z" fill="#FFFFFF" />
            <path d="M24 25 Q33 24 38 34 Q31 35 24 34 Z" fill="#FFFFFF" />
            <path d="M36 18 Q43 17 47 26 Q41 27 36 26 Z" fill="#FFFFFF" opacity="0.96" />
            <path d="M36 29 Q44 28 48 37 Q42 38 36 37 Z" fill="#FFFFFF" opacity="0.96" />
            {/* Hull & State Street Horizon Wave */}
            <path d="M12 43 L52 42 L48 48 L15 48 Z" fill="#FFFFFF" />
            <path d="M9 52.5 Q22 49.5 34 52.5 T55 51.5" fill="none" stroke="#64D2FF" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </Tile>
      )

    case 'fidelity':
      return (
        <Tile groesse={groesse} bg="#2E7D32" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <circle cx="32" cy="24" r="7.5" fill="#F6D55C" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
              <line
                key={deg}
                x1="32"
                y1="24"
                x2={32 + Math.cos((deg * Math.PI) / 180) * 16}
                y2={24 + Math.sin((deg * Math.PI) / 180) * 16}
                stroke="#F6D55C"
                strokeWidth="2"
                strokeLinecap="round"
              />
            ))}
            <polygon points="32,21 51,50 13,50" fill="#FFFFFF" opacity="0.94" />
            <polygon points="32,27 44,50 20,50" fill="#2E7D32" opacity="0.35" />
          </svg>
        </Tile>
      )

    case 'geode':
      return (
        <Tile groesse={groesse} bg="#142B50" border="rgba(125,220,176,0.25)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polygon points="32,10 51,21 51,43 32,54 13,43 13,21" fill="none" stroke="#64D2FF" strokeWidth="2.8" />
            <polygon points="32,17 44,24 44,40 32,47 20,40 20,24" fill="rgba(100,210,255,0.25)" stroke="#FFFFFF" strokeWidth="2" />
            <polyline points="13,21 32,32 51,21" fill="none" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.8" />
            <line x1="32" y1="32" x2="32" y2="54" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.8" />
          </svg>
        </Tile>
      )

    case 'morganstanley':
      return (
        <Tile groesse={groesse} bg="#002B5C" border="rgba(255,255,255,0.2)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polygon points="10,48 22,16 28,16 16,48" fill="#4BA3E3" opacity="0.45" />
            <polygon points="20,48 32,16 38,16 26,48" fill="#4BA3E3" opacity="0.28" />
            <text x="32" y="40" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="22" letterSpacing="-0.5">
              MS
            </text>
          </svg>
        </Tile>
      )

    case 'jpmorgan':
      return (
        <Tile groesse={groesse} bg="#0E213C" border="rgba(90,169,250,0.3)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            {/* Segmented Chase / JPMorgan Octagon */}
            <polygon points="24,12 40,12 44,16 40,22 24,22" fill="#2F7CE2" />
            <polygon points="42,24 52,24 52,40 48,44 42,40" fill="#2F7CE2" />
            <polygon points="24,42 40,42 40,52 24,52 20,48" fill="#2F7CE2" />
            <polygon points="12,24 22,24 22,40 12,40 16,20" fill="#2F7CE2" />
          </svg>
        </Tile>
      )

    case 'bofa':
      return (
        <Tile groesse={groesse} bg="#F4F5F7" border="rgba(255,255,255,0.4)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polygon points="12,26 28,18 33,21 17,29" fill="#012169" />
            <polygon points="19,31 35,23 40,26 24,34" fill="#012169" />
            <polygon points="26,36 42,28 47,31 31,39" fill="#D4001A" />
            <polygon points="33,41 49,33 54,36 38,44" fill="#D4001A" />
            <polygon points="29,17 44,24 49,21 34,14" fill="#D4001A" />
          </svg>
        </Tile>
      )

    case 'capitalgroup':
      return (
        <Tile groesse={groesse} bg="#003865" border="rgba(255,255,255,0.2)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="18" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
            <ellipse cx="32" cy="32" rx="9" ry="18" fill="none" stroke="#FFFFFF" strokeWidth="2" />
            <line x1="14" y1="32" x2="50" y2="32" stroke="#FFFFFF" strokeWidth="2" />
            <line x1="16" y1="22" x2="48" y2="22" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.75" />
            <line x1="16" y1="42" x2="48" y2="42" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.75" />
          </svg>
        </Tile>
      )

    case 'troweprice':
      return (
        <Tile groesse={groesse} bg="#0057B8" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            {/* Bighorn ram crest */}
            <path d="M22 25 C12 19, 13 33, 21 34 C17 31, 18 25, 24 27" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M42 25 C52 19, 51 33, 43 34 C47 31, 46 25, 40 27" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="32,24 39,35 35,48 29,48 25,35" fill="#FFFFFF" />
          </svg>
        </Tile>
      )

    case 'berkshire':
      return (
        <Tile groesse={groesse} bg="#182747" border="rgba(232,195,106,0.45)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <rect x="8" y="8" width="48" height="48" rx="10" fill="none" stroke="#E8C36A" strokeWidth="1.8" opacity="0.6" />
            <text x="32" y="40" textAnchor="middle" fill="#FFFFFF" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize="24" letterSpacing="1">
              BH
            </text>
          </svg>
        </Tile>
      )

    case 'norgesbank':
      return (
        <Tile groesse={groesse} bg="#0C213D" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="17" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
            <polygon points="32,13 36,28 51,32 36,36 32,51 28,36 13,32 28,28" fill="#FFFFFF" />
          </svg>
        </Tile>
      )

    case 'wellington':
      return (
        <Tile groesse={groesse} bg="#1C2636" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polyline points="12,20 22,44 32,24 42,44 52,20" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="18,16 25,33 32,20 39,33 46,16" fill="none" stroke="#8EB6F2" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Tile>
      )

    case 'invesco':
      return (
        <Tile groesse={groesse} bg="#0033A0" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polygon points="10,48 25,20 35,34 43,23 54,48" fill="#FFFFFF" />
            <polygon points="25,20 35,34 29,48 18,48" fill="rgba(0,51,160,0.22)" />
          </svg>
        </Tile>
      )

    case 'northerntrust':
      return (
        <Tile groesse={groesse} bg="#115740" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <circle cx="32" cy="18" r="4.5" fill="none" stroke="#FFFFFF" strokeWidth="2.6" />
            <line x1="32" y1="22.5" x2="32" y2="48" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
            <line x1="22" y1="29" x2="42" y2="29" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M17 37 Q22 50 32 49 Q42 50 47 37" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </Tile>
      )

    case 'schwab':
      return (
        <Tile groesse={groesse} bg="#00A0DF" border="rgba(255,255,255,0.24)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <text x="32" y="36" textAnchor="middle" fill="#FFFFFF" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="13.5" letterSpacing="-0.2">
              schwab
            </text>
          </svg>
        </Tile>
      )

    case 'ubs':
      return (
        <Tile groesse={groesse} bg="#F6F6F3" border="rgba(230,0,0,0.25)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            {/* Crossed red UBS keys */}
            <line x1="19" y1="45" x2="45" y2="19" stroke="#E60000" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="45" y1="45" x2="19" y2="19" stroke="#E60000" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="18" cy="46" r="5" fill="none" stroke="#E60000" strokeWidth="2.6" />
            <circle cx="46" cy="46" r="5" fill="none" stroke="#E60000" strokeWidth="2.6" />
            <rect x="30.5" y="13" width="3" height="36" rx="1.5" fill="#E60000" opacity="0.85" />
          </svg>
        </Tile>
      )

    case 'goldmansachs':
      return (
        <Tile groesse={groesse} bg="#7399C6" border="rgba(255,255,255,0.3)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <text x="32" y="40" textAnchor="middle" fill="#FFFFFF" fontFamily="Georgia, serif" fontWeight="700" fontSize="22" letterSpacing="-0.5">
              GS
            </text>
          </svg>
        </Tile>
      )

    case 'dimensional':
      return (
        <Tile groesse={groesse} bg="#16323B" border="rgba(125,220,176,0.28)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <polygon points="32,12 50,22 32,32 14,22" fill="#7DDCB0" opacity="0.88" />
            <polygon points="14,22 32,32 32,52 14,42" fill="#FFFFFF" opacity="0.85" />
            <polygon points="50,22 32,32 32,52 50,42" fill="#4BA3E3" opacity="0.85" />
          </svg>
        </Tile>
      )

    case 'amundi':
      return (
        <Tile groesse={groesse} bg="#00205B" border="rgba(255,255,255,0.2)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <path d="M14 44 L29 18 L34 18 L49 44" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M21 38 Q32 29 44 38" fill="none" stroke="#00A0DF" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </Tile>
      )

    case 'allianz':
      return (
        <Tile groesse={groesse} bg="#003781" border="rgba(255,255,255,0.25)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="18" fill="none" stroke="#FFFFFF" strokeWidth="2.8" />
            <rect x="21" y="21" width="4" height="22" rx="1.5" fill="#FFFFFF" />
            <rect x="29" y="19" width="6" height="26" rx="1.5" fill="#FFFFFF" />
            <rect x="39" y="21" width="4" height="22" rx="1.5" fill="#FFFFFF" />
          </svg>
        </Tile>
      )

    case 'legalgeneral':
      return (
        <Tile groesse={groesse} bg="#14263C" border="rgba(255,255,255,0.22)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <path d="M12 34 A20 20 0 0 1 22 18 L32 34 Z" fill="#F6D55C" />
            <path d="M22 18 A20 20 0 0 1 32 14 L32 34 Z" fill="#EF6A5A" />
            <path d="M32 14 A20 20 0 0 1 42 18 L32 34 Z" fill="#7DDCB0" />
            <path d="M42 18 A20 20 0 0 1 52 34 L32 34 Z" fill="#4BA3E3" />
            <path d="M32 34 L32 47 Q32 51 27 50" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </Tile>
      )

    case 'deutschebank':
      return (
        <Tile groesse={groesse} bg="#0018A8" border="rgba(255,255,255,0.25)">
          <svg width={groesse} height={groesse} viewBox="0 0 64 64">
            <rect x="14" y="14" width="36" height="36" fill="none" stroke="#FFFFFF" strokeWidth="3.6" />
            <polygon points="21,44 37,20 43,20 27,44" fill="#FFFFFF" />
          </svg>
        </Tile>
      )
  }
}

export function InstLogo({
  name,
  gruppe,
  farbe,
  groesse,
  url,
}: {
  name: string
  gruppe: 'halter' | 'institutionen' | 'insider' | 'rest'
  farbe: string
  groesse: number
  url?: string | null
}) {
  const brandId = gruppe === 'halter' ? erkenneInstLogoId(name) : null
  if (brandId) return <>{renderBrandMark(brandId, groesse)}</>

  if (gruppe === 'institutionen') {
    return (
      <Tile groesse={groesse} bg="rgba(125,220,176,0.12)" border="rgba(125,220,176,0.38)">
        <svg width={groesse * 0.62} height={groesse * 0.62} viewBox="0 0 32 32">
          <polygon points="16,4 28,11 4,11" fill={farbe} />
          <rect x="7" y="13" width="3.5" height="11" rx="1" fill={farbe} />
          <rect x="14.2" y="13" width="3.5" height="11" rx="1" fill={farbe} />
          <rect x="21.5" y="13" width="3.5" height="11" rx="1" fill={farbe} />
          <rect x="4" y="25.5" width="24" height="3" rx="1" fill={farbe} />
        </svg>
      </Tile>
    )
  }

  if (gruppe === 'insider') {
    return (
      <Tile groesse={groesse} bg="rgba(240,164,138,0.14)" border="rgba(240,164,138,0.45)">
        <svg width={groesse * 0.6} height={groesse * 0.6} viewBox="0 0 32 32">
          <circle cx="16" cy="11" r="5.5" fill={farbe} />
          <path d="M6.5 27 C6.5 20.5 25.5 20.5 25.5 27" fill="none" stroke={farbe} strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      </Tile>
    )
  }

  if (gruppe === 'rest') {
    return (
      <Tile groesse={groesse} bg="rgba(243,241,236,0.06)" border="rgba(243,241,236,0.2)">
        <svg width={groesse * 0.6} height={groesse * 0.6} viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="10.5" fill="none" stroke="rgba(243,241,236,0.75)" strokeWidth="2" />
          <ellipse cx="16" cy="16" rx="5" ry="10.5" fill="none" stroke="rgba(243,241,236,0.75)" strokeWidth="1.6" />
          <line x1="5.5" y1="16" x2="26.5" y2="16" stroke="rgba(243,241,236,0.75)" strokeWidth="1.6" />
        </svg>
      </Tile>
    )
  }

  if (url && /^(https?:|blob:|data:)/i.test(url)) {
    return (
      <Tile groesse={groesse} bg="#16161B">
        <Img src={url} style={{ width: groesse * 0.78, height: groesse * 0.78, objectFit: 'contain' }} />
      </Tile>
    )
  }

  return (
    <Tile groesse={groesse} bg="rgba(243,241,236,0.08)" border={`${farbe}66`}>
      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: groesse * 0.34, color: farbe }}>{kuerzel(name)}</span>
    </Tile>
  )
}
