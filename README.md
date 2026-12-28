# CineSrc recreation

A complete responsive CineSrc.st integration application built with React and Vite.

## Run locally

```powershell
npm install
npm run dev
```

Open `http://localhost:4173`.

## Base44 handoff

Import this repository through [Base44 Base Code](https://docs.base44.com/base-code/getting-started), using its **Paste a link** option and the GitHub repository URL. Connect GitHub with write access if you want Base44 changes reviewed and returned as pull requests to this repository. Base44 works on a separate branch; review and merge its pull request to update the default branch.

The editable player and app source is in `src/`; `dist/` is generated build output. The embed shell lives in `src/App.jsx`, the player controls in `src/player/PlayerControls.jsx`, and shared player helpers in `src/player/`. The Node server and API routes are in `server.js` and `server/`. Keep provider credentials in server-side environment variables; `.env` is ignored by Git and must be configured separately in any hosting environment.

You can make the repository private after connecting it, but keep the Base44 GitHub app authorized for this repository if you want Base44 to continue reading changes and opening pull requests. If you disconnect or revoke access, Base44 will no longer sync with this repository.

## Routes

- `/` - homepage and embed builder
- `/docs` - integration reference
- `/embed/movie/:tmdbId` - authorized movie embed
- `/embed/tv/:tmdbId?s=1&e=1` - authorized TV embed
- `/api/embed/movie/:tmdbId` - embed validation and upstream URL
- `/api/embed/tv/:tmdbId?s=1&e=1` - TV embed validation
- `/api/metadata/:kind/:tmdbId` - TMDB title lookup for the player overlay
- `/api/health` - service status

## Integration boundaries

This repository does not include private CineSrc source code or provider credentials. It forwards documented TMDB/embed parameters to the real `cinesrc.st` iframe and validates `postMessage` origins before relaying events.

Playback availability, server selection, subtitles, quality choices, DRM restrictions, intro detection, and source failures remain controlled by CineSrc. The app reports upstream loading and error messages instead of inventing stream sources or fake availability.

## Player API

The embed page forwards supported commands to the upstream player through `cinesrc:command` and relays authenticated-origin events to its parent window. Production integrations must validate `event.origin === "https://cinesrc.st"` and the exact iframe source.

The local control strip overlays the full-viewport provider iframe and sends play/pause, seek, volume/mute, and fullscreen actions to it. The controls remain visible during playback and while paused; pass `showcontrols=false` to hide Flicker's control strip. Progress and playback state update from documented player events/responses. The iframe requests `controls=false` to suppress the provider's control toolbar and stays hidden until playback actually advances; metadata or duration alone will not reveal the provider's source-search screen. When CineSrc advances to another TV episode, the shell reloads the reported episode and waits for playback to advance before revealing the iframe, reinitializing the player command bridge for the new media. It also hides the provider iframe when a TV episode ends. If media never becomes available, a timed retry/open-provider error replaces its internal source-probing splash. The provider's source/quality/subtitle UI is unavailable inside this custom shell because the public embed API does not expose equivalent selection commands. Picture-in-Picture and casting are disabled because no iframe command/source handle for them is documented. The provider iframe is left at its native size rather than being scaled or panned based on an estimated aspect ratio, avoiding cropped or off-center video.

Provider-native Skip Intro and Skip Recap buttons remain visible. For TV episodes with a following episode, the player covers CineSrc's Up Next card during the outro countdown while leaving CineSrc auto-next enabled. The fullscreen control requests fullscreen on the outer player root and falls back to viewport-filling layout if browser fullscreen permission is denied.

## Subtitles

Opening the player’s Subtitles menu automatically loads up to 50 OpenSubtitles results across languages for the current TMDB movie or TV episode. Each result shows its language and hearing-impaired status; selecting one displays its SRT/WebVTT cues over the embed. Copy `.env.example` to `.env` and add `OPENSUBTITLES_API_KEY`, `OPENSUBTITLES_USERNAME`, and `OPENSUBTITLES_PASSWORD`; `OPENSUBTITLES_APP_NAME` is optional and defaults to `Flicker`. `npm run dev` and `npm run preview` load this private file automatically. The API key is used for searching, and the account credentials are used server-side to download files. `.env` is ignored by Git; never put these values in frontend code or a public embed URL. See the [OpenSubtitles API documentation](https://opensubtitles.stoplight.io/docs/opensubtitles-api/) for API access requirements.

Subtitle cues follow the playback time reported by the provider. The player includes a manual half-second offset control. Because the stream runs in a cross-origin iframe, this application cannot capture or analyze its audio to perform speech-based alignment; accuracy depends on choosing a subtitle release matching the stream.

The player overlay uses an optional `title` URL parameter, built-in demo titles, or looks up the title from the public TMDB page for the supplied ID. If TMDB is unavailable, it falls back to the content kind and ID. Movie and TV title data is provided by TMDB and is not endorsed or certified by TMDB.

## Resume and account behavior

The app persists playback timestamps locally, keyed by TMDB ID or TV season/episode, and automatically passes a saved timestamp to the provider when the embed loads. Continue Watching remains available on the home page; Restart is in the player's More actions menu. Cross-device/account synchronization requires a real authenticated backend; no account backend or credentials were available, so this build intentionally provides local persistence only.
