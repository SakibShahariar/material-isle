// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: pure rules for the wallpaper page (theme.js,
// wallpaperThumbs.js). No GI imports, so node tests can use them.

/** A cache name for one version of a wallpaper: its path and modification time hashed.
 * The same file changed gets a new name, so a stale preview is never shown. */
export function thumbKey(path, mtime) {
    const text = `${path}\n${mtime}`;
    let hash = 5381;
    for (let i = 0; i < text.length; i++)
        hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
    return `${hash.toString(16).padStart(8, '0')}-${text.length.toString(16)}`;
}

/** Whether a file's content type is a still image the preview can decode. */
export function isWallpaperImage(contentType) {
    return /^image\/(png|jpeg|webp|gif|bmp|tiff)$/.test(contentType ?? '');
}
