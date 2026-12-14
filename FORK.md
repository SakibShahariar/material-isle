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
- `version-name`: `1.8.5+material.2` for the 1.8.5 base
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

The script reads the live Material-Gnome tokens from
`~/.themes/Material-Gnome/gtk-4.0/colors.css` (override with
`--colors PATH` or `$MATERIAL_COLORS_CSS`), so the fork follows
wallpaper/Matugen palette changes instead of a baked-in snapshot.
At the time of `1.8.5+material.2` that is the green palette
(primary `#99de42` on `#1f3700`, surfaces `#11150b`/`#1d2117`/
`#272b20`, on-surface `#e0e4d3`, tertiary `#41e59d`).

- `stylesheet.css`: Isle's iOS palette mapped to those tokens.
  Semantic hues with no Material token are derived by hue anchoring
  (success = tertiary rotated to green, danger = error pushed to a
  saturated coral). A "Material Isle overrides" block at the end of
  the stylesheet pins accent pills/carets to primary (instead of
  GNOME's `-st-accent-color`) and gives the tertiary Do-Not-Disturb
  toggle readable `on_tertiary` text.
- `src/palette.js`: signal colours mapped the same way
  (white→on-surface, blue→tertiary, orange→primary-container,
  indigo→primary). AI brand colours are unchanged.
- `src/theme.js`: the Cairo-drawn black/glass fills derive from the
  surface/container tokens instead of neutral blue-grey/black.
- Tests updated for the above: schema filename in `theme.test.js` /
  `botMascots.test.js`, palette-independent solid-fill assertion in
  `theme.test.js`, and the glass "neutral lift" expectation in
  `palette.test.js` (WHITE is now on-surface, so the lift applies
  to it too).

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
python3 scripts/material-recolour.py            # reapply GTypeNames/colours
node --test tests/extension/theme.test.js \
            tests/extension/palette.test.js \
            tests/extension/botMascots.test.js
```

To regenerate in a new Matugen palette, reset the three recoloured
files to upstream first (their mapped-from values are gone), then run
the script — see its docstring. The script is otherwise idempotent:
already-mapped values are not keys in its map, GTypeName sites are
skipped, and the appended CSS block is marker-guarded.
