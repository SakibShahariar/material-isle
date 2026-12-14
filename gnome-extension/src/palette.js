// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 zickrian

// The system colours in dark mode, as RGB 0..1; the stylesheet uses the same hex values.

// "rrggbb" as [r, g, b] in 0..1.
const rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

export const WHITE = rgb('f5ded7');
export const GREEN = rgb('6fce7e');
export const RED = rgb('ff6f61');
export const BLUE = rgb('64d5f5');
export const ORANGE = rgb('ec683d');
export const INDIGO = rgb('ffb59e');

// Each AI's own colour, as its mark has it (icons/isle-claude.svg, isle-agy.svg; OpenAI's green; Grok's white): its
// plan's bars on the Usage page and its alerts' ring and badge. A brand's colour is shown as it is on every look,
// never lifted towards white as Isle's own signal colours are on glass (theme.js `semantic`): lifted, Claude's orange
// turned salmon.
export const AI = {claude: rgb('d97757'), codex: rgb('10a37f'), grok: rgb('edf0f5'), agy: rgb('3186ff'),
    opencode: rgb('f1ecec'), qwen: rgb('6950ef')};
