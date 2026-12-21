// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: wallpaper page rules (wallpaperRules.js).

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import {isWallpaperImage, stepIndex, thumbKey} from '../../gnome-extension/src/wallpaperRules.js';

test('the wallpaper page does not use methods GNOME 51 dropped', () => {
    // change_style_class_name went in GNOME 44: add/remove_style_class_name instead.
    const page = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),
        '../../gnome-extension/src/pages/theme.js'), 'utf8');
    assert.ok(!/\.change_style_class_name\(/.test(page));
});

test('a preview cache name is stable per path and modification time', () => {
    assert.equal(thumbKey('/a/b.png', 1700), thumbKey('/a/b.png', 1700));
    assert.notEqual(thumbKey('/a/b.png', 1700), thumbKey('/a/b.png', 1701));
    assert.notEqual(thumbKey('/a/b.png', 1700), thumbKey('/a/c.png', 1700));
    assert.match(thumbKey('/a/b.png', 0), /^[0-9a-f]+-[0-9a-f]+$/);
});

test('keyboard steps wrap round the cards', () => {
    assert.equal(stepIndex(0, 1, 5), 1);
    assert.equal(stepIndex(4, 1, 5), 0);
    assert.equal(stepIndex(0, -1, 5), 4);
    assert.equal(stepIndex(2, -3, 5), 4);
    assert.equal(stepIndex(0, 1, 0), 0);
});

test('only still image types are listed', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff'])
        assert.ok(isWallpaperImage(type), type);
    for (const type of ['image/svg+xml', 'video/mp4', 'text/plain', '', null, undefined])
        assert.ok(!isWallpaperImage(type), String(type));
});
