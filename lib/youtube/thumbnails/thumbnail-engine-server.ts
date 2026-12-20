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
  type ThumbnailLayout,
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
          splitLeft: { type: 'string' },
          splitRight: { type: 'string' },
          accentColor: { type: 'string' },
          layout: {
            type: 'string',
            enum: ['hero_right', 'split_vs', 'bottom_monument'],
          },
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
  const system = `You are a top 0.1% viral YouTube Finance Packaging Strategist designing thumbnails that STOP SCROLLING in 0.1 seconds on a 168x94 px mobile feed!

CRITICAL: OUR COMPOSITOR AUTOMATICALLY DRAWS:
- A **GIANT 350–390 px razor-sharp Company Logo medallion** (right side on A & C; dead center on B!)
- Bold **glowing red/green chart arrows** and crisp **50/50 Red-vs-Green split lighting**
- Massive **130–155 px outlined headlines** and high-contrast anchor badges!

THEREFORE, YOUR \`imagePrompt\` MUST BE:
- **PURE, LUMINOUS, HIGH-CONTRAST ABSTRACT STUDIO LIGHTING / ATMOSPHERIC ENERGY BACKDROPS** (vivid radial spotlights, volumetric rays, rich color depth, crisp bokeh particles).
- **STRICTLY FORBIDDEN:** NO vehicles, NO delivery vans, NO trucks, NO cars, NO cardboard boxes, NO castles, NO buildings, NO robots, NO people, NO silhouettes, NO coins, NO text, NO letters, NO numbers, NO logos, NO watermarks! (Physical objects clutter the thumbnail and fight with our GIANT company logo!)

Design EXACTLY 3 radically distinct packages:
- Pair A+A (layout: "hero_right" | Red Shock / Loss Aversion):
  * Backdrop: Intense crimson-red and warm amber volumetric spotlight rays bursting from the right side against deep obsidian dark-navy atmosphere, glowing red bokeh sparks.
  * accentColor: "#EF4444". visualCue: "crash_arrow".
  * headline: 2 huge shock words (e.g. "CASH BURN?", "BIG RISK?", "AI GAMBLE?").
  * subBadge: exact risk number with unit (e.g. "-$42.4B FCF").
  * Title A: Sharp risk question complementing (never repeating!) the headline (e.g. "${seoPrefix}Is This $220B AI Bet Too Risky?").
- Pair B+B (layout: "split_vs" | 50/50 Red-vs-Green Tension Split — Center Giant Logo!):
  * Backdrop: Dramatic vibrant dual-tone studio light cloud — blazing electric red glow on the left fading into luminous emerald green light on the right, clean smooth atmosphere, ZERO objects.
  * accentColor: "#22C55E". visualCue: "split_question".
  * splitLeft: SHORT 4–8 char bearish shock metric on the red half (e.g. "-$42B", "BURN?", "HIGH RISK").
  * splitRight: SHORT 4–8 char bullish power metric on the green half (e.g. "+39% AWS", "+690%", "BUY?").
  * headline: 2–3 ultra-short decision words along the bottom (e.g. "BUY OR TRAP?", "GIFT OR TRAP?", "WORTH IT?").
  * subBadge: crisp 1–2 word label (optional).
  * Title B: Crisp central decision question (e.g. "${seoPrefix}Still a Buy After the AI Spend?").
- Pair C+C (layout: "bottom_monument" | Gold & Emerald Bullish Spotlight):
  * Backdrop: Vivid emerald-green and warm gold volumetric rays exploding upward and right across a sleek deep royal-midnight background, luminous golden bokeh dust.
  * accentColor: "#22C55E". visualCue: "up_breakout".
  * headline: 2 huge punchy curiosity words (e.g. "STILL CHEAP?", "NEXT 2X?", "TOO LATE?", "UNSTOPPABLE?").
  * subBadge: clear moat/growth badge with unit (e.g. "+39% AWS" or "8.5/10 MOAT").
  * Title C: Strong hook that does NOT repeat the words in headline or subBadge (e.g. "${seoPrefix}What Wall Street Misses Here").

STRICT SEO & ZERO-DUPLICATION RULES:
1. Every recommendedTitle MUST start EXACTLY verbatim with "${seoPrefix}".
2. Length: strictly ${THUMBNAIL_TITEL_MIN_ZEICHEN}–${THUMBNAIL_TITEL_MAX_ZEICHEN} characters total.
3. ZERO REPETITION between headline, subBadge, and recommendedTitle (e.g., never put "MOAT" or "CHEAP" in both thumbnail and title!).
4. ZERO metric mismatches (never pair a historical drawdown % with "CAPEX"!).
5. Punchy natural ENGLISH for headline/subBadge/splitLeft/splitRight/recommendedTitle; 1 crisp GERMAN sentence for rationale.`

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
        splitLeft?: string
        splitRight?: string
        accentColor?: string
        visualCue?: string
        layout?: string
        imagePrompt?: string
        recommendedTitle?: string
        rationale?: string
      }[]
    }>({
      schritt: 'Thumbnail-Konzepte & SEO-Titel',
      system,
      parts: [{ text: prompt }],
      schema: KONZEPT_SCHEMA,
      temperature: 0.85,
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
      const defaultLayout: ThumbnailLayout =
        fb.variante === 'B' ? 'split_vs' : fb.variante === 'C' ? 'bottom_monument' : 'hero_right'
      const layout: ThumbnailLayout =
        hit.layout === 'hero_right' || hit.layout === 'split_vs' || hit.layout === 'bottom_monument'
          ? hit.layout
          : defaultLayout
      return {
        variante: fb.variante,
        psychologie: PSYCHOLOGIE_BY_VAR[fb.variante],
        headline,
        subBadge: (hit.subBadge ?? '').trim().slice(0, 18) || fb.subBadge,
        splitLeft: (hit.splitLeft ?? '').trim().slice(0, 10) || fb.splitLeft || null,
        splitRight: (hit.splitRight ?? '').trim().slice(0, 10) || fb.splitRight || null,
        accentColor: validHexOrFallback(hit.accentColor, fb.accentColor),
        visualCue: cue,
        layout,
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

  const cleanPrompt = `${imagePrompt.replace(/[. ]+$/, '')}. Pure luminous abstract studio lighting backdrop with vivid volumetric rays and smooth atmospheric bokeh depth, 16:9 widescreen. STRICTLY ZERO PHYSICAL OBJECTS, ZERO VEHICLES, ZERO TRUCKS, ZERO BUILDINGS, ZERO ROBOTS, ZERO PEOPLE, ZERO TEXT, NO LETTERS, NO NUMBERS, NO WORDS, NO WATERMARKS, NO LOGOS.`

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
const DEFECT_RE = /bildfehler|rückwärts|rueckwaerts|bergab|artefakt|verschwimmt|rauschen|unleserlich|kryptisch|wasserzeichen|zu unruhig|überladen|ueberladen/i

async function verfeinereSchwacheKonzepte(
  kontext: ThumbnailKontext,
  schwache: { konzept: ThumbnailKonzept; kritik: string }[],
): Promise<Map<ThumbnailVarianteId, ThumbnailKonzept>> {
  const updated = new Map<ThumbnailVarianteId, ThumbnailKonzept>()
  if (!schwache.length || !leseGeminiKey()) return updated
  const seoPrefix = baueSeoTitelPraefix(kontext)
  try {
    const raw = await rufeGeminiJson<{
      konzepte?: {
        variante?: string
        headline?: string
        subBadge?: string
        splitLeft?: string
        splitRight?: string
        accentColor?: string
        visualCue?: string
        layout?: string
        imagePrompt?: string
        recommendedTitle?: string
        rationale?: string
      }[]
    }>({
      schritt: 'Thumbnail-Auto-Verfeinerung',
      system: `You are fixing specific weak YouTube thumbnails flagged by our brutal CTR design critic.
Fix EVERY single issue named in the critique!
- Keep our clean GIANT-LOGO + pure luminous studio-light backdrop style (NO vehicles, NO buildings, NO castles, NO physical objects, NO text/watermarks inside imagePrompt!).
- Eliminate ANY repetition between headline, subBadge, splitLeft/splitRight, and recommendedTitle.
- Keep recommendedTitle starting EXACTLY with "${seoPrefix}" and ${THUMBNAIL_TITEL_MIN_ZEICHEN}–${THUMBNAIL_TITEL_MAX_ZEICHEN} chars total.
- Make headlines ultra-short (2 words max ideally), punchy, curiosity-driven!`,
      parts: [{ text: JSON.stringify({ company: kontext.companyName, ticker: kontext.ticker, items: schwache }) }],
      schema: KONZEPT_SCHEMA,
      temperature: 0.78,
    })
    for (const item of schwache) {
      const hit = raw.konzepte?.find((k) => k.variante === item.konzept.variante)
      if (!hit) continue
      const fbSuffix = item.konzept.recommendedTitle.startsWith(seoPrefix)
        ? item.konzept.recommendedTitle.slice(seoPrefix.length)
        : item.konzept.recommendedTitle
      const headline = normalisiereThumbnailHeadline(
        (hit.headline ?? '').trim() || item.konzept.headline,
        hit.recommendedTitle ?? item.konzept.recommendedTitle,
        item.konzept.headline,
      )
      const recTitle = normalisiereSeoYoutubeTitel(
        hit.recommendedTitle ?? item.konzept.recommendedTitle,
        kontext,
        headline,
        fbSuffix,
      )
      updated.set(item.konzept.variante, {
        ...item.konzept,
        headline,
        subBadge: (hit.subBadge ?? '').trim().slice(0, 18) || item.konzept.subBadge,
        splitLeft: (hit.splitLeft ?? '').trim().slice(0, 10) || item.konzept.splitLeft,
        splitRight: (hit.splitRight ?? '').trim().slice(0, 10) || item.konzept.splitRight,
        accentColor: validHexOrFallback(hit.accentColor, item.konzept.accentColor),
        imagePrompt: (hit.imagePrompt ?? '').trim() || item.konzept.imagePrompt,
        recommendedTitle: recTitle,
        rationale: (hit.rationale ?? '').trim() || item.konzept.rationale,
      })
    }
  } catch {
    /* Behalte bisherige Konzepte bei transientem Fehler */
  }
  return updated
}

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

  let empfehlung = await bewerteThumbnailsMitGemini(opts.kontext, artefakte, buffers)

  // Automatische 1-Pass-Qualitätskorrektur: schwache Varianten (<8.0 oder Bildfehler) gezielt neu rendern!
  if (!opts.skipImageGen && leseGeminiKey()) {
    const schwache = empfehlung.bewertungen
      .filter((b) => b.score < 8.0 || DEFECT_RE.test(`${b.risiko} ${b.kurzbeschreibung}`))
      .map((b) => ({
        konzept: artefakte.find((a) => a.variante === b.variante)?.konzept,
        kritik: `Score ${b.score}/10. Risiko/Kritik: ${b.risiko}`,
      }))
      .filter((x): x is { konzept: ThumbnailKonzept; kritik: string } => Boolean(x.konzept))

    if (schwache.length > 0) {
      log(`[THUMBNAILS] Auto-Optimierung für schwache Variante(n): ${schwache.map((s) => s.konzept.variante).join(', ')}...`)
      const refinedMap = await verfeinereSchwacheKonzepte(opts.kontext, schwache)
      if (refinedMap.size > 0) {
        await Promise.all(
          [...refinedMap.entries()].map(async ([varId, newKonzept]) => {
            const bg = await generiereHintergrundBildMitGemini(newKonzept.imagePrompt)
            const rendered = await rendereThumbnailBild({
              kontext: opts.kontext,
              konzept: newKonzept,
              backgroundBuffer: bg?.buffer ?? null,
            })
            const idx = artefakte.findIndex((a) => a.variante === varId)
            if (idx < 0) return
            const prev = artefakte[idx]!
            if (opts.outputDir && prev.dateiPfad) {
              await fs.writeFile(prev.dateiPfad, rendered.buffer)
            }
            buffers[varId] = rendered.buffer
            artefakte[idx] = {
              ...prev,
              bytes: rendered.bytes,
              mimeType: rendered.mimeType,
              bildQuelle: bg?.source ?? prev.bildQuelle,
              konzept: newKonzept,
            }
          }),
        )
        empfehlung = await bewerteThumbnailsMitGemini(opts.kontext, artefakte, buffers)
      }
    }
  }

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
