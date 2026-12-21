// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: animation-style presets for the island's springs,
// ported from Notchbar's motion styles (ui/island.js there). `isle` is
// upstream's own tuning, unchanged. Sizes use the size spring, radii and
// shoulders the gentler one; `shine` sweeps a light band across the shape
// on expand (island.js's ShapeFill shader). Pure data + lookup, so node
// tests can pin the presets.

export const MOTION_STYLES = {
    isle: {size: {stiffness: 155, damping: 18}, gentle: {stiffness: 155, damping: 25}, shine: false},
    spring: {size: {stiffness: 170, damping: 26}, gentle: {stiffness: 170, damping: 30}, shine: true},
    macos: {size: {stiffness: 140, damping: 16}, gentle: {stiffness: 150, damping: 24}, shine: true},
    fluid: {size: {stiffness: 85, damping: 19}, gentle: {stiffness: 95, damping: 24}, shine: true},
    bouncy: {size: {stiffness: 185, damping: 11}, gentle: {stiffness: 170, damping: 20}, shine: false},
    snappy: {size: {stiffness: 230, damping: 30}, gentle: {stiffness: 230, damping: 34}, shine: false},
    smooth: {size: {stiffness: 150, damping: 25}, gentle: {stiffness: 150, damping: 28}, shine: false},
    // A lively spring with a touch of overshoot and the shine sweep, as Caelestia's morphs feel.
    caelestia: {size: {stiffness: 190, damping: 22}, gentle: {stiffness: 170, damping: 26}, shine: true},
};

/** The preset for the `animation-style` setting (Isle's own for anything unknown or unset). */
export function motionStyle(settings) {
    const name = settings?.get_string('animation-style');
    return MOTION_STYLES[name] ?? MOTION_STYLES.isle;
}
