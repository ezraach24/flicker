function parseTimestamp(value) {
  const parts = value.replace(',', '.').split(':')
  const seconds = Number(parts.pop())
  const minutes = Number(parts.pop())
  const hours = Number(parts.pop() || 0)
  return hours * 3600 + minutes * 60 + seconds
}

export function parseSubtitleCues(source) {
  return String(source || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split('\n')
      const timingIndex = lines.findIndex((line) => line.includes('-->'))
      if (timingIndex < 0) return []
      const timing = lines[timingIndex].match(/((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})/)
      if (!timing) return []
      const start = parseTimestamp(timing[1])
      const end = parseTimestamp(timing[2])
      const text = lines.slice(timingIndex + 1).join('\n').replace(/<[^>]*>/g, '').trim()
      return end > start && text ? [{ start, end, text }] : []
    })
    .sort((left, right) => left.start - right.start)
}

export function findSubtitleCue(cues, currentTime, offset = 0) {
  const timestamp = currentTime - offset
  let low = 0
  let high = cues.length - 1

  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const cue = cues[middle]
    if (timestamp < cue.start) high = middle - 1
    else if (timestamp >= cue.end) low = middle + 1
    else return cue
  }

  return null
}