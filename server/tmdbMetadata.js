const TMDB_ORIGIN = 'https://www.themoviedb.org'

function decodeHtmlEntities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|apos|quot|lt|gt);/gi, (entity, code) => {
    if (code[0] === '#') {
      const hexadecimal = code[1]?.toLowerCase() === 'x'
      const point = Number.parseInt(code.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10)
      if (!Number.isInteger(point) || point < 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return entity
      return String.fromCodePoint(point)
    }
    return { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' }[code.toLowerCase()]
  })
}

export function parseTmdbTitle(html) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attributes = Object.fromEntries(
      [...tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
        .map(([, name, doubleQuoted, singleQuoted, unquoted]) => [
          name.toLowerCase(),
          doubleQuoted ?? singleQuoted ?? unquoted ?? '',
        ]),
    )
    if (attributes.property?.toLowerCase() !== 'og:title' || !attributes.content) continue
    return decodeHtmlEntities(attributes.content).trim() || null
  }
  return null
}

export async function fetchTmdbTitle(kind, id) {
  if (!['movie', 'tv'].includes(kind) || !/^\d+$/.test(id) || Number(id) < 1) {
    throw new TypeError('A valid TMDB media type and ID are required')
  }

  const response = await fetch(`${TMDB_ORIGIN}/${kind}/${id}`, {
    headers: { accept: 'text/html' },
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`TMDB page returned HTTP ${response.status}`)

  const title = parseTmdbTitle(await response.text())
  if (!title || title === 'The Movie Database') throw new Error('TMDB page did not contain a media title')
  return title
}
