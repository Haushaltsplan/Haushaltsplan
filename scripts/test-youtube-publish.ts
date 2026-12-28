/**
 * Unit-Tests für die deterministischen Helfer des YouTube Publish Centers.
 * Aufruf: npx tsx scripts/test-youtube-publish.ts
 */
import assert from 'node:assert/strict'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  baueSrtAusKapiteln,
  effektiveYoutubePrivacy,
  kombiniereDatumZeitZuIso,
  normalisierePublishSettings,
  schaetzeYoutubeQuota,
  validierePublishAt,
  validiereYoutubeKapitel,
  youtubeStudioDeepLinks,
  zerlegeIsoInLokalDatumZeit,
} from '../lib/youtube/youtube-publish-types'

// 1. normalisierePublishSettings & Defaults
{
  const def = normalisierePublishSettings(null)
  assert.deepEqual(def, DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  assert.equal(def.containsSyntheticMedia, true)
  assert.equal(def.selfDeclaredMadeForKids, false)
  assert.equal(def.categoryId, '27')

  const custom = normalisierePublishSettings({
    privacy: 'public',
    publishAt: '2027-05-01T16:00:00Z',
    selfDeclaredMadeForKids: true,
    containsSyntheticMedia: false,
    hasPaidProductPlacement: true,
    license: 'creativeCommon',
    playlistIds: ['PL1', 'PL1', '  PL2  ', ''],
    recordingDate: '2026-12-28T10:00:00Z',
    defaultAudioLanguage: 'de-DE',
  })
  assert.equal(custom.privacy, 'public')
  assert.equal(custom.publishAt, '2027-05-01T16:00:00.000Z')
  assert.equal(effektiveYoutubePrivacy(custom), 'private')
  assert.equal(custom.selfDeclaredMadeForKids, true)
  assert.equal(custom.containsSyntheticMedia, false)
  assert.equal(custom.hasPaidProductPlacement, true)
  assert.equal(custom.license, 'creativeCommon')
  assert.deepEqual(custom.playlistIds, ['PL1', 'PL2'])
  assert.equal(custom.recordingDate, '2026-12-28')
  assert.equal(custom.defaultAudioLanguage, 'de-DE')
}

// 2. effektiveYoutubePrivacy ohne publishAt
{
  assert.equal(effektiveYoutubePrivacy({ privacy: 'public', publishAt: null }), 'public')
  assert.equal(effektiveYoutubePrivacy({ privacy: 'unlisted', publishAt: null }), 'unlisted')
  assert.equal(effektiveYoutubePrivacy({ privacy: 'private', publishAt: null }), 'private')
  assert.equal(
    effektiveYoutubePrivacy({ privacy: 'public', publishAt: new Date(Date.now() + 3600_000).toISOString() }),
    'private',
  )
}

// 3. validierePublishAt
{
  assert.equal(validierePublishAt(null).ok, false)
  assert.equal(validierePublishAt('not-a-date').ok, false)
  assert.equal(validierePublishAt(new Date(Date.now() - 60_000).toISOString(), 15).ok, false)
  assert.equal(validierePublishAt(new Date(Date.now() + 5 * 60_000).toISOString(), 15).ok, false)
  const okFuture = validierePublishAt(new Date(Date.now() + 60 * 60_000).toISOString(), 15)
  assert.equal(okFuture.ok, true)
  const tooFar = validierePublishAt(new Date(Date.now() + 3 * 365 * 24 * 3600_000).toISOString(), 15)
  assert.equal(tooFar.ok, false)
}

// 4. validiereYoutubeKapitel
{
  const good = `Intro text\n00:00 Reality Check\n01:30 Business Model\n04:15 Moat Analysis\n09:00 Valuation`
  const goodRes = validiereYoutubeKapitel(good)
  assert.equal(goodRes.valid, true)
  assert.equal(goodRes.count, 4)

  const noZero = `00:15 Intro\n01:00 Moat\n02:00 Verdict`
  const noZeroRes = validiereYoutubeKapitel(noZero)
  assert.equal(noZeroRes.valid, false)
  assert.ok(noZeroRes.hinweise.some((h) => h.includes('00:00')))

  const tooShort = `00:00 Intro\n00:05 Next\n01:00 End`
  assert.equal(validiereYoutubeKapitel(tooShort).valid, false)

  const tooFew = `00:00 Intro\n01:00 End`
  assert.equal(validiereYoutubeKapitel(tooFew).valid, false)
}

// 5. baueSrtAusKapiteln (entfernt [audio_tags] & baut gültiges SRT)
{
  const srt = baueSrtAusKapiteln(
    [
      {
        startSec: 0,
        endSec: 20,
        text: '[calm, measured] Welcome back investors. Today we break down the ten year track record and moat.',
      },
      {
        startSec: 20,
        endSec: 35,
        text: '[pause] First let us check revenue growth and free cash flow conversion.',
      },
    ],
    8,
  )
  assert.ok(srt.includes('00:00:00,000 --> '))
  assert.ok(!srt.includes('[calm, measured]'))
  assert.ok(!srt.includes('[pause]'))
  assert.ok(srt.includes('Welcome back investors.'))
  assert.ok(srt.includes('\n\n2\n'))
}

// 6. schaetzeYoutubeQuota & youtubeStudioDeepLinks
{
  assert.equal(schaetzeYoutubeQuota({}), 1600)
  assert.equal(
    schaetzeYoutubeQuota({ hasThumbnail: true, playlistCount: 2, hasCaptions: true, hasComment: true }),
    2200,
  )
  const links = youtubeStudioDeepLinks('abc123')
  assert.equal(links.watch, 'https://www.youtube.com/watch?v=abc123')
  assert.equal(links.editor, 'https://studio.youtube.com/video/abc123/editor')
  assert.equal(links.monetization, 'https://studio.youtube.com/video/abc123/monetization')
  assert.equal(links.edit, 'https://studio.youtube.com/video/abc123/edit')
}

// 7. Lokal Datum/Zeit Roundtrip
{
  const iso = kombiniereDatumZeitZuIso('2027-03-15', '18:30')
  assert.ok(iso)
  const back = zerlegeIsoInLokalDatumZeit(iso)
  assert.equal(back.date, '2027-03-15')
  assert.equal(back.time, '18:30')
}

console.log('✓ Alle YouTube Publish Center Tests bestanden!')
