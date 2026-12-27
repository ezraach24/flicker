function ControlIcon({ name, size = 32 }) {
  const paths = {
    play: <path d="M8 5v14l11-7z" />,
    pause: <><path d="M8 5v14" /><path d="M16 5v14" /></>,
    rewind: <><path d="M3 11V5m0 0h6M3 5l4 4a8 8 0 1 1-1 8" /><text x="8" y="15" fontSize="6" fill="currentColor" stroke="none">10</text></>,
    forward: <><path d="M21 11V5m0 0h-6m6 0-4 4a8 8 0 1 0 1 8" /><text x="8" y="15" fontSize="6" fill="currentColor" stroke="none">10</text></>,
    restart: <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8m0-5v5h5" />,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="M17 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12" /></>,
    muted: <><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="m17 9 5 6m0-6-5 6" /></>,
    captions: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 10h4m-4 4h3m4-4h3m-3 4h4" /></>,
    fullscreen: <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></>,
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
  subtitlesOpen,
  subtitleLanguages,
  subtitleLoading,
  subtitleError,
  subtitleOffset,
  activeSubtitleLanguage,
  onToggleSubtitles,
  onSearchSubtitles,
  onSelectSubtitleLanguage,
  onClearSubtitles,
  onSubtitleOffset,
}) {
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
          <button type="button" aria-label="Restart from beginning" title="Restart from beginning" onClick={onRestart}>
            <ControlIcon name="restart" />
          </button>
          <div className="player-volume-control">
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
              style={{ '--volume': `${muted ? 0 : volume * 100}%` }}
            />
          </div>
        </div>
        <div className="player-actions-right">
          <div className="player-subtitles-menu">
            <button type="button" aria-label="Subtitles" title="Subtitles" aria-expanded={subtitlesOpen} aria-controls="player-subtitles-popover" onClick={onToggleSubtitles}>
              <ControlIcon name="captions" />
            </button>
            {subtitlesOpen && <div className="player-subtitles-popover" id="player-subtitles-popover" role="group" aria-label="Subtitle options">
              <div className="player-subtitles-heading">
                <strong>Available subtitles</strong>
                <button type="button" aria-label="Close subtitles" onClick={onToggleSubtitles}>×</button>
              </div>
              {subtitleLoading && <p className="player-subtitle-loading">Loading available languages…</p>}
              {activeSubtitleLanguage && <div className="player-subtitle-active">
                <span>On: {activeSubtitleLanguage}</span>
                <div className="player-subtitle-offset" aria-label={`Subtitle offset ${subtitleOffset.toFixed(1)} seconds`}>
                  <button type="button" aria-label="Delay subtitles by one tenth of a second" onClick={() => onSubtitleOffset(subtitleOffset + 0.1)}>−</button>
                  <span>{subtitleOffset > 0 ? '+' : ''}{subtitleOffset.toFixed(1)}s</span>
                  <button type="button" aria-label="Advance subtitles by one tenth of a second" onClick={() => onSubtitleOffset(subtitleOffset - 0.1)}>+</button>
                </div>
                <button type="button" className="player-subtitle-turn-off" onClick={onClearSubtitles}>Turn off</button>
              </div>}
              {subtitleError && <div className="player-subtitle-error" role="status">
                <span>{subtitleError}</span>
                <button type="button" className="player-subtitle-retry" onClick={onSearchSubtitles} disabled={subtitleLoading}>Retry</button>
              </div>}
              <div className="player-subtitle-results" aria-live="polite">
                {subtitleLanguages.map((language) => <button
                  type="button"
                  key={language.code}
                  className={language.name === activeSubtitleLanguage ? 'active' : ''}
                  disabled={subtitleLoading}
                  onClick={() => onSelectSubtitleLanguage(language.code)}
                >
                  <span>{language.name}</span>
                </button>)}
                {!subtitleLoading && !subtitleError && subtitleLanguages.length === 0 && <span className="player-subtitle-empty">No subtitles are available for this title.</span>}
              </div>
            </div>}
          </div>
          <button type="button" aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={onFullscreen}><ControlIcon name="fullscreen" /></button>
        </div>
      </div>
    </div>
  )
}
