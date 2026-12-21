// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork, after Caelestia's launcher wallpaper strip: a row of
// 16:9 rounded cards with their names under them, the current wallpaper lit.
// Clicking one sets the desktop wallpaper and, if wanted, re-runs Matugen --
// whose output the island follows at runtime (liveTheme.js). Preview images
// are decoded once at card scale and cached (wallpaperThumbs.js), so opening
// the page is cheap and a folder of camera-sized photos never stalls the
// shell; cards are added a batch at a time as the strip is scrolled.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {VERTICAL, px} from '../compat.js';
import {live} from '../palette.js';
import {isWallpaperImage, stepIndex} from '../wallpaperRules.js';
import {WallpaperThumbs} from '../wallpaperThumbs.js';
import {Picture, label} from '../widgets.js';
import {Page} from './page.js';

/** A card's picture width in CSS px (16:9, as Caelestia's launcher shows them; the size itself is in
 * stylesheet.css, .isle-wall-frame). */
const CARD_WIDTH = 150;
// Thumbnails made at once, and the most image names listed from one folder.
const THUMB_BATCH = 18;
const MAX_LISTED = 1000;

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
        this._background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._previews = new WallpaperThumbs();
        /** Every image in the folder, how many cards of them are made, and the folder they came from. */
        this._wallFiles = [];
        this._wallShown = 0;
        this._listedFolder = null;
        /** uri -> {button, frame, picture}, to mark the current one and drop stale previews. */
        this._cards = new Map();
        /** The card with the keys now, kept as the page opens again. */
        this._focusedUri = null;

        const body = new St.BoxLayout({...VERTICAL, style_class: 'isle-theme-body', x_expand: true});
        body.add_child(this._buildWallpapers());
        // Centred between two spacers: the block is short, and the strip scrolls itself, so the page
        // needs no scroll of its own and the cards sit in the middle rather than at the top.
        this.add_child(new St.Widget({y_expand: true}));
        this.add_child(body);
        this.add_child(new St.Widget({y_expand: true}));

        this._settingsIds = ['wallpaper-folder', 'wallpaper-run-matugen'].map(key =>
            settings.connect(`changed::${key}`, () => {
                this._listedFolder = null;
                this._loadWallpapers();
            }));
        this._backgroundId = this._background.connect('changed::picture-uri', () => this._syncChosen());
        this.connect('destroy', () => this._onDestroy());
    }

    /** The strip: where it looks, the cards, and a hint about what is listed. */
    _buildWallpapers() {
        const box = new St.BoxLayout({...VERTICAL, style_class: 'isle-theme-wallpapers'});
        const header = new St.BoxLayout({style_class: 'isle-theme-header'});
        header.add_child(label('Wallpaper', 'isle-theme-title', {x_expand: true}));
        // How much of the folder is listed, beside where it looks: one line, not a line under the strip.
        this._wallHint = label('', 'isle-theme-hint');
        header.add_child(this._wallHint);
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
        // Near the strip's end, the next batch of cards is made.
        this._wallAdjustment = scroll.hadjustment;
        this._wallScrollId = scroll.hadjustment.connect('notify::value', () => {
            const adjustment = scroll.hadjustment;
            if (adjustment.value + adjustment.page_size >= adjustment.upper - 3 * CARD_WIDTH)
                this._appendThumbs(THUMB_BATCH);
        });
        box.add_child(scroll);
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
        // Already listed: the cards are there (its previews load from the cache in a moment).
        if (this._listedFolder === this._folder()) {
            this._focusCard(this._focusedUri);
            return;
        }
        this._loadWallpapers();
    }

    onDeactivate() {
        this._previews.cancel();
        this._cancellable.cancel();
        this._cancellable = new Gio.Cancellable();
        // Cancelled previews resolve empty: listed again next time, from the cache.
        this._listedFolder = null;
    }

    /** Lists the folder's images: every name is collected (cheap), cards are made a batch at a time. */
    async _loadWallpapers() {
        const io = this._cancellable;
        this._wallBox.destroy_all_children();
        this._cards = new Map();
        this._wallFiles = [];
        this._wallShown = 0;
        const folder = this._folder();
        this._folderLabel.text = folder.replace(GLib.get_home_dir(), '~');
        const dir = Gio.File.new_for_path(folder);
        let enumerator;
        try {
            // With an explicit callback: GJS does not promisify every GIO async call on its own.
            enumerator = await new Promise((resolve, reject) => {
                dir.enumerate_children_async('standard::name,standard::type,standard::content-type',
                    Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, io, (source, result) => {
                        try {
                            resolve(source.enumerate_children_finish(result));
                        } catch (e) {
                            reject(e);
                        }
                    });
            });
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
                const batch = await new Promise((resolve, reject) => {
                    enumerator.next_files_async(64, GLib.PRIORITY_DEFAULT, io, (source, result) => {
                        try {
                            resolve(source.next_files_finish(result));
                        } catch (e) {
                            reject(e);
                        }
                    });
                });
                if (!batch.length)
                    break;
                for (const info of batch) {
                    if (info.get_file_type() === Gio.FileType.REGULAR && isWallpaperImage(info.get_content_type()))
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
        this._listedFolder = folder;
        this._appendThumbs(THUMB_BATCH);
        this._syncChosen();
        // The keys land on the current wallpaper if it is listed, else the first card.
        this._focusCard(this._focusedUri ?? this._background.get_string('picture-uri'));
    }

    /** Makes the next `count` cards (each asks for a cached preview), if not made yet. */
    _appendThumbs(count) {
        for (const file of this._wallFiles.slice(this._wallShown, this._wallShown + count)) {
            // The ring is drawn by the picture itself, after the image: anything on the frame
            // (background, border, shadow) is painted under the picture and never shows.
            const frame = new St.Bin({style_class: 'isle-wall-frame', clip_to_allocation: true});
            const picture = new Picture(frame);
            frame.set_child(picture);
            const name = label(file.get_basename().replace(/\.[^.]+$/, ''), 'isle-wall-name');
            const column = new St.BoxLayout({...VERTICAL, style_class: 'isle-wall-column'});
            column.add_child(frame);
            column.add_child(name);
            const button = new St.Button({style_class: 'isle-wall-button', can_focus: true, child: column});
            button.tooltip_text = file.get_basename();
            button.accessible_name = `Wallpaper ${file.get_basename()}`;
            button.connect('clicked', () => this._applyWallpaper(file));
            button.connect('key-press-event', (_card, event) => this._onCardKey(uri, event));
            button.connect('notify::key-focus', () => {
                if (button.has_key_focus())
                    this._focusedUri = uri;
            });
            this._wallBox.add_child(button);
            const uri = file.get_uri();
            // Only the card with the keys is ringed: a ring on the current wallpaper too would never
            // move (the desktop already shows it) and reads as stuck. Hover only lifts the card.
            // The ring takes the live palette's primary (white before one, as in a fresh session).
            const syncRing = () => {
                if (!button.has_style_class_name('kbd')) {
                    picture.ring = null;
                    return;
                }
                const hex = live?.primary;
                const rgb = hex ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) : [1, 1, 1];
                picture.ring = [...rgb, 1, 2];
            };
            this._cards.set(uri, {button, frame, picture, syncRing});
            this._animateIn(button);
            // Hover lifts the card a little (as Caelestia's items scale up in its strip).
            button.connect('notify::hover', () => {
                syncRing();
                if (!St.Settings.get().enable_animations)
                    return;
                button.ease({
                    scale_x: button.hover ? 1.05 : 1, scale_y: button.hover ? 1.05 : 1,
                    duration: button.hover ? 140 : 180,
                    mode: button.hover ? Clutter.AnimationMode.EASE_OUT_QUAD : Clutter.AnimationMode.EASE_OUT_BACK,
                });
            });
            // The preview decoded once (or already cached): shown only if this card is still the one for it,
            // fading in rather than popping.
            this._previews.get(file.get_path()).then(preview => {
                if (!preview || this._cards.get(uri)?.picture !== picture)
                    return;
                picture.load(preview);
                if (St.Settings.get().enable_animations) {
                    picture.opacity = 0;
                    picture.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
                }
            });
            this._wallShown++;
        }
        this._syncWallHint();
    }

    /** The keys a card takes: the arrows and Home/End move to another card (making more cards and scrolling
     * it into view as needed); Return and Space are the button's own; Esc goes on to close the island. */
    _onCardKey(uri, event) {
        const files = this._wallFiles;
        const index = files.findIndex(file => file.get_uri() === uri);
        if (index < 0)
            return Clutter.EVENT_PROPAGATE;
        const move = step => {
            this._focusCard(files[stepIndex(index, step, files.length)].get_uri());
            return Clutter.EVENT_STOP;
        };
        switch (event.get_key_symbol()) {
        case Clutter.KEY_Left:
        case Clutter.KEY_KP_Left:
        case Clutter.KEY_Up:
        case Clutter.KEY_KP_Up:
            return move(-1);
        case Clutter.KEY_Right:
        case Clutter.KEY_KP_Right:
        case Clutter.KEY_Down:
        case Clutter.KEY_KP_Down:
            return move(1);
        case Clutter.KEY_Home:
            this._focusCard(files[0]?.get_uri());
            return Clutter.EVENT_STOP;
        case Clutter.KEY_End:
            this._focusCard(files.at(-1)?.get_uri());
            return Clutter.EVENT_STOP;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
    }

    /** Puts the keys on the card for `uri` (the first, or last focused, when unknown), making and scrolling
     * cards as needed. */
    _focusCard(uri) {
        if (!this._wallFiles.length)
            return;
        let index = this._wallFiles.findIndex(file => file.get_uri() === uri);
        if (index < 0)
            index = 0;
        if (index >= this._wallShown)
            this._appendThumbs(index - this._wallShown + 1);
        const entry = this._cards.get(this._wallFiles[index].get_uri());
        if (!entry)
            return;
        // A card just made is not mapped yet, and an unmapped actor cannot take the keys
        // (grab_key_focus() then does nothing): wait for it to map instead.
        const grab = () => entry.button.grab_key_focus();
        if (entry.button.mapped) {
            grab();
        } else if (!entry.focusWait) {
            entry.focusWait = entry.button.connect('notify::mapped', () => {
                entry.button.disconnect(entry.focusWait);
                entry.focusWait = 0;
                if (entry.button.mapped && this._focusedUri === this._wallFiles[index]?.get_uri())
                    grab();
            });
        }
        // The ring is a class, not :focus: St does not turn key focus into that pseudo-class
        // here (verified in a VM GNOME session: has_key_focus() true, no :focus style).
        this._focusedCard?.remove_style_class_name('kbd');
        this._focusedCard = entry.button;
        entry.button.add_style_class_name('kbd');
        for (const card of this._cards.values())
            card.syncRing();
        this._focusedUri = this._wallFiles[index].get_uri();
        // Into view: the card centred in the strip where it can be. A card just made is not
        // allocated yet, so its place comes from the pitch of the ones that are (all alike).
        const adjustment = this._wallAdjustment;
        const box = entry.button.get_allocation_box();
        const allocated = box.get_width() > 0;
        const width = allocated ? box.get_width() : px(CARD_WIDTH + 8);
        let spacing = px(12);
        try {
            spacing = this._wallBox.get_theme_node().get_length('spacing') || spacing;
        } catch {
            // Not styled yet: the class's own spacing.
        }
        const x = allocated ? box.x1 : index * (width + spacing);
        const target = x - (adjustment.page_size - width) / 2;
        adjustment.value = Math.min(Math.max(0, target), Math.max(0, adjustment.upper - adjustment.page_size));
    }

    /** A card comes in as the batch after it: a small pop, each a little after the one before. */
    _animateIn(button) {
        if (!St.Settings.get().enable_animations)
            return;
        const order = this._wallShown % THUMB_BATCH;
        button.set_pivot_point(0.5, 0.5);
        button.scale_x = button.scale_y = 0.94;
        button.opacity = 0;
        button.ease({
            scale_x: 1, scale_y: 1, opacity: 255,
            duration: 280, delay: Math.min(order * 22, 200),
            mode: Clutter.AnimationMode.EASE_OUT_BACK,
        });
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

    /** Marks the card of the desktop's current wallpaper, a new one pulsing once as it takes the mark. */
    _syncChosen() {
        const uri = this._background.get_string('picture-uri');
        for (const [each, {button}] of this._cards ?? []) {
            const chosen = each === uri;
            const was = button.has_style_class_name('chosen');
            // GNOME 51 has no change_style_class_name: add and remove instead.
            if (chosen && !was)
                button.add_style_class_name('chosen');
            else if (!chosen && was)
                button.remove_style_class_name('chosen');
            this._cards.get(each)?.syncRing();
            if (!chosen || was || !St.Settings.get().enable_animations)
                continue;
            button.set_pivot_point(0.5, 0.5);
            button.ease({
                scale_x: 1.08, scale_y: 1.08, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => button.ease({scale_x: 1, scale_y: 1, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_BACK}),
            });
        }
    }

    /** Sets the wallpaper (both schemes), then runs the configured after-command, or Matugen: either way the
     * palette reaches the island live. */
    _applyWallpaper(file) {
        const uri = file.get_uri();
        this._background.set_string('picture-uri', uri);
        this._background.set_string('picture-uri-dark', uri);
        this._syncChosen();
        const after = this._settings.get_string('wallpaper-after-command').trim();
        if (after) {
            // The user's own pipeline (matugen.fish, reload scripts...): {} is the path, shell-quoted.
            const command = after.includes('{}')
                ? after.replace('{}', GLib.shell_quote(file.get_path()))
                : `${after} ${GLib.shell_quote(file.get_path())}`;
            this._run(['bash', '-c', command], 'Running your theme pipeline…');
            return;
        }
        if (!this._settings.get_boolean('wallpaper-run-matugen'))
            return;
        if (!GLib.find_program_in_path('matugen')) {
            this._wallHint.text = 'matugen is not installed: the palette stays as it is';
            return;
        }
        this._run(['matugen', 'image', file.get_path()], 'Regenerating the palette…');
    }

    /** Runs `argv` quietly in the background, the hint saying `what` until it ends. */
    _run(argv, what) {
        try {
            const process = Gio.Subprocess.new(argv,
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            this._wallHint.text = what;
            process.wait_async(null, () => {
                this._wallHint.text = '';
            });
        } catch (e) {
            this._wallHint.text = `Could not run it: ${e.message}`;
        }
    }

    _onDestroy() {
        this._previews.destroy();
        this._cancellable.cancel();
        if (this._wallScrollId)
            this._wallAdjustment.disconnect(this._wallScrollId);
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        this._background.disconnect(this._backgroundId);
    }
});
