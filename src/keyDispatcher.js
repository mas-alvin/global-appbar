import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import {getDefaultSeat} from './compat.js';

const SPECIAL_KEYVALS = {
    tab: Clutter.KEY_Tab,
    return: Clutter.KEY_Return,
    enter: Clutter.KEY_Return,
    escape: Clutter.KEY_Escape,
    esc: Clutter.KEY_Escape,
    space: Clutter.KEY_space,
    backspace: Clutter.KEY_BackSpace,
    delete: Clutter.KEY_Delete,
    left: Clutter.KEY_Left,
    right: Clutter.KEY_Right,
    up: Clutter.KEY_Up,
    down: Clutter.KEY_Down,
    home: Clutter.KEY_Home,
    end: Clutter.KEY_End,
    page_up: Clutter.KEY_Page_Up,
    page_down: Clutter.KEY_Page_Down,
    plus: Clutter.KEY_plus,
    equal: Clutter.KEY_equal,
    minus: Clutter.KEY_minus,
    comma: Clutter.KEY_comma,
    period: Clutter.KEY_period,
    slash: Clutter.KEY_slash,
    backslash: Clutter.KEY_backslash,
    bracketleft: Clutter.KEY_bracketleft,
    bracketright: Clutter.KEY_bracketright,
    grave: Clutter.KEY_grave,
    asciitilde: Clutter.KEY_asciitilde,
    f1: Clutter.KEY_F1,
    f2: Clutter.KEY_F2,
    f3: Clutter.KEY_F3,
    f4: Clutter.KEY_F4,
    f5: Clutter.KEY_F5,
    f6: Clutter.KEY_F6,
    f7: Clutter.KEY_F7,
    f8: Clutter.KEY_F8,
    f9: Clutter.KEY_F9,
    f10: Clutter.KEY_F10,
    f11: Clutter.KEY_F11,
    f12: Clutter.KEY_F12,
};

const MODIFIER_MAP = {
    ctrl: Clutter.KEY_Control_L,
    control: Clutter.KEY_Control_L,
    primary: Clutter.KEY_Control_L,
    shift: Clutter.KEY_Shift_L,
    alt: Clutter.KEY_Alt_L,
    super: Clutter.KEY_Super_L,
};

/**
 * Parse an accelerator string such as "<Control><Shift>z" into modifiers and keyval.
 *
 * @param {string} accelerator
 * @returns {{modifiers: number[], keyval: number}|null}
 */
export function parseAccelerator(accelerator) {
    if (!accelerator)
        return null;

    const modifiers = [];
    let rest = accelerator.trim();

    const tagRegex = /<([^>]+)>/g;
    let match;
    let lastIndex = 0;
    while ((match = tagRegex.exec(rest)) !== null) {
        const modKey = match[1].trim().toLowerCase();
        if (MODIFIER_MAP[modKey])
            modifiers.push(MODIFIER_MAP[modKey]);
        lastIndex = tagRegex.lastIndex;
    }

    const keyPart = rest.slice(lastIndex).trim();
    if (!keyPart)
        return null;

    const lower = keyPart.toLowerCase();
    let keyval = SPECIAL_KEYVALS[lower];
    if (!keyval) {
        if (keyPart.length === 1) {
            keyval = Clutter.unicode_to_keysym(keyPart.codePointAt(0));
        } else {
            keyval = Clutter[`KEY_${keyPart}`] ?? Clutter[`KEY_${lower}`] ?? 0;
        }
    }

    if (!keyval)
        return null;

    return {modifiers, keyval};
}

/**
 * Format an accelerator string for display in menu items (e.g., "Ctrl+Shift+Z").
 *
 * @param {string} accelerator
 * @returns {string}
 */
export function formatAccelerator(accelerator) {
    if (!accelerator)
        return '';

    const steps = accelerator.trim().split(/\s+/).filter(Boolean);
    if (steps.length > 1)
        return steps.map(formatAccelerator).filter(Boolean).join(' ');

    const parts = [];
    let rest = steps[0] ?? '';
    const tagRegex = /<([^>]+)>/g;
    let match;
    let lastIndex = 0;

    while ((match = tagRegex.exec(rest)) !== null) {
        const mod = match[1].trim().toLowerCase();
        if (mod === 'control' || mod === 'ctrl' || mod === 'primary')
            parts.push('Ctrl');
        else if (mod === 'shift')
            parts.push('Shift');
        else if (mod === 'alt')
            parts.push('Alt');
        else if (mod === 'super')
            parts.push('Super');
        lastIndex = tagRegex.lastIndex;
    }

    const key = rest.slice(lastIndex).trim();
    const keyLabels = {
        plus: '+',
        equal: '=',
        minus: '-',
        comma: ',',
        period: '.',
        slash: '/',
        backslash: '\\',
        bracketleft: '[',
        bracketright: ']',
        grave: '`',
        asciitilde: '~',
        Delete: 'Del',
        Left: '←',
        Right: '→',
        Up: '↑',
        Down: '↓',
    };

    if (key) {
        const label = keyLabels[key] ?? (key.length === 1 ? key.toUpperCase() : key);
        parts.push(label);
    }

    return parts.join('+');
}

/**
 * Dispatches virtual keyboard shortcuts safely on Wayland and X11.
 */
export class KeyDispatcher {
    constructor() {
        this._device = null;
        this._pendingTimers = new Set();
    }

    _ensureDevice() {
        if (this._device)
            return this._device;
        const seat = getDefaultSeat();
        if (!seat)
            return null;
        this._device = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        return this._device;
    }

    /**
     * Send a keyboard shortcut after ensuring the target window has focus.
     *
     * @param {string} accelerator
     * @param {import('gi://Meta').Window|null} targetWindow
     */
    sendShortcut(accelerator, targetWindow = null) {
        const steps = (accelerator ?? '')
            .trim()
            .split(/\s+/)
            .map(step => parseAccelerator(step))
            .filter(Boolean);
        if (steps.length === 0)
            return;

        if (targetWindow)
            targetWindow.activate(global.get_current_time());

        // Wait briefly so the closing popup menu releases its grab before emitting keys.
        const initialDelay = 75;
        const chordStepGap = 45;
        steps.forEach((parsed, idx) => {
            const delay = initialDelay + idx * chordStepGap;
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
                this._pendingTimers.delete(id);
                this._emitKeyCombo(parsed.modifiers, parsed.keyval);
                return GLib.SOURCE_REMOVE;
            });
            this._pendingTimers.add(id);
        });
    }

    _emitKeyCombo(modifiers, keyval) {
        const device = this._ensureDevice();
        if (!device)
            return;

        const nowUs = GLib.get_monotonic_time();
        for (const mod of modifiers)
            device.notify_keyval(nowUs, mod, Clutter.KeyState.PRESSED);

        device.notify_keyval(nowUs + 1000, keyval, Clutter.KeyState.PRESSED);
        device.notify_keyval(nowUs + 2000, keyval, Clutter.KeyState.RELEASED);

        for (let i = modifiers.length - 1; i >= 0; i--)
            device.notify_keyval(nowUs + 3000, modifiers[i], Clutter.KeyState.RELEASED);
    }

    /**
     * Open VS Code / Antigravity Command Palette, type a command query, and execute it.
     *
     * @param {string} commandText
     * @param {import('gi://Meta').Window|null} targetWindow
     */
    sendPaletteCommand(commandText, targetWindow = null) {
        const cleanQuery = (commandText ?? '')
            .toLowerCase()
            .replace(/[^a-z0-9 ]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (!cleanQuery)
            return;

        if (targetWindow)
            targetWindow.activate(global.get_current_time());

        const openPalette = parseAccelerator('<Control><Shift>p');
        const id1 = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => {
            this._pendingTimers.delete(id1);
            if (openPalette)
                this._emitKeyCombo(openPalette.modifiers, openPalette.keyval);
            return GLib.SOURCE_REMOVE;
        });
        this._pendingTimers.add(id1);

        const chars = Array.from(cleanQuery);
        const startTypingDelay = 420;
        const charStepMs = 14;

        chars.forEach((ch, idx) => {
            const delay = startTypingDelay + idx * charStepMs;
            const charId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
                this._pendingTimers.delete(charId);
                const device = this._ensureDevice();
                if (!device)
                    return GLib.SOURCE_REMOVE;
                const keyval = ch === ' '
                    ? Clutter.KEY_space
                    : Clutter.unicode_to_keysym(ch.codePointAt(0));
                if (keyval) {
                    const t = GLib.get_monotonic_time();
                    device.notify_keyval(t, keyval, Clutter.KeyState.PRESSED);
                    device.notify_keyval(t + 2000, keyval, Clutter.KeyState.RELEASED);
                }
                return GLib.SOURCE_REMOVE;
            });
            this._pendingTimers.add(charId);
        });

        const enterDelay = startTypingDelay + chars.length * charStepMs + 220;
        const enterId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, enterDelay, () => {
            this._pendingTimers.delete(enterId);
            const device = this._ensureDevice();
            if (device) {
                const t = GLib.get_monotonic_time();
                device.notify_keyval(t, Clutter.KEY_Return, Clutter.KeyState.PRESSED);
                device.notify_keyval(t + 2000, Clutter.KEY_Return, Clutter.KeyState.RELEASED);
            }
            return GLib.SOURCE_REMOVE;
        });
        this._pendingTimers.add(enterId);
    }

    destroy() {
        for (const id of this._pendingTimers)
            GLib.source_remove(id);
        this._pendingTimers.clear();
        this._device = null;
    }
}
