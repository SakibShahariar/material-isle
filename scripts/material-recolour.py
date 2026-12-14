#!/usr/bin/env python3
"""Material Isle: recolour the GNOME extension to the Material-Gnome palette.

Maps Isle's iOS-style hex palette (stylesheet.css, src/palette.js) and the
Cairo-drawn glass/black fills (src/theme.js) onto the user's current
Material-Gnome (Matugen) tokens:

    primary #ffb59e / on_primary #5e1700 / primary_container #ec683d
    tertiary #64d5f5 / error #ffb4ab on #93000a
    surface #1c110d, containers #251915/#291d19/#342723/#40322d
    on_surface #f5ded7, on_surface_variant #e0c0b6, outline_variant #58423b

AI brand colours (palette.js AI) are intentionally untouched. Re-run after
merging upstream when stylesheet.css / palette.js / theme.js conflict:
the hex map is a single regex pass (no chaining) and already-mapped values
are not keys, so a second run is a no-op. The appended CSS override block
is guarded by a marker comment.
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "gnome-extension"

CSS_MAP = {
    # neutrals: surfaces and text
    "ffffff": "f5ded7", "e6e6e6": "e0c0b6", "000000": "1c110d",
    "1c1c1e": "1c110d", "16171c": "160c08", "242426": "251915",
    "2c2c2e": "291d19", "3a3a3c": "342723", "48484a": "40322d",
    "4a4a4e": "40322d", "4a4a4d": "40322d", "4a4a4c": "40322d",
    "5a5a5e": "58423b",
    # greens (success / call / ok)
    "30d158": "6fce7e", "34c759": "6fce7e", "67d582": "6fce7e",
    "6fe08f": "8fd694", "64dc82": "8fd694",
    # reds (error / recording / danger)
    "ff453a": "ff6f61", "ff6961": "ff6f61", "ff7369": "ff6f61",
    "ff5f55": "ff7d6e", "ff968d": "ffb4ab", "ff9f92": "ffb4ab",
    "d61f2d": "93000a", "e02a37": "93000a", "e13340": "a61c14",
    # oranges / ambers (warm / warning / risk)
    "ff9f0a": "ec683d", "ffd60a": "ec683d", "ff861a": "ec683d",
    "ff902e": "f27a52", "ff9638": "f58a63",
    "ffb340": "ffb59e", "ffb748": "ffb59e",
    # blues / indigo / purple -> primary peach (accent) or tertiary cyan (info)
    "0a84ff": "ffb59e", "3584e4": "ffb59e", "1657a1": "ffb59e",
    "2b95ff": "ffc4ab", "4a90e8": "ffc4ab", "47a3ff": "64d5f5",
    "0071e3": "eda184", "2a76d3": "eda184", "226fc5": "ffc4ab",
    "5e5ce6": "64d5f5", "6e6cf0": "8fe3fb", "8cc4ff": "64d5f5",
    "bf5af2": "64d5f5", "cf83f5": "8fe3fb",
}

PALETTE_MAP = {
    "export const WHITE = [1, 1, 1];": "export const WHITE = rgb('f5ded7');",
    "rgb('30d158')": "rgb('6fce7e')",
    "rgb('ff453a')": "rgb('ff6f61')",
    "rgb('0a84ff')": "rgb('64d5f5')",
    "rgb('ff9f0a')": "rgb('ec683d')",
    "rgb('5e5ce6')": "rgb('ffb59e')",
}

THEME_MAP = {
    # black look: pure black -> Material surface #1c110d
    "black: {fill: [0, 0, 0, 1], solid: [0, 0, 0], edge: null, blur: null},":
        "black: {fill: [0.11, 0.067, 0.051, 1], solid: [0.11, 0.067, 0.051], edge: null, blur: null},",
    # glass / clear: neutral blue-grey smoke -> warm brown smoke
    "glass: {fill: [0.03, 0.04, 0.05, 0.22], solid: [0.12, 0.13, 0.15],":
        "glass: {fill: [0.07, 0.045, 0.035, 0.22], solid: [0.161, 0.114, 0.098],",
    "clear: {fill: [0.02, 0.025, 0.035, 0.07], solid: [0.12, 0.13, 0.15],":
        "clear: {fill: [0.05, 0.03, 0.025, 0.07], solid: [0.161, 0.114, 0.098],",
    "const DARK_GLASS = {fill: [0.02, 0.025, 0.03, 0.3], solid: [0.06, 0.07, 0.07],":
        "const DARK_GLASS = {fill: [0.05, 0.03, 0.025, 0.3], solid: [0.09, 0.06, 0.05],",
}

OVERRIDES = """
/* ── Material Isle overrides ────────────────────────────────────────────────
 * Appended by scripts/material-recolour.py. Peach accent surfaces (mapped from
 * Isle blue above) need on_primary text, not on_surface; the system-accent
 * rules above resolve to GNOME's red accent, so pin them to Material primary.
 * The Do Not Disturb toggle is tertiary cyan, so its checked text is
 * on_tertiary. Re-run the script after upstream merges instead of editing
 * these by hand. */

.isle-pill-accent, .isle-cal-primary,
.isle-cal-primary:hover, .isle-cal-primary:focus { color: #5e1700; }

#isleIsland.isle-translucent .isle-pill-accent,
#isleIsland.isle-translucent .isle-card-run,
#isleIsland.isle-translucent .isle-pill-decision,
#isleIsland.isle-translucent .isle-voice-send,
#isleIsland.isle-translucent .isle-call-control:checked,
#isleIsland.isle-translucent .isle-cal-world-toggle:checked,
#isleIsland.isle-translucent .isle-dnd-toggle:checked { color: #5e1700; }

#isleIsland.isle-accent-system .isle-pill-accent,
#isleIsland.isle-accent-system .isle-card-run,
#isleIsland.isle-accent-system .isle-pill-decision,
#isleIsland.isle-accent-system .isle-voice-send,
#isleIsland.isle-accent-system .isle-call-control:checked,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked {
  color: #5e1700;
  background-color: #ffb59e;
}
#isleIsland.isle-accent-system .isle-pill-accent:hover,
#isleIsland.isle-accent-system .isle-card-run:hover,
#isleIsland.isle-accent-system .isle-pill-decision:hover,
#isleIsland.isle-accent-system .isle-voice-send:hover,
#isleIsland.isle-accent-system .isle-call-control:checked:hover,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked:hover,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked:hover { background-color: #ffc4ab; }
#isleIsland.isle-accent-system .isle-pill-accent:active,
#isleIsland.isle-accent-system .isle-card-run:active,
#isleIsland.isle-accent-system .isle-pill-decision:active { background-color: #eda184; }
#isleIsland.isle-accent-system .isle-entry,
#isleIsland.isle-accent-system .isle-stepper-entry { caret-color: #ffb59e; selection-background-color: #ffb59e; }
#isleIsland.isle-accent-system .isle-entry:focus { box-shadow: inset 0 0 0 2px rgba(255, 181, 158, 0.7) !important; }
#isleIsland.isle-accent-system .isle-voice-entry,
#isleIsland.isle-accent-system .isle-voice-entry:focus:hover,
#isleIsland.isle-accent-system .isle-reminder-field { selection-background-color: rgba(255, 181, 158, 0.4); }
#isleIsland.isle-accent-system .isle-cal-accounts { color: #ffc4ab; }

.isle-dnd-toggle:checked { color: #003642; }
.isle-dnd-toggle:checked:hover { color: #003642; }
#isleIsland.isle-translucent .isle-dnd-toggle:checked { color: #003642; }
"""

HEX = re.compile(r"#([0-9a-fA-F]{6})\b")


def recoloured(css: str) -> str:
    return HEX.sub(lambda m: "#" + CSS_MAP.get(m.group(1).lower(), m.group(1)), css)


def replace_exact(path: Path, mapping: dict[str, str]) -> None:
    text = path.read_text()
    for old, new in mapping.items():
        if new in text:
            continue
        if text.count(old) != 1:
            print(f"warning: {path.name}: expected one {old!r}, found {text.count(old)}; skipped",
                  file=sys.stderr)
            continue
        text = text.replace(old, new)
    path.write_text(text)


REGISTERED = re.compile(r"const (\w+) = GObject\.registerClass\(")


def gtype_name(path: Path, class_name: str) -> str:
    """`MaterialIsle` + PascalCase module path + class, e.g.
    src/pages/apps.js Bar -> MaterialIsleSrcPagesAppsBar."""
    parts = path.relative_to(ROOT).with_suffix("").parts
    return "MaterialIsle" + "".join(p[:1].upper() + p[1:] for p in parts) + class_name


def assign_gtype_names() -> None:
    """Give every registered class an explicit, Material-Isle-specific GTypeName.

    Without this, GJS auto-names types from the module path and class
    (`Gjs_src_widgets_Lines`), which collide with upstream Isle's types in
    the same shell process ("Type name ... is already registered") — GTypes
    are never unregistered, so the second extension to load always fails,
    even after the first is disabled. Explicit names let Material Isle load
    in a shell where Isle has already loaded (running both at once is still
    not sensible: shared CSS ids and one daemon). Idempotent: sites that
    already carry a GTypeName are skipped.
    """
    for path in sorted(ROOT.rglob("*.js")):
        if path.name == "shader.js":
            continue  # handled below: its GTypeName is built from the effect name
        text = path.read_text()
        for match in reversed(list(REGISTERED.finditer(text))):
            at = match.end()  # just after the opening paren
            rest = text[at:]
            if rest.startswith("{"):
                if "GTypeName:" in rest[:24]:
                    continue
                name = gtype_name(path, match.group(1))
                indent = re.match(r"\n([ \t]*)", rest)
                if indent:
                    insert = f"\n{indent.group(1)}GTypeName: '{name}',"
                else:
                    insert = f"GTypeName: '{name}', "
                text = text[:at + 1] + insert + text[at + 1:]
            else:
                insert = f"{{GTypeName: '{gtype_name(path, match.group(1))}'}},"
                if not rest.startswith("\n"):
                    insert += " "
                text = text[:at] + insert + text[at:]
        path.write_text(text)
    shader = ROOT / "src/shader.js"
    text = shader.read_text()
    shader.write_text(text.replace("`IsleShader${name}`", "`MaterialIsleShader${name}`"))


def main() -> None:
    assign_gtype_names()
    css_path = ROOT / "stylesheet.css"
    css = css_path.read_text()
    css = recoloured(css)
    if "Material Isle overrides" not in css:
        css = css.rstrip("\n") + "\n" + OVERRIDES
    css_path.write_text(css)
    replace_exact(ROOT / "src/palette.js", PALETTE_MAP)
    replace_exact(ROOT / "src/theme.js", THEME_MAP)
    print("Material Isle recolour applied.")


if __name__ == "__main__":
    main()
