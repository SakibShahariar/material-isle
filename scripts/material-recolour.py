#!/usr/bin/env python3
"""Material Isle's one remaining build-time fixup: explicit GTypeNames.

Colours are runtime now (src/livePalette.js + src/liveTheme.js follow the
live Matugen colors.css), so this script no longer bakes palettes. It only
ensures every GObject.registerClass site carries a MaterialIsle-specific
GTypeName, for the reason in assign_gtype_names. Re-run after merging
upstream when new registered classes appear (idempotent: sites that
already carry a GTypeName are skipped).
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "gnome-extension"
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
    not sensible: shared CSS ids and one daemon).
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
            print(f"gnome-extension/{path.relative_to(ROOT)}: GTypeNames assigned")
    shader = ROOT / "src/shader.js"
    text = shader.read_text()
    shader.write_text(text.replace("`IsleShader${name}`", "`MaterialIsleShader${name}`"))


def main() -> None:
    assign_gtype_names()
    print("Material Isle GTypeNames ok. Colours are runtime (livePalette.js).")


if __name__ == "__main__":
    main()
