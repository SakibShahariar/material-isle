// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: follow the live Matugen palette. Watches
// ~/.config/gtk-4.0/colors.css; on change, recolours the shipped upstream
// stylesheet to the new tokens (livePalette.js), loads it as an override
// stylesheet from the cache, recolours the JS-drawn palette/fills in place,
// and calls onChange so the controller restyles the islands. Any failure
// leaves the shipped upstream colours untouched. Adapted from the sister
// Notchbar fork's ui/materialPalette.js (proven on GNOME 51).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {derivePalette, parseTokens, recolorStylesheet} from './livePalette.js';
import {setPalette} from './palette.js';
import * as Theme from './theme.js';

const DEBOUNCE_MS = 300;

export class LiveTheme {
    constructor(extensionDir, settings, onChange) {
        this._settings = settings;
        this._notchTopBar = settings?.get_boolean('notch-top-bar') ?? false;
        this._notchChanged = settings?.connect('changed::notch-top-bar', () => {
            this._notchTopBar = this._settings.get_boolean('notch-top-bar');
            this._reload();
        }) ?? 0;
        this._destroyed = false;
        this._cancellable = new Gio.Cancellable();
        this._colorsFile = Gio.File.new_for_path(
            `${GLib.get_user_config_dir()}/gtk-4.0/colors.css`);
        this._cssFile = Gio.File.new_for_path(`${extensionDir}/stylesheet.css`);
        this._overridePath = `${GLib.get_user_cache_dir()}/material-isle/live-stylesheet.css`;
        this._onChange = onChange;
        this._monitor = null;
        this._monitorId = 0;
        this._debounceId = 0;
        this._overrideLoaded = false;
        this._appliedKey = null;
        this._cssText = null;
    }

    start() {
        try {
            this._monitor = this._colorsFile.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._monitorId = this._monitor.connect('changed', (_m, _f, _o, event) => {
                if (event === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
                    event === Gio.FileMonitorEvent.CREATED)
                    this._queue();
            });
        } catch {
            this._monitor = null;
        }
        this._reload();
    }

    _queue() {
        if (this._debounceId)
            GLib.source_remove(this._debounceId);
        this._debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DEBOUNCE_MS, () => {
            this._debounceId = 0;
            this._reload();
            return GLib.SOURCE_REMOVE;
        });
    }

    _readText(file, callback) {
        file.load_contents_async(this._cancellable, (f, res) => {
            if (this._destroyed)
                return;
            try {
                const [, bytes] = f.load_contents_finish(res);
                callback(new TextDecoder().decode(bytes));
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
                // No Matugen palette installed: the shipped colours stand.
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                    console.warn(`Material Isle: live palette read failed: ${e.message}`);
                callback(null);
            }
        });
    }

    _reload() {
        this._readText(this._colorsFile, colorsText => {
            const tokens = parseTokens(colorsText);
            if (!tokens || this._destroyed)
                return;
            const palette = derivePalette(tokens);
            // Colors.css is written a few times per Matugen run and may change without a
            // visible difference: only recolour when what is applied (palette and the
            // notch setting) actually changed.
            const notch = this._settings?.get_boolean('notch-top-bar') ?? false;
            this._notchTopBar = notch;
            if (JSON.stringify([palette, notch]) === this._appliedKey)
                return;
            // The extension's own stylesheet only changes with an extension update
            // (a re-login), so it is read once and kept.
            if (this._cssText !== null) {
                this._apply(recolorStylesheet(this._cssText, palette, {notchTopBar: notch}), palette, notch);
                return;
            }
            this._readText(this._cssFile, cssText => {
                if (cssText == null || this._destroyed)
                    return;
                this._cssText = cssText;
                this._apply(recolorStylesheet(cssText, palette, {notchTopBar: notch}), palette, notch);
            });
        });
    }

    _unload(theme) {
        if (!this._overrideLoaded)
            return;
        try {
            theme.unload_stylesheet(Gio.File.new_for_path(this._overridePath));
        } catch {
            // Already gone; the shipped stylesheet underneath still applies.
        }
        this._overrideLoaded = false;
    }

    _apply(cssText, palette, notch = this._notchTopBar) {
        const key = JSON.stringify([palette, notch]);
        if (key === this._appliedKey)
            return;
        this._appliedKey = key;
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        if (!theme)
            return;
        // St.Theme has no from-data loader (GNOME 51): go through a cache file.
        // The write only happens on palette changes (debounced).
        this._unload(theme);
        try {
            GLib.mkdir_with_parents(`${GLib.get_user_cache_dir()}/material-isle`, 0o755);
            if (GLib.file_set_contents(this._overridePath, cssText) &&
                theme.load_stylesheet(Gio.File.new_for_path(this._overridePath)))
                this._overrideLoaded = true;
            else
                console.warn('Material Isle: live stylesheet was not loaded; shipped colours stand');
        } catch (e) {
            console.warn(`Material Isle: live palette apply failed: ${e.message}`);
        }
        // JS-drawn colours (fills, signal rings, glows): mutate in place, then
        // let the controller restyle/repaint the islands with them.
        setPalette(palette);
        Theme.setSurfaces('#' + palette.surface, '#' + palette.surfaceContainer, '#' + palette.primary);
        this._onChange?.();
    }

    destroy() {
        this._destroyed = true;
        if (this._notchChanged && this._settings)
            this._settings.disconnect(this._notchChanged);
        this._notchChanged = 0;
        this._settings = null;
        this._cancellable?.cancel();
        this._cancellable = null;
        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }
        if (this._monitor) {
            if (this._monitorId)
                this._monitor.disconnect(this._monitorId);
            this._monitorId = 0;
            this._monitor.cancel();
            this._monitor = null;
        }
        if (this._overrideLoaded) {
            try {
                const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
                if (theme)
                    this._unload(theme);
            } catch {
                // Stage/theme already gone at shutdown; nothing left to unload into.
            }
            this._overrideLoaded = false;
        }
        this._appliedKey = null;
    }
}
