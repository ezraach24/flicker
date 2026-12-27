export const CINESRC_ORIGIN = 'https://cinesrc.st'

export function buildCinesrcEmbedUrl(kind, id, search = '') {
  if (!['movie', 'tv'].includes(kind)) throw new Error('Content type must be movie or tv')
  if (!/^\d+$/.test(id || '') || Number(id) < 1) throw new Error('TMDB ID must be a positive integer')
  const suffix = search.startsWith('?') ? search : search ? `?${search}` : ''
  return `${CINESRC_ORIGIN}/embed/${kind}/${id}${suffix}`
}

export function buildCinesrcEpisodeUrl(id, search, season, episode, resumeTime = 0) {
  if (!Number.isSafeInteger(season) || season < 1 || !Number.isSafeInteger(episode) || episode < 1) {
    throw new Error('Season and episode must be positive integers')
  }
  const params = new URLSearchParams(search)
  params.set('s', String(season))
  params.set('e', String(episode))
  params.delete('season')
  params.delete('episode')
  params.delete('t')
  if (Number.isFinite(resumeTime) && resumeTime > 0) params.set('t', String(resumeTime))
  params.set('autoplay', 'true')
  params.set('controls', 'false')
  params.set('continueprompt', 'false')
  return buildCinesrcEmbedUrl('tv', id, params.toString())
}
