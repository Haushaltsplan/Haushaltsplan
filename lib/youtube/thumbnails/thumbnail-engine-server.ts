/**
 * Automatisierte Post-Production-Thumbnail-Engine (GEMINI_API_KEY):
 * 1. Entwirft 3 psychologisch maximal unterschiedliche Konzepte (A: Konflikt/Schmerz, B: Neugier-Lücke, C: Kühnes Urteil).
 * 2. Generiert 3 textfreie 16:9-Hintergründe über Gemini Image Gen / Imagen (mit sauberem Studio-Fallback).
 * 3. Legt gestochen scharfen Text, Logo, Anker-Badge & Safe-Zone-Grafiken programmatisch per `sharp` darauf.
 * 4. Bewertet die 3 fertigen Thumbnails multimodal als YouTube-CTR-Strategie-Analyst (inkl. 160×90px Mobile-Check).
 * 5. Speichert `thumbnail_A.png`, `thumbnail_B.png`, `thumbnail_C.png` & `thumbnail_recommendation.md` + Konsolenausgabe.
 *
 * Bewusst ohne `server-only`, damit CLI-Pipeline, lokaler Worker, Cloud-Runner & Tests sie direkt nutzen können.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  erfasseGeminiPipelineUsage,
  pipelineFastModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { rendereThumbnailBild } from '@/lib/youtube/thumbnails/thumbnail-compositor'
import {
  baueFallbackKonzepte,
  baueSeoTitelPraefix,
  formatiereThumbnailEmpfehlungMarkdown,
  normalisiereSeoYoutubeTitel,
  normalisiereThumbnailHeadline,
} from '@/lib/youtube/thumbnails/thumbnail-context'
import {
  THUMBNAIL_TITEL_MAX_ZEICHEN,
  THUMBNAIL_TITEL_MIN_ZEICHEN,
  THUMBNAIL_VARIANTEN,
  type ThumbnailArtefakt,
  type ThumbnailBewertungEintrag,
  type ThumbnailBildQuelle,
  type ThumbnailEmpfehlung,
  type ThumbnailKontext,
  type ThumbnailKonzept,
  type ThumbnailPaketErgebnis,
  type ThumbnailPsychologie,
  type ThumbnailVarianteId,
  type ThumbnailVisualCue,
} from '@/lib/youtube/thumbnails/thumbnail-types'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

function leseGeminiKey(): string {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_AI_API_KEY ||
    ''
  return raw.replace(/^\uFEFF/, '').trim().replace(/^['"]|['"]$/g, '')
}

function textModelle(): string[] {
  return pipelineFastModelle('GEMINI_THUMBNAIL_TEXT_MODELL')
}

function nativeImageModelle(): string[] {
  const env = process.env.GEMINI_THUMBNAIL_IMAGE_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []
  return [...new Set([...env, 'gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'])]
}

function imagenModelle(): string[] {
  const env = process.env.GEMINI_IMAGEN_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []
  return [...new Set([...env, 'imagen-4.0-generate-001', 'imagen-3.0-generate-002'])]
}

async function rufeGeminiJson<T>(opts: {
  schritt: string
  system: string
  parts: Record<string, unknown>[]
  schema: Record<string, unknown>
  temperature?: number
  maxTokens?: number
}): Promise<T> {
  const apiKey = leseGeminiKey()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt.')

  let letzterFehler = 'Unbekannter Gemini-Fehler'
  for (const modell of textModelle()) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const payload = {
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: 'user', parts: opts.parts }],
      generationConfig: {
        temperature: opts.temperature ?? 0.6,
        maxOutputTokens: opts.maxTokens ?? 4096,
        responseMimeType: 'application/json',
        responseSchema: opts.schema,
      },
      service_tier: 'flex',
    }

    try {
      let res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(75_000),
      })
      if (!res.ok && res.status === 400) {
        const txt400 = await res.text()
        if (/service_tier|flex/i.test(txt400)) {
          const { service_tier: _drop, ...stdPayload } = payload
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(stdPayload),
            signal: AbortSignal.timeout(75_000),
          })
        } else {
          letzterFehler = `${modell} HTTP 400: ${txt400.slice(0, 220)}`
          continue
        }
      }
      if (!res.ok) {
        const txt = await res.text()
        letzterFehler = `${modell} HTTP ${res.status}: ${txt.slice(0, 220)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(letzterFehler)
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
      if (!raw) {
        letzterFehler = `${modell} lieferte leere Antwort.`
        continue
      }
      erfasseGeminiPipelineUsage({
        schritt: opts.schritt,
        modell,
        rolle: 'fast',
        usageMetadata: data.usageMetadata,
      })
      return parseLlmJsonRobust<T>(raw)
    } catch (e) {
      letzterFehler = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(`Gemini Thumbnail-Aufruf fehlgeschlagen: ${letzterFehler}`)
}

const KONZEPT_SCHEMA = {
  type: 'object',
  properties: {
    konzepte: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          variante: { type: 'string', enum: ['A', 'B', 'C'] },
          headline: { type: 'string' },
          subBadge: { type: 'string' },
          accentColor: { type: 'string' },
          visualCue: {
            type: 'string',
            enum: ['crash_arrow', 'split_question', 'verdict_bar', 'up_breakout', 'gauge_arc'],
          },
          imagePrompt: { type: 'string' },
          recommendedTitle: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: ['variante', 'headline', 'accentColor', 'visualCue', 'imagePrompt', 'recommendedTitle', 'rationale'],
      },
    },
  },
  required: ['konzepte'],
}

const BEWERTUNG_SCHEMA = {
  type: 'object',
  properties: {
    bewertungen: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          variante: { type: 'string', enum: ['A', 'B', 'C'] },
          score: { type: 'number' },
          ctrPotenzial: { type: 'number' },
          mobileLesbarkeit: { type: 'number' },
          feedKontrast: { type: 'number' },
          hookPassung: { type: 'number' },
          kurzbeschreibung: { type: 'string' },
          staerken: { type: 'string' },
          risiko: { type: 'string' },
        },
        required: [
          'variante',
          'score',
          'ctrPotenzial',
          'mobileLesbarkeit',
          'feedKontrast',
          'hookPassung',
          'kurzbeschreibung',
          'staerken',
          'risiko',
        ],
      },
    },
    gewinner: { type: 'string', enum: ['A', 'B', 'C'] },
    gewinnerBegruendung: { type: 'string' },
    abTestZweitVariante: { type: 'string', enum: ['A', 'B', 'C'] },
    abTestBegruendung: { type: 'string' },
  },
  required: ['bewertungen', 'gewinner', 'gewinnerBegruendung', 'abTestZweitVariante', 'abTestBegruendung'],
}

const PSYCHOLOGIE_BY_VAR: Record<ThumbnailVarianteId, ThumbnailPsychologie> = {
  A: 'konflikt_schmerz',
  B: 'neugier_luecke',
  C: 'kuehnes_urteil',
}

const ALLOWED_CUES = new Set<ThumbnailVisualCue>([
  'crash_arrow',
  'split_question',
  'verdict_bar',
  'up_breakout',
  'gauge_arc',
])

function clampScore(n: number | undefined, fallback = 7): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  return Math.max(1, Math.min(10, Math.round(n * 10) / 10))
}

function validHexOrFallback(raw: string | undefined, fallback: string): string {
  const s = (raw ?? '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback
}

/** Schritt 1: Gemini entwirft 3 maximal unterschiedliche A/B/C-Konzepte als strukturiertes JSON. */
export async function entwerfeThumbnailKonzepteMitGemini(
  kontext: ThumbnailKontext,
): Promise<[ThumbnailKonzept, ThumbnailKonzept, ThumbnailKonzept]> {
  const fallbacks = baueFallbackKonzepte(kontext)
  if (!leseGeminiKey()) return fallbacks

  const seoPrefix = baueSeoTitelPraefix(kontext)
  const system = `You are a world-class YouTube Packaging & Small-Channel SEO Strategist specializing in high-retention English finance & stock-analysis channels (Clean Dark Mode aesthetic).
Design EXACTLY 3 psychologically distinct Title + Thumbnail pairs (A+A, B+B, C+C) in structured JSON:
- Pair A+A (konflikt_schmerz / Loss Aversion):
  * Thumbnail A: Focus on the biggest risk, crash, drawdown, or trap. High red/dark contrast (#EF4444). visualCue "crash_arrow". headline 2–3 words max (e.g., "DEAD MONEY?", "AI TRAP?", "-49% CRASH").
  * Title A: Names the biggest risk, pain point, or trap directly (e.g., "${seoPrefix}The Risk Nobody Talks About Today").
- Pair B+B (neugier_luecke / Curiosity Gap):
  * Thumbnail B: Focus on the valuation puzzle or hard question. Gold (#F59E0B) or cyan (#38BDF8) accent. visualCue "split_question". headline 2–4 words max (e.g., "GIFT OR TRAP?", "STILL A BUY?", "OVERPRICED?").
  * Title B: Poses the central decision question between quality and valuation/disruption (e.g., "${seoPrefix}Gift or Trap at Today's Price?").
- Pair C+C (kuehnes_urteil / Authority Clean Quality-Look):
  * Thumbnail C: Institutional dark anthracite + signal green (#10B981) or warm gold (#EAB308). visualCue "verdict_bar" or "gauge_arc" (or "up_breakout" for bullish catalyst). headline 2–4 words max (e.g., "7/10 MOAT", "TOO LATE?", "FAIR PRICE?").
  * Title C: Sober, data-driven quality judgment for long-term investors (e.g., "${seoPrefix}Great Business, Brutal Valuation?").

STRICT RULES:
1. MANDATORY SMALL-CHANNEL SEO PREFIX: Every recommendedTitle MUST start EXACTLY verbatim with "${seoPrefix}".
2. STRICT TITLE LENGTH: Every recommendedTitle MUST be strictly ${THUMBNAIL_TITEL_MIN_ZEICHEN} to MAX ${THUMBNAIL_TITEL_MAX_ZEICHEN} characters total (including "${seoPrefix}") so smartphones never truncate it with "...".
3. TITLE ≠ THUMBNAIL TEXT: The thumbnail headline MUST NOT repeat the recommendedTitle 1:1 — they must complement each other.
4. NO VAGUE INSIDER PHRASES / NO JARGON / NO CLICKBAIT LIES: Never use vague CEO hints, Wall Street jargon (no "EBITDA bridge", "WACC spread"), or promises the 30-second Hook and Verdict don't honestly deliver.
5. All headlines & recommendedTitle must be punchy, natural ENGLISH (max 4 words for headline).
6. rationale must be 1 concise German sentence explaining the CTR psychology.
7. subBadge: optional 1–2 word/number anchor pill (e.g. "-49.6%", "7/10 MOAT", "Q4 2025", "77 VS 77").
8. imagePrompt: English prompt for a dark atmospheric 16:9 studio backdrop with uncluttered negative space on the left third and completely dark/empty bottom-right corner. STRICTLY ZERO TEXT, ZERO LETTERS, ZERO NUMBERS, ZERO LOGOS, ZERO WATERMARKS, ZERO CHARTS WITH LABELS.`

  const prompt = JSON.stringify({
    mode: kontext.modus,
    company: kontext.companyName,
    ticker: kontext.ticker,
    companyB: kontext.companyNameB ?? null,
    tickerB: kontext.tickerB ?? null,
    quarter: kontext.quarterLabel ?? null,
    sector: kontext.sector ?? null,
    industry: kontext.industry ?? null,
    mandatorySeoTitlePrefix: seoPrefix,
    titleLengthTargetChars: `${THUMBNAIL_TITEL_MIN_ZEICHEN}-${THUMBNAIL_TITEL_MAX_ZEICHEN}`,
    currentVideoTitle: kontext.videoTitle,
    titleOptions: kontext.titleOptions ?? [],
    centralConflict: kontext.centralConflict,
    strongestAnchorMetric: kontext.strongestAnchorMetric,
    verdictSummary: kontext.verdictSummary,
    hookSnippet: (kontext.hookText ?? '').slice(0, 280),
  })

  try {
    const raw = await rufeGeminiJson<{
      konzepte?: {
        variante?: string
        headline?: string
        subBadge?: string
        accentColor?: string
        visualCue?: string
        imagePrompt?: string
        recommendedTitle?: string
        rationale?: string
      }[]
    }>({
      schritt: 'Thumbnail-Konzepte & SEO-Titel',
      system,
      parts: [{ text: prompt }],
      schema: KONZEPT_SCHEMA,
      temperature: 0.72,
    })

    const out = fallbacks.map((fb) => {
      const hit = raw.konzepte?.find((k) => k.variante === fb.variante)
      if (!hit) return fb
      const fbSuffix = fb.recommendedTitle.startsWith(seoPrefix)
        ? fb.recommendedTitle.slice(seoPrefix.length)
        : fb.recommendedTitle
      const rawHeadline = (hit.headline ?? '').trim()
      const preliminaryTitle = normalisiereSeoYoutubeTitel(
        hit.recommendedTitle ?? fb.recommendedTitle,
        kontext,
        rawHeadline || fb.headline,
        fbSuffix,
      )
      const headline = normalisiereThumbnailHeadline(rawHeadline, preliminaryTitle, fb.headline)
      const recTitle = normalisiereSeoYoutubeTitel(hit.recommendedTitle ?? fb.recommendedTitle, kontext, headline, fbSuffix)
      const cue = ALLOWED_CUES.has(hit.visualCue as ThumbnailVisualCue)
        ? (hit.visualCue as ThumbnailVisualCue)
        : fb.visualCue
      return {
        variante: fb.variante,
        psychologie: PSYCHOLOGIE_BY_VAR[fb.variante],
        headline,
        subBadge: (hit.subBadge ?? '').trim().slice(0, 18) || fb.subBadge,
        accentColor: validHexOrFallback(hit.accentColor, fb.accentColor),
        visualCue: cue,
        imagePrompt: (hit.imagePrompt ?? '').trim() || fb.imagePrompt,
        recommendedTitle: recTitle,
        rationale: (hit.rationale ?? '').trim() || fb.rationale,
      } satisfies ThumbnailKonzept
    }) as [ThumbnailKonzept, ThumbnailKonzept, ThumbnailKonzept]

    return out
  } catch {
    return fallbacks
  }
}

/** Schritt 2: Textfreies 16:9-Hintergrundbild über Gemini Image Gen / Imagen (mit null-Fallback). */
export async function generiereHintergrundBildMitGemini(
  imagePrompt: string,
): Promise<{ buffer: Buffer; source: ThumbnailBildQuelle } | null> {
  const apiKey = leseGeminiKey()
  if (!apiKey) return null

  const cleanPrompt = `${imagePrompt.replace(/[. ]+$/, '')}. Ultra-clean dark cinematic editorial studio lighting, wide 16:9 composition, uncluttered dark left third reserved for typography, empty dark bottom-right corner. STRICTLY NO TEXT, NO LETTERS, NO NUMBERS, NO WORDS, NO LOGOS, NO WATERMARKS, NO LABELS, NO TABLES.`

  // 2a. Native Gemini Image Generation
  for (const modell of nativeImageModelle()) {
    try {
      const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio: '16:9' },
          },
        }),
        signal: AbortSignal.timeout(45_000),
      })
      if (!res.ok) continue
      const data = (await res.json()) as {
        candidates?: {
          content?: {
            parts?: { inlineData?: { data?: string; mimeType?: string } }[]
          }
        }[]
      }
      const b64 = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data
      if (b64) {
        const buf = Buffer.from(b64, 'base64')
        if (buf.length > 5_000) return { buffer: buf, source: 'gemini_image' }
      }
    } catch {
      /* nächstes Modell testen */
    }
  }

  // 2b. Imagen Predict API Fallback
  for (const modell of imagenModelle()) {
    try {
      const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:predict?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt: cleanPrompt }],
          parameters: { sampleCount: 1, aspectRatio: '16:9' },
        }),
        signal: AbortSignal.timeout(45_000),
      })
      if (!res.ok) continue
      const data = (await res.json()) as {
        predictions?: { bytesBase64Encoded?: string }[]
      }
      const b64 = data.predictions?.[0]?.bytesBase64Encoded
      if (b64) {
        const buf = Buffer.from(b64, 'base64')
        if (buf.length > 5_000) return { buffer: buf, source: 'imagen' }
      }
    } catch {
      /* nächstes Modell testen */
    }
  }

  return null
}

function baueFallbackEmpfehlung(
  kontext: ThumbnailKontext,
  artefakte: ThumbnailArtefakt[],
): ThumbnailEmpfehlung {
  const byVar = new Map(artefakte.map((a) => [a.variante, a]))
  const bewertungen: ThumbnailBewertungEintrag[] = [
    {
      variante: 'A',
      score: 8.6,
      ctrPotenzial: 9,
      mobileLesbarkeit: 9,
      feedKontrast: 9,
      hookPassung: 8,
      recommendedTitle: byVar.get('A')?.konzept.recommendedTitle ?? kontext.videoTitle,
      kurzbeschreibung: 'Verlustaversion mit starkem Rot/Dunkel-Kontrast und abfallendem Trendpfeil.',
      staerken: 'Stärkster sofortiger Scroll-Stopp auf Smartphone und im Dark Mode.',
      risiko: 'Kann bei langfristigen Quality-Investoren leicht reißerisch wirken.',
    },
    {
      variante: 'B',
      score: 8.4,
      ctrPotenzial: 8.5,
      mobileLesbarkeit: 8.5,
      feedKontrast: 8,
      hookPassung: 9,
      recommendedTitle: byVar.get('B')?.konzept.recommendedTitle ?? kontext.videoTitle,
      kurzbeschreibung: 'Offene Bewertungsfrage erzeugt direkte Neugier-Lücke passend zum Video-Hook.',
      staerken: 'Ausgewogenste Kombination aus Klickreiz und Glaubwürdigkeit.',
      risiko: 'Etwas ruhiger im direkten Vergleich zu Warn-Rot.',
    },
    {
      variante: 'C',
      score: 7.9,
      ctrPotenzial: 7.5,
      mobileLesbarkeit: 9,
      feedKontrast: 8,
      hookPassung: 8,
      recommendedTitle: byVar.get('C')?.konzept.recommendedTitle ?? kontext.videoTitle,
      kurzbeschreibung: 'Reduzierter institutioneller Autoritäts-Look mit klarem Urteil/Ankerwert.',
      staerken: 'Maximale Seriosität und hohe Markenbindung für Stammzuschauer.',
      risiko: 'Geringerer emotionaler Sofort-Impuls für kalte Zielgruppen.',
    },
  ]

  const empfehlung: ThumbnailEmpfehlung = {
    bewertungen,
    gewinner: 'A',
    gewinnerBegruendung:
      'Variante A liefert den stärksten sofortigen Kontrast im dunklen YouTube-Feed und triggert mit dem klaren Konflikt/Risiko die höchste Initial-CTR.',
    abTestZweitVariante: 'B',
    abTestBegruendung:
      'Variante B bietet im YouTube „Test & Compare“ den saubersten psychologischen Gegenpol (Neugier-Lücke statt Schmerz-Trigger), um die beste Klick-zu-Watchtime-Rate zu messen.',
    markdown: '',
  }
  empfehlung.markdown = formatiereThumbnailEmpfehlungMarkdown(kontext, artefakte, empfehlung)
  return empfehlung
}

/** Schritt 4: Multimodale YouTube-Strategie-Bewertung der 3 fertigen 1280×720 Thumbnails. */
export async function bewerteThumbnailsMitGemini(
  kontext: ThumbnailKontext,
  artefakte: ThumbnailArtefakt[],
  buffers: Record<ThumbnailVarianteId, Buffer>,
): Promise<ThumbnailEmpfehlung> {
  if (!leseGeminiKey()) return baueFallbackEmpfehlung(kontext, artefakte)

  const system = `You are a blunt, data-driven YouTube CTR & Small-Channel Packaging Strategist reviewing 3 complete Title + Thumbnail packages (Pair A+A, Pair B+B, Pair C+C — attached images in order A, B, C) for a finance stock-analysis video.
Score each COMPLETE package (Title + Thumbnail working together!) strictly from 1 to 10 on:
- ctrPotenzial (scroll-stopping urge to click, rewarding Title+Thumbnail complementarity and penalizing 1:1 repetition)
- mobileLesbarkeit (instant thumbnail readability scaled to 160x90 px smartphone feed + title fitting cleanly within 50–70 chars)
- feedKontrast (standout contrast inside YouTube Dark Mode)
- hookPassung (honest alignment with the 30s video hook & verdict — penalize clickbait mismatch)
- score (overall weighted score 1–10)
Pick ONE winning complete package (gewinner: A, B, or C) to go live FIRST and ONE DIFFERENT second package (abTestZweitVariante !== gewinner) for YouTube "Test & Compare".
Write ALL descriptions, rationale, staerken, and risiko in direct, honest GERMAN (gewinnerBegruendung: 1–2 crisp sentences naming why this Title+Thumbnail package wins).`

  const metaSummary = artefakte
    .map(
      (a) =>
        `Pair ${a.variante}+${a.variante}: headline="${a.konzept.headline}", badge="${a.konzept.subBadge ?? ''}", seoTitle="${a.konzept.recommendedTitle}" (${a.konzept.recommendedTitle.length} chars), psychology=${a.konzept.psychologie}`,
    )
    .join('\n')

  const parts: Record<string, unknown>[] = [
    {
      text: `VIDEO CONTEXT:\nCompany: ${kontext.companyName} (${kontext.ticker})\nCentral Conflict: ${kontext.centralConflict}\nAnchor Metric: ${kontext.strongestAnchorMetric}\nVerdict: ${kontext.verdictSummary}\n\nATTACHED THUMBNAILS (1st image = A, 2nd image = B, 3rd image = C):\n${metaSummary}`,
    },
    ...THUMBNAIL_VARIANTEN.map((v) => ({
      inlineData: {
        mimeType: artefakte.find((a) => a.variante === v)?.mimeType ?? 'image/png',
        data: buffers[v].toString('base64'),
      },
    })),
  ]

  try {
    const raw = await rufeGeminiJson<{
      bewertungen?: Partial<ThumbnailBewertungEintrag>[]
      gewinner?: ThumbnailVarianteId
      gewinnerBegruendung?: string
      abTestZweitVariante?: ThumbnailVarianteId
      abTestBegruendung?: string
    }>({
      schritt: 'Thumbnail/Titel-Bewertung',
      system,
      parts,
      schema: BEWERTUNG_SCHEMA,
      temperature: 0.35,
    })

    const fb = baueFallbackEmpfehlung(kontext, artefakte)
    const bewertungen: ThumbnailBewertungEintrag[] = THUMBNAIL_VARIANTEN.map((v) => {
      const fbItem = fb.bewertungen.find((b) => b.variante === v)!
      const hit = raw.bewertungen?.find((b) => b.variante === v)
      const art = artefakte.find((a) => a.variante === v)
      if (!hit) return fbItem
      return {
        variante: v,
        score: clampScore(hit.score, fbItem.score),
        ctrPotenzial: clampScore(hit.ctrPotenzial, fbItem.ctrPotenzial),
        mobileLesbarkeit: clampScore(hit.mobileLesbarkeit, fbItem.mobileLesbarkeit),
        feedKontrast: clampScore(hit.feedKontrast, fbItem.feedKontrast),
        hookPassung: clampScore(hit.hookPassung, fbItem.hookPassung),
        recommendedTitle: art?.konzept.recommendedTitle ?? kontext.videoTitle,
        kurzbeschreibung: (hit.kurzbeschreibung ?? '').trim() || fbItem.kurzbeschreibung,
        staerken: (hit.staerken ?? '').trim() || fbItem.staerken,
        risiko: (hit.risiko ?? '').trim() || fbItem.risiko,
      }
    })

    const sorted = bewertungen.slice().sort((x, y) => y.score - x.score)
    const gewinner: ThumbnailVarianteId =
      raw.gewinner && THUMBNAIL_VARIANTEN.includes(raw.gewinner) ? raw.gewinner : sorted[0]!.variante
    let abTest: ThumbnailVarianteId =
      raw.abTestZweitVariante &&
      THUMBNAIL_VARIANTEN.includes(raw.abTestZweitVariante) &&
      raw.abTestZweitVariante !== gewinner
        ? raw.abTestZweitVariante
        : sorted.find((x) => x.variante !== gewinner)!.variante
    if (abTest === gewinner) {
      abTest = THUMBNAIL_VARIANTEN.find((v) => v !== gewinner)!
    }

    const empfehlung: ThumbnailEmpfehlung = {
      bewertungen,
      gewinner,
      gewinnerBegruendung: (raw.gewinnerBegruendung ?? '').trim() || fb.gewinnerBegruendung,
      abTestZweitVariante: abTest,
      abTestBegruendung: (raw.abTestBegruendung ?? '').trim() || fb.abTestBegruendung,
      markdown: '',
    }
    empfehlung.markdown = formatiereThumbnailEmpfehlungMarkdown(kontext, artefakte, empfehlung)
    return empfehlung
  } catch {
    return baueFallbackEmpfehlung(kontext, artefakte)
  }
}

export function druckeThumbnailZusammenfassung(
  paket: ThumbnailPaketErgebnis,
  log: (msg: string) => void = (m) => process.stdout.write(`${m}\n`),
) {
  log('\n[THUMBNAILS & SEO-TITEL] 3 komplette Paare (A+A, B+B, C+C) erstellt & bewertet:')
  for (const b of paket.empfehlung.bewertungen) {
    const art = paket.artefakte.find((a) => a.variante === b.variante)
    const tag =
      b.variante === paket.empfehlung.gewinner
        ? ' [GEWINNER]'
        : b.variante === paket.empfehlung.abTestZweitVariante
          ? ' [A/B-TEST]'
          : ''
    const sizeKb = art ? `${(art.bytes / 1024).toFixed(0)} KB` : '?'
    log(
      `  • Paket ${b.variante}+${b.variante}${tag}: ${b.score.toFixed(1).replace(/\.0$/, '')}/10 | Thumb: "${art?.konzept.headline ?? ''}" (${sizeKb}) | Titel (${b.recommendedTitle.length} Z.): "${b.recommendedTitle}"`,
    )
  }
  log(`  -> Gesamtpaket zuerst online: ${paket.empfehlung.gewinner}+${paket.empfehlung.gewinner} — ${paket.empfehlung.gewinnerBegruendung}`)
  log(`  -> A/B-Test Zweit-Paket: ${paket.empfehlung.abTestZweitVariante}+${paket.empfehlung.abTestZweitVariante}`)
  if (paket.recommendationPath) {
    log(`  -> Bericht gespeichert: ${paket.recommendationPath}`)
  }
}

/**
 * Vollständiger Post-Production-Hook:
 * Konzepte (Gemini) -> Textfreie Bilder (Gemini/Imagen + Studio-Fallback) -> Sharp Compositing ->
 * Multimodale Bewertung -> Export in `outputDir` (`thumbnail_A/B/C.png` + `thumbnail_recommendation.md`).
 */
export async function erzeugePostProductionThumbnails(opts: {
  kontext: ThumbnailKontext
  outputDir?: string | null
  skipImageGen?: boolean
  log?: (msg: string) => void
}): Promise<ThumbnailPaketErgebnis> {
  const log = opts.log ?? ((m: string) => process.stdout.write(`${m}\n`))
  const konzepte = await entwerfeThumbnailKonzepteMitGemini(opts.kontext)

  const bgResults = opts.skipImageGen
    ? konzepte.map(() => null)
    : await Promise.all(konzepte.map((k) => generiereHintergrundBildMitGemini(k.imagePrompt)))

  const artefakte: ThumbnailArtefakt[] = []
  const buffers = {} as Record<ThumbnailVarianteId, Buffer>

  if (opts.outputDir) {
    await fs.mkdir(opts.outputDir, { recursive: true })
  }

  for (let i = 0; i < konzepte.length; i++) {
    const konzept = konzepte[i]!
    const bg = bgResults[i] ?? null
    const rendered = await rendereThumbnailBild({
      kontext: opts.kontext,
      konzept,
      backgroundBuffer: bg?.buffer ?? null,
    })

    const dateiName = `thumbnail_${konzept.variante}.png` as ThumbnailArtefakt['dateiName']
    let dateiPfad: string | null = null
    if (opts.outputDir) {
      dateiPfad = path.join(opts.outputDir, dateiName)
      await fs.writeFile(dateiPfad, rendered.buffer)
    }

    buffers[konzept.variante] = rendered.buffer
    artefakte.push({
      variante: konzept.variante,
      dateiName,
      dateiPfad,
      bytes: rendered.bytes,
      mimeType: rendered.mimeType,
      breite: rendered.breite,
      hoehe: rendered.hoehe,
      bildQuelle: bg?.source ?? 'editorial_backdrop',
      konzept,
    })
  }

  const empfehlung = await bewerteThumbnailsMitGemini(opts.kontext, artefakte, buffers)
  let recommendationPath: string | null = null
  if (opts.outputDir) {
    recommendationPath = path.join(opts.outputDir, 'thumbnail_recommendation.md')
    await fs.writeFile(recommendationPath, empfehlung.markdown, 'utf8')
  }

  const paket: ThumbnailPaketErgebnis = {
    erstelltAm: new Date().toISOString(),
    kontext: opts.kontext,
    artefakte,
    empfehlung,
    recommendationPath,
    buffers,
  }
  druckeThumbnailZusammenfassung(paket, log)
  return paket
}
