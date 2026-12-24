# Showtime - Add-on Documentation

Showtime was called Now Showing before 3.0. The add-on slug, image and kiosk
URL are unchanged.

## How it runs

This add-on runs the unified Node 20 server in **add-on mode**: it reads
`SUPERVISOR_TOKEN` from the environment and talks to HA at
`http://supervisor/core`. You don't need to create a long-lived access token.

The kiosk HTML auto-detects it's running against the server (via a one-shot
probe of `/api`) and switches to `/api/state`. Plex-only metadata calls use
`/api/media-info`, so Plex and HA tokens never leave the add-on.

## How to open the kiosk

- **Inside HA frontend** → click **Open Web UI** on the add-on page (Ingress).
- **On a standalone tablet / Fully Kiosk** → `http://<ha-ip>:8099/now_showing.html`
  (`http://<ha-ip>:8099/showtime` is the same page).
  The `8099/tcp` port mapping is on by default; leave it empty in **Network**
  if you only ever want Ingress.

## Options

| Option | Default | Purpose |
|--------|---------|---------|
| `display_mode` | `now_showing` | `showtime` shows Now Showing while something plays and rotates Recently Added and Coming Soon posters the rest of the time. `now_showing`, `recently_added` and `coming_soon` each show one of the three on its own. See [Showtime mode](#showtime-mode). |
| `backend` | `plex` | Media backend to watch: `plex`, `jellyfin`, `emby`, `kodi`, `apple_tv`, `streaming`, or `kaleidescape`. Use `streaming` for Roku, Google TV, Android TV, Apple TV, or any `media_player` exposing `app_name`. |
| `player` | _empty_ | Optional exact `media_player` entity id. Leave empty to auto-detect active players for `backend`. |
| `players` | _empty_ | Comma-separated `media_player` entity ids to watch, from any backend. A `playing` entity beats a `paused` one, then list order decides. `player` and `plex_player` take precedence. See [Watching several players](#watching-several-players). |
| `plex_url` | _empty_ | e.g. `https://plex.example.com:32400`. Needed for the info panel. |
| `plex_token` | _empty_ | Plex `X-Plex-Token`. Required together with `plex_url`. |
| `plex_username` | _empty_ | Optional filter for `media_player.plex_*` entities. Leave empty to show the first active Plex player. |
| `plex_player` | _empty_ | Legacy Plex-only player pin. Prefer `player` for new installs. |
| `landscape` | `false` | Forces landscape layout on portrait tablets. |
| `theme` | `classic-gold` | Visual theme. |
| `poll_interval` | `5000` | Kiosk poll interval (ms). |
| `state_ttl_ms` | `3000` | Server-side cache for `/api/state`. Smooths multi-tablet polls. |
| `media_info_ttl_ms` | `600000` | Server-side cache for `/api/media-info/:ratingKey`. |
| `coming_soon_ttl_ms` | `900000` | Server-side cache for `/api/coming-soon`. |
| `coming_soon_title` | `Coming Soon` | Marquee text over Coming Soon posters. |
| `radarr_url` | _empty_ | Optional Radarr URL for upcoming movies. |
| `radarr_api_key` | _empty_ | Required with `radarr_url`. |
| `sonarr_url` | _empty_ | Optional Sonarr URL for upcoming episodes. |
| `sonarr_api_key` | _empty_ | Required with `sonarr_url`. |
| `coming_soon_movies_count` | `5` | Number of Radarr movies to include. |
| `coming_soon_shows_count` | `5` | Number of Sonarr series to include. |
| `coming_soon_cycle_interval` | `8` | Seconds each upcoming title stays on screen. |
| `coming_soon_days_offset` | `0` | Include releases from this many days in the past. |
| `coming_soon_lookahead_days` | `90` | Forward window (days) for upcoming releases. Radarr eligibility accepts `digitalRelease`, `physicalRelease`, or `inCinemas`. The displayed footer date prefers the earliest qualifying home-release date; cinema-only items are labelled `In cinemas: <date>` so the footer is not mistaken for home availability. |
| `coming_soon_image_type` | `poster` | `poster` or `fanart`. |
| `coming_soon_include_cinema_releases` | `true` | Whether cinema/theatrical releases are included in Coming Soon. Default `true` preserves the existing fallback behaviour: Radarr `inCinemas` and TMDB theatrical types act as eligibility/display fallbacks, and cinema-only entries appear with an `In cinemas: <date>` label. Set to `false` to suppress those entries entirely; digital and physical home releases keep showing. Monitored / `hasFile` / look-ahead filtering is unaffected. Editable from the in-app setup overlay (#100). |
| `recently_added_title` | `Recently Added` | Marquee text over Recently Added posters. |
| `recently_added_source` | `auto` | `auto` uses Radarr/Sonarr import history when either is configured, otherwise Plex (`plex_url` + `plex_token`). `arr` or `plex` forces one. |
| `recently_added_movies_count` | `5` | Number of recently added movies to include. |
| `recently_added_shows_count` | `5` | Number of recently added shows to include. |
| `recently_added_max_age_days` | `30` | Only titles that arrived within this many days are shown. |
| `lovelace_cards` | `false` | Install the bundled Coming Soon Card and Recently Added Media Card for use on dashboards. See [Dashboard cards](#dashboard-cards). |
| `tmdb_api_key` | _empty_ | Optional TMDB API key (v3 or v4). When set, fills in digital/physical/theatrical release dates Radarr's calendar is missing. Empty disables the fallback completely. |
| `tmdb_region` | `AU` | ISO 3166-1 country code used to select region-specific release dates from TMDB. Falls back to whatever region TMDB lists first if there's no match. |
| `tmdb_ttl_ms` | `21600000` | TMDB lookup cache TTL (ms). Default 6 h. |
| `proxy_secret` | _empty_ | If set, requests to `/api/*` must carry `X-Proxy-Secret`. |
| `allowed_origins` | `[]` | Comma-joined allowlist for the `Origin` header on `/api/*`. Leave empty for Ingress-only. |
| `switcher_enabled` | `false` | Turn on the built-in Fully Kiosk auto-switcher. Use **this or the Blueprint (#47)** — not both. |
| `switcher_interval_ms` | `5000` | How often the switcher polls HA for play/stop edges. |
| `fully_kiosks` | `[]` | List of tablets to drive. See below. |
| `visual_progress_bar` | `false` | Slim gold progress bar along the bottom of the poster. See **Visual toggles** below. |
| `visual_ratings_badges` | `false` | IMDb / Rotten Tomatoes / audience badges on the info panel. Needs `plex_url` + `plex_token`. |
| `visual_genre_chips` | `false` | Genre pills (Action, Sci-Fi, …) next to the content rating in the info panel. Needs `plex_url` + `plex_token`. |
| `visual_info_panel_mode` | `on_tap` | When to show the info panel. `on_tap` (default), `on_pause` (pinned while paused), `always` (pinned whenever media is active). |
| `visual_frame_style` | `bulbs` | Screen-edge frame style: `bulbs` (animated marquee bulbs), `gold-line` (thin accent double border), or `none`. |
| `visual_bulb_size_px` | `28` | Animated bulb diameter in pixels. Clamped `12`-`48`; only visible when `visual_frame_style` is `bulbs`. |
| `visual_marquee_font` | `bebas-neue` | NOW SHOWING banner font: `bebas-neue`, `anton`, `oswald`, `monoton`, or `playfair-display`. |
| `visual_use_backdrops` | `false` | Master switch for the backdrop-art feature. Needs `plex_url` + `plex_token`. |
| `visual_backdrop_style` | `fullscreen` | `fullscreen` (landscape-only crossfade after `visual_backdrop_delay_ms`) or `ambient` (blurred fanart behind the poster, both orientations). |
| `visual_backdrop_delay_ms` | `10000` | Pause threshold before the fullscreen backdrop fades in (ms, clamped 1000–600000). |
| `visual_burn_in_mitigation` | `false` | Master switch for burn-in mitigation (pixel nudge + optional night mode overlay). |
| `visual_nudge_interval_ms` | `60000` | How often the UI shifts by a few pixels, in ms. Clamped to `5000` – `600000`. |
| `visual_nudge_amplitude_px` | `4` | Maximum shift in pixels. Clamped to `1` – `16`. |
| `visual_night_mode_entity` | _empty_ | Optional HA `input_boolean` / `switch` / `binary_sensor`. When `on`, dims the kiosk. Leave empty to fall back to the OS `prefers-color-scheme: dark` media query. |
| `visual_night_mode_opacity` | `0.4` | Dim overlay opacity when night mode is active. Clamped to `0` – `0.95`. |
| `visual_theme` | `classic-gold` | Theme preset — one of `classic-gold` / `art-deco-silver` / `neon-80s` / `minimalist-dark`. Reskins the bulbs, marquee glow, progress bar, and ratings badges. |
| `visual_accent_color` | _empty_ | Optional `#RRGGBB` hex (e.g. `#ff5500`) that overrides the active theme's accent ramp. Empty = use theme default. Strict format — short form, names, and `rgb()` are rejected. |
| `visual_marquee_bg_color` | _empty_ | Optional `#RRGGBB` hex that overrides the active theme's marquee background/curtain colour. Empty = use theme default. Strict format only. |
| `visual_corner_radius_px` | `0` | Corner radius in pixels for the inner marquee, poster, and info panel. Clamped `0`-`48`; default `0` keeps the sharp cinema look. |
| `log_level` | `info` | s6 / add-on log verbosity. |

### Visual toggles (V2)

Every new visual feature is **opt-in** so existing installs keep the
original look until you choose otherwise. Toggles flow from add-on options
through to the browser automatically — no rebuild, no per-tablet config.

| Toggle | What it does |
|--------|--------------|
| `visual_progress_bar` | Adds a slim gold playback bar along the bottom of the poster. Tracks HA's `media_position`, interpolated between polls so it moves smoothly. Dimmed while paused, hidden while idle. |
| `visual_ratings_badges` | Adds IMDb, Rotten Tomatoes (fresh/rotten), and audience score chips on the info panel that slides up when you tap the kiosk. Scores are pulled server-side from Plex's `/library/metadata/{id}` via the existing `/api/media-info/:ratingKey` endpoint — requires `plex_url` + `plex_token` to be set. |
| `visual_genre_chips` | Adds genre pills (Action, Sci-Fi, …) next to the content rating in the info panel. Tags are pulled from Plex metadata (`item.Genre[]`) via `/api/media-info/:ratingKey` — requires `plex_url` + `plex_token`. Personal media libraries without metadata agents will simply render nothing, which is fine. Capped at 6 chips to keep the meta row tidy. |
| `visual_info_panel_mode` | Controls **when** the whole info panel appears. `on_tap` (default) matches v1 behaviour — hidden until you tap the poster, auto-hides after 8 s. `on_pause` pins the panel open whenever the player is paused (tap-to-peek still works during playback). `always` keeps the panel open the entire time media is active; tap is suppressed. Combine with `visual_ratings_badges` if you want ratings visible on pause or always. |
| `visual_frame_style` | Frame style picker (#65). `bulbs` keeps the existing animated outer bulb string. `gold-line` hides the bulbs and draws a quiet double border around the screen edge using the active accent colour, including `visual_accent_color` overrides. `none` removes the decorative frame entirely and stops the bulb animation timer. |
| `visual_bulb_size_px` | Bulb size slider. `28` preserves the original marquee bulbs. Smaller values make the frame quieter; larger values make the theatre lights chunkier. The live display and setup preview both keep bulb spacing proportional to the selected size. |
| `visual_marquee_font` | Marquee font picker (#62/#63). `bebas-neue` preserves the original v1 banner. `anton` and `oswald` are clean bold alternatives, `monoton` gives the marquee a neon sign feel, and `playfair-display` is a more editorial serif option. |
| `visual_use_backdrops` / `visual_backdrop_style` / `visual_backdrop_delay_ms` | Backdrop art on pause (#21). **Master switch** is `visual_use_backdrops`. **Style** picks between `fullscreen` (after the item has been paused for `visual_backdrop_delay_ms`, the poster view crossfades to the Plex fanart — landscape orientations only, portrait is silently skipped because fanart crops look bad there) and `ambient` (a blurred + darkened copy of the fanart replaces the yellow bulb-lit background whenever media is active; works on both orientations because the blur makes aspect ratio moot). Images are proxied through the server at `/api/plex-art?path=…` so the Plex token never leaves the server. Requires `plex_url` + `plex_token`. |
| `visual_burn_in_mitigation` | Master switch for long-running-kiosk protection. When on, the whole UI drifts by a few pixels every minute (configurable via `visual_nudge_interval_ms` + `visual_nudge_amplitude_px`) using a smooth 400 ms GPU transform, and a dim overlay can be triggered by an HA entity or the OS dark-mode media query. Off by default. |
| `visual_night_mode_entity` | Optional HA entity id (`input_boolean`, `switch`, or `binary_sensor`). When its state is `on`, the kiosk fades in a dim overlay (opacity from `visual_night_mode_opacity`, default 40%). Leave empty and the kiosk uses `window.matchMedia('(prefers-color-scheme: dark)')` instead — handy for tablets that flip themselves at night. Requires `visual_burn_in_mitigation: true`. |
| `visual_theme` / `visual_accent_color` | Top-level look-and-feel (#23 + #66). `visual_theme` picks one of four presets via `<body data-theme>`: `classic-gold` (default, original warm bulb look), `art-deco-silver` (cooler chrome highlights and brushed-metal glow), `neon-80s` (hot pink + cyan with magenta bulbs), or `minimalist-dark` (clean dark UI, ornament backed off). `visual_accent_color` is an optional strict `#RRGGBB` override (e.g. `#ff5500`) that re-derives the four-stop accent ramp via CSS `color-mix(in srgb, ...)` — leave blank to use the theme's default ramp. Both are presentation-only; nothing on the server changes. |
| `visual_marquee_bg_color` | Marquee background colour picker (#62/#viz-13). Leave blank to use the selected theme's marquee/curtain colour, or set strict `#RRGGBB` to override it. The setup page includes presets for black, deep red, navy, forest green, midnight purple, and charcoal, plus an arbitrary colour picker. |
| `visual_corner_radius_px` | Corner / frame radius slider (#68). `0` preserves the original sharp poster and marquee. Higher values round the inner marquee, poster, and info panel while leaving the outer bulb frame square, so it composes with `visual_frame_style: bulbs`. |

HACS-only users (no add-on / server) can open `#setup`, switch to the
**Display** tab, and configure every visual toggle without editing code. The
wide preview at the top of the tab updates as controls change, and the form
writes the same per-tablet `pns.*` keys the kiosk reads at runtime.
In the Home Assistant add-on, the setup overlay opens at the top and scrolls
inside Ingress, so all controls remain reachable on smaller tablet or desktop
iframes without zooming out.

### Where setup lives (server-managed vs per-device) — #95 / #98

The add-on (and the unified Docker server) keeps a **single shared,
persistent configuration** that every browser, phone, kiosk, and HA app
sees the same way. Settings now have two equivalent edit paths:

1. **In-app setup overlay** (gear icon on the live display, or `#setup`)
   — saves values to `/data/overlay.json` inside the add-on (or the path
   pointed to by `OVERLAY_CONFIG_PATH` for Docker), via `POST /api/setup`.
   These persist across add-on updates and HA restarts and apply to every
   device on the next page load. **TMDB API key + region, HA token,
   Plex/Radarr/Sonarr URLs and keys, Coming Soon counts, and visual
   settings are all editable here.**
2. **Add-on Configuration tab** (or Docker `.env` / env vars) — provides
   the **defaults** the server falls back to when nothing has been saved
   from the overlay. Add-on/Docker values stay supported so existing
   installs keep working without any change.

**Precedence:** overlay-saved values override add-on/Docker defaults.
Saving a blank value clears that override and lets the add-on/Docker
default re-apply. Saving a blank **secret** field (token / API key)
**preserves the existing saved/default secret** so you can edit a
non-secret field without re-typing tokens. To wipe the server-side
overlay and revert every device to add-on/Docker defaults, click "Clear
saved settings" in the overlay and confirm both prompts (the second one
is the server-side reset).

**Secrets safety:** the server never returns saved secret values to the
browser. The overlay only sees a `*Set` boolean per secret (e.g.
`tmdb.apiKeySet: true`) and renders the input with a "(saved on server —
leave blank to keep)" placeholder. Tokens stay in `/data/overlay.json`
on the add-on disk only.

If you upgraded from v2.1.3 or earlier and the kiosk used to look
configured on Master Panel but blank on your phone, that's because v2.1.3
wrote setup values only to each browser's `localStorage`. With v2.1.5+
just open the in-app setup overlay once, save, and every other device
will pick up the same values automatically.
Advanced users can still set `pns.visualProgressBar=true` /
`pns.visualRatingsBadges=true` / `pns.visualGenreChips=true` /
`pns.visualInfoPanelMode=on_pause` / `pns.visualFrameStyle=gold-line` /
`pns.visualBulbSizePx=32` / `pns.visualMarqueeFont=anton` /
`pns.visualUseBackdrops=true` / `pns.visualBackdropStyle=ambient` /
`pns.visualBurnInMitigation=true` (with optional
`pns.visualNudgeIntervalMs`, `pns.visualNudgeAmplitudePx`,
`pns.visualNightModeEntity`, `pns.visualNightModeOpacity`) /
`pns.visualTheme=art-deco-silver` / `pns.visualAccentColor=#ff5500` /
`pns.visualMarqueeBgColor=#10233d` / `pns.visualCornerRadiusPx=16` in
`localStorage`, or add the matching
`#visualProgressBar=true` / `#visualRatingsBadges=true` /
`#visualGenreChips=true` / `#visualInfoPanelMode=always` /
`#visualFrameStyle=none` /
`#visualBulbSizePx=32` / `#visualMarqueeFont=monoton` /
`#visualUseBackdrops=true` / `#visualBackdropStyle=ambient` /
`#visualBurnInMitigation=true` /
`#visualTheme=neon-80s` / `#visualAccentColor=%23ff5500` /
`#visualMarqueeBgColor=%2310233d` / `#visualCornerRadiusPx=16`
to the kiosk URL hash.

The setup page also includes an **Automation** tab. It links to the Home
Assistant Blueprint import/download flow and can generate the equivalent
add-on options / Docker env for the built-in Fully Kiosk switcher. The switcher
itself runs server-side, so paste the generated values into the add-on options
or Docker `.env`, then restart the add-on/container.

### TMDB enrichment for Coming Soon (#91)

Radarr's calendar sometimes returns a movie with only `inCinemas` (or no
release dates at all in the look-ahead window). When that happens, the
Coming Soon footer either falls back to a clearly labelled cinema date or
drops the title entirely.

Setting `tmdb_api_key` (and optionally `tmdb_region`) tells the server to
ask The Movie Database for the missing dates. Radarr stays the primary
source — TMDB is only consulted when Radarr lacks usable home-release
metadata, and any TMDB digital/physical date that lands inside the
look-ahead window upgrades the entry to a `home` release type. If only a
TMDB theatrical date is available it's used as a labelled cinema fallback.

Notes:

- The kiosk works exactly as before with `tmdb_api_key` left blank — no
  extra API calls are made, no warnings are logged.
- Both v3 keys and v4 read-tokens are accepted; paste whichever you have.
- Movies are matched by Radarr's `tmdbId` (always present in modern
  Radarr installs) and fall back to `imdbId` via TMDB's `/find` endpoint.
  Title-only matching is deliberately avoided.
- Lookups are cached for `tmdb_ttl_ms` (default 6 h). Auth, rate-limit, and
  network failures are logged and silently ignored — Coming Soon never
  breaks because TMDB is unreachable.

### Showtime mode

Set `display_mode: showtime` (or pick **Showtime (all three)** in the setup
overlay) and one kiosk URL does everything:

- **Something is playing**: the marquee reads NOW SHOWING with the poster of
  what is on, exactly as before. Playback takes over within about a second.
- **Nothing is playing**: the kiosk rotates posters every
  `coming_soon_cycle_interval` seconds, alternating a Recently Added title
  with a Coming Soon title. The marquee changes to match each poster.

Each rotation poster carries two badges: green for when ("Added yesterday",
"In 5 days · 21 Dec") and blue for how ("Digital", "Blu-ray", "In cinemas",
"New episode").

What it needs:

| Section | Source | Options |
|---------|--------|---------|
| Now Showing | Home Assistant media players | `backend`, `player` |
| Recently Added | Radarr/Sonarr import history, or Plex | `radarr_*` / `sonarr_*`, or `plex_url` + `plex_token` |
| Coming Soon | Radarr/Sonarr calendars | `radarr_*` / `sonarr_*` |

Sections without a source are left out. With no sources at all, Showtime
behaves exactly like `now_showing`. If one service is down, the other section
keeps rotating.

Recently Added notes:

- Radarr/Sonarr history lists what was imported, so it works with any media
  server (Plex, Jellyfin, Emby, Kodi).
- A show appears once, with the show's poster. One new episode is listed as
  `S02E03 / Title`; several are listed as "3 new episodes".
- Shows and movies alternate, shows first.
- Jellyfin, Emby and Kodi libraries are not queried directly; use
  Radarr/Sonarr for those.

Because one instance now covers all three, the Fully Kiosk switcher and the
second-container setups from 2.x are no longer needed for this. They still
work if you prefer them.

### Dashboard cards

The add-on bundles two Lovelace cards by the same author, so you can put
Coming Soon and Recently Added on any dashboard without HACS:

| Card | Type | Bundled version |
|------|------|-----------------|
| Coming Soon Card | `custom:coming-soon-card` | 1.3.1 |
| Recently Added Media Card | `custom:recently-added-media-card` | 2.1.7 |

Set `lovelace_cards: true` and restart the add-on. It then:

1. Copies the two files to `config/www/showtime/`, so Home Assistant serves
   them at `/local/showtime/<card>.js`. That URL works over HTTPS and remote
   access.
2. Registers them as dashboard resources (Settings → Dashboards → ⋮ →
   Resources).

Refresh the browser, then add a card by its type. Configure it as described in
each card's own README ([Coming Soon Card](https://github.com/rusty4444/coming-soon-card),
[Recently Added Media Card](https://github.com/rusty4444/recently-added-media-card)).
The cards talk to Radarr, Sonarr and your media server themselves, with their
own settings; they do not read the add-on's options.

Good to know:

- **Already have a card from HACS?** It is detected and left alone; the
  bundled copy of that card is not registered, because loading a card twice
  breaks it. Leave `lovelace_cards` off if you get both from HACS.
- **Turning it off** removes the copied files and the resources that point at
  them. Nothing else in `config/www` is touched.
- **First time using `/local/`?** If `config/www` did not exist, Home
  Assistant needs one restart before it serves `/local/`. The add-on log says
  so when this applies.
- **YAML-mode dashboards**: resources cannot be registered for you. Add
  `/local/showtime/coming-soon-card.js` and
  `/local/showtime/recently-added-media-card.js` as `module` resources.
- **Docker / HA Container**: the files are served at
  `http://<host>:8099/cards/<card>.js`. Copy them into your own `config/www`
  or add that URL as a resource (plain HTTP only works if Home Assistant is
  also opened over HTTP).

This is why the add-on now asks for write access to the Home Assistant config
folder. With `lovelace_cards` off it does not read or write anything there.

### Fully Kiosk auto-switcher (#48)

If you’d rather not touch HA automations, flip `switcher_enabled: true` and
add one `fully_kiosks` entry per tablet:

| Field | Required | Example |
|-------|----------|---------|
| `host` | yes | `http://tablet.lan:2323` |
| `password` | yes | Fully → Settings → Remote Admin → “Set Password” |
| `playing_url` | yes | `http://<ha-ip>:8099/now_showing.html` |
| `stopped_url` | no | Any URL to return to when media stops; leave empty to use Fully’s start URL |

Under the hood the add-on watches HA for `playing` / `paused` / idle
transitions on your pinned player (or username-filtered players) and calls
Fully’s REST API. The HA Blueprint (#47 / PR #51) does the same job if you
prefer to keep logic in HA — don’t run both or each transition will fire
twice.

### Where to get `plex_token`

Follow the [official Plex guide](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/).
It's stored only in the add-on's `/data/options.json` and never reaches the
browser.

### Multi-tablet installs

Leave `proxy_secret` and `allowed_origins` empty for LAN-only use; Ingress
already authenticates through HA. If you expose `8099/tcp` externally, set
both — the server refuses non-matching requests.

## Watching several players

One instance can cover sources on different integrations. For a theater where
either Kodi or an Apple TV is in use:

```yaml
player: ""
plex_player: ""
players: media_player.coreelec, media_player.theater_theater_appletv
```

The kiosk shows whichever of the two is playing and returns to its idle screen
(or the Showtime rotation) when neither is. A `playing` entity beats a `paused`
one, then the earlier entry wins. Only the listed entities are considered,
whatever `backend` is set to. If `player` or `plex_player` is set, it takes
precedence and the list is ignored.

## Kiosk setup (Fully Kiosk)

1. URL to load → `http://<ha-ip>:8099/now_showing.html`
2. Enable "Keep screen on" + "Auto-reload on error"
3. Optional: pair with the Blueprint (#47 / PR #51) or the built-in
   Fully Kiosk auto-switcher (#48) so the tablet only shows the UI when media
   is playing.

## Troubleshooting

- **Web UI is blank / `/api/state` returns 502** — HA API is unreachable.
  Check the add-on log for `HA /api/states returned ...`. Supervisor sets
  `SUPERVISOR_TOKEN` automatically; this usually only breaks if HA itself is
  restarting.
- **Info panel missing codec / HDR info** — `plex_url` + `plex_token` are
  required. Without them the server returns `503 plex_not_configured` from
  `/api/media-info/:ratingKey` and the HTML falls back to the bare player
  attributes it already had.
- **Artwork doesn't load** — check that the HA `media_player` entity
  has `entity_picture`. If it's a remote URL the server passes it through
  untouched; if it's HA-relative the server serves it via `/api/artwork`.
- **I want to use this without the add-on** — either run the Docker Compose
  example (#46) or use the HACS frontend-only path (path C in `DEV_README.md`).
