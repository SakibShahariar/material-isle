// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: animation-style presets (motionStyles.js).

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {MOTION_STYLES, motionStyle} from '../../gnome-extension/src/motionStyles.js';

test('the isle preset is upstream tuning, unchanged', () => {
    // spring.js's ISLAND/GENTLE (that module needs Clutter, so pin the numbers here).
    assert.deepEqual(MOTION_STYLES.isle.size, {stiffness: 155, damping: 18});
    assert.deepEqual(MOTION_STYLES.isle.gentle, {stiffness: 155, damping: 25});
    assert.equal(MOTION_STYLES.isle.shine, false);
});

test('every preset has size and gentle springs', () => {
    for (const [name, style] of Object.entries(MOTION_STYLES)) {
        assert.ok(style.size.stiffness > 0 && style.size.damping > 0, name);
        assert.ok(style.gentle.stiffness > 0 && style.gentle.damping > 0, name);
        assert.equal(typeof style.shine, 'boolean', name);
    }
});

test('unknown or unset styles fall back to isle', () => {
    assert.equal(motionStyle(null), MOTION_STYLES.isle);
    assert.equal(motionStyle({get_string: () => 'nope'}), MOTION_STYLES.isle);
    assert.equal(motionStyle({get_string: () => 'fluid'}), MOTION_STYLES.fluid);
});
