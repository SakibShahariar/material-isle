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
- `version-name`: `1.8.5+material.1` for the 1.8.5 base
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

Colour (full Material recolour, applied by `scripts/material-recolour.py`):

- `stylesheet.css`: Isle's iOS palette mapped to the current
  Material-Gnome/Matugen tokens — surfaces `#1c110d` / `#291d19` /
  `#342723`, on-surface text `#f5ded7`, primary `#ffb59e` on `#5e1700`,
  primary-container orange `#ec683d`, tertiary `#64d5f5`, error `#ffb4ab`
  on `#93000a`. A "Material Isle overrides" block at the end of the
  stylesheet pins accent pills/carets to primary (instead of GNOME's red
  `-st-accent-color`) and gives the cyan Do-Not-Disturb toggle readable
  `on_tertiary` text.
- `src/palette.js`: signal colours warmed the same way
  (green `#6fce7e`, red `#ff6f61`, blue→tertiary `#64d5f5`,
  orange `#ec683d`, indigo→primary `#ffb59e`, white→`#f5ded7`).
  AI brand colours are unchanged.
- `src/theme.js`: the Cairo-drawn black/glass fills are warm-tinted
  (`#1c110d` solid; brown smoke for glass/clear/dark-glass) instead of
  neutral blue-grey.
- Tests updated for the above: schema filename in `theme.test.js` /
  `botMascots.test.js`, black-fill expectation in `theme.test.js`, and
  the glass "neutral lift" expectation in `palette.test.js` (WHITE is
  now on-surface, so the lift applies to it too).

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
git fetch upstream && git merge upstream/main   # resolve conflicts in
                                                # stylesheet.css/palette.js/theme.js
python3 scripts/material-recolour.py            # reapply the colour map
node --test tests/extension/theme.test.js \
            tests/extension/palette.test.js \
            tests/extension/botMascots.test.js
```

The recolour script is idempotent: already-mapped values are not keys
in its map, and the appended CSS block is marker-guarded.
