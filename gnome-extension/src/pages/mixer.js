// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork, from unixporn's pavucontrol-style widgets: a per-app
// volume mixer. Each application playing sound is a row with its icon, name,
// a slider and a mute button, driven by the shell's own Gvc mixer (the same
// one the volume OSD uses), so no daemon work is needed.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';

import {VERTICAL, iconSize} from '../compat.js';
import {Slider, icon, label} from '../widgets.js';
import {Page} from './page.js';

export const MixerPage = GObject.registerClass({GTypeName: 'MaterialIsleSrcPagesMixerMixerPage'},
class MixerPage extends Page {
    /** `height` is the expanded island's page height. */
    _init(daemon, settings, {height}) {
        super._init(daemon, {
            style_class: 'isle-page isle-mixer',
            layout_manager: new Clutter.BoxLayout({orientation: Clutter.Orientation.VERTICAL}),
            height,
        });
        this.name = 'mixer';
        this._settings = settings;
        this._mixer = getMixerControl();
        /** The row per stream id: {stream, ids, slider, mute, volume}. */
        this._rows = new Map();

        this._list = new St.BoxLayout({...VERTICAL, style_class: 'isle-mixer-list', x_expand: true});
        const scroll = new St.ScrollView({
            style_class: 'isle-mixer-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            x_expand: true,
            y_expand: true,
        });
        scroll.set_child(this._list);
        this._empty = label('Nothing is playing', 'isle-mixer-empty',
            {x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        stack.add_child(scroll);
        stack.add_child(this._empty);
        this.add_child(stack);

        this._mixerIds = [
            this._mixer.connect('stream-added', () => this._sync()),
            this._mixer.connect('stream-removed', () => this._sync()),
            this._mixer.connect('state-changed', () => this._sync()),
        ];
        this._settingsIds = ['mixer-show-all'].map(key =>
            settings.connect(`changed::${key}`, () => this._sync()));
        this.connect('destroy', () => this._onDestroy());
    }

    onActivate() {
        this._sync();
    }

    /** Hidden, the rows go: their per-stream handlers would keep refreshing them for nothing. */
    onDeactivate() {
        for (const [id, row] of [...this._rows]) {
            row.ids.forEach(signal => row.stream.disconnect(signal));
            row.actor.destroy();
            this._rows.delete(id);
        }
    }

    /** The streams to show: apps playing sound, or every stream with the setting on. */
    _streams() {
        const showAll = this._settings.get_boolean('mixer-show-all');
        return this._mixer.get_sink_inputs()
            .filter(stream => stream && stream.get_name() &&
                (showAll || (!stream.is_event_stream && !stream.is_virtual)))
            .sort((a, b) => a.get_name().localeCompare(b.get_name()));
    }

    /** Builds or drops rows to match the streams, then refreshes each. */
    _sync() {
        if (this.hidden || !this._list)
            return;
        const streams = this._streams();
        const shown = new Set(streams.map(stream => stream.get_id()));
        for (const [id, row] of [...this._rows]) {
            if (shown.has(id))
                continue;
            row.ids.forEach(signal => row.stream.disconnect(signal));
            row.actor.destroy();
            this._rows.delete(id);
        }
        for (const stream of streams) {
            if (!this._rows.has(stream.get_id()))
                this._rows.set(stream.get_id(), this._makeRow(stream));
            this._refresh(stream.get_id());
        }
        this._empty.visible = streams.length === 0;
    }

    _makeRow(stream) {
        const actor = new St.BoxLayout({style_class: 'isle-mixer-row', x_expand: true});
        const streamIcon = new St.Icon({gicon: icon(stream.get_icon_name() ?? 'audio-x-generic-symbolic'),
            icon_size: iconSize(18), y_align: Clutter.ActorAlign.CENTER});
        actor.add_child(streamIcon);
        const name = label(stream.get_name(), 'isle-mixer-name', {y_align: Clutter.ActorAlign.CENTER});
        name.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        actor.add_child(name);
        const slider = new Slider({scrollStep: 0.05});
        slider.x_expand = true;
        actor.add_child(slider);
        const mute = new St.Button({style_class: 'isle-button isle-button-flat isle-mixer-mute', can_focus: true,
            accessible_name: 'Mute'});
        mute.set_child(new St.Icon({gicon: icon('audio-volume-high-symbolic'), icon_size: iconSize(16)}));
        actor.add_child(mute);
        this._list.add_child(actor);

        const max = this._mixer.get_vol_max_norm();
        slider.connect('value-changed', () => {
            stream.set_volume(slider.value * max);
            stream.push_volume();
        });
        mute.connect('clicked', () => stream.change_is_muted(!stream.is_muted));
        const ids = [
            stream.connect('notify::volume', () => this._refresh(stream.get_id())),
            stream.connect('notify::is-muted', () => this._refresh(stream.get_id())),
        ];
        const row = {stream, actor, ids, slider, mute};
        return row;
    }

    /** Shows the stream's level and mute state without echoing a change back into it. */
    _refresh(id) {
        const row = this._rows.get(id);
        if (!row)
            return;
        const {stream, slider, mute} = row;
        const value = Math.min(1, stream.volume / this._mixer.get_vol_max_norm());
        if (Math.abs(slider.value - value) > 0.001)
            slider.value = value;
        mute.child.gicon = icon(stream.is_muted ? 'audio-volume-muted-symbolic' : 'audio-volume-high-symbolic');
        mute.accessible_name = stream.is_muted ? 'Unmute' : 'Mute';
    }

    _onDestroy() {
        this._mixerIds.forEach(id => this._mixer.disconnect(id));
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        for (const row of this._rows.values()) {
            row.ids.forEach(id => row.stream.disconnect(id));
            row.actor.destroy();
        }
        this._rows.clear();
    }
});
