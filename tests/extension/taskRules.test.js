// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: terminal task rules (taskRules.js).

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {clampProgress, formatElapsed, shouldFlash, validTaskId} from '../../gnome-extension/src/taskRules.js';

test('task ids are bounded non-empty strings', () => {
    assert.ok(validTaskId('1234-5'));
    assert.ok(!validTaskId(''));
    assert.ok(!validTaskId(null));
    assert.ok(!validTaskId('x'.repeat(65)));
    assert.ok(validTaskId('x'.repeat(64)));
});

test('progress clamps to 0..1 or is null', () => {
    assert.equal(clampProgress(0.5), 0.5);
    assert.equal(clampProgress(2), 1);
    assert.equal(clampProgress(-1), 0);
    assert.equal(clampProgress(NaN), null);
    assert.equal(clampProgress('0.5'), null);
});

test('a finish flashes only at or past the threshold, preferring the caller duration', () => {
    assert.ok(shouldFlash(10, 3, 10));
    assert.ok(!shouldFlash(9.9, 3, 10));
    assert.ok(shouldFlash(null, 12, 10));
    assert.ok(!shouldFlash(-1, 5, 10));
    assert.ok(!shouldFlash(undefined, undefined, 10));
});

test('elapsed formats as m:ss, then h:mm:ss', () => {
    assert.equal(formatElapsed(0), '0:00');
    assert.equal(formatElapsed(65), '1:05');
    assert.equal(formatElapsed(3599), '59:59');
    assert.equal(formatElapsed(3661), '1:01:01');
    assert.equal(formatElapsed(-3), '0:00');
});
