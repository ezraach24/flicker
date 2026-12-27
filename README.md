# CineSrc recreation

A complete responsive CineSrc.st integration application built with React and Vite.

## Run locally

```powershell
npm install
npm run dev
```

Open `http://localhost:4173`.

## Routes

- `/` - homepage and embed builder
- `/docs` - integration reference
- `/embed/movie/:tmdbId` - authorized movie embed
- `/embed/tv/:tmdbId?s=1&e=1` - authorized TV embed
- `/api/embed/movie/:tmdbId` - embed validation and upstream URL
- `/api/embed/tv/:tmdbId?s=1&e=1` - TV embed validation
- `/api/health` - service status

## Integration boundaries

This repository does not include private CineSrc source code or provider credentials. It forwards documented TMDB/embed parameters to the real `cinesrc.st` iframe and validates `postMessage` origins before relaying events.

Playback availability, server selection, subtitles, quality choices, DRM restrictions, intro detection, and source failures remain controlled by CineSrc. The app reports upstream loading and error messages instead of inventing stream sources or fake availability.

## Player API

The embed page forwards supported commands to the upstream player through `cinesrc:command` and relays authenticated-origin events to its parent window. Production integrations must validate `event.origin === "https://cinesrc.st"` and the exact iframe source.

The local control strip overlays the full-viewport provider iframe and sends play/pause, seek, volume/mute, and fullscreen actions to it. Controls appear on pointer movement/activity and hide after two seconds without activity. Progress and playback state update from documented player events/responses. The iframe requests `controls=false` to suppress the provider's control toolbar and stays hidden until it reports playable media. If media never becomes available, a timed retry/open-provider error replaces its internal source-probing splash. The provider's source/quality/subtitle UI is unavailable inside this custom shell because the public embed API does not expose equivalent selection commands. Picture-in-Picture and casting are disabled because no iframe command/source handle for them is documented. To approximate `object-fit: cover` and move provider metadata out of the visible frame, the iframe is scaled and panned using a 2.35:1 cinematic aspect estimate because CineSrc does not expose its video dimensions; this can over-crop other aspect ratios.

The local skip control only appears during an explicitly marked interval. Supply `introStart` and `introEnd`, or `recapStart` and `recapEnd`, as seconds in the embed URL; invalid or out-of-duration markers are ignored. No automatic or guessed skip timings are added. The fullscreen control requests fullscreen on the outer player root and falls back to viewport-filling layout if browser fullscreen permission is denied.

`title` and `year` can optionally be passed to the embed URL for the local title overlay. Without those values, the overlay uses the content kind and TMDB ID; the app has no TMDB credentials to fetch metadata.

## Resume and account behavior

The app persists playback timestamps locally, keyed by TMDB ID or TV season/episode, and automatically passes a saved timestamp to the provider when the embed loads. Continue Watching remains available on the home page; Restart is in the player's More actions menu. Cross-device/account synchronization requires a real authenticated backend; no account backend or credentials were available, so this build intentionally provides local persistence only.


## Offline app shell and authorised media

The frontend app shell is cached by a service worker so the interface and locally saved Continue Watching data can still load after the site has been opened online once. This does not cache third-party CineSrc streams, and it cannot make provider-hosted films available when that provider is offline.

For media you own or are licensed to play, the embed route also accepts a direct browser-playable media URL through the `media` query parameter, for example `/embed/movie/123?media=%2Fmedia%2Fsample.mp4`. In this mode the native HTML video element is used, the complete frame is shown with `object-fit: contain`, and a synced blurred copy fills the surrounding space without cropping the movie. Media files must be hosted by your app or another source that permits playback; third-party cross-origin media may require suitable CORS headers.
