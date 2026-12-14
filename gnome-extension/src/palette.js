// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 zickrian

// The system colours in dark mode, as RGB 0..1; the stylesheet uses the same hex values.

// "rrggbb" as [r, g, b] in 0..1.
const rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

export const WHITE = [1, 1, 1];
export const GREEN = rgb('30d158');
export const RED = rgb('ff453a');
export const BLUE = rgb('0a84ff');
export const ORANGE = rgb('ff9f0a');
export const INDIGO = rgb('5e5ce6');

/** Material Isle fork: recolours the signal colours in place from a derived
 * live palette (livePalette.js), so holders of these arrays — including
 * destructured imports — see the new values on their next paint. */
export function setPalette(p) {
    const put = (target, hex) => {
        const v = hex.startsWith('#') ? hex.slice(1) : hex;
        for (let i = 0; i < 3; i++)
            target[i] = parseInt(v.slice(i * 2, i * 2 + 2), 16) / 255;
    };
    put(WHITE, p.onSurface);
    put(GREEN, p.success);
    put(RED, p.danger);
    put(BLUE, p.tertiary);
    put(ORANGE, p.primaryContainer);
    put(INDIGO, p.primary);
}

// Each AI's own colour, as its mark has it (icons/isle-claude.svg, isle-agy.svg; OpenAI's green; Grok's white): its
// plan's bars on the Usage page and its alerts' ring and badge. A brand's colour is shown as it is on every look,
// never lifted towards white as Isle's own signal colours are on glass (theme.js `semantic`): lifted, Claude's orange
// turned salmon.
export const AI = {claude: rgb('d97757'), codex: rgb('10a37f'), grok: rgb('edf0f5'), agy: rgb('3186ff'),
    opencode: rgb('f1ecec'), qwen: rgb('6950ef')};
