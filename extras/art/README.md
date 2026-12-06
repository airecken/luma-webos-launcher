# Luma art catalog

The catalog combines the complete public Reframed artwork listings with our
100 Influential Paintings and Modern Mix collections. Each record retains its
source page. Reframed image URLs use its public CDN with a display-sized JPEG
variant for the C9. Artwork labels include the title, artist and available date.
Written notes combine our historical study explanations, individual curatorial
notes and original viewing prompts matched to collection themes.

`python3 tools/sync-reframed.py` refreshes the public sitemap, Recently Added
listings and every collection/color pagination page. Requests are rate-limited,
bounded and cached under `.build/reframed-cache`; retries resume from that cache.
It uses the public pages, outside the site's private API routes. The generated
`taxonomy.json` records the snapshot date and verified counts. Tags combine the
site's curatorial groupings with landscape/portrait format.

`pnpm assets:art` prepares pinned local images. Package creation verifies their
SHA-256 checksums and creates C9-sized JPEGs and small browse thumbnails. Our
previous collections and the initial Reframed fallback selection are packaged
locally. The rest of Reframed loads on demand; only visible browse thumbnails
and the active full-screen artwork are requested. The TV browser's HTTP cache
follows the image server's cache headers rather than guaranteeing permanent
storage of the whole collection. Network failures fall back to packaged art.

The art browser saves favorites and screensaver selections locally in the
wallpaper companion's application storage. No account or API key is needed.
The original Gallery app remains separate and is not a runtime dependency.
