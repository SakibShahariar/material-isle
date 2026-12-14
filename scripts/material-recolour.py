#!/usr/bin/env python3
"""Material Isle: recolour the GNOME extension to the live Material-Gnome palette.

The structural colours (surfaces, on-surface text, primary/on-primary,
primary-container, tertiary, error) are read from the installed
Material-Gnome `colors.css` (Matugen output), so re-running this script
after a wallpaper/Matugen change — and resetting the three recoloured
files to upstream first — regenerates the fork in the new palette:

    git show upstream/main:gnome-extension/stylesheet.css > gnome-extension/stylesheet.css
    git show upstream/main:gnome-extension/src/palette.js  > gnome-extension/src/palette.js
    git show upstream/main:gnome-extension/src/theme.js    > gnome-extension/src/theme.js
    python3 scripts/material-recolour.py [--colors PATH]

Semantic hues with no Material token are derived from tokens by hue
anchoring (success = tertiary rotated to green, danger = error pushed
to a saturated coral); light/dark steps are lightness adjustments.
AI brand colours (palette.js AI) are intentionally untouched.

The script also assigns explicit MaterialIsle* GTypeNames (see
assign_gtype_names) so the fork's types cannot collide with upstream
Isle's in the same shell process. Both steps are idempotent on an
already-recoloured tree (hex targets are not map keys, GTypeName sites
are skipped, the CSS override block is marker-guarded); palette
*changes* need the upstream reset above, because the mapped-from
values are gone.
"""

import argparse
import colorsys
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "gnome-extension"
DEFAULT_COLORS = Path.home() / ".themes/Material-Gnome/gtk-4.0/colors.css"

# Fallback tokens (the palette current when the fork was created) used
# only when no colors.css can be found.
FALLBACK = {
    "primary": "#ffb59e", "on-primary": "#5e1700", "primary-container": "#ec683d",
    "tertiary": "#64d5f5", "on-tertiary": "#003642", "error": "#ffb4ab",
    "error-container": "#93000a", "surface": "#1c110d",
    "surface-container-lowest": "#160c08", "surface-container-low": "#251915",
    "surface-container": "#291d19", "surface-container-high": "#342723",
    "surface-container-highest": "#40322d", "surface-variant": "#58423b",
    "on-surface": "#f5ded7", "on-surface-variant": "#e0c0b6",
}


def load_tokens(path: Path) -> dict[str, str]:
    tokens = dict(FALLBACK)
    if not path.is_file():
        print(f"warning: {path} not found, using fallback palette", file=sys.stderr)
        return tokens
    for name, value in re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})", path.read_text()):
        tokens[name.replace("_", "-")] = value.lower()
    return tokens


def adjust(hex_color: str, hue=None, sat=None, light=None, dlight=0.0) -> str:
    """Hex colour with HSL hue/sat/lightness set or shifted by dlight."""
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if hue is not None:
        h = hue / 360
    if sat is not None:
        s = sat
    l = light if light is not None else min(0.95, max(0.05, l + dlight))
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return "#{:02x}{:02x}{:02x}".format(*(round(c * 255) for c in (r, g, b)))


def scale(hex_color: str, factor: float) -> str:
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return "#{:02x}{:02x}{:02x}".format(*(round(c * factor) for c in (r, g, b)))


def channels(hex_color: str) -> str:
    return ", ".join(str(round(int(hex_color[i:i + 2], 16) / 255, 3)) for i in (1, 3, 5))


def build_palette(t: dict[str, str]) -> dict[str, str]:
    def tok(name: str) -> str:
        return t[name].lstrip("#")

    p = {
        "primary": tok("primary"), "on_primary": tok("on-primary"),
        "primary_container": tok("primary-container"), "tertiary": tok("tertiary"),
        "on_tertiary": tok("on-tertiary"), "error": tok("error"),
        "error_container": tok("error-container"), "surface": tok("surface"),
        "container": tok("surface-container"),
    }
    p["success"] = adjust("#" + p["tertiary"], hue=140, sat=0.55, light=0.62).lstrip("#")
    p["success_light"] = adjust("#" + p["success"], dlight=0.08).lstrip("#")
    p["danger"] = adjust("#" + p["error"], hue=8, sat=0.85, light=0.62).lstrip("#")
    p["danger_hover"] = adjust("#" + p["danger"], dlight=0.04).lstrip("#")
    p["deep_red_hover"] = adjust("#" + p["error_container"], dlight=0.08).lstrip("#")
    p["primary_hover"] = adjust("#" + p["primary"], dlight=0.06).lstrip("#")
    p["primary_active"] = adjust("#" + p["primary"], dlight=-0.07).lstrip("#")
    p["container_hover"] = adjust("#" + p["primary_container"], dlight=0.05).lstrip("#")
    p["container_hover2"] = adjust("#" + p["primary_container"], dlight=0.10).lstrip("#")
    p["tertiary_light"] = adjust("#" + p["tertiary"], dlight=0.12).lstrip("#")
    return p


def css_map(t: dict[str, str], p: dict[str, str]) -> dict[str, str]:
    def tok(name: str) -> str:
        return t[name].lstrip("#")

    return {
        # neutrals: surfaces and text
        "ffffff": tok("on-surface"), "e6e6e6": tok("on-surface-variant"),
        "000000": tok("surface"), "1c1c1e": tok("surface"),
        "16171c": tok("surface-container-lowest"), "242426": tok("surface-container-low"),
        "2c2c2e": tok("surface-container"), "3a3a3c": tok("surface-container-high"),
        "48484a": tok("surface-container-highest"), "4a4a4e": tok("surface-container-highest"),
        "4a4a4d": tok("surface-container-highest"), "4a4a4c": tok("surface-container-highest"),
        "5a5a5e": tok("surface-variant"),
        # greens (success / call / ok), derived from tertiary
        "30d158": p["success"], "34c759": p["success"], "67d582": p["success"],
        "6fe08f": p["success_light"], "64dc82": p["success_light"],
        # reds (error / recording / danger), derived from error
        "ff453a": p["danger"], "ff6961": p["danger"], "ff7369": p["danger"],
        "ff5f55": p["danger_hover"], "ff968d": tok("error"), "ff9f92": tok("error"),
        "d61f2d": tok("error-container"), "e02a37": tok("error-container"),
        "e13340": p["deep_red_hover"],
        # oranges / ambers (warm / warning / risk) -> primary-container / primary
        "ff9f0a": p["primary_container"], "ffd60a": p["primary_container"],
        "ff861a": p["primary_container"], "ff902e": p["container_hover"],
        "ff9638": p["container_hover2"], "ffb340": p["primary"], "ffb748": p["primary"],
        # blues -> primary peach/green accent; indigo/purple -> tertiary
        "0a84ff": p["primary"], "3584e4": p["primary"], "1657a1": p["primary"],
        "2b95ff": p["primary_hover"], "4a90e8": p["primary_hover"],
        "226fc5": p["primary_hover"], "0071e3": p["primary_active"],
        "2a76d3": p["primary_active"], "47a3ff": p["tertiary"],
        "5e5ce6": p["tertiary"], "6e6cf0": p["tertiary_light"],
        "8cc4ff": p["tertiary"], "bf5af2": p["tertiary"], "cf83f5": p["tertiary_light"],
    }


def overrides(p: dict[str, str]) -> str:
    primary, hover, active = p["primary"], p["primary_hover"], p["primary_active"]
    on_primary, on_tertiary = p["on_primary"], p["on_tertiary"]
    r, g, b = (int(primary[i:i + 2], 16) for i in (0, 2, 4))
    return f"""
/* ── Material Isle overrides ────────────────────────────────────────────────
 * Appended by scripts/material-recolour.py. Primary accent surfaces (mapped
 * from Isle blue above) need on_primary text, not on_surface; the
 * system-accent rules above resolve to GNOME's accent colour, so pin them
 * to Material primary. The Do Not Disturb toggle is tertiary, so its
 * checked text is on_tertiary. Regenerate with the script (after resetting
 * this file to upstream) instead of editing these by hand. */

.isle-pill-accent, .isle-cal-primary,
.isle-cal-primary:hover, .isle-cal-primary:focus {{ color: #{on_primary}; }}

#isleIsland.isle-translucent .isle-pill-accent,
#isleIsland.isle-translucent .isle-card-run,
#isleIsland.isle-translucent .isle-pill-decision,
#isleIsland.isle-translucent .isle-voice-send,
#isleIsland.isle-translucent .isle-call-control:checked,
#isleIsland.isle-translucent .isle-cal-world-toggle:checked,
#isleIsland.isle-translucent .isle-dnd-toggle:checked {{ color: #{on_primary}; }}

#isleIsland.isle-accent-system .isle-pill-accent,
#isleIsland.isle-accent-system .isle-card-run,
#isleIsland.isle-accent-system .isle-pill-decision,
#isleIsland.isle-accent-system .isle-voice-send,
#isleIsland.isle-accent-system .isle-call-control:checked,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked {{
  color: #{on_primary};
  background-color: #{primary};
}}
#isleIsland.isle-accent-system .isle-pill-accent:hover,
#isleIsland.isle-accent-system .isle-card-run:hover,
#isleIsland.isle-accent-system .isle-pill-decision:hover,
#isleIsland.isle-accent-system .isle-voice-send:hover,
#isleIsland.isle-accent-system .isle-call-control:checked:hover,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked:hover,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked:hover {{ background-color: #{hover}; }}
#isleIsland.isle-accent-system .isle-pill-accent:active,
#isleIsland.isle-accent-system .isle-card-run:active,
#isleIsland.isle-accent-system .isle-pill-decision:active {{ background-color: #{active}; }}
#isleIsland.isle-accent-system .isle-entry,
#isleIsland.isle-accent-system .isle-stepper-entry {{ caret-color: #{primary}; selection-background-color: #{primary}; }}
#isleIsland.isle-accent-system .isle-entry:focus {{ box-shadow: inset 0 0 0 2px rgba({r}, {g}, {b}, 0.7) !important; }}
#isleIsland.isle-accent-system .isle-voice-entry,
#isleIsland.isle-accent-system .isle-voice-entry:focus:hover,
#isleIsland.isle-accent-system .isle-reminder-field {{ selection-background-color: rgba({r}, {g}, {b}, 0.4); }}
#isleIsland.isle-accent-system .isle-cal-accounts {{ color: #{hover}; }}

.isle-dnd-toggle:checked {{ color: #{on_tertiary}; }}
.isle-dnd-toggle:checked:hover {{ color: #{on_tertiary}; }}
#isleIsland.isle-translucent .isle-dnd-toggle:checked {{ color: #{on_tertiary}; }}
"""


REGISTERED = re.compile(r"const (\w+) = GObject\.registerClass\(")


def gtype_name(path: Path, class_name: str) -> str:
    """`MaterialIsle` + PascalCase module path + class, e.g.
    src/pages/apps.js Bar -> MaterialIsleSrcPagesAppsBar."""
    parts = path.relative_to(ROOT).with_suffix("").parts
    return "MaterialIsle" + "".join(q[:1].upper() + q[1:] for q in parts) + class_name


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
        changed = False
        for match in reversed(list(REGISTERED.finditer(text))):
            at = match.end()  # just after the opening paren
            rest = text[at:]
            if rest.startswith("{"):
                if "GTypeName:" in rest[:24]:
                    continue
                name = gtype_name(path, match.group(1))
                indent = re.match(r"\n([ \t]*)", rest)
                insert = f"\n{indent.group(1)}GTypeName: '{name}'," if indent else f"GTypeName: '{name}', "
                text = text[:at + 1] + insert + text[at + 1:]
            else:
                insert = f"{{GTypeName: '{gtype_name(path, match.group(1))}'}},"
                if not rest.startswith("\n"):
                    insert += " "
                text = text[:at] + insert + text[at:]
            changed = True
        if changed:
            path.write_text(text)
    shader = ROOT / "src/shader.js"
    text = shader.read_text()
    shader.write_text(text.replace("`IsleShader${name}`", "`MaterialIsleShader${name}`"))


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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--colors", type=Path,
                        default=Path(os.environ.get("MATERIAL_COLORS_CSS", DEFAULT_COLORS)),
                        help="Material-Gnome colors.css to read tokens from")
    args = parser.parse_args()

    tokens = load_tokens(args.colors)
    p = build_palette(tokens)
    cmap = css_map(tokens, p)
    surface, container = tokens["surface"], tokens["surface-container"]

    assign_gtype_names()

    css_path = ROOT / "stylesheet.css"
    css = css_path.read_text()
    css = re.sub(r"#([0-9a-fA-F]{6})\b",
                 lambda m: "#" + cmap.get(m.group(1).lower(), m.group(1)), css)
    if "Material Isle overrides" not in css:
        css = css.rstrip("\n") + "\n" + overrides(p)
    css_path.write_text(css)

    replace_exact(ROOT / "src/palette.js", {
        "export const WHITE = [1, 1, 1];": f"export const WHITE = rgb('{tokens['on-surface'].lstrip('#')}');",
        "rgb('30d158')": f"rgb('{p['success']}')",
        "rgb('ff453a')": f"rgb('{p['danger']}')",
        "rgb('0a84ff')": f"rgb('{tokens['tertiary'].lstrip('#')}')",
        "rgb('ff9f0a')": f"rgb('{p['primary_container']}')",
        "rgb('5e5ce6')": f"rgb('{p['primary']}')",
    })
    replace_exact(ROOT / "src/theme.js", {
        "black: {fill: [0, 0, 0, 1], solid: [0, 0, 0], edge: null, blur: null},":
            f"black: {{fill: [{channels(surface)}, 1], solid: [{channels(surface)}], edge: null, blur: null}},",
        "glass: {fill: [0.03, 0.04, 0.05, 0.22], solid: [0.12, 0.13, 0.15],":
            f"glass: {{fill: [{channels(scale(container, 0.45))}, 0.22], solid: [{channels(container)}],",
        "clear: {fill: [0.02, 0.025, 0.035, 0.07], solid: [0.12, 0.13, 0.15],":
            f"clear: {{fill: [{channels(scale(container, 0.3))}, 0.07], solid: [{channels(container)}],",
        "const DARK_GLASS = {fill: [0.02, 0.025, 0.03, 0.3], solid: [0.06, 0.07, 0.07],":
            f"const DARK_GLASS = {{fill: [{channels(scale(surface, 0.45))}, 0.3], solid: [{channels(scale(container, 0.55))}],",
    })
    print(f"Material Isle recolour applied from {args.colors} "
          f"(primary #{p['primary']}, tertiary #{p['tertiary']}).")


if __name__ == "__main__":
    main()
