# plex-now-showing-server

Unified backend that serves the Now Showing HTML **and** proxies Home
Assistant + the selected media backend so API tokens never leave the server.
This is the shared
runtime used by:

- **#addon-2** — the Home Assistant add-on wrapper
- **#addon-4** — the Docker Compose example for HA Container users

Standalone (HACS-only) installs continue to work against the unmodified
`www/now_showing.html` — the server is opt-in.

## Endpoints

| Method | Path                              | Purpose                                                 |
|-------:|-----------------------------------|---------------------------------------------------------|
| GET    | `/now_showing.html`               | The kiosk UI (served from `STATIC_DIR`, default `../www`) |
| GET    | `/api`                            | Version + mode + backend + endpoint listing              |
| GET    | `/api/state`                      | Normalised now-playing payload (3 s TTL cache)          |
| GET    | `/api/coming-soon`                | Radarr/Sonarr upcoming items for Coming Soon mode       |
| GET    | `/api/recently-added`             | Newest library arrivals (Radarr/Sonarr history or Plex) |
| GET    | `/api/showtime`                   | Recently Added and Coming Soon mixed into one rotation  |
| GET    | `/api/arr-art`                    | Radarr/Sonarr cover proxy (keeps API keys server-side)  |
| GET    | `/api/config`                     | Browser-safe runtime flags (visual toggles + non-secret summary) |
| GET    | `/api/setup`                      | Effective setup state (incl. `*Set` booleans for secrets) |
| POST   | `/api/setup`                      | Persist overlay-edited settings to `/data/overlay.json` |
| POST   | `/api/setup/reset`                | Delete the overlay file → revert to env/options defaults |
| GET    | `/api/night-mode`                 | `{configured, on}` for the optional night-mode HA entity |
| GET    | `/api/media-info/:ratingKey`      | Plex metadata for the info panel (10 min TTL cache)      |
| GET    | `/healthz`                        | Liveness probe (doesn't call upstream)                   |

## Run modes

The server auto-detects which mode it's in:

### 1. HA Add-on mode (recommended)

Supervisor provides `SUPERVISOR_TOKEN` and the HA API is reachable at
`http://supervisor/core`. **No user-created long-lived access token needed.**

### 2. Standalone mode

For HA Container users running via Docker Compose. Set:

| Env var | Required | Notes |
|---------|----------|-------|
| `HA_URL`   | yes | e.g. `https://ha.example.com:8123` (trailing slash ok) |
| `HA_TOKEN` | yes | Long-lived access token |

## Persistent overlay configuration (#98)

The in-app setup overlay (gear icon / `#setup`) is a real persistent
configuration editor. POST /api/setup writes to a JSON file at
`/data/overlay.json` (override with `OVERLAY_CONFIG_PATH`) and the next
GET reflects the saved values across every browser, kiosk, and phone.

**Precedence**: env / add-on options form the *defaults*; the overlay file
*overrides* them where set. Clearing a non-secret field in the overlay
falls back to the env default. Saving a blank **secret** preserves the
existing value (so users can edit non-secret fields without re-typing
tokens). `POST /api/setup/reset` deletes the overlay file completely.

**Secret safety**: the server never returns saved secrets. `/api/config`
and `/api/setup` only surface a `*Set` boolean per secret (e.g.
`comingSoon.tmdb.apiKeySet: true`). Secrets are written to
`/data/overlay.json` on the add-on disk and never appear in HTTP responses.

## All environment variables

| Env var | Default | Purpose |
|---------|---------|---------|
| `PORT` | `8099` | Listen port |
| `SUPERVISOR_TOKEN` | – | Set by Supervisor; switches to add-on mode |
| `HA_URL` / `HA_TOKEN` | – | Standalone mode |
| `DISPLAY_MODE` | `now_showing` | `showtime` (Now Showing while playing, otherwise a Recently Added + Coming Soon rotation), or one alone: `now_showing`, `recently_added`, `coming_soon` |
| `BACKEND` | `plex` | Media backend to watch: `plex`, `jellyfin`, `emby`, `kodi`, `apple_tv`, `streaming`, or `kaleidescape` |
| `PLAYER` | – | Optional exact `media_player` entity id. Leave empty to auto-detect active players for `BACKEND` |
| `PLAYERS` | – | Comma-separated entity ids to watch, from any backend. Playing beats paused, then list order. Ignored when `PLAYER` or `PLEX_PLAYER` is set |
| `PLEX_URL` / `PLEX_TOKEN` | – | Required together if you want `/api/media-info/:ratingKey` |
| `PLEX_USERNAME` | – | Filters which `media_player.plex_*` entities count as "yours" |
| `PLEX_PLAYER` | – | Legacy Plex-only player pin; prefer `PLAYER` for new installs |
| `LANDSCAPE` | `false` | Passed through to the HTML |
| `THEME` | `classic-gold` | Passed through to the HTML |
| `POLL` | `5000` | Kiosk poll interval in ms |
| `STATE_TTL_MS` | `3000` | Server-side `/api/state` cache |
| `MEDIA_INFO_TTL_MS` | `600000` | Server-side media-info cache |
| `COMING_SOON_TTL_MS` | `900000` | Server-side `/api/coming-soon` cache |
| `COMING_SOON_TITLE` | `Coming Soon` | Marquee text in Coming Soon mode |
| `RADARR_URL` / `RADARR_API_KEY` | – | Optional upcoming movie source for Coming Soon mode |
| `SONARR_URL` / `SONARR_API_KEY` | – | Optional upcoming TV source for Coming Soon mode |
| `COMING_SOON_MOVIES_COUNT` | `5` | Number of Radarr movies to include |
| `COMING_SOON_SHOWS_COUNT` | `5` | Number of Sonarr series to include |
| `COMING_SOON_CYCLE_INTERVAL` | `8` | Seconds per upcoming title |
| `COMING_SOON_DAYS_OFFSET` | `0` | Include releases from this many days in the past |
| `COMING_SOON_LOOKAHEAD_DAYS` | `90` | Forward window (days). Radarr matches `digitalRelease` or `physicalRelease`; widen if the rotation isn't filling up |
| `COMING_SOON_IMAGE_TYPE` | `poster` | `poster` or `fanart` |
| `RECENTLY_ADDED_TITLE` | `Recently Added` | Marquee text over Recently Added posters |
| `RECENTLY_ADDED_SOURCE` | `auto` | `auto` (Radarr/Sonarr import history when configured, otherwise Plex), `arr` or `plex` |
| `RECENTLY_ADDED_MOVIES_COUNT` | `5` | Number of recently added movies to include |
| `RECENTLY_ADDED_SHOWS_COUNT` | `5` | Number of recently added shows to include |
| `RECENTLY_ADDED_MAX_AGE_DAYS` | `30` | Only titles that arrived within this many days |
| `PROXY_SECRET` | – | If set, requests to `/api/*` must carry `X-Proxy-Secret` |
| `ALLOWED_ORIGINS` | – | Comma-separated allowlist for `Origin` on `/api/*` |
| `SWITCHER_ENABLED` | `false` | Turn on the built-in Fully Kiosk auto-switcher (#48) |
| `SWITCHER_INTERVAL_MS` | `5000` | How often the switcher polls HA for play/stop edges |
| `FULLY_KIOSKS` | – | One kiosk per line: `host|password|playing_url[|stopped_url]` |
| `VISUAL_PROGRESS_BAR` | `false` | Show a slim gold progress bar along the bottom of the poster |
| `VISUAL_RATINGS_BADGES` | `false` | Show IMDb / Rotten Tomatoes / audience score badges in the info panel (needs `PLEX_URL` + `PLEX_TOKEN`) |
| `VISUAL_GENRE_CHIPS` | `false` | Show genre pills next to the content rating in the info panel (needs `PLEX_URL` + `PLEX_TOKEN`) |
| `VISUAL_INFO_PANEL_MODE` | `on_tap` | When to show the info panel: `on_tap`, `on_pause`, or `always` |
| `VISUAL_FRAME_STYLE` | `bulbs` | Screen-edge frame style: `bulbs`, `gold-line`, or `none` |
| `VISUAL_BULB_SIZE_PX` | `28` | Animated bulb diameter in px, clamped 12-48 |
| `VISUAL_MARQUEE_FONT` | `bebas-neue` | NOW SHOWING banner font: `bebas-neue`, `anton`, `oswald`, `monoton`, or `playfair-display` |
| `VISUAL_USE_BACKDROPS` | `false` | Master switch for backdrop art on pause (#21). Needs `PLEX_URL` + `PLEX_TOKEN` |
| `VISUAL_BACKDROP_STYLE` | `fullscreen` | `fullscreen` (landscape-only crossfade) or `ambient` (blurred fanart behind the poster, all orientations) |
| `VISUAL_BACKDROP_DELAY_MS` | `10000` | Pause threshold for the fullscreen fade-in (ms, clamped 1000–600000) |
| `VISUAL_BURN_IN_MITIGATION` | `false` | Master switch for burn-in mitigation (pixel nudge + optional night mode overlay) |
| `VISUAL_NUDGE_INTERVAL_MS` | `60000` | Pixel-nudge interval in ms (clamped 5 000–600 000) |
| `VISUAL_NUDGE_AMPLITUDE_PX` | `4` | Maximum pixel shift (clamped 1–16) |
| `VISUAL_NIGHT_MODE_ENTITY` | _empty_ | Optional HA `input_boolean` / `switch` / `binary_sensor`; when `on`, dims the kiosk. Empty → fall back to `prefers-color-scheme: dark` |
| `VISUAL_NIGHT_MODE_OPACITY` | `0.4` | Dim overlay opacity (clamped 0–0.95) |
| `VISUAL_THEME` | `classic-gold` | Theme preset — one of `classic-gold` / `art-deco-silver` / `neon-80s` / `minimalist-dark`. Drives `<body data-theme>` |
| `VISUAL_ACCENT_COLOR` | _empty_ | Optional `#RRGGBB` accent override applied on top of the theme. Strict (no `#abc`, no named colours, no `rgb()`) |
| `VISUAL_MARQUEE_BG_COLOR` | _empty_ | Optional `#RRGGBB` marquee background/curtain override. Empty uses the active theme |
| `VISUAL_CORNER_RADIUS_PX` | `0` | Inner marquee, poster, and info-panel corner radius in px, clamped 0-48 |
| `STATIC_DIR` | `../www` | Override where `now_showing.html` is served from |
| `OVERLAY_CONFIG_PATH` | `/data/overlay.json` | Path to the persistent overlay-config JSON (#98) |

## Local development

```bash
cd server
npm install
HA_URL=http://192.168.1.10:8123 HA_TOKEN=... npm run dev
# http://localhost:8099/now_showing.html
```

Run the tests (no network, fully offline):

```bash
npm test
```

## Docker

```bash
docker build -t plex-now-showing-server server/
docker run --rm -p 8099:8099 \
  -e HA_URL=http://192.168.1.10:8123 \
  -e HA_TOKEN=... \
  plex-now-showing-server
```

A full Compose example with HA Container + this image lives under `#addon-4`.
