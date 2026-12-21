// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: wallpaper previews, decoded once and cached.
// A wallpaper is a camera-sized image; decoding it whole for a 112 px card
// is what made the page slow to open and hang the shell now and then. Here
// each file is decoded at card scale off the main loop (a stream at scale,
// as the shelf's previews are), saved as a small PNG in the cache, and from
// then on read straight from there. At most two decode at a time, and none
// while the page is away.

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {thumbKey} from './wallpaperRules.js';

/** Decoded at this many pixels a side: twice a card's longest side (150 CSS px), for HiDPI. */
const EDGE = 320;
/** Decodes running at once: more read a folder faster but spike the loop and the disk. */
const AT_ONCE = 2;

export class WallpaperThumbs {
    constructor() {
        this._dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'material-isle', 'wallpapers']);
        GLib.mkdir_with_parents(this._dir, 0o755);
        this._cancellable = new Gio.Cancellable();
        /** path -> Promise of the preview's path, or null. */
        this._loads = new Map();
        this._queue = [];
        this._running = 0;
    }

    /** The preview of `path` as a Promise of a PNG path (or null): from the cache when there is one. */
    get(path) {
        if (this._cancellable.is_cancelled())
            this._cancellable = new Gio.Cancellable();
        if (!this._loads.has(path)) {
            const load = this._load(path).catch(e => {
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.warn(`Material Isle: no wallpaper preview for ${path}: ${e.message}`);
                return null;
            });
            this._loads.set(path, load);
            // A failure is tried again next time the page opens.
            load.then(preview => preview ?? this._loads.delete(path));
        }
        return this._loads.get(path);
    }

    async _load(path) {
        const info = await new Promise((resolve, reject) => {
            Gio.File.new_for_path(path).query_info_async('time::modified', Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_LOW, this._cancellable, (source, result) => {
                    try {
                        resolve(source.query_info_finish(result));
                    } catch (e) {
                        reject(e);
                    }
                });
        });
        // The decode size is part of the name: a bigger card never reuses a smaller preview.
        const cache = `${this._dir}/${thumbKey(path, info.get_attribute_uint64('time::modified'))}-${EDGE}.png`;
        if (GLib.file_test(cache, GLib.FileTest.EXISTS))
            return cache;
        return this._queued(() => this._decode(path, cache));
    }

    /** Runs `work` with at most AT_ONCE others. */
    _queued(work) {
        return new Promise((resolve, reject) => {
            this._queue.push({work, resolve, reject});
            this._pump();
        });
    }

    _pump() {
        while (this._running < AT_ONCE && this._queue.length) {
            const {work, resolve, reject} = this._queue.shift();
            this._running++;
            work().then(resolve, reject).finally(() => {
                this._running--;
                this._pump();
            });
        }
    }

    /** Reads `path` at card scale and saves the small copy as `cache`; null when it is no readable image. */
    async _decode(path, cache) {
        let stream;
        try {
            stream = await new Promise((resolve, reject) => {
                Gio.File.new_for_path(path).read_async(GLib.PRIORITY_LOW, this._cancellable, (source, result) => {
                    try {
                        resolve(source.read_finish(result));
                    } catch (e) {
                        reject(e);
                    }
                });
            });
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            return null;
        }
        let pixbuf;
        try {
            pixbuf = await new Promise((resolve, reject) => {
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, EDGE, EDGE, true, this._cancellable,
                    (_source, result) => {
                        try {
                            resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));
                        } catch (e) {
                            reject(e);
                        }
                    });
            });
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            return null;
        } finally {
            stream.close_async(GLib.PRIORITY_LOW, null, () => {});
        }
        const out = Gio.MemoryOutputStream.new_resizable();
        await new Promise((resolve, reject) => {
            pixbuf.save_to_streamv_async(out, 'png', [], [], this._cancellable, (_source, result) => {
                try {
                    GdkPixbuf.Pixbuf.save_to_stream_finish(result);
                    resolve();
                } catch (e) {
                    reject(e);
                }
            });
        });
        out.close(null);
        // Written whole or not at all: a half PNG would be read as one next time.
        const temp = `${cache}.${GLib.get_monotonic_time()}`;
        if (!GLib.file_set_contents(temp, out.steal_as_bytes().get_data()))
            return null;
        if (Gio.File.new_for_path(temp).move(Gio.File.new_for_path(cache),
            Gio.FileCopyFlags.OVERWRITE, null, null) !== true)
            return null;
        return cache;
    }

    /** Stops every decode and read (the page went away); the next get starts afresh. */
    cancel() {
        this._cancellable.cancel();
        this._queue = [];
        this._loads.clear();
    }

    destroy() {
        this.cancel();
    }
}
