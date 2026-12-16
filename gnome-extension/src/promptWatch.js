// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork, simplified from Notchbar's providers/prompts.js:
// secret prompts (sudo/ssh/git askpass, via tools/material-isle-ask) shown
// in the island's peek with a password entry. The D-Bus reply is held until
// the user answers, dismisses, or 120s pass. Opt-in (`prompt-passwords`,
// off by default): with it off every Ask is refused at once and the caller
// (sudo &c.) falls back to the terminal. Prompt text is clipped; answers
// are never logged.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {readTextAsync} from './systemMonitor.js';

export const PROMPTS_PATH = '/io/github/sakib/MaterialIsle/Prompts';
const IFACE_NAME = 'io.github.sakib.MaterialIsle.Prompts';

const IFACE_XML = `<node>
  <interface name="${IFACE_NAME}">
    <method name="Ask">
      <arg type="s" name="kind" direction="in"/>
      <arg type="s" name="title" direction="in"/>
      <arg type="s" name="body" direction="in"/>
      <arg type="b" name="answered" direction="out"/>
      <arg type="s" name="answer" direction="out"/>
    </method>
  </interface>
</node>`;

const MAX_TITLE = 120;
const MAX_BODY = 400;
const TIMEOUT_SEC = 120;
// Ancestor comms that may legitimately ask: the helper itself (python3),
// through sudo from an interactive shell, or a direct gdbus/busctl call.
const CALLERS = new Set(['material-isle-ask', 'python3', 'python', 'sudo', 'bash', 'zsh', 'fish', 'gdbus', 'busctl']);

const clip = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';

function parentOf(stat) {
    const rest = stat?.slice(stat.lastIndexOf(')') + 2).split(' ');
    const ppid = Number(rest?.[1]);
    return Number.isInteger(ppid) ? ppid : 0;
}

export class PromptWatch {
    constructor(settings, onAsk) {
        this._settings = settings;
        this._onAsk = onAsk;
        this._pending = null; // invocation being answered
        this._timeoutId = 0;
        this._cancellable = new Gio.Cancellable();
        this._dbusImpl = Gio.DBusExportedObject.wrapJSObject(IFACE_XML, this);
        this._dbusImpl.export(Gio.DBus.session, PROMPTS_PATH);
    }

    // D-Bus: Ask('secret', title, body) -> (answered, answer), replied when answered.
    async AskAsync(params, invocation) {
        try {
            await this._ask(params, invocation);
        } catch {
            // Never leave a caller hanging, and never log prompt or answer.
            this._reply(invocation, false, '');
        }
    }

    async _ask(params, invocation) {
        const [kind, title, body] = params;
        if (kind !== 'secret' || !this._settings.get_boolean('prompt-passwords') || this._pending) {
            this._reply(invocation, false, '');
            return;
        }
        if (!await this._callerOk(invocation)) {
            this._reply(invocation, false, '');
            return;
        }
        this._pending = invocation;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SEC, () => {
            this._timeoutId = 0;
            this._finish('', false);
            return GLib.SOURCE_REMOVE;
        });
        const password = await this._onAsk({
            title: clip(title, MAX_TITLE) || 'Password required',
            body: clip(body, MAX_BODY),
        });
        this._finish(password ?? '', password !== null && password !== undefined);
    }

    _finish(value, answered) {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        const invocation = this._pending;
        this._pending = null;
        if (invocation)
            this._reply(invocation, answered, answered ? value : '');
    }

    _reply(invocation, answered, value) {
        try {
            invocation.return_value(new GLib.Variant('(bs)', [answered, value]));
        } catch {
            // Caller already gone.
        }
    }

    /** The sender's process ancestors (comm names): the helper, its sudo, or its shell must be among them. */
    async _callerOk(invocation) {
        let pid;
        try {
            const res = await Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus',
                'org.freedesktop.DBus', 'GetConnectionUnixProcessID',
                new GLib.Variant('(s)', [invocation.get_sender()]), new GLib.VariantType('(u)'),
                Gio.DBusCallFlags.NONE, -1, this._cancellable);
            [pid] = res.deepUnpack();
        } catch {
            return false;
        }
        for (let depth = 0; pid > 1 && depth < 10; depth++) {
            const comm = (await readTextAsync(`/proc/${pid}/comm`, this._cancellable))?.trim();
            if (comm && CALLERS.has(comm))
                return true;
            if (this._cancellable.is_cancelled() || depth === 9)
                return false;
            pid = parentOf(await readTextAsync(`/proc/${pid}/stat`, this._cancellable));
        }
        return false;
    }

    destroy() {
        this._finish('', false);
        this._cancellable.cancel();
        this._dbusImpl?.unexport();
        this._dbusImpl = null;
        this._settings = null;
        this._onAsk = null;
    }
}
