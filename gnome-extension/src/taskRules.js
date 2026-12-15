// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: pure rules for terminal task alerts (taskWatch.js
// owns the D-Bus service; the controller owns the alerts).

export const MAX_TASKS = 16;
export const MAX_ID_LEN = 64;
export const MAX_COMMAND_LEN = 200;
export const MAX_FINISHED_MEMORY = 64;
export const SUCCESS_SHOW_MS = 4000;
export const FAILURE_SHOW_MS = 8000;

/** A task id from a shell hook: a non-empty string of bounded length. */
export function validTaskId(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LEN;
}

/** A progress fraction from a client, clamped to 0..1, or null when not a number. */
export function clampProgress(fraction) {
    return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : null;
}

/** Whether a finished task ran long enough to flash (its real duration, or ours as fallback). */
export function shouldFlash(durationSec, ourSec, thresholdSec) {
    const duration = Number.isFinite(durationSec) && durationSec >= 0 ? durationSec : ourSec;
    return Number.isFinite(duration) && duration >= thresholdSec;
}

/** Seconds as `m:ss`, or `h:mm:ss` past an hour. */
export function formatElapsed(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    const mm = h ? String(m).padStart(2, '0') : String(m);
    return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}
