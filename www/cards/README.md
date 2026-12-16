# Bundled Lovelace cards

Unmodified release builds of two companion dashboard cards (both MIT, same
author as this add-on). `cards.json` records the version and SHA-256 of each
file.

| File | Version | Source |
|------|---------|--------|
| `coming-soon-card.js` | 1.3.1 | https://github.com/rusty4444/coming-soon-card |
| `recently-added-media-card.js` | 2.1.7 | https://github.com/rusty4444/recently-added-media-card |

To refresh one, download `dist/<card>.js` from the card's release tag, replace
the file here, and update `version` and `sha256` in `cards.json`
(`shasum -a 256 <file>`). `server/test/lovelaceCards.test.js` fails if the
manifest and the files disagree.
