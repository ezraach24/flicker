import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCinesrcEmbedUrl, buildCinesrcEpisodeUrl, CINESRC_ORIGIN } from '../src/player/adapters/cinesrc.js'
import { mergePlayerTheme, themeToCssVariables } from '../src/player/theme.js'
import { isCinesrcMessage, createCinesrcBridge } from '../src/player/postMessageBridge.js'
import { CINESRC_EVENTS, isPlaybackProgressEvent } from '../src/player/events.js'
import { findSubtitleCue, parseSubtitleCues } from '../src/player/subtitles.js'
import { searchOpenSubtitles } from '../server/openSubtitles.js'
import { parseTmdbTitle } from '../server/tmdbMetadata.js'
import { hasNextEpisode, normalizeSegment } from '../server/segments.js'

test('normalizes intro segment timestamps in seconds or milliseconds', () => {
  assert.deepEqual(normalizeSegment({ start_ms: 12500, end_ms: 30000 }), { start: 12.5, end: 30 })
  assert.deepEqual(normalizeSegment({ start_sec: 12.5, end_sec: 30 }), { start: 12.5, end: 30 })
  assert.deepEqual(normalizeSegment({ start_sec: 12.5 }), { start: 12.5, end: null })
})

test('detects when a TV episode has a following episode', () => {
  const seasons = [
    { season_number: 1, episode_count: 8 },
    { season_number: 2, episode_count: 6 },
  ]
  assert.equal(hasNextEpisode(seasons, 1, 8), true)
  assert.equal(hasNextEpisode(seasons, 2, 5), true)
  assert.equal(hasNextEpisode(seasons, 2, 6), false)
})

test('builds movie and TV upstream embed URLs', () => {
  assert.equal(buildCinesrcEmbedUrl('movie', '1084242'), `${CINESRC_ORIGIN}/embed/movie/1084242`)
  assert.equal(
    buildCinesrcEmbedUrl('tv', '1396', '?s=1&e=1'),
    `${CINESRC_ORIGIN}/embed/tv/1396?s=1&e=1`,
  )
})

test('builds an autoplaying provider URL for a next TV episode', () => {
  const url = new URL(buildCinesrcEpisodeUrl(
    '1396',
    '?season=1&episode=8&t=240&autonext=true',
    2,
    1,
    75,
  ))
  assert.equal(url.pathname, '/embed/tv/1396')
  assert.equal(url.searchParams.get('s'), '2')
  assert.equal(url.searchParams.get('e'), '1')
  assert.equal(url.searchParams.get('t'), '75')
  assert.equal(url.searchParams.get('autoplay'), 'true')
  assert.equal(url.searchParams.get('autonext'), 'true')
  assert.equal(url.searchParams.get('controls'), 'false')
  assert.equal(url.searchParams.get('continueprompt'), 'false')
  assert.equal(url.searchParams.has('season'), false)
  assert.equal(url.searchParams.has('episode'), false)
})

test('rejects invalid TMDB IDs and media types', () => {
  assert.throws(() => buildCinesrcEmbedUrl('movie', 'not-id'))
  assert.throws(() => buildCinesrcEmbedUrl('music', '1084242'))
})

test('merges theme overrides without losing defaults', () => {
  const theme = mergePlayerTheme({ accent: '#123456', controlBar: { height: 70 } })
  assert.equal(theme.accent, '#123456')
  assert.equal(theme.controlBar.height, 70)
  assert.equal(theme.controlBar.position, 'bottom')
  assert.ok(themeToCssVariables(theme)['--player-control-height'])
})

test('accepts only authenticated-origin object messages', () => {
  assert.equal(isCinesrcMessage({ origin: CINESRC_ORIGIN, data: { type: 'cinesrc:ready' } }), true)
  assert.equal(isCinesrcMessage({ origin: 'https://example.com', data: { type: 'cinesrc:ready' } }), false)
  assert.equal(isCinesrcMessage({ origin: CINESRC_ORIGIN, data: null }), false)
})

test('serializes supported player commands', () => {
  let posted
  const bridge = createCinesrcBridge({
    contentWindow: {
      postMessage(message, origin) {
        posted = { message, origin }
      },
    },
  })
  bridge.send('seek', [120])
  assert.deepEqual(posted, {
    origin: CINESRC_ORIGIN,
    message: { type: 'cinesrc:command', command: 'seek', args: [120] },
  })
})

test('exports the complete documented CineSrc event names', () => {
  assert.ok(CINESRC_EVENTS.includes('cinesrc:ready'))
  assert.ok(CINESRC_EVENTS.includes('cinesrc:nextepisode'))
  assert.ok(CINESRC_EVENTS.includes('cinesrc:response'))
  assert.equal(CINESRC_EVENTS.length, 16)
})

test('only reveals the provider after playback advances', () => {
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:loadedmetadata', currentTime: 1 }, true), false)
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:timeupdate', currentTime: 0 }, true, 0), false)
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:timeupdate', currentTime: 1 }, false, 0), false)
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:timeupdate', currentTime: 1 }, true), false)
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:timeupdate', currentTime: 1 }, true, 1), false)
  assert.equal(isPlaybackProgressEvent({ type: 'cinesrc:timeupdate', currentTime: 1 }, true, 0), true)
})

test('parses SRT and WebVTT cues and applies subtitle timing offset', () => {
  const cues = parseSubtitleCues([
    '1',
    '00:00:01,000 --> 00:00:03,000',
    '<i>Hello</i>',
    '',
    '00:00:05.000 --> 00:00:06.500',
    'Goodbye',
  ].join('\n'))
  assert.deepEqual(cues, [
    { start: 1, end: 3, text: 'Hello' },
    { start: 5, end: 6.5, text: 'Goodbye' },
  ])
  assert.equal(findSubtitleCue(cues, 2.5, 0.5).text, 'Hello')
  assert.equal(findSubtitleCue(cues, 3), null)
})

test('searches all subtitle languages and maps results for the player', async () => {
  const previousKey = process.env.OPENSUBTITLES_API_KEY
  const previousFetch = globalThis.fetch
  process.env.OPENSUBTITLES_API_KEY = 'test-api-key'
  globalThis.fetch = async (url, options) => {
    const requestUrl = new URL(url)
    assert.equal(requestUrl.searchParams.has('languages'), false)
    assert.equal(requestUrl.searchParams.get('per_page'), '50')
    assert.equal(options.headers['Api-Key'], 'test-api-key')
    return {
      ok: true,
      json: async () => ({
        data: [{
          attributes: {
            release: 'Example release',
            language: 'fr',
            download_count: 42,
            hearing_impaired: true,
            files: [{ file_id: 321, file_name: 'example.srt' }],
          },
        }],
      }),
    }
  }

  try {
    const subtitles = await searchOpenSubtitles({ kind: 'movie', id: '1084242' })
    assert.deepEqual(subtitles, [{
      fileId: '321',
      fileName: 'example.srt',
      release: 'Example release',
      language: 'fr',
      downloads: 42,
      hearingImpaired: true,
    }])
  } finally {
    if (previousKey === undefined) delete process.env.OPENSUBTITLES_API_KEY
    else process.env.OPENSUBTITLES_API_KEY = previousKey
    globalThis.fetch = previousFetch
  }
})

test('parses TMDB Open Graph titles and decodes HTML entities', () => {
  assert.equal(
    parseTmdbTitle('<meta content="Lilo &amp; Stitch &#39;26" property="og:title">'),
    "Lilo & Stitch '26",
  )
  assert.equal(parseTmdbTitle('<html><head><title>Not metadata</title></head></html>'), null)
})
