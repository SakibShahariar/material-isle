// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: the live Matugen palette. Pure functions only (no GI
// imports, so node tests can use them): parse Material-Gnome's colors.css,
// derive the fork's palette from its tokens, and rewrite upstream Isle's
// stylesheet hexes to it. liveTheme.js feeds this from a file watcher;
// without it (no colors.css) the shipped upstream colours stand.

// Tokens the derivation needs, as named in colors.css (underscores).
export const REQUIRED_TOKENS = [
    'primary', 'on_primary', 'primary_container', 'tertiary', 'on_tertiary',
    'secondary_container', 'on_secondary_container',
    'error', 'error_container', 'on_error_container', 'on_primary_container', 'surface', 'surface_container_lowest',
    'surface_container_low', 'surface_container', 'surface_container_high',
    'surface_container_highest', 'surface_variant', 'on_surface', 'on_surface_variant',
    'outline_variant',
];

/** `--name: #rrggbb;` pairs from colors.css text, or null when a required token is missing. */
export function parseTokens(text) {
    if (!text)
        return null;
    const found = {};
    for (const m of text.matchAll(/--([a-z_]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g))
        found[m[1]] = m[2].toLowerCase();
    return REQUIRED_TOKENS.every(name => found[name]) ? found : null;
}

const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** `hex` with HSL hue (degrees) / saturation / lightness (0..1) set, or lightness shifted by dlight. */
export function adjust(hex, {hue = null, sat = null, light = null, dlight = 0} = {}) {
    let [r, g, b] = rgbOf(hex).map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l0 = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l0 > 0.5 ? d / (2 - max - min) : d / (max + min);
        h = max === r ? (g - b) / d + (g < b ? 6 : 0)
            : max === g ? (b - r) / d + 2
            : (r - g) / d + 4;
        h *= 60;
    }
    if (hue !== null)
        h = hue;
    if (sat !== null)
        s = sat;
    const l = light !== null ? light : Math.min(0.95, Math.max(0.05, l0 + dlight));
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(h / 60 % 2 - 1));
    const m = l - c / 2;
    const sector = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
    return '#' + sector.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

/** The fork's named palette (hexes without `#`) derived from colors.css tokens. */
export function derivePalette(tokens) {
    const t = name => tokens[name].slice(1);
    const success = adjust(tokens.tertiary, {hue: 140, sat: 0.55, light: 0.62}).slice(1);
    const danger = adjust(tokens.error, {hue: 8, sat: 0.85, light: 0.62}).slice(1);
    return {
        primary: t('primary'), onPrimary: t('on_primary'),
        primaryContainer: t('primary_container'), tertiary: t('tertiary'),
        onTertiary: t('on_tertiary'), error: t('error'), errorContainer: t('error_container'),
        surface: t('surface'), surfaceLowest: t('surface_container_lowest'),
        surfaceLow: t('surface_container_low'), surfaceContainer: t('surface_container'),
        surfaceHigh: t('surface_container_high'), surfaceHighest: t('surface_container_highest'),
        surfaceVariant: t('surface_variant'), onSurface: t('on_surface'),
        onSurfaceVariant: t('on_surface_variant'), outlineVariant: t('outline_variant'),
        secondaryContainer: t('secondary_container'),
        onSecondaryContainer: t('on_secondary_container'),
        onErrorContainer: t('on_error_container'), onPrimaryContainer: t('on_primary_container'),
        success, successLight: adjust('#' + success, {dlight: 0.08}).slice(1),
        danger, dangerHover: adjust('#' + danger, {dlight: 0.04}).slice(1),
        deepRedHover: adjust(tokens.error_container, {dlight: 0.08}).slice(1),
        primaryHover: adjust(tokens.primary, {dlight: 0.06}).slice(1),
        primaryActive: adjust(tokens.primary, {dlight: -0.07}).slice(1),
        containerHover: adjust(tokens.primary_container, {dlight: 0.05}).slice(1),
        containerHover2: adjust(tokens.primary_container, {dlight: 0.1}).slice(1),
        tertiaryLight: adjust(tokens.tertiary, {dlight: 0.12}).slice(1),
    };
}

/** Upstream Isle hex (no `#`, lowercase) -> derived palette name. */
export function upstreamColorMap(p) {
    return new Map(Object.entries({
        'ffffff': p.onSurface, 'e6e6e6': p.onSurfaceVariant, '000000': p.surface,
        '1c1c1e': p.surface, '16171c': p.surfaceLowest, '242426': p.surfaceLow,
        '2c2c2e': p.surfaceContainer, '3a3a3c': p.surfaceHigh,
        '48484a': p.surfaceHighest, '4a4a4e': p.surfaceHighest,
        '4a4a4d': p.surfaceHighest, '4a4a4c': p.surfaceHighest, '5a5a5e': p.surfaceVariant,
        '30d158': p.success, '34c759': p.success, '67d582': p.success,
        '6fe08f': p.successLight, '64dc82': p.successLight,
        'ff453a': p.danger, 'ff6961': p.danger, 'ff7369': p.danger,
        'ff5f55': p.dangerHover, 'ff968d': p.error, 'ff9f92': p.error,
        'd61f2d': p.errorContainer, 'e02a37': p.errorContainer, 'e13340': p.deepRedHover,
        'ff9f0a': p.primaryContainer, 'ffd60a': p.primaryContainer, 'ff861a': p.primaryContainer,
        'ff902e': p.containerHover, 'ff9638': p.containerHover2,
        'ffb340': p.primary, 'ffb748': p.primary,
        '0a84ff': p.primary, '3584e4': p.primary, '1657a1': p.primary,
        '2b95ff': p.primaryHover, '4a90e8': p.primaryHover, '226fc5': p.primaryHover,
        '0071e3': p.primaryActive, '2a76d3': p.primaryActive, '47a3ff': p.tertiary,
        '5e5ce6': p.tertiary, '6e6cf0': p.tertiaryLight, '8cc4ff': p.tertiary,
        'bf5af2': p.tertiary, 'cf83f5': p.tertiaryLight,
    }));
}

/** Rules pinning accent surfaces to Material primary (with on_primary text) where
 * the upstream sheet uses its own blue or GNOME's `-st-accent-color`. */
export function overridesCss(p, {notchTopBar = false} = {}) {
    const [r, g, b] = rgbOf('#' + p.primary);
    const [orr, og, ob] = rgbOf('#' + p.outlineVariant);
    const [shr, shg, shb] = rgbOf('#' + p.surfaceHigh);
    const [xhr, xhg, xhb] = rgbOf('#' + p.surfaceHighest);
    // The sheet has variant rules for most components (translucent / glass-mid /
    // glass-dark) that tie the boosted override on specificity and win by
    // carrying one more class: mirror each override under the same variants so
    // it ties too and wins by order (the overrides come last).
    const mirror = (selector, body) => ['#isleIsland.isle-translucent ', '#isleIsland.isle-glass-mid ',
        '#isleIsland.isle-glass-dark '].map(variant => `${variant}${selector} { ${body} }`).join('\n');
    const accent = `
.isle-pill-accent, .isle-cal-primary,
.isle-cal-primary:hover, .isle-cal-primary:focus { color: #${p.onPrimary}; }

#isleIsland.isle-translucent .isle-pill-accent,
#isleIsland.isle-translucent .isle-card-run,
#isleIsland.isle-translucent .isle-pill-decision,
#isleIsland.isle-translucent .isle-voice-send,
#isleIsland.isle-translucent .isle-call-control:checked,
#isleIsland.isle-translucent .isle-cal-world-toggle:checked,
#isleIsland.isle-translucent .isle-dnd-toggle:checked { color: #${p.onPrimary}; }

#isleIsland.isle-accent-system .isle-pill-accent,
#isleIsland.isle-accent-system .isle-card-run,
#isleIsland.isle-accent-system .isle-pill-decision,
#isleIsland.isle-accent-system .isle-voice-send,
#isleIsland.isle-accent-system .isle-call-control:checked,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked {
  color: #${p.onPrimary};
  background-color: #${p.primary};
}
#isleIsland.isle-accent-system .isle-pill-accent:hover,
#isleIsland.isle-accent-system .isle-card-run:hover,
#isleIsland.isle-accent-system .isle-pill-decision:hover,
#isleIsland.isle-accent-system .isle-voice-send:hover,
#isleIsland.isle-accent-system .isle-call-control:checked:hover,
#isleIsland.isle-accent-system .isle-cal-world-toggle:checked:hover,
#isleIsland.isle-accent-system .isle-dnd-toggle:checked:hover { background-color: #${p.primaryHover}; }
#isleIsland.isle-accent-system .isle-pill-accent:active,
#isleIsland.isle-accent-system .isle-card-run:active,
#isleIsland.isle-accent-system .isle-pill-decision:active { background-color: #${p.primaryActive}; }
#isleIsland.isle-accent-system .isle-entry,
#isleIsland.isle-accent-system .isle-stepper-entry { caret-color: #${p.primary}; selection-background-color: #${p.primary}; }
#isleIsland.isle-accent-system .isle-entry:focus { box-shadow: inset 0 0 0 2px rgba(${r}, ${g}, ${b}, 0.7) !important; }
#isleIsland.isle-accent-system .isle-voice-entry,
#isleIsland.isle-accent-system .isle-voice-entry:focus:hover,
#isleIsland.isle-accent-system .isle-reminder-field { selection-background-color: rgba(${r}, ${g}, ${b}, 0.4); }
#isleIsland.isle-accent-system .isle-cal-accounts { color: #${p.primaryHover}; }

#isleIsland .isle-compact-clock, #isleIsland .isle-header-time,
#isleIsland.isle-translucent .isle-compact-clock, #isleIsland.isle-translucent .isle-header-time { color: #${p.primary}; }
#isleIsland .isle-compact-date, #isleIsland.isle-translucent .isle-compact-date { color: rgba(${r}, ${g}, ${b}, 0.72); }
#isleIsland .isle-compact-meridiem, #isleIsland .isle-header-meridiem,
#isleIsland.isle-translucent .isle-compact-meridiem, #isleIsland.isle-translucent .isle-header-meridiem { color: rgba(${r}, ${g}, ${b}, 0.85); }
#isleIsland .isle-compact-clock, #isleIsland.isle-translucent .isle-compact-clock { font-size: 10pt; font-weight: 700; }
#isleIsland .isle-compact-date, #isleIsland.isle-translucent .isle-compact-date { font-size: 10pt; font-weight: 600; }
#isleIsland .isle-compact-meridiem, #isleIsland.isle-translucent .isle-compact-meridiem { font-size: 8pt; font-weight: 600; }
#isleIsland .isle-compact-weather, #isleIsland .isle-compact-weather-icon { color: rgba(${r}, ${g}, ${b}, 0.85); }
.isle-notification-glyph { width: 32px; height: 32px; border-radius: 8px; }
.isle-notification { padding: 10px 12px; spacing: 12px; }
.isle-notification-title { font-size: 15px; }
.isle-notification-body { font-size: 14px; }
.isle-notification-time { font-size: 13px; }
.isle-notification-action { font-size: 12px; padding: 4px 12px; }
.isle-peek-icon { width: 42px; height: 42px; border-radius: 21px; }
.isle-peek-ring-badge { width: 29px; height: 29px; border-radius: 15px; }
.isle-peek-title { font-size: 16px; }
.isle-peek-subtitle { font-size: 13px; }
.isle-peek-status { font-size: 13px; }

/* Calendar accents are primary, not danger red: month name, current day, today. */
.isle-cal-month-name { color: #${p.primary}; }
.isle-cal-day.current-day { color: #${p.primary}; }
.isle-cal-day.today { background-color: #${p.primary}; color: #${p.onPrimary}; }
.isle-cal-day.today:hover { background-color: #${p.primaryHover}; color: #${p.onPrimary}; }
.isle-cal-day.today .isle-cal-dot { background-color: #${p.onPrimary}; }
#isleIsland.isle-translucent .isle-cal-month-name { color: #${p.primary}; }
#isleIsland.isle-translucent .isle-cal-day.current-day { color: #${p.primary}; }
#isleIsland.isle-translucent .isle-cal-day.today { background-color: #${p.primary}; color: #${p.onPrimary}; }
#isleIsland.isle-translucent .isle-cal-day.today:hover { background-color: #${p.primaryHover}; color: #${p.onPrimary}; }

.isle-dnd-toggle:checked { background-color: #${p.primary}; color: #${p.onPrimary}; }
.isle-dnd-toggle:checked:hover { background-color: #${p.primaryHover}; color: #${p.onPrimary}; }
#isleIsland.isle-translucent .isle-dnd-toggle:checked { background-color: #${p.primary}; color: #${p.onPrimary}; }
.isle-cal-world-toggle:checked { background-color: #${p.primary}; color: #${p.onPrimary}; }
#isleIsland .isle-timer-switch:checked .isle-switch { background-color: #${p.primary}; }
#isleIsland .isle-timer-switch:checked .isle-switch-knob { background-color: #${p.onPrimary}; }
#isleIsland .isle-segment:checked {
  background-gradient-start: #${p.secondaryContainer};
  background-gradient-end: #${p.secondaryContainer};
  color: #${p.onSecondaryContainer};
}
#isleIsland .isle-mode-toggle.on { background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer}; }
.isle-slider-fill, .isle-slider-wave { color: #${p.primary}; }
.isle-slider-fill { background-color: #${p.primary}; }
.isle-slider-knob { background-color: #${p.primary}; }
.isle-entry:focus { box-shadow: inset 0 0 0 2px rgba(${r}, ${g}, ${b}, 0.7) !important; }
.isle-notification-row { border: 1px solid rgba(${orr}, ${og}, ${ob}, 0.4); border-left-width: 3px; border-left-color: #${p.primary}; background-color: rgba(${shr}, ${shg}, ${shb}, 0.85); }
.isle-notification-row:hover { background-color: rgba(${xhr}, ${xhg}, ${xhb}, 0.9); }
.isle-notification-glyph { background-color: #${p.primary}; color: #${p.onPrimary}; }
.isle-peek-title { color: #${p.primary}; }
.isle-notification-title { font-weight: 700; }
.isle-notification-body { color: #${p.onSurfaceVariant}; }
.isle-notification-time { color: #${p.primary}; font-weight: 600; }
#isleIsland .isle-notification-action, #isleIsland .isle-notifications-clear,
#isleIsland.isle-translucent .isle-notification-action, #isleIsland.isle-translucent .isle-notifications-clear {
  background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer};
}
#isleIsland .isle-notification-action:hover, #isleIsland .isle-notifications-clear:hover,
#isleIsland.isle-translucent .isle-notification-action:hover, #isleIsland.isle-translucent .isle-notifications-clear:hover {
  background-color: #${p.primaryContainer}; color: #${p.onPrimaryContainer};
}
.isle-notification-dismiss { color: #${p.onSurfaceVariant}; background-color: rgba(${xhr}, ${xhg}, ${xhb}, 0.9); }
.isle-notification-dismiss:hover { background-color: #${p.errorContainer}; color: #${p.onErrorContainer}; }
.isle-notifications-heading { font-weight: 700; }
.isle-notifications-dnd-text { color: #${p.onSurfaceVariant}; }
.isle-peek-subtitle { color: #${p.onSurfaceVariant}; }
#isleIsland.isle-translucent .isle-peek-subtitle { color: #${p.onSurfaceVariant}; }
.isle-peek-code { background-color: rgba(${shr}, ${shg}, ${shb}, 0.6); }
#isleIsland .isle-peek-actions .isle-pill-small,
#isleIsland.isle-translucent .isle-peek-actions .isle-pill-small {
  background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer};
}
/* The unseen-notifications dot: the pill's accent, like the time, not upstream white. */
.isle-unseen-dot { background-color: #${p.primary}; }
.isle-home-row-title { font-weight: 700; }
.isle-home-row-detail { color: #${p.onSurfaceVariant}; }
.isle-home-row-figure { color: #${p.primary}; }

/* Mirrored under the glass variants (see the mirror helper above). */
${mirror('.isle-notification-row', `background-color: rgba(${shr}, ${shg}, ${shb}, 0.85);`)}
${mirror('.isle-notification-row:hover', `background-color: rgba(${xhr}, ${xhg}, ${xhb}, 0.9);`)}
${mirror('.isle-notification-glyph', `background-color: #${p.primary}; color: #${p.onPrimary};`)}
${mirror('.isle-notification-title', `color: #${p.onSurface}; font-weight: 700;`)}
${mirror('.isle-notification-body', `color: #${p.onSurfaceVariant};`)}
${mirror('.isle-notification-time', `color: #${p.primary}; font-weight: 600;`)}
${mirror('.isle-notification-dismiss', `color: #${p.onSurfaceVariant}; background-color: rgba(${xhr}, ${xhg}, ${xhb}, 0.9);`)}
${mirror('.isle-notification-action', `background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer};`)}
${mirror('.isle-notifications-clear', `background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer};`)}
${mirror('.isle-peek-title', `color: #${p.primary};`)}
${mirror('.isle-peek-subtitle', `color: #${p.onSurfaceVariant};`)}
.isle-level-fill, .isle-system-fill { background-color: #${p.primary}; }
#isleIsland .isle-tab:checked, #isleIsland.isle-translucent .isle-tab:checked,
#isleIsland.isle-glass-mid .isle-tab:checked, #isleIsland.isle-glass-dark .isle-tab:checked {
  background-color: #${p.secondaryContainer}; color: #${p.onSecondaryContainer};
}
#isleIsland .isle-segment:checked, #isleIsland.isle-translucent .isle-segment:checked,
#isleIsland.isle-glass-mid .isle-segment:checked, #isleIsland.isle-glass-dark .isle-segment:checked {
  background-gradient-start: #${p.secondaryContainer};
  background-gradient-end: #${p.secondaryContainer};
  color: #${p.onSecondaryContainer};
}
#isleIsland .isle-start-pill, #isleIsland.isle-translucent .isle-start-pill,
#isleIsland.isle-glass-mid .isle-start-pill { background-color: #${p.primary}; color: #${p.onPrimary}; }
#isleIsland .isle-start-pill:hover, #isleIsland.isle-translucent .isle-start-pill:hover,
#isleIsland.isle-glass-mid .isle-start-pill:hover { background-color: #${p.primaryHover}; }
#isleIsland .isle-empty-icon, #isleIsland.isle-translucent .isle-empty-icon { color: #${p.primary}; }
${notchTopBar ? `
/* Every top bar capsule as a notch (Settings → Look → Notch top bar): flat to
 * the top edge, rounded below, as the island hangs. !important because the
 * theme's own panel rules are. */
#panel { margin-top: 0 !important; }
#panel .panel-button,
#panel .panel-button.clock-display,
#panel .panel-button.clock-display .clock {
  border-radius: 0 0 14px 14px !important;
  margin-top: 0 !important;
  border-top-width: 0 !important;
}
` : ''}
`;
    return `
/* ── Material Isle overrides ────────────────────────────────────────────────
 * Generated by livePalette.js from the live Matugen palette, appended to the
 * recoloured upstream sheet. Primary accent surfaces need on_primary text,
 * not on_surface; the system-accent rules above resolve to GNOME's accent
 * colour, so pin them to Material primary; switches, sliders and
 * segmented controls follow Material component colours too. Calendar
 * accents (month name, current day, today) are primary, not danger red. */
${accent}`;
}

/** Raise specificity so the generated sheet (loaded as a custom stylesheet)
 * beats the extension's own sheet at equal specificity — checked on GNOME 51
 * in the sister Notchbar fork's materialPalette.js. */
export function boostSpecificity(css) {
    return css
        .replace(/#isleIsland/g, '#isleIsland#isleIsland')
        .replace(/#panel(?=[\s.:#])/g, '#panel#panel')
        .replace(/\.isle-[a-zA-Z0-9_-]+/g, m => m + m);
}

/** Upstream stylesheet recoloured to `palette`, with overrides appended and
 * specificity boosted for the custom-sheet load. Single regex pass over hex
 * colours, so a live value equal to another upstream hex is not rewritten twice. */
export function recolorStylesheet(css, palette, {notchTopBar = false} = {}) {
    const map = upstreamColorMap(palette);
    let out = css.replace(/#([0-9a-fA-F]{6})\b/g, (m, hex) => {
        const live = map.get(hex.toLowerCase());
        return live ? '#' + live : m;
    });
    // Colours written as rgb()/rgba() rather than hex are mapped the same way,
    // keeping their alpha: alpha whites (dimmed text, hovers, tracks, hairlines,
    // card fills) become on-surface, the accent and signal colours their live
    // ones. Black alphas (shadows/scrims) stay black.
    out = out.replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(,\s*[0-9.]+)?\)/g, (whole, red, green, blue, alpha) => {
        const hex = [red, green, blue].map(channel =>
            Number(channel).toString(16).padStart(2, '0')).join('');
        if (hex === '000000')
            return whole;
        const mapped = map.get(hex);
        if (!mapped)
            return whole;
        const [r, g, b] = rgbOf('#' + mapped);
        return alpha ? `rgba(${r}, ${g}, ${b}${alpha})` : `rgb(${r}, ${g}, ${b})`;
    });
    if (!out.includes('Material Isle overrides'))
        out = out.replace(/\s*$/, '\n') + overridesCss(palette, {notchTopBar});
    return boostSpecificity(out);
}
