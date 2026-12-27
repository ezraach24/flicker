const INTRODB_ORIGIN = 'https://api.introdb.app'
const CINESRC_ORIGIN = 'https://cinesrc.st'
const IMDB_SUGGESTION_ORIGIN = 'https://v2.sg.media-imdb.com'

export function normalizeSegment(segment) {
  if (!segment) return null
  const start = Number.isFinite(segment.start_ms) ? segment.start_ms / 1000 : segment.start_sec
  const end = Number.isFinite(segment.end_ms) ? segment.end_ms / 1000 : segment.end_sec
  if (!Number.isFinite(start) || start < 0) return null
  return { start, end: Number.isFinite(end) && end > start ? end : null }
}

export function hasNextEpisode(seasons, seasonNumber, episodeNumber) {
  const seasonList = Array.isArray(seasons) ? seasons : []
  const currentSeason = seasonList.find((season) => season.season_number === seasonNumber)
  return Boolean(currentSeason && (
    episodeNumber < currentSeason.episode_count
    || seasonList.some((season) => season.season_number > seasonNumber && season.episode_count > 0)
  ))
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`Segment lookup returned HTTP ${response.status}`)
  return response.json()
}

export async function fetchEpisodeSegments({ id, season, episode }) {
  if (!/^\d+$/.test(id || '') || Number(id) < 1) throw new TypeError('A valid TMDB TV ID is required')
  if (!/^\d+$/.test(season || '') || !/^\d+$/.test(episode || '')) throw new TypeError('A valid season and episode are required')

  const metadata = await fetchJson(`${CINESRC_ORIGIN}/api/tmdb/tv/${id}`)
  const title = typeof metadata.name === 'string' ? metadata.name : ''
  const year = Number.parseInt(metadata.first_air_date || '', 10)
  if (!title) throw new Error('CineSrc did not provide TV title metadata')

  const suggestions = await fetchJson(`${IMDB_SUGGESTION_ORIGIN}/suggestion/t/${encodeURIComponent(title)}.json`)
  const candidates = Array.isArray(suggestions.d) ? suggestions.d : []
  const match = candidates.find((candidate) => /^tt\d+$/.test(candidate.id) && (!Number.isFinite(year) || candidate.y === year))
    || candidates.find((candidate) => /^tt\d+$/.test(candidate.id))
  if (!match) throw new Error('Could not match the TV title to IMDb')

  const result = await fetchJson(`${INTRODB_ORIGIN}/segments?imdb_id=${encodeURIComponent(match.id)}&season=${Number(season)}&episode=${Number(episode)}`)
  return {
    intro: normalizeSegment(result.intro),
    recap: normalizeSegment(result.recap),
    preview: normalizeSegment(result.preview),
    credits: normalizeSegment(result.outro),
    hasNextEpisode: hasNextEpisode(metadata.seasons || [], Number(season), Number(episode)),
  }
}
