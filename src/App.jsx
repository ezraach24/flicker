import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { themeToCssVariables } from './player/theme.js'
import { buildCinesrcEmbedUrl, CINESRC_ORIGIN } from './player/adapters/cinesrc.js'
import { createCinesrcBridge, isCinesrcMessage } from './player/postMessageBridge.js'
import { CINESRC_EVENTS } from './player/events.js'
import PlayerControls from './player/PlayerControls.jsx'
import './App.css'

const Icon = ({ name, size = 20 }) => {
  const icons = {
    play: <path d="M8 5v14l11-7z" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    external: <><path d="M14 3h7v7" /><path d="M10 14 21 3" /><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
}

function readRoute() {
  const path = window.location.pathname
  const movie = path.match(/^\/embed\/movie\/(\d+)/)
  const tv = path.match(/^\/embed\/tv\/(\d+)/)
  if (/^\/embed\/(movie|tv)\//.test(path) && !movie && !tv) {
    const invalid = path.match(/^\/embed\/(movie|tv)\/([^/?]+)/)
    return { kind: 'invalid', mediaKind: invalid?.[1] || 'movie', id: invalid?.[2] || '' }
  }
  if (movie) return { kind: 'movie', id: movie[1] }
  if (tv) return { kind: 'tv', id: tv[1] }
  if (path === '/docs' || path.startsWith('/docs/')) return { kind: 'docs' }
  if (path === '/config' || path.startsWith('/config/')) return { kind: 'config' }
  return { kind: 'home' }
}

const formatTime = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`
}

const demoMetadata = {
  '1084242': { title: 'Zootopia 2' },
  '550': { title: 'Fight Club' },
}

function buildProviderUrl(kind, id, query = '') {
  const search = query.startsWith('?') ? query.slice(1) : query
  const providerParams = new URLSearchParams(search)
  for (const parameter of ['autoskip', 'introStart', 'introEnd', 'recapStart', 'recapEnd']) {
    providerParams.delete(parameter)
  }
  if (!providerParams.has('quality')) providerParams.set('quality', '1080')
  providerParams.set('controls', 'false')
  providerParams.set('continueprompt', 'false')
  return buildCinesrcEmbedUrl(kind, id, `?${providerParams}`)
}

function EmbedPage({ route }) {
  const [originStatus, setOriginStatus] = useState('Waiting for player')
  const [playbackError, setPlaybackError] = useState('')
  const [hasPlayableMedia, setHasPlayableMedia] = useState(false)
  const [providerUnavailable, setProviderUnavailable] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const iframeRef = useRef(null)
  const videoRef = useRef(null)
  const backgroundVideoRef = useRef(null)
  const layoutRef = useRef(null)
  const controlsHideTimer = useRef(null)
  const playRequested = useRef(false)
  const mediaAvailable = useRef(false)
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const [episode, setEpisode] = useState(Number(params.get('e') || params.get('episode') || 1))
  const [season, setSeason] = useState(Number(params.get('s') || params.get('season') || 1))
  const progressKey = `cinesrc:progress:${route.kind}:${route.id}:${route.kind === 'tv' ? `${season}:${episode}` : 'main'}`
  const [embedUrl, setEmbedUrl] = useState(() => {
    const initialParams = new URLSearchParams(window.location.search)
    if (!initialParams.has('autoplay')) initialParams.set('autoplay', 'true')
    if (!initialParams.has('t')) {
      const saved = Number(localStorage.getItem(progressKey) || 0)
      if (Number.isFinite(saved) && saved > 0) initialParams.set('t', String(saved))
    }
    return buildProviderUrl(route.kind, route.id, `?${initialParams}`)
  })
  const requestedMediaUrl = params.get('media')
  const nativeMediaUrl = (() => {
    if (!requestedMediaUrl) return ''
    try {
      const parsed = new URL(requestedMediaUrl, window.location.origin)
      return ['http:', 'https:', 'blob:'].includes(parsed.protocol) ? parsed.href : ''
    } catch { return '' }
  })()
  const upstream = nativeMediaUrl || embedUrl
  const controlsEnabled = params.get('controls') !== 'false'
  const metadata = demoMetadata[route.id]
  const videoTitle = params.get('title') || metadata?.title || (route.kind === 'tv' ? `Series · ${route.id}` : `Movie · ${route.id}`)

  const command = useCallback((name, args = []) => {
    if (nativeMediaUrl) {
      const video = videoRef.current
      if (!video) return
      if (name === 'play') video.play().catch(() => setPlaybackError('Playback could not start. Check that the media URL is accessible.'))
      else if (name === 'pause') video.pause()
      else if (name === 'seek') video.currentTime = Number(args[0]) || 0
      else if (name === 'setVolume') video.volume = Math.max(0, Math.min(1, Number(args[0]) || 0))
      else if (name === 'setMuted') video.muted = Boolean(args[0])
      else if (name === 'getCurrentTime') setCurrentTime(video.currentTime || 0)
      else if (name === 'getDuration') setDuration(Number.isFinite(video.duration) ? video.duration : 0)
      else if (name === 'getVolume') setVolume(video.volume)
      else if (name === 'getMuted') setMuted(video.muted)
      else if (name === 'getPaused') setPlaying(!video.paused)
      return
    }
    createCinesrcBridge(iframeRef.current, CINESRC_ORIGIN).send(name, args)
  }, [nativeMediaUrl])

  const scheduleControlsHide = useCallback(() => {
    window.clearTimeout(controlsHideTimer.current)
    controlsHideTimer.current = window.setTimeout(() => {
      setControlsVisible(false)
      controlsHideTimer.current = null
    }, 2000)
  }, [])

  const revealControls = useCallback(() => {
    setControlsVisible(true)
    scheduleControlsHide()
  }, [scheduleControlsHide])

  useEffect(() => {
    scheduleControlsHide()
    return () => window.clearTimeout(controlsHideTimer.current)
  }, [scheduleControlsHide])

  useEffect(() => {
    let parentOrigin = null
    try {
      const requestedParent = params.get('parent')
      const referrerOrigin = document.referrer ? new URL(document.referrer).origin : null
      const requestedOrigin = requestedParent ? new URL(requestedParent).origin : referrerOrigin
      if (requestedOrigin && (requestedOrigin.startsWith('https://') || requestedOrigin === 'http://localhost' || requestedOrigin === 'http://127.0.0.1')) {
        parentOrigin = requestedOrigin
      }
    } catch {
      parentOrigin = null
    }

    const handler = (event) => {
      if (event.source === window.parent && event.origin === parentOrigin) {
        if (event.data?.type !== 'cinesrc:command' || typeof event.data.command !== 'string') return
        try {
          command(event.data.command, Array.isArray(event.data.args) ? event.data.args : [])
        } catch (error) {
          setPlaybackError(error.message)
        }
        return
      }
      if (event.source !== iframeRef.current?.contentWindow || !isCinesrcMessage(event)) return
      if (!CINESRC_EVENTS.includes(event.data.type)) return
      setOriginStatus(event.data.type)
      if (event.data.type === 'cinesrc:ready') {
        command('getCurrentTime')
        command('getDuration')
        command('getVolume')
        command('getMuted')
        command('getPaused')
        if (params.get('autoplay') !== 'false' && !playRequested.current) {
          playRequested.current = true
          try { command('play') } catch (error) { setPlaybackError(error.message) }
        }
      }
      if (event.data.type === 'cinesrc:play') setPlaying(true)
      if (event.data.type === 'cinesrc:pause') setPlaying(false)
      if (event.data.type === 'cinesrc:timeupdate') {
        if (Number.isFinite(event.data.currentTime)) setCurrentTime(event.data.currentTime)
        if (Number.isFinite(event.data.currentTime) && event.data.currentTime > 0) {
          mediaAvailable.current = true
          setHasPlayableMedia(true)
          setProviderUnavailable(false)
          setPlaybackError('')
        }
        if (Number.isFinite(event.data.duration)) {
          setDuration(event.data.duration)
          if (event.data.duration > 0) {
            mediaAvailable.current = true
            setHasPlayableMedia(true)
            setProviderUnavailable(false)
            setPlaybackError('')
          }
        }
      }
      if (event.data.type === 'cinesrc:loadedmetadata' && Number.isFinite(event.data.duration)) {
        setDuration(event.data.duration)
        if (event.data.duration > 0) {
          mediaAvailable.current = true
          setHasPlayableMedia(true)
          setProviderUnavailable(false)
          setPlaybackError('')
        }
      }
      if (event.data.type === 'cinesrc:volumechange') {
        if (Number.isFinite(event.data.volume)) setVolume(event.data.volume)
        if (typeof event.data.muted === 'boolean') setMuted(event.data.muted)
      }
      if (event.data.type === 'cinesrc:response') {
        if (event.data.command === 'getCurrentTime' && Number.isFinite(event.data.result)) setCurrentTime(event.data.result)
        if (event.data.command === 'getDuration' && Number.isFinite(event.data.result)) {
          setDuration(event.data.result)
          if (event.data.result > 0) {
            mediaAvailable.current = true
            setHasPlayableMedia(true)
            setProviderUnavailable(false)
            setPlaybackError('')
          }
        }
        if (event.data.command === 'getVolume' && Number.isFinite(event.data.result)) setVolume(event.data.result)
        if (event.data.command === 'getMuted' && typeof event.data.result === 'boolean') setMuted(event.data.result)
        if (event.data.command === 'getPaused' && typeof event.data.result === 'boolean') setPlaying(!event.data.result)
      }
      if (event.data.type === 'cinesrc:error') {
        const message = typeof event.data.error === 'string' ? event.data.error : 'The provider could not start this video.'
        setPlaybackError(message)
        if (!mediaAvailable.current) setProviderUnavailable(true)
      }
      if (event.data.type === 'cinesrc:timeupdate' && Number.isFinite(event.data.currentTime)) {
        const timestamp = event.data.currentTime
        localStorage.setItem(progressKey, String(timestamp))
        const indexKey = 'cinesrc:continue:index'
        let saved = []
        try { saved = JSON.parse(localStorage.getItem(indexKey) || '[]') } catch { saved = [] }
        const item = {
          key: progressKey,
          kind: route.kind,
          id: route.id,
          season: route.kind === 'tv' ? season : undefined,
          episode: route.kind === 'tv' ? episode : undefined,
          time: timestamp,
          url: window.location.pathname + window.location.search,
          updatedAt: Date.now(),
        }
        const next = [item, ...saved.filter((entry) => entry.key !== progressKey)].slice(0, 12)
        localStorage.setItem(indexKey, JSON.stringify(next))
      }
      if (parentOrigin) {
        window.parent?.postMessage(event.data, parentOrigin)
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [command, episode, params, progressKey, route.id, route.kind, season])

  useEffect(() => {
    if (nativeMediaUrl) return undefined
    mediaAvailable.current = false
    const timeout = window.setTimeout(() => {
      if (!mediaAvailable.current) {
        setPlaybackError('CineSrc has not provided playable media yet. Retry or open the provider directly.')
        setProviderUnavailable(true)
        setPlaying(false)
      }
    }, 12000)
    return () => window.clearTimeout(timeout)
  }, [embedUrl, nativeMediaUrl])

  useEffect(() => {
    if (!nativeMediaUrl) return
    const video = videoRef.current
    if (!video) return
    const onError = () => setPlaybackError('This authorised media source is unavailable or cannot be played by this browser.')
    video.addEventListener('error', onError)
    return () => video.removeEventListener('error', onError)
  }, [nativeMediaUrl])

  useEffect(() => {
    const color = params.get('color')
    const variables = themeToCssVariables({ accent: color ? `#${color.replace(/^#/, '')}` : undefined })
    Object.entries(variables).forEach(([key, value]) => document.documentElement.style.setProperty(key, value))
  }, [params])

  useEffect(() => {
    const updateFullscreen = () => setIsFullscreen(document.fullscreenElement === layoutRef.current)
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => document.removeEventListener('fullscreenchange', updateFullscreen)
  }, [])

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape' && isFullscreen && document.fullscreenElement !== layoutRef.current) {
        setIsFullscreen(false)
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isFullscreen])

  const toggleFullscreen = () => {
    if (isFullscreen) {
      if (document.fullscreenElement === layoutRef.current) {
        document.exitFullscreen().catch(() => setIsFullscreen(false))
      } else {
        setIsFullscreen(false)
      }
      return
    }
    try {
      const request = layoutRef.current?.requestFullscreen()
      if (request) request.then(() => setIsFullscreen(true)).catch(() => setIsFullscreen(true))
      else setIsFullscreen(true)
    } catch {
      setIsFullscreen(true)
    }
  }

  const navigateEpisode = (nextSeason, nextEpisode) => {
    const nextParams = new URLSearchParams(window.location.search)
    nextParams.set('s', String(nextSeason))
    nextParams.set('e', String(nextEpisode))
    nextParams.delete('t')
    const savedTime = Number(localStorage.getItem(`cinesrc:progress:tv:${route.id}:${nextSeason}:${nextEpisode}`) || 0)
    if (Number.isFinite(savedTime) && savedTime > 0) nextParams.set('t', String(savedTime))
    nextParams.set('continueprompt', 'false')
    const nextUrl = buildProviderUrl('tv', route.id, `?${nextParams}`)
    setSeason(nextSeason)
    setEpisode(nextEpisode)
    setPlaybackError('')
    setProviderUnavailable(false)
    playRequested.current = false
    mediaAvailable.current = false
    setHasPlayableMedia(false)
    setEmbedUrl(nextUrl)
    window.history.replaceState({}, '', `/embed/tv/${route.id}?${nextParams}`)
  }

  return (
    <main className="embed-page">
      <div
        className={`player-layout${isFullscreen ? ' is-fullscreen' : ''}${controlsVisible ? '' : ' controls-hidden'}`}
        ref={layoutRef}
        onPointerMove={revealControls}
        onPointerDown={revealControls}
        onClick={revealControls}
      >
        <div
          className="player-stage"
          data-playable={hasPlayableMedia}
          onClick={(event) => {
            revealControls()
            if (event.target.closest?.('button, a, input')) return
            if (hasPlayableMedia) command(playing ? 'pause' : 'play')
          }}
        >
          <div className="video-title-overlay">
            <strong>{videoTitle}</strong>
          </div>
          {providerUnavailable && <div className="provider-unavailable" role="alert">
            <strong>Video unavailable</strong>
            <span>{playbackError}</span>
            <div>
              <button onClick={() => {
                mediaAvailable.current = false
                setHasPlayableMedia(false)
                setProviderUnavailable(false)
                setPlaybackError('')
                setPlaying(false)
                playRequested.current = false
                setEmbedUrl((url) => `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`)
              }}>Retry</button>
              <a href={upstream} target="_blank" rel="noreferrer">Open provider</a>
            </div>
          </div>}
      {route.kind === 'tv' && <div className="episode-nav" aria-label="Episode navigation">
        <label>Season<input type="number" min="1" value={season} onChange={(e) => setSeason(Math.max(1, Number(e.target.value || 1)))} /></label>
        <label>Episode<input type="number" min="1" value={episode} onChange={(e) => setEpisode(Math.max(1, Number(e.target.value || 1)))} /></label>
        <button onClick={() => navigateEpisode(season, episode)}>Go</button>
        <button onClick={() => navigateEpisode(season, episode - 1)} disabled={episode <= 1}>Previous</button>
        <button onClick={() => navigateEpisode(season, episode + 1)}>Next</button>
      </div>}
      {playbackError && !providerUnavailable && <div className="playback-error" role="status">
        <span>{playbackError}</span>
        <button onClick={() => {
          setPlaybackError('')
          setProviderUnavailable(false)
          setHasPlayableMedia(false)
          setPlaying(false)
          mediaAvailable.current = false
          playRequested.current = false
          setEmbedUrl((url) => `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`)
        }}>Retry</button>
        <a href={upstream} target="_blank" rel="noreferrer">Open provider</a>
      </div>}
          {nativeMediaUrl ? <>
            <video
              ref={backgroundVideoRef}
              className="native-video-backdrop"
              src={nativeMediaUrl}
              muted
              playsInline
              autoPlay
              aria-hidden="true"
              tabIndex={-1}
              onTimeUpdate={() => {
                const foreground = videoRef.current
                const background = backgroundVideoRef.current
                if (foreground && background && Math.abs(background.currentTime - foreground.currentTime) > 0.35) {
                  try { background.currentTime = foreground.currentTime } catch {}
                }
              }}
            />
            <video
              ref={videoRef}
              className="native-video"
              src={nativeMediaUrl}
              autoPlay={params.get('autoplay') !== 'false'}
              muted={params.get('muted') === 'true'}
              playsInline
              onLoadedMetadata={(event) => {
                const video = event.currentTarget
                setDuration(Number.isFinite(video.duration) ? video.duration : 0)
                setHasPlayableMedia(true)
                setProviderUnavailable(false)
                const start = Number(params.get('t') || localStorage.getItem(progressKey) || 0)
                if (start > 0 && start < video.duration) video.currentTime = start
                backgroundVideoRef.current?.play().catch(() => {})
              }}
              onTimeUpdate={(event) => {
                const video = event.currentTarget
                setCurrentTime(video.currentTime)
                setDuration(Number.isFinite(video.duration) ? video.duration : 0)
                setPlaying(!video.paused)
                localStorage.setItem(progressKey, String(video.currentTime))
                let saved = []
                try { saved = JSON.parse(localStorage.getItem('cinesrc:continue:index') || '[]') } catch {}
                const item = { key: progressKey, kind: route.kind, id: route.id, season: route.kind === 'tv' ? season : undefined, episode: route.kind === 'tv' ? episode : undefined, time: video.currentTime, url: window.location.pathname + window.location.search, updatedAt: Date.now() }
                localStorage.setItem('cinesrc:continue:index', JSON.stringify([item, ...saved.filter((entry) => entry.key !== progressKey)].slice(0, 12)))
              }}
              onPlay={() => { setPlaying(true); backgroundVideoRef.current?.play().catch(() => {}) }}
              onPause={() => { setPlaying(false); backgroundVideoRef.current?.pause() }}
              onVolumeChange={(event) => { setVolume(event.currentTarget.volume); setMuted(event.currentTarget.muted) }}
              onEnded={() => setPlaying(false)}
            />
          </> : <iframe
            ref={iframeRef}
            className="embed-frame"
            src={upstream}
            title={route.kind === 'tv' ? `TV show ${route.id}` : `Movie ${route.id}`}
            allow="autoplay; fullscreen; picture-in-picture; remote-playback"
            loading="eager"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />}
        </div>
        {controlsEnabled && !providerUnavailable && <PlayerControls
          key={controlsVisible ? 'controls-visible' : 'controls-hidden'}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          muted={muted}
          playing={playing}
          fullscreen={isFullscreen}
          onPlayPause={() => command(playing ? 'pause' : 'play')}
          onSeek={(time) => command('seek', [time])}
          onVolume={(value) => { setVolume(value); command('setVolume', [value]); command('setMuted', [false]) }}
          onToggleMute={() => command('setMuted', [!muted])}
          onFullscreen={toggleFullscreen}
          onPictureInPicture={() => {}}
          pipSupported={false}
          onCast={() => {}}
          castSupported={false}
        />}
        <div className="embed-status" data-status={originStatus} aria-live="polite">
          <span className="status-dot" />
          {originStatus}
        </div>
      </div>
    </main>
  )
}

function Home() {
  const [kind, setKind] = useState('movie')
  const [tmdbId, setTmdbId] = useState('1084242')
  const [season, setSeason] = useState('1')
  const [episode, setEpisode] = useState('1')
  const [copied, setCopied] = useState(false)
  const [continueItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('cinesrc:continue:index') || '[]').filter((item) => item.time > 30)
    } catch {
      return []
    }
  })

  const embedUrl = useMemo(() => {
    const base = `${window.location.origin}/embed/${kind}/${tmdbId.trim()}`
    return kind === 'tv' ? `${base}?s=${season}&e=${episode}` : base
  }, [kind, tmdbId, season, episode])

  const copyEmbed = async () => {
    await navigator.clipboard?.writeText(`<iframe src="${embedUrl}" width="100%" height="100%" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; remote-playback"></iframe>`)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <main className="site-shell">
      <nav className="topbar">
        <a className="brand" href="/" aria-label="CineSrc home">
          <span className="brand-mark"><span /></span>
          <span>CineSrc</span>
        </a>
        <div className="nav-links">
          <a href="/docs">Docs</a>
          <a href="/config">Theme</a>
          <a href="/embed/movie/1084242" className="nav-play">Try the player</a>
        </div>
      </nav>

      <section className="hero-section">
        <div className="hero-copy">
          <p className="eyebrow">Streaming API</p>
          <h1>Video streaming.<br /><span>Minimal friction.</span></h1>
          <p className="hero-lede">Free streaming links for movies and episodes, integrated directly into your website through responsive embed links.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#embed"><Icon name="play" size={18} /> Create embed</a>
            <a className="secondary-button" href="/docs">View documentation <Icon name="external" size={16} /></a>
          </div>
        </div>
        <div className="hero-visual" aria-label="Player preview">
          <div className="preview-window">
            <div className="preview-backdrop">
              <div className="preview-noise" />
              <button className="preview-play" onClick={() => window.location.assign('/embed/movie/1084242')} aria-label="Play preview"><Icon name="play" size={34} /></button>
            </div>
            <div className="preview-controls">
              <div className="preview-progress"><span /></div>
              <div className="preview-control-row"><Icon name="play" size={16} /><span>0:18 / 1:52:04</span><span className="preview-spacer" /><span>HD</span><Icon name="menu" size={18} /></div>
            </div>
          </div>
        </div>
      </section>

      <section className="feature-grid">
        <article><span>01</span><h2>Simple embeds</h2><p>Add a responsive player with one iframe and a TMDB identifier.</p></article>
        <article><span>02</span><h2>Player API</h2><p>Control playback and receive events through origin-validated postMessage.</p></article>
        <article><span>03</span><h2>Customizable</h2><p>Pass accent, behavior, seek, autoplay, quality, and server preferences.</p></article>
      </section>

      {continueItems.length > 0 && <section className="continue-grid">
        <div className="section-heading"><p className="eyebrow">Resume</p><h2>Continue watching</h2></div>
        <div className="continue-items">
          {continueItems.map((item) => (
            <a className="continue-card" href={`${item.url}`} key={item.key}>
              <div className="continue-art"><span>{formatTime(item.time)}</span></div>
              <div><strong>{item.kind === 'tv' ? `TV ${item.id}` : `Movie ${item.id}`}</strong>{item.kind === 'tv' && <small>S{item.season} E{item.episode}</small>}</div>
            </a>
          ))}
        </div>
      </section>}

      <section className="embed-builder" id="embed">
        <div>
          <p className="eyebrow">Quickstart</p>
          <h2>Build an embed</h2>
        </div>
        <div className="builder-card">
          <div className="builder-type" role="tablist" aria-label="Content type">
            <button className={kind === 'movie' ? 'active' : ''} onClick={() => setKind('movie')} role="tab">Movie</button>
            <button className={kind === 'tv' ? 'active' : ''} onClick={() => setKind('tv')} role="tab">TV show</button>
          </div>
          <div className="builder-fields">
            <label>TMDB ID<input value={tmdbId} onChange={(e) => setTmdbId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></label>
            {kind === 'tv' && <>
              <label>Season<input value={season} onChange={(e) => setSeason(e.target.value.replace(/\D/g, '') || '1')} inputMode="numeric" /></label>
              <label>Episode<input value={episode} onChange={(e) => setEpisode(e.target.value.replace(/\D/g, '') || '1')} inputMode="numeric" /></label>
            </>}
          </div>
          <div className="code-output">
            <code>{`<iframe src="${embedUrl}"`}<br />{`  width="100%" height="100%"`}<br />{`  allowfullscreen allow="autoplay; fullscreen; picture-in-picture; remote-playback">`}</code>
            <button onClick={copyEmbed} aria-label="Copy embed code"><Icon name={copied ? 'play' : 'copy'} size={17} />{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <a className="open-preview" href={embedUrl} target="_blank" rel="noreferrer">Open player <Icon name="external" size={15} /></a>
        </div>
      </section>
    </main>
  )
}

function Docs() {
  return (
    <main className="docs-page">
      <nav className="topbar"><a className="brand" href="/"><span className="brand-mark"><span /></span><span>CineSrc</span></a><a href="/" className="docs-back">← Home</a></nav>
      <aside className="docs-aside">
        <p>Documentation</p>
        <a href="#quickstart">Quickstart</a><a href="#parameters">Parameters</a><a href="#events">PostMessage events</a><a href="#commands">Commands</a><a href="#embed-config">Embed configuration</a>
      </aside>
      <article className="docs-content">
        <p className="eyebrow">Reference</p>
        <h1>Integration documentation</h1>
        <p className="docs-intro">Use TMDB IDs to embed authorized CineSrc streams in a responsive iframe.</p>
        <section id="quickstart"><h2>Quickstart</h2>
          <h3>Movie</h3><pre>{`<iframe src="https://cinesrc.st/embed/movie/1084242" width="100%" height="100%" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; remote-playback"></iframe>`}</pre>
          <h3>TV show</h3><pre>{`<iframe src="https://cinesrc.st/embed/tv/1396?s=1&e=1" width="100%" height="100%" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; remote-playback"></iframe>`}</pre>
        </section>
        <section id="parameters"><h2>Parameters</h2>
          <div className="params-table"><div><code>seek</code><span>Seek button duration, 1–99 seconds</span></div><div><code>autoplay</code><span>Auto-start playback</span></div><div><code>muted</code><span>Start muted</span></div><div><code>color</code><span>Accent hex without or with #</span></div><div><code>controls</code><span>Show player controls</span></div><div><code>back</code><span>Redirect URL or close</span></div><div><code>autonext</code><span>Advance to the next episode</span></div><div><code>prioritize</code><span>Prefer the last-used server</span></div><div><code>lastserver</code><span>Preferred server ID</span></div><div><code>quality</code><span>Preferred quality: 1080, 720, 480 (defaults to 1080)</span></div><div><code>t</code></div></div>
        </section>
        <section id="events"><h2>PostMessage events</h2>
          <pre>{`window.addEventListener('message', (event) => {
  if (event.origin !== 'https://cinesrc.st') return
  console.log(event.data)
})`}</pre>
          <p>Documented events include <code>cinesrc:ready</code>, <code>cinesrc:play</code>, <code>cinesrc:pause</code>, <code>cinesrc:timeupdate</code>, <code>cinesrc:ended</code>, <code>cinesrc:nextepisode</code>, <code>cinesrc:sourceused</code>, <code>cinesrc:error</code>, and <code>cinesrc:response</code>.</p>
        </section>
        <section id="commands"><h2>Commands</h2><pre>{`const iframe = document.querySelector('iframe')
iframe.contentWindow.postMessage({
  type: 'cinesrc:command',
  command: 'seek',
  args: [120]
}, 'https://cinesrc.st')`}</pre><p>Available methods include play, pause, seek, setVolume, setMuted, setPlaybackRate, and getter methods for time, duration, volume, muted, paused, and playback rate.</p></section>
        <section id="embed-config"><h2>Embed configuration</h2><p>The player keeps provider access and playback separate from this frontend. URL parameters are forwarded to the authorized CineSrc embed. Our site does not invent sources or bypass provider restrictions.</p></section>
      </article>
    </main>
  )
}

function ConfigPage() {
  const [accent, setAccent] = useState('#e50914')
  const [controls, setControls] = useState(true)
  const [autoplay, setAutoplay] = useState(true)
  const [muted, setMuted] = useState(false)
  const [seek, setSeek] = useState('10')
  const [ratio, setRatio] = useState('16:9')
  const [autonext, setAutonext] = useState(true)
  const [quality, setQuality] = useState('1080')
  const [lastserver, setLastserver] = useState('')
  const [startTime, setStartTime] = useState('')

  const url = useMemo(() => {
    const params = new URLSearchParams({
      seek,
      muted: String(muted),
      autoplay: String(autoplay),
      controls: String(controls),
      color: accent,
      autonext: String(autonext),
      continueprompt: 'false',
    })
    if (quality) params.set('quality', quality)
    if (lastserver) params.set('lastserver', lastserver)
    if (startTime) params.set('t', startTime)
    return `${window.location.origin}/embed/movie/1084242?${params}`
  }, [accent, controls, autoplay, muted, seek, autonext, quality, lastserver, startTime])

  return (
    <main className="config-page">
      <nav className="topbar"><a className="brand" href="/"><span className="brand-mark"><span /></span><span>CineSrc</span></a><a href="/docs" className="docs-back">Documentation</a></nav>
      <section className="config-layout">
        <div className="config-controls">
          <p className="eyebrow">Theme studio</p>
          <h1>Player configuration</h1>
          <label>Accent color<div className="color-row"><input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} /><code>{accent}</code></div></label>
          <label>Seek duration<div className="range-row"><input type="range" min="1" max="99" value={seek} onChange={(e) => setSeek(e.target.value)} /><code>{seek}s</code></div></label>
          <label>Aspect ratio<select value={ratio} onChange={(e) => setRatio(e.target.value)}><option>16:9</option><option>21:9</option><option>4:3</option><option>1:1</option></select></label>
          <label className="toggle-row"><span>Show controls</span><input type="checkbox" checked={controls} onChange={(e) => setControls(e.target.checked)} /></label>
          <label className="toggle-row"><span>Autoplay</span><input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} /></label>
          <label className="toggle-row"><span>Muted</span><input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} /></label>
          <label className="toggle-row"><span>Auto-next episode</span><input type="checkbox" checked={autonext} onChange={(e) => setAutonext(e.target.checked)} /></label>
          <label>Preferred quality<select value={quality} onChange={(e) => setQuality(e.target.value)}><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option><option value="">Provider default</option></select></label>
          <label>Preferred server ID<input value={lastserver} onChange={(e) => setLastserver(e.target.value)} placeholder="Provider server ID" /></label>
          <label>Start time (seconds)<input value={startTime} onChange={(e) => setStartTime(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="0" /></label>
        </div>
        <div className="config-preview">
          <div className="preview-label"><span>Live embed preview</span><span>{ratio}</span></div>
          <div className={`config-frame ratio-${ratio.replace(':', '-')}`} style={{ '--accent': accent }}>
            <iframe src={url} title="Configured CineSrc player" allow="autoplay; fullscreen; picture-in-picture; remote-playback" allowFullScreen />
          </div>
          <div className="config-url"><code>{url}</code><a href={url} target="_blank" rel="noreferrer">Open</a></div>
        </div>
      </section>
    </main>
  )
}

function InvalidEmbed({ route }) {
  return (
    <main className="invalid-page">
      <nav className="topbar"><a className="brand" href="/"><span className="brand-mark"><span /></span><span>CineSrc</span></a></nav>
      <div className="invalid-card">
        <p className="eyebrow">Invalid embed</p>
        <h1>TMDB ID required</h1>
        <p><code>{route.id || 'missing'}</code> is not a valid positive integer for a {route.mediaKind} embed.</p>
        <a className="primary-button" href="/">Return home</a>
      </div>
    </main>
  )
}

export default function App() {
  const [route] = useState(readRoute)
  if (route.kind === 'embed') return null
  if (route.kind === 'docs') return <Docs />
  if (route.kind === 'config') return <ConfigPage />
  if (route.kind === 'invalid') return <InvalidEmbed route={route} />
  if (route.kind === 'movie' || route.kind === 'tv') return <EmbedPage route={route} />
  return <Home />
}
