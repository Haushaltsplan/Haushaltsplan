/** Moat-Freitext und On-Screen-Labels einmal ins Englische. Labels nie weglassen — immer übersetzen. */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import {
  englischOderLeer,
  klingtNachDeutsch,
  merkeLabelUebersetzung,
  sektorBrancheEnglisch,
  textIstDeutschFuerBild,
} from '@/lib/youtube/longform/longform-en'
import type { LongformFaktenblatt, LongformMoat } from '@/lib/youtube/longform/longform-types'

type Roh = {
  geschaeftsmodell?: string
  pfeiler?: { begruendung?: string; risiko?: string }[]
  zerstoerung?: string[]
}

function kurz(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > 140 ? `${t.slice(0, 137).trim()}…` : t
}

function sauber(s: string | null | undefined): string {
  const en = englischOderLeer(s)
  return en ? kurz(en) : ''
}

function brauchtUebersetzung(t: string | null | undefined): boolean {
  const s = t?.trim()
  if (!s) return false
  return klingtNachDeutsch(s) || /[äöüÄÖÜß]/.test(s) || textIstDeutschFuerBild(s)
}

async function uebersetze(moat: LongformMoat): Promise<Roh | null> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') return null
  const nutzer = [
    'Translate each German field into one calm English sentence, at most 140 characters.',
    'Use only what is already in the text. Do not add facts, names, or numbers.',
    'If a field is already English, copy it. Return JSON with the same shape.',
    JSON.stringify({
      geschaeftsmodell: moat.geschaeftsmodell,
      pfeiler: moat.pfeiler.map((p) => ({ begruendung: p.begruendung, risiko: p.risiko })),
      zerstoerung: moat.zerstoerung,
    }),
  ].join('\n\n')
  const schema = {
    type: 'object',
    properties: {
      geschaeftsmodell: { type: 'string' },
      pfeiler: {
        type: 'array',
        items: {
          type: 'object',
          properties: { begruendung: { type: 'string' }, risiko: { type: 'string' } },
          required: ['begruendung', 'risiko'],
        },
      },
      zerstoerung: { type: 'array', items: { type: 'string' } },
    },
    required: ['geschaeftsmodell', 'pfeiler', 'zerstoerung'],
  }
  const r = await runCoachCompletion(provider.provider, provider.apiKey, 'You translate moat notes into English. You never add information.', [{ role: 'user', content: nutzer }], {
    geminiModels: pipelineFastModelle(),
    geminiForcePaidApiKey: true,
    geminiServiceTier: 'flex',
    jsonResponse: { schema },
    thinkingLevel: 'low',
    timeoutMs: 35_000,
    geminiTotalBudgetMs: 65_000,
    maxOutputTokens: 8_192,
  })
  if (!r.ok) return null
  if (r.usage) {
    erfasseGeminiPipelineUsage({
      schritt: 'Moat-Übersetzung (EN)',
      modell: r.model ?? pipelineFastModelle()[0]!,
      rolle: 'fast',
      ...r.usage,
    })
  }
  try {
    return parseLlmJsonRobust<Roh>(r.reply)
  } catch {
    return null
  }
}

/** Kurze Branchen-/UI-Labels → Englisch. Nie weglassen. */
async function uebersetzeKurzLabels(labels: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const offen: string[] = []
  for (const roh of labels) {
    const t = roh.trim()
    if (!t) continue
    const mapped = sektorBrancheEnglisch(t)
    if (mapped && !brauchtUebersetzung(mapped)) {
      out.set(t, mapped)
      merkeLabelUebersetzung(t, mapped)
      continue
    }
    if (!brauchtUebersetzung(t)) {
      out.set(t, t)
      continue
    }
    offen.push(t)
  }
  if (!offen.length) return out
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') {
    for (const t of offen) {
      const fallback = sektorBrancheEnglisch(t) ?? t
      out.set(t, fallback)
      merkeLabelUebersetzung(t, fallback)
    }
    return out
  }
  const r = await runCoachCompletion(
    provider.provider,
    provider.apiKey,
    'You translate short industry and UI labels from German to English for on-screen video. Return only the English label. Do not invent facts. Keep proper nouns.',
    [
      {
        role: 'user',
        content: `Translate each label to English. Same order. JSON { "en": string[] }.\n${JSON.stringify({ de: offen })}`,
      },
    ],
    {
      geminiModels: pipelineFastModelle(),
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      jsonResponse: {
        schema: {
          type: 'object',
          properties: { en: { type: 'array', items: { type: 'string' } } },
          required: ['en'],
        },
      },
      thinkingLevel: 'low',
      timeoutMs: 45_000,
      maxOutputTokens: 4_096,
    },
  )
  if (!r.ok) {
    for (const t of offen) {
      const fallback = sektorBrancheEnglisch(t) ?? t
      out.set(t, fallback)
      merkeLabelUebersetzung(t, fallback)
    }
    return out
  }
  try {
    const daten = parseLlmJsonRobust<{ en?: string[] }>(r.reply)
    offen.forEach((t, i) => {
      const en = (daten.en?.[i] ?? sektorBrancheEnglisch(t) ?? t).trim()
      out.set(t, en)
      merkeLabelUebersetzung(t, en)
    })
  } catch {
    for (const t of offen) {
      const fallback = sektorBrancheEnglisch(t) ?? t
      out.set(t, fallback)
      merkeLabelUebersetzung(t, fallback)
    }
  }
  return out
}

/** Sektor/Branche und deutsche Moat-Texte → Englisch. Labels immer übersetzt, nie gelöscht. */
export async function moatTexteEnglisch(fb: LongformFaktenblatt): Promise<LongformFaktenblatt> {
  const labelMap = await uebersetzeKurzLabels(
    [fb.sektor, fb.branche, ...(fb.burggraben?.balken.map((b) => b.label) ?? []), ...(fb.segmente?.eintraege.map((e) => e.name) ?? [])].filter(
      (x): x is string => Boolean(x?.trim()),
    ),
  ).catch(() => new Map<string, string>())

  const sektor = fb.sektor ? (labelMap.get(fb.sektor.trim()) ?? sektorBrancheEnglisch(fb.sektor) ?? fb.sektor) : null
  const branche = fb.branche ? (labelMap.get(fb.branche.trim()) ?? sektorBrancheEnglisch(fb.branche) ?? fb.branche) : null

  const burggraben = fb.burggraben
    ? {
        ...fb.burggraben,
        balken: fb.burggraben.balken.map((b) => ({
          ...b,
          label: labelMap.get(b.label.trim()) ?? sektorBrancheEnglisch(b.label) ?? b.label,
          wertText: englischOderLeer(b.wertText) ?? b.wertText,
        })),
      }
    : fb.burggraben

  const segmente = fb.segmente
    ? {
        ...fb.segmente,
        eintraege: fb.segmente.eintraege.map((e) => ({
          ...e,
          name: labelMap.get(e.name.trim()) ?? sektorBrancheEnglisch(e.name) ?? e.name,
        })),
      }
    : fb.segmente

  const moat = fb.moat
  if (!moat) return { ...fb, sektor, branche, burggraben, segmente }

  const braucht = [moat.geschaeftsmodell, ...moat.pfeiler.flatMap((p) => [p.begruendung, p.risiko]), ...moat.zerstoerung].some((t) =>
    textIstDeutschFuerBild(t),
  )
  const roh = braucht ? await uebersetze(moat).catch(() => null) : null
  const pfeiler = moat.pfeiler.map((p, i) => ({
    ...p,
    label: labelMap.get(p.label.trim()) ?? sektorBrancheEnglisch(p.label) ?? p.label,
    begruendung: sauber(roh?.pfeiler?.[i]?.begruendung ?? (braucht ? p.begruendung : p.begruendung)) || (brauchtUebersetzung(p.begruendung) ? '' : kurz(p.begruendung)),
    risiko: sauber(roh?.pfeiler?.[i]?.risiko ?? (braucht ? p.risiko : p.risiko)) || (brauchtUebersetzung(p.risiko) ? '' : kurz(p.risiko)),
  }))
  // Nach KI: wenn noch DE in begruendung, nochmal kurz versuchen — sonst EN oder leer nur für Fließtext
  const pfeilerFinal = pfeiler.map((p, i) => ({
    ...p,
    begruendung: sauber(roh?.pfeiler?.[i]?.begruendung) || (!brauchtUebersetzung(p.begruendung) ? kurz(p.begruendung) : sauber(p.begruendung)),
    risiko: sauber(roh?.pfeiler?.[i]?.risiko) || (!brauchtUebersetzung(p.risiko) ? kurz(p.risiko) : sauber(p.risiko)),
  }))
  const urteil = englischOderLeer(moat.urteil) ?? (!brauchtUebersetzung(moat.urteil) ? moat.urteil : moat.urteil)
  const geschaeft =
    sauber(roh?.geschaeftsmodell) ||
    (!brauchtUebersetzung(moat.geschaeftsmodell) ? kurz(moat.geschaeftsmodell) : sauber(moat.geschaeftsmodell))

  return {
    ...fb,
    sektor,
    branche,
    burggraben,
    segmente,
    moat: {
      ...moat,
      urteil: englischOderLeer(urteil) ?? urteil,
      geschaeftsmodell: geschaeft,
      pfeiler: pfeilerFinal,
      zerstoerung: (roh?.zerstoerung ?? moat.zerstoerung).map((z) => sauber(z) || (!brauchtUebersetzung(z) ? kurz(z) : '')).filter(Boolean),
    },
  }
}
