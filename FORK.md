# Material Isle — fork notes

Fork of [zickrian/isle](https://github.com/zickrian/isle) (GPL-3.0-or-later),
renamed and recoloured for the Material-Gnome theme. Upstream stays the
`upstream` git remote; this fork's remote is `origin`
(`SakibShahariar/material-isle`).

## What changed vs upstream

Extension identity only — the `isled` daemon is untouched:

- Display name: **Material Isle**
- UUID: `material-isle@sakib.dev` (was `isle@zickrian.github.io`)
- Settings schema: `org.gnome.shell.extensions.material-isle`
  (fresh settings; the original Isle's dconf values are not migrated)
- `version-name`: `1.8.6+material.54` for the 1.8.6 base
- "Notch bar items" (Top Bar, off): each individual top bar item (the
  floating-capsule arrangement, nothing merged) as its own interactive
  notch, built on the island's own architecture — `ShapeFill` per item
  (exported from island.js), `Spring`/`SpringDriver` from spring.js
  retuned by the animation-style preset, the live palette fill/rim —
  in `src/barNotches.js` (adapter) over `src/notchItemRules.js` (pure
  classification/geometry decisions, node-tested). Opening is derived
  from the item's own state, never a second click system: a menu item's
  notch springs open round its menu on `open-state-changed` and closes
  with it (GNOME's menu manager keeps one open), Activities follows the
  overview, a menu-less item pulses on its own click; no stylesheet of
  our own — each item's capsule paint is cleared with a per-actor
  inline style (as TopBar sets the panel's colour) while it is on and
  restored when it goes off; follows the live palette
- Notch content is separate from the notch (notchContent.js): BarNotches
  stays the one engine and a content only reports open state and its rect.
  NativeMenuContent is GNOME's menu untouched (the baseline);
  IslePageContent keeps GNOME's menu as the driver (open state, grab,
  Esc, click-outside, items' bindings) while hiding its items and hosting
  an Isle `Page` in its box. The role decides (notchItemRules.js
  `contentKind`): Accessibility, Dwell Click and Input Sources get Isle
  pages (notchPages.js); Quick Settings and the clock are classified as
  adapters (still native content); third-party and tray items stay native
  with their own menus. Accessibility's switches bind to the same
  GSettings keys GNOME's ATIndicator binds (both ways, Large Text resets
  the factor), and the input source rows activate GNOME's own menu items:
  no service is duplicated
- Notch lifecycle, as verified in a VM GNOME session (material.47), or
  not: verified: per-item notches at rest; QS notch opening round its
  menu and closing; a QS toggle (Dark Style) acting and restoring;
  Accessibility content writing and following GSettings; hiding and
  re-showing an indicator (a11y) with clean notches; disabling with the
  notch present, then re-enabling (State ACTIVE, no errors); session
  restarts on every reinstall. Not verified in the VM: Wi-Fi,
  Bluetooth, volume, brightness or a QS submenu opening (a click on
  the Wired tile opened none; the VM has no audio device), AppIndicator
  tray items, Blur My Shell on/off (not installed there), and
  duplicate-actor counts (the shell's Eval is disabled, so restoration
  is evidenced by the bar and the journal only)
- The hanging island's notch has real concave ears: the ear band now
  reaches the screen edge itself (`outlineBeside`'s floor), instead of
  being cut at the body's top, which left square corners
- "Hide the top bar" (Top Bar, off): GNOME's whole panel box is hidden
  while on (windows get the space) and given back when turned off or
  when Isle is disabled, so the island is the only thing at the top of
  the screen. Activities and quick settings are unreachable meanwhile.
- Sound page (`src/pages/mixer.js`): a per-app volume mixer from the
  shell's Gvc mixer (icon, name, slider, mute per stream);
  `mixer-show-all` also lists virtual/event streams
- Wallpaper page (`src/pages/theme.js`, page name `theme`, last
  tab), after Caelestia's launcher strip: 16:9 rounded cards with names,
  the current one lit, added lazily (up to 1000 listed). Previews are
  decoded once at card scale off the main loop and cached as PNGs
  (`src/wallpaperThumbs.js`, max 2 at a time, keyed by path+mtime in
  `wallpaperRules.js`), so a folder of camera-sized photos neither slows
  the first open nor stalls the shell, and reopens are instant. The page
  does not re-list an unchanged folder. Picking a card sets the desktop
  wallpaper and, if `wallpaper-run-matugen` (on), re-runs `matugen image`
  so the island follows the new colours. Settings → Look: wallpaper
  folder (empty = Pictures) and that switch
- The closed island's bars dance to real audio levels from cava
  (`compact-cava-bars`, on): a `Bars.setLevels()` hook replaces the
  made-up bounce while cava runs, falling back to it when cava stops
- Password prompts in the island (`prompt-passwords`, off by
  default): sudo/ssh/git ask via `tools/material-isle-ask`
  (SUDO_ASKPASS/SSH_ASKPASS/GIT_ASKPASS) with a masked entry in the
  peek; declined/timed-out prompts fall back to the terminal
- CPU/memory sparkline history graphs in System (single-series
  sibling of upstream NetGraph, fed by the page's existing samples)
- Pages themed: primary level/system bar fills (warm/hot semantics
  kept), secondary-container selected tabs/segments in all glass
  variants, primary timer ring + Start pill, primary empty-state
  icons, larger Home usage icons
- Weather in the closed island's clock row and the Calendar page
  (`src/weather.js`, Open-Meteo, opt-in via `enable-weather` +
  `weather-location`; one controller-owned fetch feeds both)
- Terminal task alerts (`src/taskWatch.js` JS D-Bus provider +
  `tools/shell-hook.sh`): long commands show a running timer, then
  flash success/failure. Source the hook in your shell rc to use it;
  only command line, exit code and duration are sent
- OTP tap-to-copy for GSConnect phone notifications (`src/otp.js`,
  clipboard auto-clears after 30s if unchanged, codes never logged)
- Animation-style presets (spring/macos/fluid/bouncy/snappy/smooth,
  `src/motionStyles.js`) with a shine sweep on expand for some styles;
  upstream micro-motions already covered icon bounce/ring/shake
- Alpha whites in the stylesheet recoloured to `on_surface` alphas;
  Material component colours for switches (primary), sliders
  (primary fill/knob), segmented/mode toggles (secondary-container)
  and entry focus; notification rows get an outline-variant border
- Standard GNOME icon names resolve to the system icon theme
  (Material-Grad) instead of Isle's bundled set — only `camera`
  keeps a bundled icon (no symbolic plain-camera in Material-Grad);
  Isle-only (`isle-*`) icons and provider marks stay bundled
- Notification badges at 32px (upstream 20px colour / 12px glyph on a
  20px tile; tile resized in `livePalette.js` overrides), notification
  row text/padding and peek badge/text scaled up to match
- Explicit `GTypeName`s on every registered class
  (`MaterialIsleSrcWidgetsLines`, `MaterialIsleSrcPagesAppsBar`, …
  plus `MaterialIsleShader*` effects, applied by
  `scripts/material-recolour.py`). Without them GJS auto-names types
  from the module path (`Gjs_src_widgets_Lines`), which collide with
  upstream Isle's types in the same shell process — GTypes are never
  unregistered, so whichever extension loads second fails with
  "Type name ... is already registered", even after the first is
  disabled. This also means Material Isle can be enabled in a shell
  session where Isle already loaded. Running both at once is still
  not sensible (shared `#isleIsland` CSS and one daemon).

Colour (runtime, following the live Matugen palette):

Baked-in palettes drift within hours on a Matugen setup (the shell
theme reloads in-session on every wallpaper change), so the fork
recolours itself at runtime instead. `src/liveTheme.js` watches
`~/.config/gtk-4.0/colors.css`, and on change (debounced) it:

- derives the palette from the live tokens (`src/livePalette.js`,
  pure functions): surfaces/on-surface/primary/tertiary/error pass
  through; success/danger hues with no Material token are derived
  by hue anchoring (tertiary rotated to green, error pushed to a
  saturated coral);
- recolours the shipped upstream `stylesheet.css` text to that
  palette, appends a generated "Material Isle overrides" block
  (accent surfaces pinned to primary with on-primary text, instead
  of GNOME's `-st-accent-color`; readable text on the tertiary
  Do-Not-Disturb toggle), boosts specificity so the generated sheet
  wins over the extension sheet at equal specificity (the sister
  Notchbar fork's materialPalette.js trick, checked on GNOME 51),
  and loads it via `St.Theme.load_stylesheet` from a cache file;
- recolours the JS-drawn colours in place (`palette.js` signal
  arrays mutated by `setPalette()`, `theme.js` fills by
  `setSurfaces()`), then restyles via the controller's `_syncTheme`.

Any failure (no colors.css, parse/load error) leaves the shipped
upstream colours untouched. `stylesheet.css`, `src/palette.js` and
`src/theme.js` are upstream's files plus those two hooks plus the
GTypeNames below; AI brand colours are unchanged. When upstream
adds colours to its stylesheet, add their hexes to
`upstreamColorMap` in `livePalette.js` — `livePalette.test.js`
fails until every shipped hex has a mapping.
`scripts/material-recolour.py` now only assigns GTypeNames.

## Colours that deliberately do not follow the palette

The live theming covers every hex in the stylesheet (a test fails on any
unmapped one), rgb()/rgba() forms with a mapped base colour, and the
JS-drawn fills and signal colours (`theme.js`, `palette.js`). These keep
their own colours on purpose:

- AI provider brand marks (`palette.js` AI, the provider SVGs).
- The assistant bot's identity colours (`bot.js`) and mascots.
- Colours taken from a picture, e.g. an album cover (`colors.js`).
- The AI chat's selection blue and shell-syntax highlighting
  (`chat.js`), and calendar event-source colours (`SYSTEM_COLOR`,
  `OWN_COLOR` in `pages/calendar.js`).
- Shadows and scrims, which stay black.

## What deliberately did not change

- The daemon: binary `isled`, D-Bus name
  `io.github.zickrian.isle.Daemon`, systemd user service and all
  Rust crates are upstream's. The extension talks to the same daemon.
  Known limitation: daemon-side assistant checks that look up
  `isle@zickrian.github.io` (e.g. in `crates/isle-daemon`) still refer
  to the upstream extension; they will not find Material Isle.

## Installing (per-user, no rebuild of the daemon)

```bash
glib-compile-schemas gnome-extension/schemas
ln -sfn "$PWD/gnome-extension" \
  ~/.local/share/gnome-shell/extensions/material-isle@sakib.dev
gnome-extensions enable material-isle@sakib.dev   # disable original Isle / Notchbar first
```

Do not run upstream's `install.sh` from this fork expecting a renamed
daemon — it installs upstream's `isled` and the extension under the
upstream UUID paths it defines.

## Updating from upstream

```bash
git fetch upstream && git merge upstream/main   # resolve conflicts; keep the
                                                # setPalette/setSurfaces hooks in
                                                # palette.js/theme.js and the
                                                # LiveTheme wiring in controller.js
python3 scripts/material-recolour.py            # GTypeNames for new classes
node --test tests/extension/*.test.js           # incl. livePalette's hex-map guard
```

No palette step: colours follow `colors.css` at runtime. Note the
running shell caches extension modules/metadata, so code changes to
an enabled extension only take effect after re-login (Wayland).
