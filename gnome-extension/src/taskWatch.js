// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork, adapted from Notchbar's providers/tasks.js: terminal
// task alerts over D-Bus. The shell hook (tools/shell-hook.sh) reports a
// command only once it has run past the threshold; this provider validates
// and bounds what any session client can make it hold, then hands running
// and finished tasks to the controller. Exit code and duration only —
// command output is never read. JS-side on purpose: these are timestamps
// and strings, no daemon work.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {MAX_COMMAND_LEN, MAX_FINISHED_MEMORY, MAX_TASKS, clampProgress, shouldFlash, validTaskId} from './taskRules.js';

export const BUS_NAME = 'io.github.sakib.MaterialIsle';
export const OBJECT_PATH = '/io/github/sakib/MaterialIsle/Tasks';
const IFACE_NAME = `${BUS_NAME}.Tasks`;

const IFACE_XML = `<node>
  <interface name="${IFACE_NAME}">
    <method name="Start">
      <arg type="s" name="id" direction="in"/>
      <arg type="s" name="command" direction="in"/>
    </method>
    <method name="Progress">
      <arg type="s" name="id" direction="in"/>
      <arg type="d" name="fraction" direction="in"/>
    </method>
    <method name="Finish">
      <arg type="s" name="id" direction="in"/>
      <arg type="i" name="exitCode" direction="in"/>
      <arg type="d" name="durationSec" direction="in"/>
    </method>
  </interface>
</node>`;

// A client's delayed Start can land after its Finish; ignore Starts for ids finished this recently.
const FINISHED_MEMORY_US = 60 * GLib.USEC_PER_SEC;

export class TaskWatch {
    constructor(settings, {onRunning, onFinish}) {
        this._settings = settings;
        this._onRunning = onRunning;
        this._onFinish = onFinish;
        this._tasks = new Map(); // id -> {command, startedUs, progress}
        this._finished = new Map(); // id -> monotonic time of Finish

        this._dbusImpl = Gio.DBusExportedObject.wrapJSObject(IFACE_XML, this);
        this._dbusImpl.export(Gio.DBus.session, OBJECT_PATH);
        this._nameId = Gio.bus_own_name_on_connection(Gio.DBus.session, BUS_NAME,
            Gio.BusNameOwnerFlags.NONE, null, () => {
                console.warn(`Material Isle: could not own ${BUS_NAME}; task alerts are off`);
            });
    }

    get _thresholdSec() {
        return this._settings.get_int('task-threshold-sec');
    }

    _recentlyFinished(id) {
        const now = GLib.get_monotonic_time();
        for (const [fid, at] of this._finished) {
            if (now - at > FINISHED_MEMORY_US)
                this._finished.delete(fid);
        }
        return this._finished.has(id);
    }

    // D-Bus methods (names must match the XML).
    Start(id, command) {
        if (!this._settings.get_boolean('task-alerts') || !validTaskId(id) || this._recentlyFinished(id))
            return;
        this._tasks.delete(id);
        if (this._tasks.size >= MAX_TASKS)
            return;
        const task = {
            command: String(command).slice(0, MAX_COMMAND_LEN),
            startedUs: GLib.get_monotonic_time(),
            progress: null,
        };
        this._tasks.set(id, task);
        this._onRunning?.({id, command: task.command, progress: null});
    }

    Progress(id, fraction) {
        const task = this._tasks.get(id);
        const progress = clampProgress(fraction);
        if (!task || progress === null)
            return;
        task.progress = progress;
        this._onRunning?.({id, command: task.command, progress});
    }

    Finish(id, exitCode, durationSec) {
        const task = this._tasks.get(id);
        if (!task)
            return;
        this._tasks.delete(id);
        this._finished.set(id, GLib.get_monotonic_time());
        if (this._finished.size > MAX_FINISHED_MEMORY)
            this._finished.delete(this._finished.keys().next().value);

        // Prefer the caller's duration (it saw the real start); fall back to ours.
        const ourSec = (GLib.get_monotonic_time() - task.startedUs) / GLib.USEC_PER_SEC;
        if (!shouldFlash(durationSec, ourSec, this._thresholdSec))
            return;
        const duration = Number.isFinite(durationSec) && durationSec >= 0 ? durationSec : ourSec;
        this._onFinish?.({
            id, command: task.command, exitCode: Number(exitCode) || 0,
            success: Number(exitCode) === 0, durationSec: duration,
        });
    }

    destroy() {
        this._tasks.clear();
        this._finished.clear();
        if (this._nameId)
            Gio.bus_unown_name(this._nameId);
        this._nameId = 0;
        this._dbusImpl?.unexport();
        this._dbusImpl = null;
        this._settings = null;
        this._onRunning = null;
        this._onFinish = null;
    }
}
