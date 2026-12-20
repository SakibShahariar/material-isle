// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork, from unixporn rice conventions (palette viewers and
// wallpaper pickers): the live Matugen palette as copyable swatches, and a
// wallpaper strip that sets the desktop wallpaper and, if wanted, re-runs
// Matugen -- whose output the island follows at runtime (liveTheme.js).
// Colours are read from the same colors.css the fork follows.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {VERTICAL} from '../compat.js';
import {readTextAsync} from '../systemMonitor.js';
import {Art, label} from '../widgets.js';
import {Page} from './page.js';

/** Thumbnail size, and how many wallpapers are listed at most (CSS px / count). */
const THUMB = 56;
// Thumbnails made at once (each loads an image), and the most image names listed from one folder.
const THUMB_BATCH = 18;
const MAX_LISTED = 1000;
const COPIED_MS = 1200;
/** The swatch rows, by Material role: the tokens shown in each. */
const SWATCHES = [
    ['Primary', ['primary', 'on_primary', 'primary_container', 'on_primary_container']],
    ['Secondary', ['secondary', 'secondary_container', 'tertiary', 'tertiary_container']],
    ['Surface', ['surface', 'surface_container_low', 'surface_container', 'surface_container_high', 'surface_container_highest']],
    ['Error', ['error', 'error_container', 'on_surface', 'on_surface_variant', 'outline_variant']],
];

export const ThemePage = GObject.registerClass({GTypeName: 'MaterialIsleSrcPagesThemeThemePage'},
class ThemePage extends Page {
    /** `height` is the expanded island's page height. */
    _init(daemon, settings, {height}) {
        super._init(daemon, {
            style_class: 'isle-page isle-theme',
            layout_manager: new Clutter.BoxLayout({orientation: Clutter.Orientation.VERTICAL}),
            height,
        });
        this.name = 'theme';
        this._settings = settings;
        this._cancellable = new Gio.Cancellable();
        this._colorsFile = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_config_dir(), 'gtk-4.0', 'colors.css']));
        this._background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._clipboard = St.Clipboard.get_default();
        this._copied = 0;
        this._chips = new Map();
        /** Every image in the folder, and how many thumbnails of them are made (see `_appendThumbs`). */
        this._wallFiles = [];
        this._wallShown = 0;
        this._thumbs = new Map();

        const body = new St.BoxLayout({...VERTICAL, style_class: 'isle-theme-body', x_expand: true});
        body.add_child(this._buildPalette());
        body.add_child(this._buildWallpapers());
        const scroll = new St.ScrollView({
            style_class: 'isle-theme-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            x_expand: true,
            y_expand: true,
        });
        scroll.set_child(body);
        this.add_child(scroll);

        this._monitor = this._colorsFile.monitor_file(Gio.FileMonitorFlags.NONE, null);
        // Only while the page shows: a hidden page need not restyle its swatches on every palette change.
        this._monitorId = this._monitor.connect('changed', () => this.active && this._loadPalette());
        this._settingsIds = ['wallpaper-folder', 'wallpaper-run-matugen'].map(key =>
            settings.connect(`changed::${key}`, () => this._loadWallpapers()));
        this._backgroundId = this._background.connect('changed::picture-uri', () => this._syncChosen());
        this.connect('destroy', () => this._onDestroy());
    }

    /** The palette block: a header with a short "copied" note, then a row of swatches per Material role. */
    _buildPalette() {
        const box = new St.BoxLayout({...VERTICAL, style_class: 'isle-theme-palette'});
        const header = new St.BoxLayout({style_class: 'isle-theme-header'});
        header.add_child(label('Palette', 'isle-theme-title', {x_expand: true}));
        this._copiedLabel = label('', 'isle-theme-copied');
        header.add_child(this._copiedLabel);
        box.add_child(header);
        for (const [role, names] of SWATCHES) {
            const row = new St.BoxLayout({style_class: 'isle-theme-row'});
            row.add_child(label(role, 'isle-theme-role'));
            for (const name of names) {
                const chip = new St.Button({style_class: 'isle-theme-chip', can_focus: true});
                chip.set_child(new St.Widget({style_class: 'isle-theme-swatch', x_expand: true, y_expand: true}));
                chip.connect('clicked', () => this._copy(name));
                row.add_child(chip);
                this._chips.set(name.replace(/_/g, '-'), {chip, swatch: chip.get_first_child()});
            }
            box.add_child(row);
        }
        return box;
    }

    /** The wallpaper block: where it looks, a strip of thumbnails, and a hint when there is nothing to show. */
    _buildWallpapers() {
        const box = new St.BoxLayout({...VERTICAL, style_class: 'isle-theme-wallpapers'});
        const header = new St.BoxLayout({style_class: 'isle-theme-header'});
        header.add_child(label('Wallpaper', 'isle-theme-title', {x_expand: true}));
        this._folderLabel = label('', 'isle-theme-folder');
        header.add_child(this._folderLabel);
        box.add_child(header);
        this._wallBox = new St.BoxLayout({style_class: 'isle-theme-wall-row', y_align: Clutter.ActorAlign.CENTER});
        const scroll = new St.ScrollView({
            style_class: 'isle-theme-wall-scroll',
            hscrollbar_policy: St.PolicyType.EXTERNAL,
            vscrollbar_policy: St.PolicyType.NEVER,
        });
        scroll.set_child(this._wallBox);
        // Near the strip's end, the next batch of thumbnails is made.
        this._wallAdjustment = scroll.hadjustment;
        this._wallScrollId = scroll.hadjustment.connect('notify::value', () => {
            const adjustment = scroll.hadjustment;
            if (adjustment.value + adjustment.page_size >= adjustment.upper - 2 * THUMB)
                this._appendThumbs(THUMB_BATCH);
        });
        box.add_child(scroll);
        this._wallHint = label('', 'isle-theme-hint');
        box.add_child(this._wallHint);
        return box;
    }

    /** The wallpaper folder: the setting, else the Pictures folder. */
    _folder() {
        const set = this._settings.get_string('wallpaper-folder').trim();
        if (set)
            return set.replace(/^~(?=$|\/)/, GLib.get_home_dir());
        return GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? GLib.get_home_dir();
    }

    onActivate() {
        this._loadPalette();
        this._loadWallpapers();
    }

    onDeactivate() {
        this._cancellable.cancel();
        this._cancellable = new Gio.Cancellable();
    }

    /** Reads colors.css and tints each swatch, its tooltip naming the token and its hex. */
    async _loadPalette() {
        const io = this._cancellable;
        const text = await readTextAsync(this._colorsFile.get_path(), io);
        if (!text || io.is_cancelled())
            return;
        const tokens = {};
        for (const m of text.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g))
            tokens[m[1].replace(/_/g, '-')] = m[2].toLowerCase();
        for (const [name, {chip, swatch}] of this._chips) {
            const hex = tokens[name];
            swatch.style = hex ? `background-color: ${hex};` : null;
            chip.reactive = Boolean(hex);
            chip.accessible_name = hex ? `${name.replace(/-/g, ' ')}: ${hex}, click to copy` : name;
            chip.tooltip_text = hex ? `${name.replace(/-/g, ' ')} · ${hex}` : name;
        }
    }

    /** Copies the token's hex to the clipboard, saying so briefly. */
    _copy(name) {
        const hex = this._chips.get(name)?.chip.tooltip_text?.split(' · ')[1];
        if (!hex)
            return;
        this._clipboard.set_text(St.ClipboardType.CLIPBOARD, hex);
        this._copiedLabel.text = `Copied ${hex}`;
        if (this._copied)
            GLib.source_remove(this._copied);
        this._copied = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPIED_MS, () => {
            this._copied = 0;
            this._copiedLabel.text = '';
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Lists the folder's images: every name is collected (cheap), while thumbnails (each loads an
     * image) are made a batch at a time as the strip is scrolled. */
    async _loadWallpapers() {
        const io = this._cancellable;
        this._wallBox.destroy_all_children();
        this._thumbs = new Map();
        this._wallFiles = [];
        this._wallShown = 0;
        const folder = this._folder();
        this._folderLabel.text = folder.replace(GLib.get_home_dir(), '~');
        const dir = Gio.File.new_for_path(folder);
        let enumerator;
        try {
            enumerator = await dir.enumerate_children_async(
                'standard::name,standard::type,standard::content-type',
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, io);
        } catch (e) {
            if (io.is_cancelled())
                return;
            this._wallHint.text = e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)
                ? 'Folder not found: set it in Settings → Look' : `Can’t read the folder: ${e.message}`;
            return;
        }
        const files = [];
        try {
            // Batches: a folder of hundreds never holds the main loop, and a cap keeps a huge one sane.
            while (files.length < MAX_LISTED) {
                const batch = await enumerator.next_files_async(64, GLib.PRIORITY_DEFAULT, io);
                if (!batch.length)
                    break;
                for (const info of batch) {
                    if (info.get_file_type() === Gio.FileType.REGULAR &&
                        /^image\//.test(info.get_content_type() ?? ''))
                        files.push(dir.get_child(info.get_name()));
                }
            }
        } catch (e) {
            if (io.is_cancelled())
                return;
        }
        enumerator.close_async(GLib.PRIORITY_DEFAULT, null, () => {});
        if (io.is_cancelled())
            return;
        files.sort((a, b) => a.get_basename().localeCompare(b.get_basename(), undefined, {numeric: true}));
        this._wallFiles = files;
        this._appendThumbs(THUMB_BATCH);
        this._syncChosen();
    }

    /** Makes the next `count` thumbnails (each an image load), if not made yet. */
    _appendThumbs(count) {
        for (const file of this._wallFiles.slice(this._wallShown, this._wallShown + count)) {
            const thumb = new Art({size: THUMB, radius: 10});
            thumb.setPath(file.get_path());
            const button = new St.Button({style_class: 'isle-theme-wall', can_focus: true, child: thumb});
            button.tooltip_text = file.get_basename();
            button.accessible_name = `Wallpaper ${file.get_basename()}`;
            button.connect('clicked', () => this._applyWallpaper(file));
            this._wallBox.add_child(button);
            this._thumbs.set(file.get_uri(), button);
            this._wallShown++;
        }
        this._syncWallHint();
    }

    /** Says how much of the folder is listed, or nothing when it all is. */
    _syncWallHint() {
        const total = this._wallFiles.length;
        if (!total)
            this._wallHint.text = 'No images in this folder';
        else if (this._wallShown < total)
            this._wallHint.text = `${this._wallShown} of ${total} · scroll for more`;
        else
            this._wallHint.text = total >= MAX_LISTED ? `Showing the first ${MAX_LISTED}` : '';
    }

    /** Marks the thumbnail of the desktop's current wallpaper. */
    _syncChosen() {
        const uri = this._background.get_string('picture-uri');
        for (const [each, button] of this._thumbs ?? [])
            button.change_style_class_name('isle-theme-wall', each === uri ? 'isle-theme-wall chosen' : 'isle-theme-wall');
    }

    /** Sets the wallpaper (both schemes), then Matugen if wanted: its palette reaches the island live. */
    _applyWallpaper(file) {
        const uri = file.get_uri();
        this._background.set_string('picture-uri', uri);
        this._background.set_string('picture-uri-dark', uri);
        this._syncChosen();
        if (!this._settings.get_boolean('wallpaper-run-matugen'))
            return;
        if (!GLib.find_program_in_path('matugen')) {
            this._wallHint.text = 'matugen is not installed: the palette stays as it is';
            return;
        }
        try {
            const process = Gio.Subprocess.new(['matugen', 'image', file.get_path()],
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            this._wallHint.text = 'Regenerating the palette…';
            process.wait_async(null, () => {
                this._wallHint.text = '';
            });
        } catch (e) {
            this._wallHint.text = `Could not run matugen: ${e.message}`;
        }
    }

    _onDestroy() {
        this._cancellable.cancel();
        if (this._copied)
            GLib.source_remove(this._copied);
        this._monitor.disconnect(this._monitorId);
        this._monitor.cancel();
        if (this._wallScrollId)
            this._wallAdjustment.disconnect(this._wallScrollId);
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        this._background.disconnect(this._backgroundId);
    }
});
