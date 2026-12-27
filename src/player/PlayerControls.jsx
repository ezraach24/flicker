import { useState } from 'react'

function ControlIcon({ name, size = 32 }) {
  const paths = {
    play: <path d="M8 5v14l11-7z" />,
    pause: <><path d="M8 5v14" /><path d="M16 5v14" /></>,
    rewind: <><path d="M3 11V5m0 0h6M3 5l4 4a8 8 0 1 1-1 8" /><text x="8" y="15" fontSize="6" fill="currentColor" stroke="none">10</text></>,
    forward: <><path d="M21 11V5m0 0h-6m6 0-4 4a8 8 0 1 0 1 8" /><text x="8" y="15" fontSize="6" fill="currentColor" stroke="none">10</text></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="M17 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12" /></>,
    muted: <><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="m17 9 5 6m0-6-5 6" /></>,
    captions: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 10h4m-4 4h3m4-4h3m-3 4h4" /></>,
    pip: <><rect x="3" y="5" width="18" height="14" rx="2" /><rect x="12" y="11" width="7" height="5" rx="1" /></>,
    cast: <><path d="M3 19h2M3 15a4 4 0 0 1 4 4M3 11a8 8 0 0 1 8 8" /><path d="M13 5h8v14h-6" /></>,
    fullscreen: <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></>,
    more: <><circle cx="5" cy="12" r="1.25" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.25" fill="currentColor" stroke="none" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function timeLabel(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`
}

export default function PlayerControls({
  currentTime,
  duration,
  volume,
  muted,
  playing,
  fullscreen,
  onPlayPause,
  onSeek,
  onRestart,
  onVolume,
  onToggleMute,
  onFullscreen,
  onPictureInPicture,
  pipSupported,
  onCast,
  castSupported,
  onSubtitles,
}) {
  const [notice, setNotice] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const seekBy = (amount) => onSeek(Math.max(0, Math.min(duration || Infinity, currentTime + amount)))

  return (
    <div className="custom-player-controls">
      <div className="player-progress-row">
        <span className="player-time">{timeLabel(currentTime)}</span>
        <input
          className="player-timeline"
          type="range"
          aria-label="Seek video"
          min="0"
          max={Math.max(1, duration)}
          step="0.1"
          value={Math.min(currentTime, Math.max(1, duration))}
          onChange={(event) => onSeek(Number(event.target.value))}
          style={{ '--progress': `${progress}%` }}
        />
        <span className="player-time">−{timeLabel(Math.max(0, duration - currentTime))}</span>
      </div>
      <div className="player-button-row">
        <div className="player-actions-left">
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={onPlayPause}>
            <ControlIcon name={playing ? 'pause' : 'play'} />
          </button>
          <button type="button" aria-label="Rewind 10 seconds" title="Rewind 10 seconds" onClick={() => seekBy(-10)}>
            <ControlIcon name="rewind" />
          </button>
          <button type="button" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => seekBy(10)}>
            <ControlIcon name="forward" />
          </button>
          <button type="button" aria-label={muted ? 'Unmute' : 'Mute'} title={muted ? 'Unmute' : 'Mute'} onClick={onToggleMute}>
            <ControlIcon name={muted ? 'muted' : 'volume'} />
          </button>
          <input
            className="player-volume"
            type="range"
            aria-label="Volume"
            min="0"
            max="1"
            step="0.01"
            value={muted ? 0 : volume}
            onChange={(event) => onVolume(Number(event.target.value))}
          />
        </div>
        <div className="player-actions-right">
          <button type="button" aria-label="Subtitle options" title="CineSrc does not expose subtitle tracks to this embed" onClick={() => { onSubtitles(); setNotice('Subtitles unavailable: CineSrc does not expose text tracks or track selection in its documented embed API.') }}><ControlIcon name="captions" /></button>
          <button type="button" aria-label="Picture in picture" title={pipSupported ? 'Picture in Picture' : 'Picture in Picture is unavailable: the provider exposes no video element or PiP command'} disabled={!pipSupported} onClick={onPictureInPicture}><ControlIcon name="pip" /></button>
          <button type="button" aria-label="Cast" title={castSupported ? 'Cast' : 'Casting is not exposed by the provider'} disabled={!castSupported} onClick={onCast}><ControlIcon name="cast" /></button>
          <div className="player-more-menu">
            <button type="button" aria-label="More player actions" title="More player actions" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}><ControlIcon name="more" /></button>
            {moreOpen && <div className="player-more-popover" role="menu">
              <button type="button" role="menuitem" onClick={() => { onRestart(); setMoreOpen(false) }}>Restart from beginning</button>
            </div>}
          </div>
          <button type="button" aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={onFullscreen}><ControlIcon name="fullscreen" /></button>
        </div>
      </div>
      {notice && <div className="player-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
    </div>
  )
}
