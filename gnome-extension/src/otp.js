// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar
//
// Material Isle fork, adapted from Notchbar's providers/otp.js: one-time
// codes in phone notifications mirrored by GSConnect, extracted for a
// tap-to-copy peek. Pure functions only (no GI imports): the controller
// owns the clipboard and timers. Codes are never logged.

const GSCONNECT_APP_ID = 'org.gnome.Shell.Extensions.GSConnect';

const KEYWORD_RE = /\b(otp|one[\s-]?time|pass\s?code|verification|verify|code|pin|2fa|auth(?:entication)?|login|sign[\s-]?in)\b/gi;
// 4–8 digits not touching other digits or a decimal part; or a 3+3 code split by space/hyphen.
const CANDIDATE_RE = /(?<![\d.,])(\d{3})[ -](\d{3})(?![\d])|(?<![\d.,])(\d{4,8})(?![\d]|[.,]\d)/g;
// Amounts like "Rs 4500", "₹ 1200", "$2000", "INR 999" are not codes.
const CURRENCY_BEFORE_RE = /(?:rs\.?|inr|usd|eur|₹|\$|€|£)\s*$/i;

/** Whether a notification source is GSConnect's (phone mirroring) — the only origin trusted with codes. */
export function isGsconnect(source) {
    return Boolean(source) && (source._appId === GSCONNECT_APP_ID || source.policy?.id === GSCONNECT_APP_ID);
}

/** The most likely one-time code in `text`, or null. Requires an OTP-ish keyword and picks the candidate closest to one. */
export function extractOtp(text) {
    if (!text)
        return null;
    const keywords = [...text.matchAll(KEYWORD_RE)].map(m => m.index);
    if (keywords.length === 0)
        return null;

    let best = null, bestDist = Infinity;
    for (const m of text.matchAll(CANDIDATE_RE)) {
        if (CURRENCY_BEFORE_RE.test(text.slice(Math.max(0, m.index - 5), m.index)))
            continue;
        const code = m[3] ?? `${m[1]}${m[2]}`;
        const dist = Math.min(...keywords.map(k => Math.abs(k - m.index)));
        if (dist < bestDist) {
            best = code;
            bestDist = dist;
        }
    }
    return best;
}
