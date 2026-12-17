// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: OTP extraction from phone notifications (otp.js),
// cases ported from Notchbar's nested t_otp.sh. Codes here are fixtures.

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import {extractOtp, isGsconnect} from '../../gnome-extension/src/otp.js';

test('extracts one-time codes beside an OTP keyword', () => {
    assert.equal(extractOtp('AX-HDFCBK: 482913 is your OTP for login. Do not share it.'), '482913');
    assert.equal(extractOtp('Bank: Your verification code is 739-201'), '739201');
    assert.equal(extractOtp('G-512834 is your Google verification code.'), '512834');
    assert.equal(extractOtp('Your one-time passcode: 204816'), '204816');
    assert.equal(extractOtp('Use 8812 as your PIN'), '8812');
    assert.equal(extractOtp('code 12345678'), '12345678');
});

test('ignores amounts, bare numbers and overlong digit runs', () => {
    assert.equal(extractOtp('Rs 4500 debited. OTP 6071 for txn. Not you? Call 18001234567'), '6071');
    assert.equal(extractOtp('$2000 sent. Verify with 3311'), '3311');
    assert.equal(extractOtp('Meeting moved to 1530 in room 4021'), null);
    assert.equal(extractOtp('Total 12500.50 due'), null);
    assert.equal(extractOtp('Your code: 123456789'), null);
    assert.equal(extractOtp(''), null);
    assert.equal(extractOtp(null), null);
});

test('the controller copy action uses the peek callback shape', () => {
    const controller = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../gnome-extension/src/controller.js'), 'utf8');
    assert.ok(controller.includes("label: 'Copy code', primary: true, callback:"));
    assert.ok(!controller.includes("label: 'Copy code', primary: true, activate:"));
});

test('the prompt entry uses St.PasswordEntry (no password_char on St.Entry in GNOME 51)', () => {
    const peek = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../gnome-extension/src/peek.js'), 'utf8');
    assert.ok(peek.includes('new St.PasswordEntry({'));
    assert.ok(!peek.includes('password_char'));
    assert.ok(peek.includes("this._promptEntry.clutter_text.connect('activate'"));
});

test('only GSConnect sources count as phone notifications', () => {
    assert.ok(isGsconnect({_appId: 'org.gnome.Shell.Extensions.GSConnect'}));
    assert.ok(isGsconnect({policy: {id: 'org.gnome.Shell.Extensions.GSConnect'}}));
    assert.ok(!isGsconnect({_appId: 'org.example.OtherApp'}));
    assert.ok(!isGsconnect(null));
    assert.ok(!isGsconnect(undefined));
});
