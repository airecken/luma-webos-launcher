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

On Home, **Next video** and **Full screen** appear while video
backgrounds are enabled. **Settings → Background → Video & screensaver** opens
the selection dialog even when a photo background is selected. It provides clip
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

## Home, wake and Gallery

The existing root hook `/var/lib/webosbrew/init.d/60-lumen-c9-home` continues to
start `extras/c9/home-watch.js`. It redirects LG Home to our retained app identity,
opens Luma after normal boot readiness and after a standby-to-Active transition,
and avoids repeated launches after subscription/watcher restarts. It preserves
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
