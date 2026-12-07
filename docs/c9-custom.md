# Personal C9 build — Luma 3.14

This branch uses the complete original [Luma 3.14.0](https://github.com/ecklf/lg-luma/releases/tag/v3.14.0)
source and its redesigned Liquid Glass Home, drawer, widgets, input support,
renderer optimizations and native lifecycle handling. It retains the MIT license
and upstream attribution. It is a migration from our previous 2.2.160 fork.

## Installed identity and rollback

The package keeps `com.denisefremov.luma` and its persistent settings directory.
Favorites, hidden apps, input names, weather location/unit and compatible common
settings migrate through the native preferences loader. Video selection, shuffle
and idle timer have explicit fields in the new schema. Other obsolete fields are
ignored by the new base. Before installing, keep a private backup of the complete
old application and preferences; restoring that backup restores the old schema.

The previous working source is preserved in the `c9-legacy-2.2.160` branch and the
`c9-legacy-working-2026-12-05` tag. Never reset or overwrite them. The separately
installed `com.ecklf.luma` prototype is independent of both versions.

## C9 video and screensaver

The native 3.14 interface draws over the tested C9 SMP/ACB hardware-video plane.
Original presentation timestamps are preserved and compressed H.264 packets are
fed one second ahead; LG controls display timing. No software video decoding,
RGB readback or permanent video cache is used. Amazon HEVC clips remain excluded.

**Next video** and **Full screen** are in **Settings → Background → Video & screensaver**,
keeping Home clear of video buttons. This opens the selection dialog even when a
photo background is selected. It provides clip
selection, shuffle, the Lumen-only idle timer and full-screen playback. The timer
applies only while Luma's Home is visible; it does not run over another app.

Full-screen playback uses the separate ES5 app `com.airecken.luma.wallpaper` and
LG's normal web-video pipeline. Only selected public catalog URLs, titles and
shuffle cross into that helper. Remote input returns to Luma. The native decoder
is released before handoff and restarted after the helper has closed on return.

Live hardware video is outside the GLES framebuffer. The new glass surfaces use
the bundled neutral backdrop for their blur, while video remains visible behind
the interface. This avoids expensive readbacks. Photo backgrounds keep the full
upstream glass sampling behavior.

The previous fork's integrated Jellyfin/Plex browser is not part of original Luma
3.14. Media apps are launched from the dock/drawer; PlxNative is installed separately.
The old fork and its media settings remain available in the rollback backup.

## Hourly weather widget

**Settings → Widgets → Weather → Widget style → Hourly forecast** restores the
compact Now plus five-hour forecast through the native widget system. The card
uses a movable 2×2 footprint and per-instance location, units, icon choice and
location visibility. Small mode temporarily uses 1×1 and retains the saved style.
Forecasts share the existing Open-Meteo worker, refresh schedule and Celsius cache;
no second weather service or UI-thread HTTP work is introduced. Missing future
values remain unavailable rather than being replaced with sample temperatures.
See the native [hourly preview](weather-style-hourly.png) and
[Background settings preview](video-background-settings.png).

## Google News and art screensaver

Google News is a movable 4×2 native Home widget with two headlines, 20-second
paging while unfocused, source/age labels, article summaries and a phone QR link.
Add/remove/move it through Settings → Widgets. Configure cycles the country and
language edition. Up from favorites selects News; Left/Right pages, Up/Down
selects a headline, and OK opens its detail. Back restores the same headline.
The dedicated RSS worker uses bounded HTTPS, a 15-minute refresh and an
edition-scoped six-hour disk cache; requests stop when the widget is removed.

Settings → Background → Video & screensaver → Screensaver settings provides
Art/Video mode, the Home-only idle timer, collection, image interval, written
labels/explanation, automatic matte, Browse art and Preview. Art leaves the
video background setting intact. Labels appear for 18 seconds on each artwork.
Non-landscape paintings fit inside an automatic matte rather than being cropped.

Browse art includes Reframed's full public catalog snapshot plus the previous
study collections. It has Browse, Artists, Collections, Tags, Colors, Favorites
and search. Filters combine; Use results as screensaver saves that selection
for the Reframed/saved-selection mode. In a browse preview, Back returns to the
browser, OK toggles a favorite, and Left/Right changes artwork. An unattended
browser starts its matching artwork after two minutes. Ordinary idle
screensaver input returns to Luma. All favorites/selections stay local.

The catalog snapshot contains 2,913 Reframed works, 440 artists, 85 curatorial
collections and 14 color groups, plus our previous 116 study/Modern Mix works.
The previous collections and 32 Reframed fallback images are packaged offline;
remaining artwork loads on demand. See [art catalog maintenance](../extras/art/README.md).
The companion remains ES5-compatible for Chromium 53 and separate from media
players. LG's competing native saver is suppressed only while Luma Home owns
its idle timer, and the root router keeps the art/video companion visible if LG
requests its own saver. The old Gallery app/flag is independent of that protection.

## Home, wake and Gallery

The existing root hook `/var/lib/webosbrew/init.d/60-lumen-c9-home` continues to
start `extras/c9/home-watch.js`. It redirects LG Home to our retained app identity,
opens Luma after normal boot readiness and after a standby-to-Active transition,
and avoids repeated launches after subscription/watcher restarts. Only LG's
`Suspend` state arms wake routing; `Screen Saver` and `Screen Off` do not. This
prevents native-idle replacement with Gallery from opening Home over paused media. It preserves
the one-shot native Home bypass. Do not enable a second takeover mechanism.

Gallery is a separate installed app and remains managed by the existing router's
Gallery enable flag. Neither Gallery nor its art collections is replaced by this
launcher migration. Homebrew's crash-recovery failsafe still skips custom hooks
for that boot; the safeguard is deliberately preserved.

## Build and installation

Follow `development.md` for the pinned toolchain, SDK, SDL-webOS and assets. The
personal build additionally compiles `native/smp/build-hardware.sh` for the C9
clocked backend and sets `LUMA_C9_VIDEO=1` for catalog sanitization.

Packaging includes the native ARM launcher, helper binaries, hardware-video
library and demuxer. Install the separately packaged wallpaper IPK before the
launcher. `tools/deploy.mjs` follows that order. An ordinary IPK update does not
install root hooks or alter the existing Home router.

The in-app updater and generated feed point at the personal GitHub repository,
so an original upstream package cannot silently overwrite these customizations.
No private preferences, tokens, LAN addresses, backups or TV screenshots belong
in this repository.

## Validation

The complete launcher and helper workspace tests pass, together with the release,
Home integration, companion and C9 tests. The ARM package verifies native ELF
architecture and preserves executable mode on the compressed-video demuxer.
The new Home and custom [video dialog](c9-video-settings.png) were rendered with
the native desktop renderer using isolated fixtures and visually inspected.
These previews are not hardware playback evidence.

The 3.14 package was installed on the C9. Its existing common settings and video
selections were checked unchanged, and the Home/Gallery root files were checked
unchanged. After correcting the demuxer package mode, the C9 reported clocked
video playback with successful frame notifications and no feed errors or retries.
Final on-TV verification passed: the Home button opened Luma 3.14, the full-screen
helper played its selected 177-clip playlist with an advancing media clock,
remote input returned to the restored Home and clocked background, Next video
changed the clip, and a second full-screen-and-return cycle also succeeded.
The TV was left on the new Home. Frame notifications are not a measurement of
display FPS; no broader codec or Plex playback claim follows from these checks.

The hourly-weather update was installed and verified on the C9: Bellevue's live
forecast contained five future hours, the Fahrenheit card rendered correctly,
and remote navigation opened Video & screensaver from Background settings and
returned to Home. The existing location/unit, favorites, video selection and
Home/Gallery hooks were preserved, with a separate pre-update rollback backup.
All 571 workspace tests passed (two ignored), Clippy/lint/format checks passed,
and the native mocked weather smoke suite passed. The legacy branch/tag remains
unchanged.

The News/Reframed update was installed with Plex left in the foreground. Package
hashes, retained preferences, unchanged Home/Gallery configuration, 3,029 catalog
records (2,913 Reframed), 148 packaged offline images and ES5 parsing on the C9
were checked. The matching root-router protection was applied with a rollback
backup. Native desktop Home/settings captures were inspected, all 577 Rust
workspace tests passed (two ignored), and release/integration plus focused art
lifecycle tests passed. Full-catalog desktop browsing verified color/artist/tag
intersections, collection navigation, search, paging, previews and favorites.
On December 6, 2026, live C9 checks passed for News refresh (38 headlines),
remote paging, article details and QR display. The full art browser loaded all
2,913 Reframed works and remote thumbnails; search, artist/collection/tag/color
filters, favorites, saved selections and previews were exercised. A remote-focus
bug found during this check was fixed: arrows pass through Search without opening
LG's keyboard; OK starts editing. LG consumes the first Back to dismiss its keyboard,
and a second Back returns focus to the artwork grid. A second fix resumes art
loading when a cached local image is ready before webOS presents the relaunched
companion. Repeated local-art launches and automatic matte passed after the fix.

A temporary one-minute Home idle timer launched a saved two-work selection;
labels faded automatically, the slideshow advanced, and a remote key returned to
Home. The original ten-minute timer, 120-second artwork interval, favorites and
saved selection were restored. The stopped Home router was restarted and remained
running during the checks. A subsequent full TV reboot on December 6 was verified
by a changed kernel boot ID. The boot hook started a fresh watcher and logged
`Startup/wake opened Luma`; the foreground changed from HDMI 2 to Luma without
sending Home or an application-launch request. The captured Home screen showed
the customized layout after startup.

The video controls were moved into **Settings → Background → Video & screensaver**
on December 6. Home no longer renders or focuses either video button. The native
settings capture was refreshed; all 512 launcher tests passed (two ignored), and
the C9 ARM package was built and installed with preferences retained. On-TV remote
checks confirmed Next video changes the clip and Full screen plays through LG's
normal video pipeline, with a remote exit back to Luma.

On December 7, the screensaver/wake routing fix was installed on the C9 with a
root-router rollback backup and its source hash checked. With PlxNative playback
paused (matching frames and playback time verified), LG's native screensaver was
requested through its real power service. Gallery opened with Plex as its return
app, stayed foreground for over 32 seconds without a Home launch, and a remote
key dismissed it back to Plex. The router log contained the Gallery launch and
no startup/wake launch during this cycle.
