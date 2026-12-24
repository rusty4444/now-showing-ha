# Showtime for Home Assistant

<p align="center">
  <a href="https://buymeacoffee.com/rusty4" target="_blank">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="50">
  </a>
</p>

> **Showtime is the new name for Now Showing.** This README describes v3.0.1,
> which puts Now Showing, Recently Added and Coming Soon in one add-on and
> refreshes the bundled Node server's ws dependency. The add-on slug, image
> and kiosk URL are unchanged, so existing installs update in place and keep
> their settings.

A full-screen cinema marquee for Home Assistant. One kiosk page shows:

- **Now Showing**: what is playing on Plex, Jellyfin, Emby, Kodi, Apple TV,
  generic streaming devices or Kaleidescape.
- **Recently Added**: the newest movies and shows in your library, from
  Radarr/Sonarr or Plex.
- **Coming Soon**: upcoming releases from your Radarr and Sonarr calendars.

In **Showtime mode** the kiosk does all three by itself. While something is
playing it shows Now Showing. The rest of the time it rotates Recently Added
and Coming Soon posters, and the marquee changes to match. It is designed for
wall-mounted tablets running Fully Kiosk Browser, and works in any modern
browser.

![Platform](https://img.shields.io/badge/Platform-Home_Assistant-blue)

<p align="center">
  <img src="screenshots/v3-showtime-recently-added.jpg" alt="Showtime mode: a Recently Added poster with Added today and New movie badges" width="260">
  &nbsp;
  <img src="screenshots/v3-showtime-coming-soon.jpg" alt="Showtime mode: a Coming Soon poster with a date badge and a Digital badge" width="260">
  &nbsp;
  <img src="screenshots/v3-showtime-now-showing.jpg" alt="Showtime mode: Now Showing takes over while a film is playing" width="260">
</p>

<p align="center"><em>One kiosk, three screens: Recently Added and Coming Soon rotate while nothing is playing, and Now Showing takes over when playback starts.</em></p>

<p align="center">
  <img src="screenshots/now-showing.jpg" alt="Now Showing Marquee" width="300">
  &nbsp;&nbsp;
  <img src="screenshots/info-overlay.jpg" alt="Tap for Info Overlay" width="300">
</p>

<p align="center">
  <img src="screenshots/v2-now-showing-euphoria.png" alt="Bulb frame theme with poster art" width="260">
  &nbsp;&nbsp;
  <img src="screenshots/v2-now-showing-gold-line.png" alt="Gold-line frame style" width="260">
</p>

<p align="center">
  <img src="screenshots/landscape-mode.jpg" alt="Landscape Mode with Blurred Background" width="620">
</p>

## Install Paths

| Path | Best for | Secret handling | Start here |
|------|----------|-----------------|------------|
| Home Assistant add-on | HA OS / Supervised | Uses Supervisor token server-side; no HA long-lived token in the browser | Add the repo in the Add-on Store and open the add-on Web UI |
| Docker Compose | HA Container / plain Docker | Uses `HA_URL` + `HA_TOKEN` from `.env`; tokens stay server-side | `docker/.env.example` + `docker/docker-compose.example.yml` |
| Frontend-only / manual | HACS-style or copy-to-`www` installs | Uses local device storage, hash config, or `now_showing.config.js` | Copy `www/now_showing.html` into Home Assistant `www` |

All three paths use the same kiosk UI. The add-on and Docker paths add the
Node server that proxies Home Assistant and Plex metadata so API tokens are
not exposed to the tablet browser.

## What's New In 3.0

3.0 answers a request for a single instance that covers Now Showing, Coming
Soon and what is already available to watch
([#134](https://github.com/rusty4444/now-showing-ha/issues/134)).

| Area | What changed |
|------|--------------|
| Showtime mode | New `display_mode: showtime`. Now Showing while something plays, otherwise a rotation that alternates Recently Added and Coming Soon posters. Playback takes over in about a second and the rotation resumes when it stops. |
| Recently Added | New. The newest arrivals from Radarr/Sonarr import history, or from Plex. Shows alternate with movies, each show appears once with its own poster, and several new episodes collapse into "3 new episodes". Also available alone as `display_mode: recently_added`. |
| Badges | Rotation posters carry a green badge for when ("Added yesterday", "In 5 days · 21 Dec") and a blue badge for how ("Digital", "Blu-ray", "In cinemas", "New episode"). |
| Dashboard cards | The add-on bundles the Coming Soon Card and Recently Added Media Card. Switch on `lovelace_cards` and it installs them for your dashboards, no HACS needed. |
| Name | The add-on, sidebar panel and setup screen are now called Showtime. |
| Responsiveness | The next poster is preloaded. Feeds are cached so a slow or restarting Radarr/Sonarr never stalls or blanks the kiosk, and setup changes apply straight away. |
| Bulbs | The marquee bulbs chase as a clean one-on, one-off alternation. |
| Fix | In `coming_soon` mode, a playback start or stop could briefly replace or blank the Coming Soon poster. |
| Security | Radarr and Sonarr API keys are no longer included in the Coming Soon feed sent to the browser. See the upgrade notes below. |

### Upgrading from 2.x

- Update the add-on as usual. Nothing changes on screen until you choose a new
  display mode: the default is still `now_showing`.
- The update asks for access to the Home Assistant config folder. That is only
  used by the optional `lovelace_cards` feature, to copy two card files into
  `config/www/showtime/`. With the option off, nothing there is read or written.
- **API keys:** up to 2.x the Coming Soon feed carried fallback artwork URLs
  containing your Radarr and Sonarr API keys, readable by anyone who could
  open the kiosk port. 3.0 proxies that artwork instead. If port 8099 was
  reachable by people you would not give those keys to, regenerate the keys
  in Radarr and Sonarr after updating.
- Kiosk URLs are unchanged. `/now_showing.html` still works, and `/showtime`
  is a shorter alias for the same page.
- If you ran two instances or a Fully Kiosk switcher to combine Now Showing
  and Coming Soon, one instance in Showtime mode now does that. The old setups
  keep working.

## Features

- Cinema marquee display with animated bulb frame, title overlays, idle state,
  and portrait or landscape layouts.
- Playback support for Plex, Jellyfin, Emby, Kodi, Apple TV, generic
  streaming devices, and Kaleidescape Home Assistant `media_player` entities.
- Streaming app-name badges with app icons when Home Assistant exposes
  `app_name`, including Disney+, YouTube, Netflix, Plex, and similar apps.
- Showtime mode: Now Showing during playback, and a Recently Added + Coming
  Soon rotation the rest of the time, on one kiosk URL.
- Recently Added from Radarr/Sonarr import history or Plex, with one entry per
  show and "N new episodes" grouping.
- Coming Soon mode for Radarr/Sonarr upcoming movies and episodes, with
  configurable auto-cycling poster or fanart art for Fully Kiosk screensavers
  and automations.
- When and how badges on rotation posters ("Added yesterday", "In 5 days ·
  21 Dec", "Digital", "Blu-ray", "In cinemas", "New episode").
- Bundled Coming Soon Card and Recently Added Media Card for Lovelace
  dashboards, installed by the add-on on request.
- Optional exact player pinning via `player`.
- Plex username filtering so shared Plex servers can show only your sessions.
- Tap-for-info panel with synopsis, player, rating, duration, progress, and
  Plex media-file details when `plex_url` + `plex_token` are configured.
- Optional progress bar driven by Home Assistant `media_position`.
- Optional IMDb / Rotten Tomatoes / audience badges and genre chips from Plex
  metadata.
- Optional poster framing: `centred` (letterbox bars), `cover` (fill frame), or
  `matted` (dark border + rounded corners).
- Optional film-grain overlay for cinematic warmth (GPU-composited, zero impact
  when off).
- Optional Ken Burns poster pan (GPU-composited CSS `@keyframes` zoom + translate).
- Smooth double-buffered poster crossfade for live artwork changes and Coming
  Soon rotations.
- Optional info-panel modes: `on_tap`, `on_pause`, or `always`.
- Optional backdrop art on pause, either fullscreen landscape fade or ambient
  blurred fanart.
- Optional OLED-friendly burn-in mitigation with pixel nudge and night-mode
  dimming.
- Theme presets: `classic-gold`, `art-deco-silver`, `neon-80s`, and
  `minimalist-dark`.
- Strict `#RRGGBB` accent color override that reskins the active theme.
- Strict `#RRGGBB` marquee background color override, with setup presets for
  black, deep red, navy, forest green, midnight purple, and charcoal.
- Optional corner-radius slider for the inner marquee, poster, and info panel.
- Frame style picker: animated `bulbs`, quiet `gold-line`, or `none`.
- Bulb size slider for the animated bulb frame.
- Marquee font picker: `bebas-neue`, `anton`, `oswald`, `monoton`, or
  `playfair-display`.
- Optional Fully Kiosk Browser auto-switching between your dashboard and the
  Now Showing page.
- Open kiosks receive server-side setup changes instantly over SSE; saving or
  resetting the setup overlay no longer requires a browser refresh.
- Setup Automation tab with Blueprint import/download links and a built-in
  Fully Kiosk switcher config helper.
- Setup page scrolling is fixed for Home Assistant add-on Ingress, including
  tall setup tabs that previously opened with the top controls cut off.

## Requirements

- Home Assistant with at least one supported media integration configured:
  Plex, Jellyfin, Emby, Kodi, Apple TV, a streaming device exposing
  `app_name`, or Kaleidescape.
- One or more active `media_player` entities from that integration.
- Radarr or Sonarr URL + API key if you want `display_mode: coming_soon`.
- Fully Kiosk Browser if you want automatic wall-tablet switching.
- Plex URL + Plex token only if you want Plex-only enhanced metadata such as
  codec/HDR details, ratings, genre chips, or Plex backdrop art.

## Setup A: Home Assistant Add-on

Use this path for HA OS or HA Supervised. It is the recommended install
because Home Assistant Supervisor supplies the API token automatically.

1. Open Home Assistant.
2. Go to **Settings -> Add-ons -> Add-on Store -> ... -> Repositories**.
3. Add this repository URL:

   ```text
   https://github.com/rusty4444/now-showing-ha
   ```

   While testing the `dev` branch before it is promoted to `main`, use the
   branch-suffixed repository URL:

   ```text
   https://github.com/rusty4444/now-showing-ha#dev
   ```

   Home Assistant supports the `#branch` suffix for stable/canary add-on
   repositories:
   https://developers.home-assistant.io/docs/add-ons/presentation/#offering-stable-and-canary-version

4. Install **Showtime**.
5. Configure the add-on:
   - `display_mode`: `showtime` for all three screens, or `now_showing`,
     `recently_added` or `coming_soon` for one
   - `radarr_url` / `radarr_api_key` and `sonarr_url` / `sonarr_api_key`:
     needed for Recently Added and Coming Soon
   - `backend`: `plex`, `jellyfin`, `emby`, `kodi`, `apple_tv`, `streaming`, or
     `kaleidescape`
   - `player`: optional exact entity ID, for example `media_player.kodi`
   - `plex_url` and `plex_token`: optional, Plex enhanced metadata only
   - visual options such as `visual_theme`, `visual_frame_style`,
     `visual_bulb_size_px`, `visual_marquee_font`,
     `visual_marquee_bg_color`, and `visual_progress_bar`
6. Start the add-on.
7. Click **Open Web UI** for Ingress, or open:

   ```text
   http://<ha-ip>:8099/now_showing.html
   ```

   `http://<ha-ip>:8099/showtime` opens the same page.

The direct `8099/tcp` port is useful for Fully Kiosk tablets. Leave the port
empty in the add-on Network settings if you only want Ingress access.

Full add-on option docs live in
[`addons/plex-now-showing/DOCS.md`](addons/plex-now-showing/DOCS.md).

## Setup B: Docker Compose

Use this path for Home Assistant Container or any plain Docker host.

```bash
cd docker
cp .env.example .env
# edit .env and fill HA_URL + HA_TOKEN
docker compose -f docker-compose.example.yml up -d
```

Open:

```text
http://<docker-host>:8099/now_showing.html
```

For the stable v2 release, keep `TAG=latest` or pin this release with
`TAG=3.0.1`. For the rolling `dev` branch image, set this in `docker/.env`:

```env
TAG=dev
```

Minimum required `.env` values:

```env
HA_URL=http://homeassistant.local:8123
HA_TOKEN=YOUR_LONG_LIVED_ACCESS_TOKEN
BACKEND=plex
```

Common optional values:

```env
PLAYER=
PLEX_URL=http://192.168.1.10:32400
PLEX_TOKEN=
PLEX_USERNAME=
LANDSCAPE=false
VISUAL_THEME=classic-gold
VISUAL_FRAME_STYLE=bulbs
VISUAL_BULB_SIZE_PX=28
VISUAL_MARQUEE_FONT=bebas-neue
VISUAL_MARQUEE_BG_COLOR=
VISUAL_CORNER_RADIUS_PX=0
VISUAL_PROGRESS_BAR=false
```

Health and debug endpoints:

```bash
curl http://localhost:8099/healthz
curl http://localhost:8099/api
curl http://localhost:8099/api/state
```

More Docker notes live in [`docker/README.md`](docker/README.md).

## Setup C: Frontend-Only / Manual

Use this path if you only want to copy the HTML into Home Assistant's `www`
folder. It does not require the Node server, but the tablet browser must hold
the HA token.

1. Copy the kiosk file:

   ```text
   www/now_showing.html -> <config>/www/now_showing.html
   ```

2. Open:

   ```text
   http://<ha-ip>:8123/local/now_showing.html
   ```

3. If no token is configured, the page opens `#setup`. Fill:
   - **Connection**: display mode, Home Assistant URL/token, backend, optional
     player, optional Plex URL/token, Coming Soon sources, and landscape mode
  - **Display**: live visual preview, theme preset, accent color, frame
    style, marquee font, marquee background color, corner radius, progress
    bar, ratings badges, genre chips,
    info-panel mode, poster framing, film grain, Ken Burns pan,
    backdrops, burn-in mitigation, pixel nudge, and night
    dimming
   - **Automation**: import/download the tablet-switching Blueprint, or prepare
     built-in Fully Kiosk switcher settings for the add-on or Docker

<p align="center">
  <img src="screenshots/v2-setup-connection.png" alt="Setup Connection tab" width="300">
  &nbsp;&nbsp;
  <img src="screenshots/v2-setup-display.png" alt="Setup Display tab" width="300">
</p>

<p align="center">
  <img src="screenshots/v2-setup-display-preview.png" alt="Setup Display tab live preview" width="620">
</p>

4. Save and launch. Values are stored in that browser's `localStorage`.

You can also use a local runtime config file:

```bash
cp www/now_showing.config.example.js www/now_showing.config.js
```

Then edit `now_showing.config.js` before copying it to Home Assistant:

```javascript
window.NOW_SHOWING_CONFIG = {
  haUrl: 'http://homeassistant.local:8123',
  haToken: 'YOUR_LONG_LIVED_ACCESS_TOKEN',
  displayMode: 'now_showing',
  backend: 'plex', // plex | jellyfin | emby | kodi | apple_tv | streaming | kaleidescape
  player: '',
  comingSoonTitle: 'Coming Soon',
  comingSoonMoviesCount: 5,
  comingSoonShowsCount: 5,
  comingSoonCycleInterval: 8,
  comingSoonImageType: 'poster',
  plexUsername: '',
  plexUrl: '',
  plexToken: '',
  landscape: false,
  poll: 5000,
  visualTheme: 'classic-gold',
  visualFrameStyle: 'bulbs',
  visualMarqueeFont: 'bebas-neue',
  visualAccentColor: '',
  visualMarqueeBgColor: '',
  visualCornerRadiusPx: 0,
  visualProgressBar: false,
};
```

For multi-tablet setups, non-secret and secret values can also be supplied in
the URL hash:

```text
http://<ha-ip>:8123/local/now_showing.html#haToken=...&backend=jellyfin&player=media_player.jellyfin_living_room
```

The setup form writes the same `pns.*` keys the kiosk reads at runtime. URL
hash and manual `localStorage` values still work as advanced overrides, for
example:

```javascript
localStorage.setItem('pns.visualTheme', 'neon-80s');
localStorage.setItem('pns.visualFrameStyle', 'gold-line');
localStorage.setItem('pns.visualMarqueeFont', 'anton');
localStorage.setItem('pns.visualProgressBar', 'true');
localStorage.setItem('pns.visualAccentColor', '#ff5500');
localStorage.setItem('pns.visualMarqueeBgColor', '#10233d');
localStorage.setItem('pns.visualCornerRadiusPx', '16');
```

Equivalent URL hash example:

```text
#visualTheme=minimalist-dark&visualFrameStyle=none&visualMarqueeFont=monoton&visualProgressBar=true&visualAccentColor=%23ff5500&visualMarqueeBgColor=%2310233d&visualCornerRadiusPx=16
```

## Core Configuration

| Purpose | Add-on option | Docker env | Frontend key | Values |
|---------|---------------|------------|--------------|--------|
| Display mode | `display_mode` | `DISPLAY_MODE` | `displayMode` | `now_showing` (default), `showtime`, `recently_added`, `coming_soon` |
| Media backend | `backend` | `BACKEND` | `backend` | `plex`, `jellyfin`, `emby`, `kodi`, `apple_tv`, `streaming`, `kaleidescape` |
| Exact player pin | `player` | `PLAYER` | `player` | Any `media_player.*` entity ID |
| Watched player list | `players` | `PLAYERS` | `players` | Comma-separated `media_player.*` entity IDs from any backend. See below |
| Plex username filter | `plex_username` | `PLEX_USERNAME` | `plexUsername` | Optional Plex username; blank shows the first active Plex player |
| Legacy Plex player pin | `plex_player` | `PLEX_PLAYER` | `plexPlayer` | Prefer `player` for new installs |
| Plex server URL | `plex_url` | `PLEX_URL` | `plexUrl` | Optional; enables Plex metadata |
| Plex token | `plex_token` | `PLEX_TOKEN` | `plexToken` | Required with `plex_url` |
| Landscape mode | `landscape` | `LANDSCAPE` | `landscape` | `true` / `false` |
| Poll interval | `poll_interval` | `POLL` | `poll` | Milliseconds, default `5000` |
| State cache | `state_ttl_ms` | `STATE_TTL_MS` | Server only | Default `3000` |
| Media-info cache | `media_info_ttl_ms` | `MEDIA_INFO_TTL_MS` | Server only | Default `600000` |
| API shared secret | `proxy_secret` | `PROXY_SECRET` | Server only | Optional `X-Proxy-Secret` hardening |
| Origin allowlist | `allowed_origins` | `ALLOWED_ORIGINS` | Server only | Comma-separated origins |

Use `players` to cover sources on different integrations with one instance, for
example a theater with Kodi and an Apple TV:

```yaml
players: media_player.coreelec, media_player.theater_theater_appletv
```

Only the listed entities are considered, whatever `backend` is set to. A
`playing` entity beats a `paused` one, then the earlier entry wins, and the
screen goes idle when none are playing or paused. `player` (or the legacy
`plex_player`) takes precedence, so leave both empty to use the list. In
frontend-only mode `plexPlayer` only applies with the `plex` backend, as before.
The `plex_username` filter does not apply to listed entities.

## Showtime Mode

Set `display_mode` / `DISPLAY_MODE` / `displayMode` to `showtime`, or choose
**Showtime (all three)** in the setup overlay.

| When | Marquee | What is shown |
|------|---------|---------------|
| Something is playing or paused | NOW SHOWING | The poster of what is on, as in `now_showing` mode |
| Nothing is playing | RECENTLY ADDED / COMING SOON | A poster rotation alternating the two sections, changing every `coming_soon_cycle_interval` seconds |

Each section needs a source. A section without one is left out, and with no
sources at all Showtime behaves exactly like `now_showing`.

| Section | Source |
|---------|--------|
| Now Showing | Home Assistant `media_player` entities (`backend`, `player`) |
| Recently Added | Radarr/Sonarr import history, or Plex (`plex_url` + `plex_token`) |
| Coming Soon | Radarr/Sonarr calendars |

If Radarr or Sonarr is down, the other section keeps rotating and the kiosk
keeps showing the posters it already has.

Showtime mode needs the add-on or Docker server for Recently Added. A
frontend-only install in `showtime` mode rotates Coming Soon only.

## Recently Added Configuration

Used by `showtime` and `recently_added` modes. Radarr and Sonarr details are
shared with Coming Soon (see the next section).

| Purpose | Add-on option | Docker env | Values |
|---------|---------------|------------|--------|
| Marquee text | `recently_added_title` | `RECENTLY_ADDED_TITLE` | Default `Recently Added` |
| Source | `recently_added_source` | `RECENTLY_ADDED_SOURCE` | `auto` (default): Radarr/Sonarr when configured, otherwise Plex. `arr` or `plex` forces one. |
| Movie count | `recently_added_movies_count` | `RECENTLY_ADDED_MOVIES_COUNT` | `0` to `50`, default `5` |
| Show count | `recently_added_shows_count` | `RECENTLY_ADDED_SHOWS_COUNT` | `0` to `50`, default `5` |
| Window | `recently_added_max_age_days` | `RECENTLY_ADDED_MAX_AGE_DAYS` | Only titles that arrived in this many days. `1` to `365`, default `30` |

How it picks titles:

- **Radarr/Sonarr** lists completed downloads, so it works whichever media
  server you use. Files that were already on disk when you first added them to
  Radarr/Sonarr are not counted.
- **Plex** uses the server's own recently added list.
- A show appears once, with the show's poster. One new episode reads
  `S02E03 / Title`; more than one reads "3 new episodes".
- Shows and movies alternate, shows first, newest first.
- Jellyfin, Emby and Kodi libraries are not queried directly. Use
  Radarr/Sonarr with those.

The same settings are in the setup overlay:

<p align="center">
  <img src="screenshots/v3-setup-showtime.jpg" alt="Setup overlay with the Showtime display mode and Recently Added settings" width="520">
</p>

## Dashboard Cards

The add-on bundles two Lovelace cards by the same author:

| Card | Type | Bundled version |
|------|------|-----------------|
| [Coming Soon Card](https://github.com/rusty4444/coming-soon-card) | `custom:coming-soon-card` | 1.3.1 |
| [Recently Added Media Card](https://github.com/rusty4444/recently-added-media-card) | `custom:recently-added-media-card` | 2.1.7 |

Set `lovelace_cards: true` and restart the add-on. It copies the cards to
`config/www/showtime/`, where Home Assistant serves them at
`/local/showtime/<card>.js`, and registers them as dashboard resources. Refresh
the browser and add either card by its type. Each card is configured with its
own settings, as described in its README.

- A card you already have from HACS is detected and left alone.
- Turning the option off removes the copied files and their resources.
- If `config/www` did not exist before, restart Home Assistant once so it
  starts serving `/local/`.
- Docker installs: the files are served at
  `http://<host>:8099/cards/<card>.js`.

Details are in [`addons/plex-now-showing/DOCS.md`](addons/plex-now-showing/DOCS.md#dashboard-cards).

## Coming Soon Configuration

Used by `showtime` and `coming_soon` modes. Set `display_mode` /
`DISPLAY_MODE` / `displayMode` to `coming_soon` to rotate only upcoming
Radarr/Sonarr items, never live playback.

| Purpose | Add-on option | Docker env | Frontend key | Values |
|---------|---------------|------------|--------------|--------|
| Marquee text | `coming_soon_title` | `COMING_SOON_TITLE` | `comingSoonTitle` | Default `Coming Soon` |
| Radarr URL | `radarr_url` | `RADARR_URL` | `radarrUrl` | Optional source |
| Radarr API key | `radarr_api_key` | `RADARR_API_KEY` | `radarrApiKey` | Required with Radarr URL |
| Sonarr URL | `sonarr_url` | `SONARR_URL` | `sonarrUrl` | Optional source |
| Sonarr API key | `sonarr_api_key` | `SONARR_API_KEY` | `sonarrApiKey` | Required with Sonarr URL |
| Movie count | `coming_soon_movies_count` | `COMING_SOON_MOVIES_COUNT` | `comingSoonMoviesCount` | `0` to `50` |
| Show count | `coming_soon_shows_count` | `COMING_SOON_SHOWS_COUNT` | `comingSoonShowsCount` | `0` to `50` |
| Cycle interval | `coming_soon_cycle_interval` | `COMING_SOON_CYCLE_INTERVAL` | `comingSoonCycleInterval` | Seconds, `2` to `300` |
| Days offset | `coming_soon_days_offset` | `COMING_SOON_DAYS_OFFSET` | `comingSoonDaysOffset` | Include recent past releases |
| Look-ahead days | `coming_soon_lookahead_days` | `COMING_SOON_LOOKAHEAD_DAYS` | `comingSoonLookaheadDays` | Forward window, default `90`, range `1`–`365`. Radarr eligibility accepts `digitalRelease`, `physicalRelease`, or `inCinemas`. The displayed footer date prefers the earliest qualifying home-release date; cinema-only items are labelled `In cinemas: <date>` so the footer is not mistaken for home availability. |
| Image type | `coming_soon_image_type` | `COMING_SOON_IMAGE_TYPE` | `comingSoonImageType` | `poster`, `fanart` |
| Include cinema/theatrical releases | `coming_soon_include_cinema_releases` | `COMING_SOON_INCLUDE_CINEMA_RELEASES` | `comingSoonIncludeCinemaReleases` | Default `true`. When on, Radarr `inCinemas` and TMDB theatrical types act as eligibility/display fallbacks (existing behaviour). Set to `false` to hide cinema-only entries; digital and physical home releases keep showing. Editable from the in-app setup overlay (#100). |
| TMDB API key | `tmdb_api_key` | `TMDB_API_KEY` | Server only | Optional. When set, fills in digital/physical/theatrical release dates Radarr's calendar is missing. Both v3 keys and v4 read-tokens work. Empty disables the fallback completely. |
| TMDB region | `tmdb_region` | `TMDB_REGION` | Server only | ISO 3166-1 country code for region-specific dates. Default `AU`. |
| TMDB cache TTL | `tmdb_ttl_ms` | `TMDB_TTL_MS` | Server only | Cache window for TMDB lookups (ms). Default `21600000` (6 h). |

### Using Now Showing And Coming Soon Together

Use [Showtime mode](#showtime-mode): one instance shows Now Showing during
playback and rotates Recently Added and Coming Soon otherwise.

Before 3.0 this needed two display URLs (two Docker containers, or the add-on
plus a frontend-only page) and Fully Kiosk switching between them. Those
setups still work if you prefer separate screens: each instance has its own
`display_mode`.

## Visual Configuration

All visual features are opt-in except the default `classic-gold` theme and
`bulbs` frame, so existing v2.0.0 installs stay familiar until you enable
something new.

| Feature | Add-on option | Docker env | Frontend key | Values |
|---------|---------------|------------|--------------|--------|
|| Progress bar | `visual_progress_bar` | `VISUAL_PROGRESS_BAR` | `visualProgressBar` | `true` / `false` |
|| Ratings badges | `visual_ratings_badges` | `VISUAL_RATINGS_BADGES` | `visualRatingsBadges` | Plex metadata required |
|| Genre chips | `visual_genre_chips` | `VISUAL_GENRE_CHIPS` | `visualGenreChips` | Plex metadata required |
|| Info panel mode | `visual_info_panel_mode` | `VISUAL_INFO_PANEL_MODE` | `visualInfoPanelMode` | `on_tap`, `on_pause`, `always` |
|| Poster framing | `visual_poster_framing` | `VISUAL_POSTER_FRAMING` | `visualPosterFraming` | `centred`, `cover`, `matted` |
|| Film grain | `visual_film_grain` | `VISUAL_FILM_GRAIN` | `visualFilmGrain` | `true` / `false` |
|| Ken Burns pan | `visual_ken_burns` | `VISUAL_KEN_BURNS` | `visualKenBurns` | `true` / `false` |
|| Info: show title | `visual_info_show_title` | `VISUAL_INFO_SHOW_TITLE` | `visualInfoShowTitle` | `true` / `false` (default `true`) |
|| Info: show subtitle | `visual_info_show_subtitle` | `VISUAL_INFO_SHOW_SUBTITLE` | `visualInfoShowSubtitle` | `true` / `false` (default `true`) |
|| Info: show meta | `visual_info_show_meta` | `VISUAL_INFO_SHOW_META` | `visualInfoShowMeta` | `true` / `false` (default `true`) |
|| Info: show summary | `visual_info_show_summary` | `VISUAL_INFO_SHOW_SUMMARY` | `visualInfoShowSummary` | `true` / `false` (default `true`) |
|| Info: show tech spec | `visual_info_show_techbox` | `VISUAL_INFO_SHOW_TECHBOX` | `visualInfoShowTechbox` | `true` / `false` (default `true`) |
|| Info: show player | `visual_info_show_player` | `VISUAL_INFO_SHOW_PLAYER` | `visualInfoShowPlayer` | `true` / `false` (default `true`) |
|| Frame style | `visual_frame_style` | `VISUAL_FRAME_STYLE` | `visualFrameStyle` | `bulbs`, `gold-line`, `none` |
|| Bulb size | `visual_bulb_size_px` | `VISUAL_BULB_SIZE_PX` | `visualBulbSizePx` | `12` to `48` px, default `28` |
|| Marquee font | `visual_marquee_font` | `VISUAL_MARQUEE_FONT` | `visualMarqueeFont` | `bebas-neue`, `anton`, `oswald`, `monoton`, `playfair-display` |
|| Backdrops | `visual_use_backdrops` | `VISUAL_USE_BACKDROPS` | `visualUseBackdrops` | Plex metadata required |
|| Backdrop style | `visual_backdrop_style` | `VISUAL_BACKDROP_STYLE` | `visualBackdropStyle` | `fullscreen`, `ambient` |
|| Backdrop delay | `visual_backdrop_delay_ms` | `VISUAL_BACKDROP_DELAY_MS` | `visualBackdropDelayMs` | `1000` to `600000` ms |
|| Burn-in mitigation | `visual_burn_in_mitigation` | `VISUAL_BURN_IN_MITIGATION` | `visualBurnInMitigation` | `true` / `false` |
|| Pixel nudge interval | `visual_nudge_interval_ms` | `VISUAL_NUDGE_INTERVAL_MS` | `visualNudgeIntervalMs` | `5000` to `600000` ms |
|| Pixel nudge amplitude | `visual_nudge_amplitude_px` | `VISUAL_NUDGE_AMPLITUDE_PX` | `visualNudgeAmplitudePx` | `1` to `16` px |
|| Night-mode entity | `visual_night_mode_entity` | `VISUAL_NIGHT_MODE_ENTITY` | `visualNightModeEntity` | HA on/off entity ID |
|| Night opacity | `visual_night_mode_opacity` | `VISUAL_NIGHT_MODE_OPACITY` | `visualNightModeOpacity` | `0` to `0.95` |
|| Theme preset | `visual_theme` | `VISUAL_THEME` | `visualTheme` | `classic-gold`, `art-deco-silver`, `neon-80s`, `minimalist-dark` |
|| Accent color | `visual_accent_color` | `VISUAL_ACCENT_COLOR` | `visualAccentColor` | Strict `#RRGGBB`, empty for theme default |
|| Marquee background | `visual_marquee_bg_color` | `VISUAL_MARQUEE_BG_COLOR` | `visualMarqueeBgColor` | Strict `#RRGGBB`, empty for theme default |
|| Corner radius | `visual_corner_radius_px` | `VISUAL_CORNER_RADIUS_PX` | `visualCornerRadiusPx` | `0` to `48` px, default `0` |

## Backend Behavior

When `player` is blank, Now Showing scans active Home Assistant media players
for the selected backend:

| Backend | Matching entities |
|---------|-------------------|
| Plex | `media_player.plex_*` |
| Jellyfin | `media_player.jellyfin_*` or `media_player.jellyfin` |
| Emby | `media_player.emby_*` or `media_player.emby` |
| Kodi | `media_player.kodi_*` or `media_player.kodi` |
| Apple TV | `media_player.apple_tv`, `media_player.apple_tv*`, or entity IDs containing `_apple_tv` / `appletv` |
| Streaming Device | Any active `media_player.*` entity with an `app_name` attribute, useful for Roku, Google TV, Android TV, Apple TV, and similar providers |
| Kaleidescape | `media_player.kaleidescape`, `media_player.kaleidescape_*`, or entity IDs containing `kaleidescape` |

If `player` is set, that exact entity is used regardless of backend prefix.
For Plex, `plex_username` still filters auto-detected sessions to your user.

## Fully Kiosk Switching

You can automate tablet navigation in either of two ways:

1. **Home Assistant Blueprint**:
   `blueprints/automation/rusty4444/plex_now_showing_display.yaml`
2. **Built-in add-on/server switcher**:
   enable `switcher_enabled` / `SWITCHER_ENABLED` and configure one or more
   Fully Kiosk targets.

Do not run both for the same tablet, or each playback transition will fire
twice.

The setup page's **Automation** tab has a Blueprint import/download button and
a built-in switcher toggle that generates matching add-on and Docker config.
The built-in switcher still runs server-side, so copy the generated values into
the add-on options or Docker `.env`, then restart.

Add-on options:

| Option | Purpose |
|--------|---------|
| `switcher_enabled` | Turns on the built-in switcher |
| `switcher_interval_ms` | Poll interval for play/stop edges |
| `fully_kiosks` | List of tablet `host`, `password`, `playing_url`, and optional `stopped_url` |

Docker env:

```env
SWITCHER_ENABLED=true
SWITCHER_INTERVAL_MS=5000
FULLY_KIOSKS=http://tablet.lan:2323|fully_password|http://ha.lan:8099/now_showing.html|http://ha.lan:8123/lovelace/0
```

## Tap For Info

Tap the poster while media is active to show the info panel. Depending on the
backend and configured metadata, it can show:

- title, series, season/episode, and playback state
- synopsis, content rating, duration, and player name
- playback progress
- Plex media-file details such as resolution, codec, audio, bitrate, and file
  size
- optional ratings badges and genre chips

`visual_info_panel_mode` can keep the panel hidden until tap, pinned while
paused, or always visible while media is active.

## Important Files

| Path | Purpose |
|------|---------|
| `www/now_showing.html` | The kiosk UI (all display modes) |
| `www/cards/` | Bundled Lovelace cards and their version manifest |
| `www/now_showing.config.example.js` | Frontend-only runtime config example |
| `server/` | Unified Node server for add-on and Docker installs |
| `addons/plex-now-showing/` | Home Assistant add-on package |
| `addons/plex-now-showing/DOCS.md` | Full add-on option documentation |
| `docker/` | Docker Compose install path |
| `blueprints/automation/rusty4444/plex_now_showing_display.yaml` | HA Blueprint for tablet switching |
| `repository.yaml` | Home Assistant add-on repository manifest |
| `.github/workflows/build-addon.yml` | Multi-arch add-on image build and publish workflow |

## Troubleshooting

- **The add-on opens but shows no media**: confirm the selected `backend`
  matches your HA integration and that a matching `media_player` is in
  `playing` or `paused`.
- **Docker returns 502 from `/api/state`**: check `HA_URL` and `HA_TOKEN`, then
  run `curl http://localhost:8099/healthz`.
- **Frontend-only page opens setup every time**: localStorage may be blocked or
  cleared by the tablet browser. Use `now_showing.config.js` or a URL hash.
- **Plex ratings, genres, codec info, or backdrops are missing**: set both
  `plex_url` and `plex_token`. These are Plex-only enhanced metadata features.
- **Only another Plex user's playback appears**: set `plex_username`, or set
  `player` to the exact player entity you want.
- **Visual options do not change in frontend-only mode**: open the setup gear,
  switch to the Display tab, save, and let the page reload. URL hash values
  still override saved settings for one-off testing.
- **Setup opens with controls cut off in the add-on**: v2.1.0 fixes the setup
  overlay so it starts at the top and scrolls inside Home Assistant Ingress.
- **Fully Kiosk switches twice**: disable either the Blueprint or the built-in
  switcher for that tablet.

## Related

Both cards below are bundled with the add-on (see
[Dashboard Cards](#dashboard-cards)) and are also available on their own
through HACS.

Looking for a dashboard card showing recently added media? Check out
[recently-added-media-card](https://github.com/rusty4444/recently-added-media-card),
a unified Lovelace card that supports Plex, Kodi, Jellyfin, Emby, and related
Home Assistant media sources.

Want to show upcoming movies and TV episodes alongside your recently added
media? Check out
[coming-soon-card](https://github.com/rusty4444/coming-soon-card), a companion
card powered by Radarr, Sonarr, and Trakt.

The older standalone Kodi, Jellyfin, and Emby Now Showing repos are being
folded into this V2 multi-backend codebase via the `backend` setting.

## Credits

Built by Sam Russell. AI used in development.

---

## Disclaimer

This software is provided "as is", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose and noninfringement. In no event shall the authors or copyright holders be liable for any claim, damages or other liability, whether in an action of contract, tort or otherwise, arising from, out of or in connection with the software or the use or other dealings in the software.

