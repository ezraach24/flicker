export const CINESRC_EVENTS = Object.freeze([
  'cinesrc:ready',
  'cinesrc:play',
  'cinesrc:pause',
  'cinesrc:timeupdate',
  'cinesrc:seeking',
  'cinesrc:seeked',
  'cinesrc:ended',
  'cinesrc:volumechange',
  'cinesrc:ratechange',
  'cinesrc:loadedmetadata',
  'cinesrc:nextepisode',
  'cinesrc:skipintro',
  'cinesrc:sourceused',
  'cinesrc:close',
  'cinesrc:error',
  'cinesrc:response',
])

export function isPlaybackProgressEvent(event, isPlaying, previousTime = null) {
  return Boolean(
    isPlaying
    && event?.type === 'cinesrc:timeupdate'
    && Number.isFinite(event.currentTime)
    && event.currentTime > 0
    && Number.isFinite(previousTime)
    && event.currentTime > previousTime,
  )
}
