import { gunzipSync } from 'node:zlib'
import { strFromU8, unzipSync } from 'fflate'

const API_ORIGIN = 'https://api.opensubtitles.com/api/v1'
let cachedToken = null

function getConfig(requireAccount = false) {
  const apiKey = process.env.OPENSUBTITLES_API_KEY
  const username = process.env.OPENSUBTITLES_USERNAME
  const password = process.env.OPENSUBTITLES_PASSWORD
  if (!apiKey) throw new Error('Set OPENSUBTITLES_API_KEY on the server to search subtitles.')
  if (requireAccount && (!username || !password)) {
    throw new Error('Set OPENSUBTITLES_USERNAME and OPENSUBTITLES_PASSWORD on the server to load subtitles.')
  }
  return { apiKey, username, password }
}

function apiHeaders(apiKey, token) {
  return {
    'Api-Key': apiKey,
    'User-Agent': `${process.env.OPENSUBTITLES_APP_NAME || 'Flicker'} v1.0`,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

async function readJson(response) {
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = body.message || body.error || `OpenSubtitles returned HTTP ${response.status}`
    throw new Error(message)
  }
  return body
}

export async function searchOpenSubtitles({ kind, id, language, season, episode }) {
  const { apiKey } = getConfig()
  const query = new URLSearchParams({ order_by: 'download_count', order_direction: 'desc', per_page: '50' })
  if (language) query.set('languages', language)
  if (kind === 'movie') {
    query.set('tmdb_id', id)
    query.set('type', 'movie')
  } else {
    query.set('parent_tmdb_id', id)
    query.set('season_number', String(season))
    query.set('episode_number', String(episode))
    query.set('type', 'episode')
  }

  const response = await fetch(`${API_ORIGIN}/subtitles?${query}`, {
    headers: apiHeaders(apiKey),
    signal: AbortSignal.timeout(12000),
  })
  const body = await readJson(response)
  return (body.data || []).flatMap((entry) => {
    const attributes = entry.attributes || {}
    return (attributes.files || []).map((file) => ({
      fileId: String(file.file_id || ''),
      fileName: file.file_name || attributes.release || 'Subtitle file',
      release: attributes.release || file.file_name || 'OpenSubtitles release',
      language: attributes.language || language || 'unknown',
      downloads: Number(attributes.download_count) || 0,
      hearingImpaired: Boolean(attributes.hearing_impaired),
    })).filter((file) => /^\d+$/.test(file.fileId))
  }).slice(0, 50)
}

async function getToken({ apiKey, username, password }) {
  if (cachedToken?.username === username) return cachedToken.value
  const response = await fetch(`${API_ORIGIN}/login`, {
    method: 'POST',
    headers: { ...apiHeaders(apiKey), 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(12000),
  })
  const body = await readJson(response)
  if (typeof body.token !== 'string' || !body.token) throw new Error('OpenSubtitles login did not return an access token.')
  cachedToken = { username, value: body.token }
  return body.token
}

function decodeSubtitle(bytes) {
  let contents = bytes
  if (contents[0] === 0x1f && contents[1] === 0x8b) {
    contents = new Uint8Array(gunzipSync(contents))
  } else if (contents[0] === 0x50 && contents[1] === 0x4b) {
    const entries = unzipSync(contents)
    const subtitle = Object.entries(entries).find(([name]) => /\.(srt|vtt)$/i.test(name))
    if (!subtitle) throw new Error('The downloaded archive contains no SRT or WebVTT subtitle.')
    contents = subtitle[1]
  }
  return strFromU8(contents).replace(/^\uFEFF/, '')
}

export async function downloadOpenSubtitle(fileId) {
  if (!/^\d+$/.test(String(fileId))) throw new Error('Invalid subtitle file ID.')
  const config = getConfig(true)
  let token = await getToken(config)
  const requestDownload = () => fetch(`${API_ORIGIN}/download`, {
    method: 'POST',
    headers: { ...apiHeaders(config.apiKey, token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: Number(fileId) }),
    signal: AbortSignal.timeout(12000),
  })
  let response = await requestDownload()
  if (response.status === 401) {
    cachedToken = null
    token = await getToken(config)
    response = await requestDownload()
  }
  const download = await readJson(response)
  if (typeof download.link !== 'string') throw new Error('OpenSubtitles did not provide a download link.')

  const subtitleResponse = await fetch(download.link, { signal: AbortSignal.timeout(20000) })
  if (!subtitleResponse.ok) throw new Error(`Subtitle download returned HTTP ${subtitleResponse.status}`)
  const text = decodeSubtitle(new Uint8Array(await subtitleResponse.arrayBuffer()))
  if (!text.trim()) throw new Error('The downloaded subtitle is empty.')
  return { fileName: download.file_name || 'subtitle.srt', text }
}