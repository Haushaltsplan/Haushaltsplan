/**
 * Verifizierte Codebase-Zieldatei-Registry & Antigravity-Prompt-Builder für YouTube Analytics v3.
 * Verhindert halluzinierte Dateipfade in KI-Vorschlägen und erzeugt direkt kopierbare
 * Umsetzungsaufträge für Antigravity (`Orchestrator (Neon)` oder `/swarm`).
 * Bewusst ohne `server-only`, damit UI, Agent und Unit-Tests identische Regeln nutzen.
 */
import type {
  AnalyticsProposal,
  ExperimentMetricKey,
  ExperimentVideoScope,
  ExperimentZiel,
} from '@/lib/youtube/analytics/analytics-types'

export const ALLOWED_EXPERIMENT_METRIC_KEYS: ExperimentMetricKey[] = [
  'intro_retention_30s',
  'intro_retention_60s',
  'chapter1_drop_pp',
  'avg_view_percentage',
  'retention_midpoint_pct',
  'engaged_rate_pct',
  'watch_page_share_pct',
  'desktop_retention_pct',
  'mobile_retention_pct',
  'sub_conversion_pct',
  'impressions_ctr_pct',
]

export const KNOWN_YOUTUBE_TARGET_FILES: Record<'deep_dive' | 'duel' | 'earnings' | 'shared', string[]> = {
  deep_dive: [
    'lib/youtube/longform/longform-skript-server.ts',
    'lib/youtube/longform/longform-forensic-server.ts',
    'lib/youtube/longform/longform-forensic-logik.ts',
    'lib/youtube/longform/longform-pruefung.ts',
    'lib/youtube/longform/longform-storytelling-regeln.ts',
    'lib/youtube/longform/longform-youtube-meta.ts',
    'lib/youtube/longform-v2/script-generator.ts',
    'lib/youtube/longform-v2/validator.ts',
    'remotion/longform/AktienAnalyseLegacy.tsx',
    'remotion/longform/long-timeline.ts',
    'remotion/longform/LongChart.tsx',
    'remotion/longform/LongMoat.tsx',
    'remotion/longform/LongJahresChart.tsx',
    'remotion/longform/LongKapitel.tsx',
    'remotion/longform/AktienAnalyse.tsx',
    'remotion/longform/v2/timeline-v2.ts',
    'remotion/longform/v2/components/PatternInterrupts.tsx',
    'remotion/longform/v2/SilentSubscribeBanner.tsx',
    'remotion/longform/v2/scenes/Ch01RealityCheck.tsx',
    'remotion/longform/v2/scenes/Ch02BusinessModel.tsx',
    'remotion/longform/v2/scenes/Ch03EconomicMoat.tsx',
    'remotion/longform/v2/scenes/Ch04CashMachine.tsx',
    'remotion/longform/v2/scenes/Ch05CapitalAllocation.tsx',
    'remotion/longform/v2/scenes/Ch06ValuationCorridor.tsx',
    'remotion/longform/v2/scenes/Ch07RisksScorecardAction.tsx',
  ],
  duel: [
    'lib/youtube/duel/duel-script-server.ts',
    'lib/youtube/duel/duel-packaging.ts',
    'lib/youtube/duel/duel-validator.ts',
    'lib/youtube/duel/duel-scene-sync.ts',
    'remotion/duel/StockDuel.tsx',
    'remotion/duel/duel-timeline.ts',
    'remotion/duel/duel-look.ts',
    'remotion/duel/scenes/Ch01DuelRealityCheck.tsx',
    'remotion/duel/scenes/Ch02DuelBusinessModel.tsx',
    'remotion/duel/scenes/Ch03DuelMoatEdge.tsx',
    'remotion/duel/scenes/Ch04DuelGrowthProfitability.tsx',
    'remotion/duel/scenes/Ch05DuelCapitalBalance.tsx',
    'remotion/duel/scenes/Ch06DuelValuationCorridor.tsx',
    'remotion/duel/scenes/Ch07DuelScorecardVerdict.tsx',
  ],
  earnings: [
    'lib/youtube/earnings/earnings-script-server.ts',
    'lib/youtube/earnings/earnings-packaging.ts',
    'lib/youtube/earnings/earnings-validator.ts',
    'lib/youtube/earnings/earnings-scene-sync.ts',
    'remotion/earnings/QuarterlyEarnings.tsx',
    'remotion/earnings/earnings-timeline.ts',
    'remotion/earnings/earnings-look.ts',
    'remotion/earnings/scenes/Ch01VerdictBeatMiss.tsx',
    'remotion/earnings/scenes/Ch02GrowthDrivers.tsx',
    'remotion/earnings/scenes/Ch03MarginsCashForensic.tsx',
    'remotion/earnings/scenes/Ch04CallDecoder.tsx',
    'remotion/earnings/scenes/Ch05GuidanceThesis.tsx',
  ],
  shared: [
    'lib/youtube/agent/analyst-script-critic-server.ts',
    'lib/youtube/agent/analyst-data-repair-server.ts',
    'lib/youtube/vidiq/vidiq-packaging-server.ts',
    'lib/youtube/youtube-tags.ts',
    'lib/youtube/top5/top5-script-server.ts',
    'remotion/top5/Top5BuyZone.tsx',
    'remotion/top5/scenes/Ch01Top5Hook.tsx',
    'remotion/top5/scenes/Ch02Top5StockScene.tsx',
    'remotion/top5/scenes/Ch07Top5Comparison.tsx',
  ],
}

const ALL_KNOWN_FILES_SET = new Set<string>([
  ...KNOWN_YOUTUBE_TARGET_FILES.deep_dive,
  ...KNOWN_YOUTUBE_TARGET_FILES.duel,
  ...KNOWN_YOUTUBE_TARGET_FILES.earnings,
  ...KNOWN_YOUTUBE_TARGET_FILES.shared,
])

export function mapFormatLabelToScope(formatRaw: string | undefined): ExperimentVideoScope {
  const s = (formatRaw ?? '').trim().toLowerCase()
  if (s.includes('deep') || s.includes('analyse') || s === 'longform') return 'deep_dive'
  if (s.includes('duel')) return 'duel'
  if (s.includes('earning') || s.includes('quartal')) return 'earnings'
  if (s.includes('short')) return 'short'
  return 'all'
}

export function baueCodebaseKontextFuerPrompt(): string {
  return `REALE REPO-DATEIEN (verwende in \`zielDateien\` AUSSCHLIESSLICH Pfade aus dieser Liste!):
- Deep Dive (Aktive Produktion = \`AktienAnalyseStudio\` in \`AktienAnalyseLegacy.tsx\` + \`LongChart.tsx\`/\`LongMoat.tsx\`/\`LongJahresChart.tsx\`/\`LongKapitel.tsx\`; V2-Core = \`longform-v2/\`):
  - Skript/Prompts: ${KNOWN_YOUTUBE_TARGET_FILES.deep_dive.slice(0, 8).join(', ')}
  - Remotion (Produktion & V2): ${KNOWN_YOUTUBE_TARGET_FILES.deep_dive.slice(8).join(', ')}
- Duel (Aktienduell):
  - Skript/Prompts: ${KNOWN_YOUTUBE_TARGET_FILES.duel.slice(0, 4).join(', ')}
  - Remotion: ${KNOWN_YOUTUBE_TARGET_FILES.duel.slice(4).join(', ')}
- Earnings (Quarterly Earnings):
  - Skript/Prompts: ${KNOWN_YOUTUBE_TARGET_FILES.earnings.slice(0, 4).join(', ')}
  - Remotion: ${KNOWN_YOUTUBE_TARGET_FILES.earnings.slice(4).join(', ')}
- Gemeinsam: ${KNOWN_YOUTUBE_TARGET_FILES.shared.join(', ')}

HARTE PROJEKT-REGELN FÜR \`antigravityPrompt\`:
- Zahlen niemals vom LLM berechnen lassen (immer deterministischer Code).
- ElevenLabs v4 nutzt nur Stability + Similarity (kein Style/Speed).
- \`GEMINI_API_KEY\` (Billing) nur für Longform/Duel/Earnings-Pipelines.
- Ausführungsempfehlung (\`ausfuehrungshinweis\`): \`Orchestrator (Neon)\` bei 1 Format oder \`/swarm\` (3 isolierte Worker) bei Änderungen über alle 3 Formate.
- Jedes \`antigravityPrompt\` muss konkret nennen: (1) Ziel, (2) exakte Dateipfade, (3) Ist → Soll, (4) Mess-Tag \`template_version\`, (5) Verifikation (\`npx tsc --noEmit\` + passender Format-Test).
- Erlaubte Werte für \`primaerMetrik\`: ${ALLOWED_EXPERIMENT_METRIC_KEYS.join(', ')}.`
}

function defaultZielDateien(scope: ExperimentVideoScope, ziel: ExperimentZiel): string[] {
  if (scope === 'duel') {
    return ziel === 'remotion_visual'
      ? ['remotion/duel/scenes/Ch01DuelRealityCheck.tsx', 'remotion/duel/duel-timeline.ts']
      : ziel === 'packaging_traffic'
        ? ['lib/youtube/duel/duel-packaging.ts', 'lib/youtube/youtube-tags.ts']
        : ['lib/youtube/duel/duel-script-server.ts', 'lib/youtube/duel/duel-validator.ts']
  }
  if (scope === 'earnings') {
    return ziel === 'remotion_visual'
      ? ['remotion/earnings/scenes/Ch01VerdictBeatMiss.tsx', 'remotion/earnings/earnings-timeline.ts']
      : ziel === 'packaging_traffic'
        ? ['lib/youtube/earnings/earnings-packaging.ts', 'lib/youtube/youtube-tags.ts']
        : ['lib/youtube/earnings/earnings-script-server.ts', 'lib/youtube/earnings/earnings-validator.ts']
  }
  if (scope === 'all') {
    return ziel === 'remotion_visual'
      ? [
          'remotion/longform/v2/scenes/Ch01RealityCheck.tsx',
          'remotion/duel/scenes/Ch01DuelRealityCheck.tsx',
          'remotion/earnings/scenes/Ch01VerdictBeatMiss.tsx',
        ]
      : [
          'lib/youtube/longform-v2/script-generator.ts',
          'lib/youtube/duel/duel-script-server.ts',
          'lib/youtube/earnings/earnings-script-server.ts',
        ]
  }
  return ziel === 'remotion_visual'
    ? [
        'remotion/longform/v2/scenes/Ch01RealityCheck.tsx',
        'remotion/longform/v2/components/PatternInterrupts.tsx',
      ]
    : ziel === 'packaging_traffic'
      ? ['lib/youtube/longform/longform-youtube-meta.ts', 'lib/youtube/youtube-tags.ts']
      : ['lib/youtube/longform-v2/script-generator.ts', 'lib/youtube/longform/longform-storytelling-regeln.ts']
}

/** Filtert halluzinierte Pfade heraus und liefert garantierte reale Repo-Dateipfade. */
export function bereinigeZielDateien(
  rawPaths: unknown,
  formatHint?: string,
  ziel: ExperimentZiel = 'skript_prompt',
): string[] {
  const valid: string[] = []
  if (Array.isArray(rawPaths)) {
    for (const p of rawPaths) {
      if (typeof p !== 'string') continue
      const normalized = p.trim().replace(/\\/g, '/').replace(/^\.\//, '')
      if (ALL_KNOWN_FILES_SET.has(normalized) && !valid.includes(normalized)) {
        valid.push(normalized)
      }
    }
  }
  if (valid.length > 0) return valid.slice(0, 6)
  return defaultZielDateien(mapFormatLabelToScope(formatHint), ziel)
}

/** Erzeugt einen sauberen, kurzen `template_version`-Tag für das Experiment-Tracking. */
export function formatiereTemplateVersionTag(formatRaw: string | undefined, titel: string): string {
  const scope = mapFormatLabelToScope(formatRaw)
  const prefix =
    scope === 'deep_dive' ? 'dd' : scope === 'duel' ? 'du' : scope === 'earnings' ? 'ea' : 'all'
  const slug = titel
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22)
  return `${prefix}-${slug || 'exp-v2'}`
}

export function normalisiereExperimentMetricKey(
  raw: unknown,
  fallbackText = '',
): ExperimentMetricKey {
  if (typeof raw === 'string' && ALLOWED_EXPERIMENT_METRIC_KEYS.includes(raw as ExperimentMetricKey)) {
    return raw as ExperimentMetricKey
  }
  const low = `${String(raw ?? '')} ${fallbackText}`.toLowerCase()
  if (/30s/.test(low)) return 'intro_retention_30s'
  if (/60s|1\s*min|erste minute/.test(low)) return 'intro_retention_60s'
  if (/kapitel\s*1|chapter\s*1|hook-drop|drop.*kapitel\s*1/.test(low)) return 'chapter1_drop_pp'
  if (/watch[- ]?page|autoplay|playback/.test(low)) return 'watch_page_share_pct'
  if (/desktop/.test(low)) return 'desktop_retention_pct'
  if (/mobile/.test(low)) return 'mobile_retention_pct'
  if (/engaged/.test(low)) return 'engaged_rate_pct'
  if (/midpoint|mitte|50%/.test(low)) return 'retention_midpoint_pct'
  if (/ctr|thumbnail/.test(low)) return 'impressions_ctr_pct'
  if (/abo|sub/.test(low)) return 'sub_conversion_pct'
  return 'avg_view_percentage'
}

function testBefehlFuerScope(scope: ExperimentVideoScope): string {
  if (scope === 'duel') return 'npx tsc --noEmit && npm run test:duel'
  if (scope === 'earnings') return 'npx tsc --noEmit && npm run test:earnings'
  if (scope === 'all') return 'npx tsc --noEmit && npm run test:longform-v2 && npm run test:duel && npm run test:earnings'
  return 'npx tsc --noEmit && npm run test:longform-v2'
}

/**
 * Erzeugt einen präzisen, direkt kopierbaren Antigravity-Umsetzungsauftrag.
 * Verwendet den vom KI-Analysten erstellten Prompt, wenn er bereits detailliert ist,
 * und ergänzt fehlende Pflichtbausteine (Dateien, Template-Version, Verifikation).
 */
export function baueAntigravityPrompt(proposal: AnalyticsProposal): string {
  const scope = mapFormatLabelToScope(proposal.format)
  const files = bereinigeZielDateien(proposal.zielDateien, proposal.format, proposal.ziel)
  const tplTag =
    proposal.vorgeschlageneTemplateVersion?.trim() ||
    formatiereTemplateVersionTag(proposal.format, proposal.titel)
  const metricKey = normalisiereExperimentMetricKey(proposal.primaerMetrik, proposal.messMetrik)
  const verifyCmd = testBefehlFuerScope(scope)
  const runnerHint =
    proposal.ausfuehrungshinweis?.trim() ||
    (scope === 'all' ? '/swarm (3 isolierte Worker je Template)' : 'Orchestrator (Neon)')

  const existing = proposal.antigravityPrompt?.trim() ?? ''
  if (existing.length >= 120 && files.some((f) => existing.includes(f))) {
    const extras: string[] = []
    if (!existing.includes(tplTag)) {
      extras.push(`Experiment-Tag für Messung: \`template_version = "${tplTag}"\` (Zielmetrik: \`${metricKey}\`).`)
    }
    if (!existing.includes('tsc --noEmit')) {
      extras.push(`Verifikation: \`${verifyCmd}\``)
    }
    return extras.length ? `${existing}\n\n${extras.join('\n')}` : existing
  }

  return [
    `# Antigravity-Auftrag: ${proposal.titel}`,
    `Empfohlenes Modell/Flow: ${runnerHint} | Format: ${proposal.format} | Template-Tag: \`${tplTag}\``,
    '',
    '## Kontext (aus YouTube Analytics)',
    `- Problem: ${proposal.problem}`,
    `- Primäre Mess-Metrik: \`${metricKey}\`${proposal.zielDelta != null ? ` (Ziel-Delta: ${proposal.zielDelta > 0 ? '+' : ''}${proposal.zielDelta})` : ''}`,
    '',
    '## Zieldateien (strikt auf diese Dateien begrenzen)',
    ...files.map((f) => `- \`${f}\``),
    '',
    '## Konkrete Änderung (Ist → Soll)',
    proposal.istZustand ? `- **Ist:** ${proposal.istZustand}` : null,
    proposal.sollZustand ? `- **Soll:** ${proposal.sollZustand}` : null,
    `- **Umsetzung:** ${proposal.konkreterVorschlag}`,
    '',
    '## Verbindliche Projekt-Regeln',
    '- Lade den Skill `.agents/skills/youtube-longform-regeln/SKILL.md` vor dem Editieren.',
    '- Keine Finanz-Kennzahlen vom LLM berechnen lassen (immer deterministischer Code).',
    '- ElevenLabs v4 unverändert lassen (nur Stability + Similarity).',
    '- Keine DB-Migrationen, kein `git commit` und kein Deployment ohne explizite Freigabe.',
    '',
    '## Verifikation',
    `- Führe aus: \`${verifyCmd}\``,
    `- Berichte am Ende kurz: (1) geänderte Stellen, (2) Prüfergebnis, (3) Erinnerung das nächste Video mit \`template_version = "${tplTag}"\` zu tracken.`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
}
