// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 zickrian

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import * as Palette from '../../gnome-extension/src/palette.js';
import * as Theme from '../../gnome-extension/src/theme.js';

const hex = rgb => `#${rgb.map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const firstFill = name => /fill="(#[0-9A-Fa-f]{6})"/.exec(readFileSync(new URL(`../../gnome-extension/icons/${name}.svg`, import.meta.url), 'utf8'))[1].toUpperCase();

test('each AI is shown in the colour of its own mark', () => {
    assert.equal(hex(Palette.AI.claude), firstFill('isle-claude'));
    assert.equal(hex(Palette.AI.agy), firstFill('isle-agy'));
    assert.equal(hex(Palette.AI.codex), '#10A37F');
});

test('an AI colour stays itself on glass, where Isle\'s own signal colours are lifted', () => {
    const colors = {neutral: Palette.WHITE, good: Palette.GREEN, ...Palette.AI};
    Theme.setTheme('glass');
    try {
        assert.deepEqual(Theme.toneColor('claude', colors), Palette.AI.claude);
        assert.deepEqual(Theme.toneColor('codex', colors), Palette.AI.codex);
        assert.notDeepEqual(Theme.toneColor('good', colors), Palette.GREEN);
        // Material Isle: WHITE is on_surface (#f5ded7), not pure white, so the
        // glass lift toward white applies to the neutral tone too.
        const lifted = Palette.WHITE.map(c => c + (1 - c) * 0.25);
        assert.deepEqual(Theme.toneColor(undefined, colors), lifted);
        assert.deepEqual(Theme.toneColor('toString', colors), lifted);
    } finally {
        Theme.setTheme('black');
    }
    assert.deepEqual(Theme.toneColor('good', colors), Palette.GREEN);
});
