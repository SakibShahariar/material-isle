// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: every page has the schema behind it and a shortcut
// where the controller binds one. (A new page without its `shortcut-<page>`
// key made the Settings window fail to open.)

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../gnome-extension');
const read = path => readFileSync(resolve(root, path), 'utf8');
const expanded = read('src/expanded.js');
const controller = read('src/controller.js');
const schema = read('schemas/org.gnome.shell.extensions.material-isle.gschema.xml');

/** The pages' names from TABS (each `name: {icon...}` entry), the one list of pages. */
const tabs = [...expanded.match(/export const TABS = \{([\s\S]*?)\n\};/)[1]
    .matchAll(/^\s{4}([a-z-]+): \{/gm)].map(m => m[1]);
const settingsKeys = new Set([...schema.matchAll(/<key name="([^"]+)"/g)].map(m => m[1]));

test('every page has its shortcut key in the schema', () => {
    assert.ok(tabs.includes('theme') && tabs.includes('mixer'));
    // Home is the island's own; a call's tab only exists during a call.
    for (const page of tabs.filter(name => name !== 'home' && name !== 'call'))
        assert.ok(settingsKeys.has(`shortcut-${page}`), `shortcut-${page} in the schema`);
});

test('the controller binds a shortcut for every page but Home and Call', () => {
    const bound = controller
        .match(/const SHORTCUT_PAGES = \[([\s\S]*?)\];/)[1]
        .matchAll(/'([a-z-]+)'/g);
    assert.deepEqual([...bound].map(m => m[1]).sort(), tabs.filter(p => p !== 'home' && p !== 'call').sort());
});
