import assert from 'node:assert/strict'
import {
  ELEVENLABS_V4_CLONE_STRENGTH_PVC,
  ELEVENLABS_V4_STABILITY_DEFAULT,
  elevenLabsVoiceSettings,
  klemmeV4Stability,
} from '@/lib/youtube/elevenlabs-modell'
import { ELEVENLABS_V4_AUDIO_TAGS } from '@/lib/youtube/longform-v2/display-text'
import { formatiereFuerElevenLabs } from '@/lib/youtube/longform-v2/tts-formatter'
import {
  erkenneGeschaeftsArchetyp,
  mapRegionToMapZones,
  resolveGeoFlagCode,
} from '@/remotion/longform/LongGeschaeftVisuals'

// 1. Business-Model Archetype Classification (7 classes)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Technology · Semiconductors',
    geschaeftsmodell: 'Fabless GPU & AI accelerator platform with CUDA lock-in',
    segmente: ['Compute & Networking', 'Graphics'],
  }),
  'fabless_silicon',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Financial Services · Credit Services',
    geschaeftsmodell: 'Global card payment network charging fees per merchant transaction',
  }),
  'payment_tollbooth',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Technology · Software',
    geschaeftsmodell: 'Enterprise cloud workflow SaaS subscriptions with multi-year RPO',
  }),
  'cloud_saas',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Communication Services · Internet',
    geschaeftsmodell: 'Global search engine and targeted digital advertising network',
  }),
  'marketplace_ads',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Healthcare · Biotechnology',
    geschaeftsmodell: 'Patented GLP-1 therapeutic drug pipeline and clinical treatments',
  }),
  'pharma_medtech',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Consumer Cyclical · Apparel',
    geschaeftsmodell: 'Heritage luxury leather handbags and direct-to-consumer boutiques',
  }),
  'luxury_brand',
)
assert.equal(
  erkenneGeschaeftsArchetyp({
    branche: 'Industrials · Machinery',
    geschaeftsmodell: 'Diversified industrial pumps and valves manufacturer',
  }),
  'compounder_platform',
)

// 2. Geographic World Map Zone & Flag Mapping
assert.deepEqual(mapRegionToMapZones('United States'), ['us'])
assert.deepEqual(mapRegionToMapZones('North America'), ['us', 'canada'])
assert.deepEqual(mapRegionToMapZones('China Including Hong Kong'), ['china'])
assert.deepEqual(mapRegionToMapZones('Europe'), ['europe', 'uk'])
assert.deepEqual(mapRegionToMapZones('EMEA'), ['europe', 'uk', 'africa_me'])
assert.deepEqual(mapRegionToMapZones('Japan'), ['japan'])
assert.deepEqual(mapRegionToMapZones('Americas'), ['us', 'canada', 'mexico_latam'])
assert.ok(mapRegionToMapZones('Other countries').length >= 2)

assert.equal(resolveGeoFlagCode('United States'), 'us')
assert.equal(resolveGeoFlagCode('China Including Hong Kong'), 'cn')
assert.equal(resolveGeoFlagCode('Taiwan'), 'tw')
assert.equal(resolveGeoFlagCode('Japan'), 'jp')
assert.equal(resolveGeoFlagCode('South Korea'), 'kr')
assert.equal(resolveGeoFlagCode('United Kingdom'), 'gb')
assert.equal(resolveGeoFlagCode('Germany'), 'de')
assert.equal(resolveGeoFlagCode('France'), 'fr')
assert.equal(resolveGeoFlagCode('Switzerland'), 'ch')
assert.equal(resolveGeoFlagCode('Canada'), 'ca')
assert.equal(resolveGeoFlagCode('India'), 'in')
assert.equal(resolveGeoFlagCode('Europe'), 'eu')
assert.equal(resolveGeoFlagCode('Other countries'), 'globe')

// 3. TTS Formatter preserves spaces before currencies & strips dramatic tags
assert.deepEqual([...ELEVENLABS_V4_AUDIO_TAGS], ['calm, measured', 'pause'])
const s1 = formatiereFuerElevenLabs('[curious] Over 10 years, $10,000 exploded to $492,824!')
assert.equal(s1, 'Over 10 years, 10,000 dollars exploded to 492,824 dollars!', s1)
const s2 = formatiereFuerElevenLabs('[serious] Revenue bars hit $215.9 billion in 2026.')
assert.equal(s2, 'Revenue bars hit 215.9 billion dollars in 2026.', s2)
const s3 = formatiereFuerElevenLabs('[leaning in] Look closer at the real cash: $96.7 billion.')
assert.equal(s3, 'Look closer at the real cash: 96.7 billion dollars.', s3)
const s4 = formatiereFuerElevenLabs('[calm, measured] Gross margin hit 71.1% — [pause] extraordinary scale.')
assert.ok(s4.includes('[calm, measured]'), s4)
assert.ok(s4.includes('[pause]'), s4)
assert.ok(s4.includes('hit 71 point 1 percent'), s4)

// 4. Balanced ElevenLabs v4 Voice Settings
assert.equal(ELEVENLABS_V4_STABILITY_DEFAULT, 0.54)
assert.equal(ELEVENLABS_V4_CLONE_STRENGTH_PVC, 0.45)
assert.equal(klemmeV4Stability(0.32), 0.44)
assert.equal(klemmeV4Stability(0.95), 0.68)
const vs = elevenLabsVoiceSettings({ stability: 0.54, similarity: 0.72, cloneStrength: ELEVENLABS_V4_CLONE_STRENGTH_PVC, modell: 'eleven_v4' })
assert.equal(vs.stability, 0.54)
assert.equal(vs.clone_strength, 0.45)

console.log('test-longform-geschaeft-voice.ts: ALL OK')
