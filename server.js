import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchTmdbTitle } from './server/tmdbMetadata.js'
import { downloadOpenSubtitle, searchOpenSubtitles } from './server/openSubtitles.js'
import { fetchEpisodeSegments } from './server/segments.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const production = process.argv.includes('--production')
const port = Number(process.env.PORT || 4173)
const upstreamOrigin = 'https://cinesrc.st'

async function readJsonBody(request) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > 4096) throw new Error('Request body is too large.')
  }
  try {
    return JSON.parse(body || '{}')
  } catch {
    throw new SyntaxError('Request body must be valid JSON.')
  }
}

function sendJson(response, status, body) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

const validateEmbed = (kind, id, query) => {
  if (!['movie', 'tv'].includes(kind)) return { valid: false, error: 'Content type must be movie or tv' }
  if (!/^\d+$/.test(id || '') || Number(id) < 1) return { valid: false, error: 'TMDB ID must be a positive integer' }
  const params = new URLSearchParams(query)
  if (kind === 'tv') {
    const season = params.get('s') || params.get('season')
    const episode = params.get('e') || params.get('episode')
    if (season !== null && (!/^\d+$/.test(season) || Number(season) < 1)) return { valid: false, error: 'Season must be a positive integer' }
    if (episode !== null && (!/^\d+$/.test(episode) || Number(episode) < 1)) return { valid: false, error: 'Episode must be a positive integer' }
  }
  if (params.has('seek') && (!/^\d+$/.test(params.get('seek')) || Number(params.get('seek')) < 1 || Number(params.get('seek')) > 99)) return { valid: false, error: 'seek must be between 1 and 99 seconds' }
  if (params.has('t') && !/^\d+$/.test(params.get('t'))) return { valid: false, error: 'Start time must be an integer number of seconds' }
  if (params.has('color') && !/^#?[0-9a-f]{6}$/i.test(params.get('color'))) return { valid: false, error: 'color must be a six-digit hex value' }
  for (const name of ['autoplay', 'muted', 'controls', 'showcontrols', 'autonext', 'autoskip', 'prioritize', 'continueprompt']) {
    if (params.has(name) && !['true', 'false'].includes(params.get(name).toLowerCase())) return { valid: false, error: `${name} must be true or false` }
  }
  if (params.has('quality') && !['1080', '720', '480'].includes(params.get('quality'))) return { valid: false, error: 'quality must be 1080, 720, or 480' }
  return { valid: true, upstreamUrl: `${upstreamOrigin}/embed/${kind}/${id}${params.size ? `?${params}` : ''}` }
}

let vite
if (!production) {
  const { createServer } = await import('vite')
  vite = await createServer({ root: __dirname, server: { middlewareMode: true, hmr: false } })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  if (url.pathname === '/api/subtitles/search') {
    const kind = url.searchParams.get('kind')
    const id = url.searchParams.get('id')
    const language = url.searchParams.get('language') || ''
    const season = url.searchParams.get('season') || '1'
    const episode = url.searchParams.get('episode') || '1'
    if (!['movie', 'tv'].includes(kind) || !/^\d+$/.test(id || '') || Number(id) < 1 || (language && !/^[a-z]{2,3}$/i.test(language))) {
      sendJson(res, 400, { error: 'Provide a valid movie or TV ID and optional two- or three-letter language code.' })
      return
    }
    if (kind === 'tv' && (![season, episode].every((value) => /^\d+$/.test(value)) || Number(season) < 1 || Number(episode) < 1)) {
      sendJson(res, 400, { error: 'Season and episode must be positive integers.' })
      return
    }
    try {
      const subtitles = await searchOpenSubtitles({ kind, id, language: language.toLowerCase(), season, episode })
      sendJson(res, 200, { subtitles })
    } catch (error) {
      const status = error.message.startsWith('Set OPENSUBTITLES_') ? 503 : 502
      sendJson(res, status, { error: error.message })
    }
    return
  }

  if (url.pathname.startsWith('/api/segments/tv/')) {
    const match = url.pathname.match(/^\/api\/segments\/tv\/(\d+)$/)
    const season = url.searchParams.get('s') || url.searchParams.get('season')
    const episode = url.searchParams.get('e') || url.searchParams.get('episode')
    if (!match || !/^\d+$/.test(season || '') || !/^\d+$/.test(episode || '')) {
      sendJson(res, 400, { error: 'Use /api/segments/tv/:tmdbId?s=:season&e=:episode' })
      return
    }
    try {
      const result = await fetchEpisodeSegments({ id: match[1], season, episode })
      const { hasNextEpisode, ...segments } = result
      sendJson(res, 200, { segments, hasNextEpisode })
    } catch (error) {
      console.error(`Segment lookup failed for TMDB TV ${match[1]}:`, error)
      sendJson(res, 502, { error: 'Could not load episode segments' })
    }
    return
  }

  if (url.pathname === '/api/subtitles/download') {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      sendJson(res, 405, { error: 'This endpoint only accepts POST requests.' })
      return
    }
    try {
      const body = await readJsonBody(req)
      if (!body || typeof body !== 'object' || !/^\d+$/.test(String(body.fileId || ''))) {
        sendJson(res, 400, { error: 'A valid subtitle file ID is required.' })
        return
      }
      const subtitle = await downloadOpenSubtitle(body.fileId)
      sendJson(res, 200, subtitle)
    } catch (error) {
      const status = error instanceof SyntaxError
        || error.message === 'Request body is too large.'
        ? 400
        : error.message.startsWith('Set OPENSUBTITLES_')
          ? 503
          : 502
      sendJson(res, status, { error: error.message })
    }
    return
  }

  if (url.pathname.startsWith('/api/metadata/')) {
    const match = url.pathname.match(/^\/api\/metadata\/(movie|tv)\/(\d+)$/)
    res.setHeader('Content-Type', 'application/json')
    if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) < 1) {
      res.statusCode = 400
      res.end(JSON.stringify({ error: 'Use /api/metadata/movie/:tmdbId or /api/metadata/tv/:tmdbId' }))
      return
    }
    try {
      const title = await fetchTmdbTitle(match[1], match[2])
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
      res.end(JSON.stringify({ title }))
    } catch (error) {
      console.error(`TMDB title lookup failed for ${match[1]} ${match[2]}:`, error)
      res.statusCode = 502
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify({ error: 'Could not load the title from TMDB' }))
    }
    return
  }

  if (url.pathname.startsWith('/api/embed/')) {
    const match = url.pathname.match(/^\/api\/embed\/(movie|tv)\/(\d+)$/)
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    if (!match) {
      res.statusCode = 400
      res.end(JSON.stringify({ valid: false, error: 'Use /api/embed/movie/:tmdbId or /api/embed/tv/:tmdbId' }))
      return
    }
    res.end(JSON.stringify(validateEmbed(match[1], match[2], url.search)))
    return
  }

  if (url.pathname === '/api/health') {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: true, upstream: upstreamOrigin }))
    return
  }

  if (!production) {
    vite.middlewares(req, res)
    return
  }

  const fs = await import('node:fs/promises')
  let file = path.join(__dirname, 'dist', url.pathname === '/' ? 'index.html' : url.pathname)
  try {
    const stat = await fs.stat(file)
    if (stat.isDirectory()) file = path.join(file, 'index.html')
  } catch {
    file = path.join(__dirname, 'dist', 'index.html')
  }
  try {
    const content = await fs.readFile(file)
    const ext = path.extname(file)
    res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' }[ext] || 'application/octet-stream')
    res.end(content)
  } catch {
    res.statusCode = 404
    res.end('Not found')
  }
})

function startServer(preferredPort) {
  server.once('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error
    if (preferredPort >= port + 20) throw new Error(`No available app port found starting at ${port}`)
    console.log(`Port ${preferredPort} is busy, trying ${preferredPort + 1}`)
    startServer(preferredPort + 1)
  })
  server.listen(preferredPort, '0.0.0.0', () => {
    server.removeAllListeners('error')
    console.log(`CineSrc recreation running at http://localhost:${preferredPort}`)
  })
}

startServer(port)
