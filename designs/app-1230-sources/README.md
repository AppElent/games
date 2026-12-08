# APP-1230 study sources

Approved 2026-12-08; see [the approval](../app-1230_approval.md). The sources now generate the `_final.html` files; the `_round1.html` files are the deciding round and are no longer regenerated.

The final files in `designs/art`, `designs/home`, `designs/profile`, `designs/party-night` and `designs/results` are generated from these sources: each `pages/*.page.html` names its output on its first line, and `build.mjs` inlines `pages/kit.css` and `pages/kit.js` at its `<!--KIT-->` line.

```sh
node designs/app-1230-sources/build.mjs .          # from the repo root, rebuilds every final file
designs/app-1230-sources/shot.sh <html> <png> <w> <h>  # headless Chrome screenshot
```

`pages/kit.js` holds the shared pieces: the four game illustrations, the 24 avatars (original work for Arcade Club, © AppElent, no third-party assets), icons, and the shared game card. `review/index.html` is the review page published as a Claude Artifact.
