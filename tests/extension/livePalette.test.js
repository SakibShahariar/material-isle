// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: the live Matugen palette derivation and stylesheet
// recolour (livePalette.js), plus the in-place JS recolour hooks.

import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import {derivePalette, parseTokens, recolorStylesheet, upstreamColorMap} from '../../gnome-extension/src/livePalette.js';
import * as Palette from '../../gnome-extension/src/palette.js';
import * as Theme from '../../gnome-extension/src/theme.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../gnome-extension');

// A colors.css in the shape Matugen writes today.
const COLORS = `
:root {
  --primary: #b4d087;
  --on_primary: #223600;
  --primary_container: #374d13;
  --tertiary: #a0d0ca;
  --on_tertiary: #003733;
  --error: #ffb4ab;
  --error_container: #93000a;
  --surface: #12140e;
  --surface_container_lowest: #0c0e08;
  --surface_container_low: #171a12;
  --surface_container: #1e2019;
  --surface_container_high: #292b23;
  --surface_container_highest: #33362e;
  --surface_variant: #45483d;
  --on_surface: #e2e3d8;
  --on_surface_variant: #c5c8b9;
  --outline_variant: #444652;
  --secondary_container: #3f476a;
  --on_secondary_container: #dee2ff;
  --on_error_container: #ffdad6;
  --on_primary_container: #332200;
}
`;

test('parseTokens reads colors.css and rejects an incomplete palette', () => {
    const tokens = parseTokens(COLORS);
    assert.equal(tokens.primary, '#b4d087');
    assert.equal(tokens.surface_container_high, '#292b23');
    assert.equal(parseTokens(COLORS.replace('--primary_container: #374d13;', '')), null);
    assert.equal(parseTokens(''), null);
    assert.equal(parseTokens(null), null);
});

test('derivePalette passes tokens through and derives the semantic hues', () => {
    const p = derivePalette(parseTokens(COLORS));
    assert.equal(p.primary, 'b4d087');
    assert.equal(p.onSurface, 'e2e3d8');
    assert.equal(p.surfaceContainer, '1e2019');
    // Success is tertiary rotated to green; danger is error pushed to coral:
    // both fully saturated, neither equal to its token.
    assert.notEqual(p.success, p.tertiary);
    assert.notEqual(p.danger, p.error);
    assert.match(p.success, /^[0-9a-f]{6}$/);
    assert.match(p.danger, /^[0-9a-f]{6}$/);
    assert.notEqual(p.primaryHover, p.primary);
    assert.notEqual(p.primaryActive, p.primary);
});

test('the notch top bar rules are added only when asked', () => {
    const palette = derivePalette(parseTokens(COLORS));
    const plain = recolorStylesheet('', palette);
    const notched = recolorStylesheet('', palette, {notchTopBar: true});
    assert.ok(!plain.includes('#panel#panel .panel-button'));
    assert.ok(notched.includes('#panel#panel .panel-button'));
    assert.ok(notched.includes('border-radius: 0 0 14px 14px !important;'));
});

test('every hex in the shipped stylesheet has a live mapping', () => {
    const css = readFileSync(resolve(root, 'stylesheet.css'), 'utf8');
    const map = upstreamColorMap(derivePalette(parseTokens(COLORS)));
    const hexes = new Set([...css.matchAll(/#([0-9a-fA-F]{6})\b/g)].map(m => m[1].toLowerCase()));
    for (const hex of hexes)
        assert.ok(map.has(hex), `stylesheet hex #${hex} has no live-palette mapping`);
});

test('recolorStylesheet recolours, boosts specificity and appends overrides once', () => {
    const palette = derivePalette(parseTokens(COLORS));
    const css = '#isleIsland .isle-x { background-color: #1c1c1e; color: #ffffff; }\n' +
        '.isle-pill-accent { background-color: #0a84ff; }\n' +
        '.isle-y { color: rgba(255, 255, 255, 0.5); background-color: rgba(0, 0, 0, 0.4); }\n' +
        '.isle-z { color: rgba(10, 132, 255, 0.5); background-color: rgb(100, 220, 130); }\n';
    const out = recolorStylesheet(css, palette);
    assert.ok(out.includes('#12140e')); // surface
    assert.ok(out.includes('#e2e3d8')); // on_surface
    assert.ok(out.includes('#b4d087')); // primary
    assert.ok(!out.includes('#1c1c1e'));
    assert.ok(out.includes('#isleIsland#isleIsland .isle-x.isle-x'));
    assert.ok(out.includes('.isle-pill-accent.isle-pill-accent'));
    assert.equal(out.split('Material Isle overrides').length - 1, 1);
    assert.ok(out.includes('#223600')); // on_primary text on accent surfaces
    // Calendar accents are primary, not danger red (today's fill included).
    assert.ok(out.includes('background-color: #b4d087; color: #223600'));
    // Notification glyph tile matches the enlarged badge icons (32px).
    assert.ok(out.includes('.isle-notification-glyph.isle-notification-glyph { width: 32px; height: 32px;'));
    // Notification rows and peeks are scaled up with the badges.
    assert.ok(out.includes('.isle-notification-title.isle-notification-title { font-size: 15px; }'));
    assert.ok(out.includes('.isle-peek-icon.isle-peek-icon { width: 42px; height: 42px;'));
    assert.ok(out.includes('color: #b4d087; }'));
    // Compact clock/date/meridiem match the panel capsules' 10pt bold.
    assert.ok(out.includes('#isleIsland#isleIsland .isle-compact-date.isle-compact-date'));
    assert.ok(out.includes('#isleIsland#isleIsland.isle-translucent.isle-translucent .isle-compact-date.isle-compact-date'));
    assert.ok(out.includes('#isleIsland#isleIsland .isle-compact-weather.isle-compact-weather'));
    assert.ok(out.includes('rgba(180, 208, 135, 0.85)'));
    assert.ok(out.includes('font-size: 10pt; font-weight: 700; }'));
    // Alpha whites tint to on-surface; alpha blacks (shadows) stay black.
    assert.ok(out.includes('rgba(226, 227, 216, 0.5)'));
    assert.ok(out.includes('rgba(0, 0, 0, 0.4)'));
    assert.ok(!out.includes('rgba(255, 255, 255,'));
    // rgb()/rgba() forms map their base colour and keep the alpha.
    assert.ok(out.includes('rgba(180, 208, 135, 0.5)'));
    assert.ok(!out.includes('rgba(10, 132, 255,'));
    assert.ok(!out.includes('rgb(100, 220, 130)'));
    // Material components: primary sliders/switch, secondary-container segments.
    assert.ok(out.includes('.isle-slider-fill.isle-slider-fill { background-color: #b4d087; }'));
    assert.ok(out.includes('#isleIsland#isleIsland .isle-segment.isle-segment:checked'));
    assert.ok(out.includes('.isle-tab.isle-tab:checked'));
    assert.ok(out.includes('background-color: #3f476a; color: #dee2ff;'));
    assert.ok(out.includes('.isle-start-pill.isle-start-pill'));
    assert.ok(out.includes('.isle-level-fill.isle-level-fill, .isle-system-fill.isle-system-fill { background-color: #b4d087; }'));
    // Notifications: surface-high rows, secondary glyph tile/actions.
    assert.ok(out.includes('background-color: rgba(41, 43, 35, 0.85)'));
    assert.ok(out.includes('.isle-notification-glyph.isle-notification-glyph { background-color: #b4d087; color: #223600; }'));
    assert.ok(out.includes('border-left-color: #b4d087'));
    assert.ok(out.includes('.isle-peek-title.isle-peek-title { color: #b4d087; }'));
    assert.ok(out.includes('.isle-notification-time.isle-notification-time { color: #b4d087;'));
    // The unseen dot is the pill's accent, not upstream white.
    assert.ok(out.includes('.isle-unseen-dot.isle-unseen-dot { background-color: #b4d087; }'));
});

test('no St.BoxLayout constructor uses the removed spacing property (GNOME 51)', () => {
    const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(e =>
        e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []);
    for (const file of walk(resolve(root, 'src'))) {
        const text = readFileSync(file, 'utf8');
        assert.ok(!/St\.BoxLayout\(\{[^}]*\bspacing\s*:/.test(text), file);
    }
});

test('setPalette recolours the signal arrays in place', () => {
    const green = Palette.GREEN;
    const palette = derivePalette(parseTokens(COLORS));
    Palette.setPalette(palette);
    assert.equal(Palette.GREEN, green); // same array, holders see the new values
    const expect = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    assert.deepEqual(Palette.WHITE, expect('#' + palette.onSurface));
    assert.deepEqual(Palette.GREEN, expect('#' + palette.success));
    assert.deepEqual(Palette.INDIGO, expect('#' + palette.primary));
    // The whole palette is readable by pages that draw their own colours (the wallpaper ring).
    assert.equal(Palette.live.primary, palette.primary);
    // Restore upstream Isle's colours for later tests in this process.
    Palette.setPalette({
        onSurface: 'ffffff', success: '30d158', danger: 'ff453a',
        tertiary: '0a84ff', primaryContainer: 'ff9f0a', primary: '5e5ce6',
    });
    assert.deepEqual(Palette.GREEN, expect('#30d158'));
});

test('setSurfaces recolours the drawn fills in place', () => {
    Theme.setTheme('black');
    assert.deepEqual(Theme.fill(), [0, 0, 0, 1]);
    Theme.setSurfaces('#12140e', '#1e2019', '#abd0ad');
    const [r, g, b, a] = Theme.fill();
    assert.equal(a, 1);
    assert.ok(Math.abs(r - 0x12 / 255) < 0.01 && Math.abs(g - 0x14 / 255) < 0.01 && Math.abs(b - 0x0e / 255) < 0.01);
    // Glass is mostly-opaque surface-container with a primary rim, like the
    // theme's panel capsules, not transparent wallpaper.
    Theme.setTheme('glass');
    assert.deepEqual(Theme.solid().map(v => Math.round(v * 255)), [0x1e, 0x20, 0x19]);
    assert.equal(Theme.fill()[3], 0.88);
    assert.deepEqual(Theme.edge().color.map(v => Math.round(v * 255)), [0xab, 0xd0, 0xad]);
    assert.deepEqual([Theme.edge().top, Theme.edge().bottom], [0.45, 0.35]);
    // Restore upstream's black fills.
    Theme.setSurfaces('#000000', '#000000', '#ffffff');
    Theme.setTheme('black');
    assert.deepEqual(Theme.fill(), [0, 0, 0, 1]);
});
