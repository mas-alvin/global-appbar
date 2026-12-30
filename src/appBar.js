import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { getOsRelease } from './compat.js';
import { formatAccelerator } from './keyDispatcher.js';
import { resolveSystemLogo } from './logoPresets.js';
import {
    buildActiveAppMenuItems,
    buildSystemMenuItems,
    buildUniversalMenuColumns,
} from './universalMenus.js';

const FONT_WEIGHT_MAP = {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
};

const LOGO_SETTING_KEYS = new Set([
    'show-system-menu',
    'system-logo-preset',
    'system-logo-symbolic',
    'system-logo-size',
    'system-logo-padding',
    'system-logo-left-margin',
    'auto-left-margin',
    'custom-logo-path',
]);

const TYPOGRAPHY_SETTING_KEYS = new Set([
    'match-app-menu-style',
    'font-family',
    'font-size',
    'active-app-weight',
    'menu-item-weight',
    'menu-item-spacing',
    'system-logo-margin',
    'auto-left-margin',
    'system-logo-left-margin',
]);

/**
 * Populates a PopupMenu or PopupSubMenuMenuItem recursively from descriptor items.
 *
 * @param {PopupMenu.PopupMenuBase} menu
 * @param {Array} items
 * @param {import('gi://Gio').Settings} settings
 * @param {(action: string) => void} onActivate
 */
function applyPopupMenuTheme(menu, isDark) {
    const actor = menu?.actor;
    if (!actor)
        return;
    actor.add_style_class_name('global-appbar-popup-menu');
    if (isDark) {
        actor.remove_style_class_name('global-appbar-popup-light');
        actor.add_style_class_name('global-appbar-popup-dark');
    } else {
        actor.remove_style_class_name('global-appbar-popup-dark');
        actor.add_style_class_name('global-appbar-popup-light');
    }
}

function populateMenu(menu, items, settings, onActivate) {
    menu.removeAll();
    const showIcons = settings.get_boolean('show-menu-icons');
    const showShortcuts = settings.get_boolean('show-shortcuts');
    const hasAnyIcon = showIcons && items.some(e => Boolean(e.icon));
    const hasAnyChecked = items.some(e => Boolean(e.checked));

    for (const entry of items) {
        if (entry.type === 'separator') {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            continue;
        }

        if (entry.type === 'section-header') {
            const hdr = new PopupMenu.PopupMenuItem(entry.label, { reactive: false });
            hdr.label.add_style_class_name('global-appbar-section-header');
            if (!hasAnyChecked && hdr._ornamentIcon)
                hdr._ornamentIcon.hide();
            menu.addMenuItem(hdr);
            continue;
        }

        if (entry.type === 'submenu') {
            const sub = new PopupMenu.PopupSubMenuMenuItem(
                entry.label,
                Boolean(showIcons && entry.icon)
            );
            if (!hasAnyChecked && sub._ornamentIcon)
                sub._ornamentIcon.hide();
            if (showIcons && entry.icon && sub.icon) {
                sub.icon.icon_name = entry.icon;
            } else if (hasAnyIcon) {
                const spacer = new St.Widget({ style_class: 'global-appbar-menu-icon-spacer' });
                sub.insert_child_at_index(spacer, sub._ornamentIcon ? 1 : 0);
            }
            if (entry.enabled === false)
                sub.setSensitive(false);
            populateMenu(sub.menu, entry.children ?? [], settings, onActivate);
            menu.addMenuItem(sub);
            continue;
        }

        const menuItem = new PopupMenu.PopupMenuItem(entry.label);
        menuItem.label.set_x_expand(true);
        if (!hasAnyChecked && menuItem._ornamentIcon)
            menuItem._ornamentIcon.hide();

        if (showIcons && entry.icon) {
            const icon = new St.Icon({
                icon_name: entry.icon,
                style_class: 'popup-menu-icon',
            });
            menuItem.insert_child_at_index(icon, menuItem._ornamentIcon ? 1 : 0);
        } else if (hasAnyIcon) {
            const spacer = new St.Widget({ style_class: 'global-appbar-menu-icon-spacer' });
            menuItem.insert_child_at_index(spacer, menuItem._ornamentIcon ? 1 : 0);
        }

        if (entry.checked)
            menuItem.setOrnament(PopupMenu.Ornament.CHECK);

        if (showShortcuts && entry.shortcut) {
            const formatted = formatAccelerator(entry.shortcut);
            if (formatted) {
                menuItem.add_child(new St.Label({
                    text: formatted,
                    y_align: Clutter.ActorAlign.CENTER,
                    style_class: 'global-appbar-shortcut',
                }));
            }
        }

        if (entry.enabled === false) {
            menuItem.setSensitive(false);
        } else if (entry.action) {
            menuItem.connect('activate', () => onActivate(entry.action));
        }

        menu.addMenuItem(menuItem);
    }
}

function attachRefreshSignals(button) {
    button.connect('button-press-event', () => {
        if (!button.menu.isOpen)
            button.refreshMenu();
        return Clutter.EVENT_PROPAGATE;
    });
    button.connect('touch-event', (_actor, event) => {
        if (event.type() === Clutter.EventType.TOUCH_BEGIN && !button.menu.isOpen)
            button.refreshMenu();
        return Clutter.EVENT_PROPAGATE;
    });
    button.connect('key-press-event', () => {
        if (!button.menu.isOpen)
            button.refreshMenu();
        return Clutter.EVENT_PROPAGATE;
    });
}

const AppBarButton = GObject.registerClass(
    class AppBarButton extends PanelMenu.Button {
        _init(labelText, styleClass = '') {
            super._init(0.0, labelText);
            this.add_style_class_name('global-appbar-button');
            if (styleClass)
                this.add_style_class_name(styleClass);

            this._menuBuilder = null;

            this._box = new St.BoxLayout({
                style_class: 'global-appbar-button-box',
            });

            this._icon = new St.Icon({
                style_class: 'global-appbar-app-icon system-status-icon',
                visible: false,
            });
            this._label = new St.Label({
                text: labelText,
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'global-appbar-label',
            });

            this._box.add_child(this._icon);
            this._box.add_child(this._label);
            this.add_child(this._box);

            attachRefreshSignals(this);
        }

        setLabel(text) {
            this._label.text = text;
        }

        setIcon(gicon, visible) {
            if (visible && gicon) {
                this._icon.gicon = gicon;
                this._icon.show();
            } else {
                this._icon.hide();
            }
        }

        applyTypography({ fontFamily, fontSize, fontWeight, spacing, marginLeft = 0 }) {
            const labelParts = [`font-weight: ${fontWeight};`];
            if (fontFamily) {
                const safeFamily = fontFamily.replace(/["\\;{}]/g, '');
                if (safeFamily)
                    labelParts.push(`font-family: "${safeFamily}", sans-serif;`);
            }
            if (fontSize > 0)
                labelParts.push(`font-size: ${fontSize}px;`);

            this._label.set_style(labelParts.join(' '));
            this._box.set_style(`padding-left: ${spacing}px; padding-right: ${spacing}px;`);
            this.set_style(
                `padding-left: 0px; padding-right: 0px; -natural-hpadding: 0px; -minimum-hpadding: 0px; margin-left: ${marginLeft}px;`
            );
            this._box.queue_relayout();
            this.queue_relayout();
        }

        setMenuBuilder(builderFn) {
            this._menuBuilder = builderFn;
            this.refreshMenu();
        }

        refreshMenu() {
            if (this._menuBuilder)
                this._menuBuilder(this.menu);
        }
    });

const SystemLogoButton = GObject.registerClass(
class SystemLogoButton extends PanelMenu.Button {
    _init(settings, extensionPath, leftEdgeMargin = 6) {
        super._init(0.0, 'System Menu');
        this.add_style_class_name('global-appbar-button');
        this.add_style_class_name('global-appbar-system-button');

        this._menuBuilder = null;

        this._icon = new St.Icon({
            style_class: 'global-appbar-system-icon system-status-icon',
        });
        this.add_child(this._icon);
        this.updateAppearance(settings, extensionPath, leftEdgeMargin);

        attachRefreshSignals(this);
    }

    updateAppearance(settings, extensionPath, leftEdgeMargin = 6) {
        const {gicon} = resolveSystemLogo(settings, extensionPath);
        const symbolic = settings.get_boolean('system-logo-symbolic');
        const size = settings.get_int('system-logo-size');
        const pillPadding = settings.get_int('system-logo-padding');

        this._icon.gicon = gicon;
        this._icon.icon_size = size;
        this._icon.style_class = symbolic
            ? 'global-appbar-system-icon system-status-icon'
            : 'global-appbar-system-icon global-appbar-system-icon-color';
        this._icon.set_style('padding: 0px; margin: 0px;');
        this.set_style(
            `margin-left: ${leftEdgeMargin}px; padding-left: ${pillPadding}px; padding-right: ${pillPadding}px; -natural-hpadding: 0px; -minimum-hpadding: 0px;`
        );
        this.queue_relayout();
    }

    setMenuBuilder(builderFn) {
        this._menuBuilder = builderFn;
        this.refreshMenu();
    }

    refreshMenu() {
        if (this._menuBuilder)
            this._menuBuilder(this.menu);
    }
});

/**
 * Manages the top-panel System button, Active Application button, and Smart Hybrid menu bar.
 */
export class AppBarController {
    /**
     * @param {{
     *   uuid: string,
     *   extensionPath: string,
     *   settings: import('gi://Gio').Settings,
     *   dbusBridge: import('./dbusMenuBridge.js').DbusMenuBridge,
     *   actionExecutor: import('./actionExecutor.js').ActionExecutor,
     * }} deps
     */
    constructor(deps) {
        this._uuid = deps.uuid;
        this._extensionPath = deps.extensionPath;
        this._settings = deps.settings;
        this._interfaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
        this._dbusBridge = deps.dbusBridge;
        this._actionExecutor = deps.actionExecutor;

        this._windowTracker = Shell.WindowTracker.get_default();
        this._appSystem = Shell.AppSystem.get_default();
        this._osName = getOsRelease().NAME || 'Ubuntu';
        this._systemButton = null;
        this._activeAppButton = null;
        this._columnButtons = [];
        this._activitiesHidden = false;
        this._syncToken = 0;
        this._trackedWin = null;
        this._fallbackTimerId = 0;
        this._hasInitialized = false;
        this._lastKnownAppName = '';

        this._connectSignals();
        this.syncAll();
        this._hasInitialized = true;
    }

    _connectSignals() {
        this._settings.connectObject('changed', (_s, key) => {
            if (key === 'hide-activities-button') {
                this._syncActivities();
                this._syncSystemButton();
                this.syncMenus();
            } else if (LOGO_SETTING_KEYS.has(key)) {
                this._syncSystemButton();
                this._syncActivities();
                this._applyAllTypography();
            } else if (TYPOGRAPHY_SETTING_KEYS.has(key)) {
                this._applyAllTypography();
            } else {
                this.syncMenus();
            }
        }, this);

        St.ThemeContext.get_for_stage(global.stage).connectObject('changed', () => {
            this._syncSystemButton();
            this._applyAllTypography();
            this._syncAllPopupThemes();
        }, this);

        this._interfaceSettings.connectObject('changed::color-scheme', () => {
            this._syncAllPopupThemes();
        }, this);

        global.display.connectObject('notify::focus-window', () => this.syncMenus(), this);
        this._windowTracker.connectObject(
            'notify::focus-app', () => this.syncMenus(),
            'startup-sequence-changed', () => this.syncMenus(),
            this
        );
    }

    _isDarkInterface() {
        return this._interfaceSettings?.get_string('color-scheme') === 'prefer-dark';
    }

    _syncAllPopupThemes() {
        const isDark = this._isDarkInterface();
        for (const btn of [this._systemButton, this._activeAppButton, ...this._columnButtons]) {
            if (btn?.menu)
                applyPopupMenuTheme(btn.menu, isDark);
        }
    }

    syncAll() {
        this._syncActivities();
        this._syncSystemButton();
        this.syncMenus();
    }

    _measureRightPanelEdgeSpace() {
        try {
            const rightBox = Main.panel._rightBox;
            const children = rightBox?.get_children?.() ?? [];
            let targetButton = null;
            for (let i = children.length - 1; i >= 0; i--) {
                const c = children[i];
                if (!c.visible)
                    continue;
                targetButton = c.get_first_child?.() ?? c;
                break;
            }

            let rightEdge = 12;
            const node = targetButton?.get_theme_node?.();
            if (node) {
                const [hasNat, natPad] = node.lookup_length('-natural-hpadding', false);
                const padRight = node.get_padding(St.Side.RIGHT) || 0;
                const marginRight = node.get_margin(St.Side.RIGHT) || 0;
                const measured = (hasNat ? natPad : 0) + padRight + marginRight;
                if (measured > 0)
                    rightEdge = measured;
            }

            const panelNode = Main.panel.get_theme_node?.();
            if (panelNode) {
                const panelRight = panelNode.get_padding(St.Side.RIGHT) || 0;
                const panelLeft = panelNode.get_padding(St.Side.LEFT) || 0;
                rightEdge += panelRight - panelLeft;
            }

            return Math.max(4, Math.min(32, Math.round(rightEdge)));
        } catch (_e) {
            return 12;
        }
    }

    _computeLeftEdgeMargin(innerPadding) {
        if (!this._settings.get_boolean('hide-activities-button'))
            return 0;

        if (!this._settings.get_boolean('auto-left-margin'))
            return this._settings.get_int('system-logo-left-margin');

        const rightSpace = this._measureRightPanelEdgeSpace();
        return Math.max(0, Math.round(rightSpace - innerPadding));
    }

    _typographyFor(isActiveApp) {
        const matchStyle = this._settings.get_boolean('match-app-menu-style');
        const weightKey = isActiveApp && !matchStyle
            ? this._settings.get_string('active-app-weight')
            : this._settings.get_string('menu-item-weight');

        const spacing = this._settings.get_int('menu-item-spacing');
        const showSystemMenu = this._settings.get_boolean('show-system-menu');
        let marginLeft = 0;
        if (isActiveApp) {
            marginLeft = showSystemMenu
                ? this._settings.get_int('system-logo-margin')
                : this._computeLeftEdgeMargin(spacing);
        }

        return {
            fontFamily: this._settings.get_string('font-family').trim(),
            fontSize: this._settings.get_int('font-size'),
            fontWeight: FONT_WEIGHT_MAP[weightKey] ?? '400',
            spacing,
            marginLeft,
        };
    }

    _applyAllTypography() {
        this._activeAppButton?.applyTypography(this._typographyFor(true));
        const itemTypo = this._typographyFor(false);
        for (const btn of this._columnButtons)
            btn.applyTypography(itemTypo);
    }

    _syncActivities() {
        const activities = Main.panel.statusArea['activities'];
        if (!activities)
            return;

        const hide = this._settings.get_boolean('hide-activities-button');
        if (hide && !this._activitiesHidden) {
            activities.hide();
            this._activitiesHidden = true;
        } else if (!hide && this._activitiesHidden) {
            activities.show();
            this._activitiesHidden = false;
        }

        if (!hide && activities.container?.get_parent() === Main.panel._leftBox)
            Main.panel._leftBox.set_child_at_index(activities.container, 0);

        let idx = this._basePanelIndex();
        if (this._systemButton?.container?.get_parent() === Main.panel._leftBox)
            Main.panel._leftBox.set_child_at_index(this._systemButton.container, idx++);
        if (this._activeAppButton?.container?.get_parent() === Main.panel._leftBox)
            Main.panel._leftBox.set_child_at_index(this._activeAppButton.container, idx++);
        for (const btn of this._columnButtons) {
            if (btn.container?.get_parent() === Main.panel._leftBox)
                Main.panel._leftBox.set_child_at_index(btn.container, idx++);
        }
    }

    _basePanelIndex() {
        const hideActivities = this._settings.get_boolean('hide-activities-button');
        return hideActivities ? 0 : 1;
    }

    _syncSystemButton() {
        const show = this._settings.get_boolean('show-system-menu');
        const pillPadding = this._settings.get_int('system-logo-padding');
        const leftEdgeMargin = this._computeLeftEdgeMargin(pillPadding);

        if (show && !this._systemButton) {
            this._systemButton = new SystemLogoButton(this._settings, this._extensionPath, leftEdgeMargin);
            applyPopupMenuTheme(this._systemButton.menu, this._isDarkInterface());
            this._systemButton.setMenuBuilder(menu => {
                const items = buildSystemMenuItems(this._osName);
                populateMenu(menu, items, this._settings, action => {
                    this._actionExecutor.execute(action, this._currentContext());
                });
            });
            this._bindHover(this._systemButton);
            Main.panel.addToStatusArea(
                `${this._uuid}-system`,
                this._systemButton,
                this._basePanelIndex(),
                'left'
            );
        } else if (!show && this._systemButton) {
            this._systemButton.destroy();
            this._systemButton = null;
        } else if (show && this._systemButton) {
            this._systemButton.updateAppearance(this._settings, this._extensionPath, leftEdgeMargin);
        }
    }

    _ensureActiveAppButton() {
        if (this._activeAppButton) {
            this._activeAppButton.refreshMenu();
            return;
        }

        const initialCtx = this._currentContext();
        this._activeAppButton = new AppBarButton(initialCtx.appName, 'global-appbar-active-app');
        applyPopupMenuTheme(this._activeAppButton.menu, this._isDarkInterface());
        this._activeAppButton.applyTypography(this._typographyFor(true));
        this._activeAppButton.setMenuBuilder(menu => {
            const ctx = this._currentContext();
            const items = buildActiveAppMenuItems(ctx);
            populateMenu(menu, items, this._settings, action => {
                this._actionExecutor.execute(action, ctx);
            });
        });
        this._bindHover(this._activeAppButton);

        const index = this._basePanelIndex() + (this._systemButton ? 1 : 0);
        Main.panel.addToStatusArea(`${this._uuid}-app`, this._activeAppButton, index, 'left');
    }

    _trackFocusedWindow(win) {
        if (this._trackedWin === win)
            return;
        if (this._trackedWin) {
            this._trackedWin.disconnectObject(this);
            this._trackedWin = null;
        }
        if (win) {
            this._trackedWin = win;
            win.connectObject(
                'notify::wm-class', () => this.syncMenus(),
                'notify::gtk-application-id', () => this.syncMenus(),
                this
            );
        }
    }

    _clearFallbackTimer() {
        if (this._fallbackTimerId) {
            GLib.source_remove(this._fallbackTimerId);
            this._fallbackTimerId = 0;
        }
    }

    _resolveStartingApp() {
        const sequences = this._windowTracker.get_startup_sequences?.() ?? [];
        for (let i = sequences.length - 1; i >= 0; i--) {
            const seq = sequences[i];
            if (!seq || seq.get_completed?.())
                continue;
            const appId = seq.get_application_id?.() || '';
            const app = appId ? this._appSystem.lookup_app(appId) : null;
            const name = app?.get_name?.() || seq.get_name?.() || seq.get_wmclass?.() || '';
            if (name)
                return { app, name };
        }

        const starting = this._appSystem.get_running().find(a => a.state === Shell.AppState.STARTING);
        if (starting)
            return { app: starting, name: starting.get_name() || '' };

        return null;
    }

    _applyNameOverrides(win, app, rawName) {
        const wmClass = win?.get_wm_class?.() || '';
        const appId = app?.get_id?.() || '';
        const gtkAppId = win?.get_gtk_application_id?.() || '';

        let overrides = {};
        try {
            overrides = this._settings.get_value('app-name-overrides').deepUnpack() ?? {};
        } catch (_e) {
            overrides = {};
        }

        const candidates = [appId, gtkAppId, wmClass, rawName].filter(Boolean);
        for (const [pattern, customLabel] of Object.entries(overrides)) {
            if (!customLabel)
                continue;
            const pLower = pattern.toLowerCase();
            if (candidates.some(c => c.toLowerCase() === pLower)) {
                return customLabel === '{title}'
                    ? (win?.get_title?.() || rawName)
                    : customLabel;
            }
        }

        if (rawName.toLowerCase() === 'gjs' || wmClass.toLowerCase() === 'gjs') {
            const gjsCustom = this._settings.get_string('gjs-app-name').trim();
            if (gjsCustom === '{title}')
                return win?.get_title?.() || 'Extensions';
            if (gjsCustom)
                return gjsCustom;
            if (gtkAppId) {
                const info = Gio.DesktopAppInfo.new(`${gtkAppId}.desktop`);
                if (info?.get_name())
                    return info.get_name();
            }
            return win?.get_title?.() || rawName;
        }

        return rawName;
    }

    _resolveDisplayAppName(win, app, starting = null) {
        const fallbackName = this._settings.get_string('desktop-fallback-name') || 'Desktop';
        if (!win) {
            if (starting?.name)
                return this._applyNameOverrides(null, starting.app, starting.name);
            return fallbackName;
        }

        const wmClass = win.get_wm_class?.() || '';
        const gtkAppId = win.get_gtk_application_id?.() || '';
        const rawName = app?.get_name?.() || wmClass || win.get_title?.() || gtkAppId ||
            this._lastKnownAppName || 'Application';
        return this._applyNameOverrides(win, app, rawName);
    }

    _currentContext() {
        const win = global.display.focus_window ?? null;
        if (win) {
            const app = this._windowTracker.get_window_app(win) ?? this._windowTracker.focus_app;
            const appName = this._resolveDisplayAppName(win, app, null);
            return { win, app, appName, deferredFallback: false };
        }

        const starting = this._resolveStartingApp();
        if (starting) {
            const appName = this._resolveDisplayAppName(null, starting.app, starting);
            return { win: null, app: starting.app, appName, deferredFallback: false };
        }

        // Avoid flashing Desktop fallback during brief launch/focus transitions.
        if (this._hasInitialized && this._lastKnownAppName) {
            return {
                win: null,
                app: null,
                appName: this._lastKnownAppName,
                deferredFallback: true,
            };
        }

        const appName = this._resolveDisplayAppName(null, null, null);
        return { win: null, app: null, appName, deferredFallback: false };
    }

    async syncMenus(allowImmediateFallback = false) {
        const token = ++this._syncToken;
        try {
            const win = global.display.focus_window ?? null;
            this._trackFocusedWindow(win);

            if (win || this._resolveStartingApp()) {
                this._clearFallbackTimer();
            } else if (!allowImmediateFallback && this._hasInitialized && this._lastKnownAppName) {
                if (!this._fallbackTimerId) {
                    this._fallbackTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                        this._fallbackTimerId = 0;
                        if (!global.display.focus_window && !this._resolveStartingApp()) {
                            this._lastKnownAppName = '';
                            this.syncMenus(true);
                        }
                        return GLib.SOURCE_REMOVE;
                    });
                }
            }

            this._syncSystemButton();
            this._ensureActiveAppButton();

            const ctx = this._currentContext();
            if (!ctx.deferredFallback && ctx.win)
                this._lastKnownAppName = ctx.appName;

            this._activeAppButton.setLabel(ctx.appName);
            this._activeAppButton.applyTypography(this._typographyFor(true));

            const showAppIcon = this._settings.get_boolean('show-app-icon');
            const gicon = ctx.app?.get_icon?.() ?? null;
            this._activeAppButton.setIcon(gicon, showAppIcon);

            const mode = this._settings.get_string('menu-mode');
            let columns = null;

            if (mode === 'hybrid' || mode === 'dbus-only')
                columns = await this._dbusBridge.fetchMenusForWindow(ctx.win);

            // Abort if focus changed or extension was disabled while awaiting D-Bus.
            if (token !== this._syncToken || !this._activeAppButton)
                return;

            if (!columns || columns.length === 0) {
                if (mode === 'dbus-only')
                    columns = [];
                else
                    columns = buildUniversalMenuColumns({ ...ctx, settings: this._settings });
            }

            this._rebuildColumnButtons(columns);
        } catch (e) {
            console.error(`[Global AppBar] syncMenus failed: ${e?.message ?? e}`);
        }
    }

    _rebuildColumnButtons(columns) {
        for (const btn of this._columnButtons)
            btn.destroy();
        this._columnButtons = [];

        const startIndex = this._basePanelIndex() +
            (this._systemButton ? 1 : 0) +
            (this._activeAppButton ? 1 : 0);
        const itemTypo = this._typographyFor(false);

        columns.forEach((col, i) => {
            const btn = new AppBarButton(col.label, 'global-appbar-menu-item');
            applyPopupMenuTheme(btn.menu, this._isDarkInterface());
            btn.applyTypography(itemTypo);

            // Eagerly populate menu items so PopupMenu.open() never sees an empty menu.
            btn.setMenuBuilder(menu => {
                const liveCtx = this._currentContext();
                let items = col.children;
                if (col.id) {
                    const liveCols = buildUniversalMenuColumns({ ...liveCtx, settings: this._settings });
                    const matching = liveCols.find(c => c.id === col.id);
                    if (matching)
                        items = matching.children;
                }
                populateMenu(menu, items, this._settings, action => {
                    this._actionExecutor.execute(action, liveCtx);
                });
            });

            this._bindHover(btn);
            Main.panel.addToStatusArea(`${this._uuid}-col-${i}`, btn, startIndex + i, 'left');
            this._columnButtons.push(btn);
        });
    }

    _bindHover(btn) {
        if (btn._hoverBound)
            return;
        btn._hoverBound = true;
        btn.connect('enter-event', () => {
            if (this._settings.get_boolean('hover-switch-menus'))
                this._onHoverSwitch(btn);
        });
    }

    _onHoverSwitch(targetButton) {
        if (targetButton.menu?.isOpen)
            return;
        const allButtons = [
            ...(this._systemButton ? [this._systemButton] : []),
            ...(this._activeAppButton ? [this._activeAppButton] : []),
            ...this._columnButtons,
        ];
        const openButton = allButtons.find(b => b !== targetButton && b.menu?.isOpen);
        if (openButton) {
            openButton.menu.close(false);
            targetButton.refreshMenu?.();
            targetButton.menu.open(true);
        }
    }

    destroy() {
        this._syncToken++;
        this._clearFallbackTimer();
        if (this._trackedWin) {
            this._trackedWin.disconnectObject(this);
            this._trackedWin = null;
        }
        global.display.disconnectObject(this);
        this._windowTracker.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._interfaceSettings.disconnectObject(this);
        this._settings.disconnectObject(this);

        for (const btn of this._columnButtons)
            btn.destroy();
        this._columnButtons = [];

        this._activeAppButton?.destroy();
        this._activeAppButton = null;

        this._systemButton?.destroy();
        this._systemButton = null;

        const activities = Main.panel.statusArea['activities'];
        if (activities && this._activitiesHidden) {
            activities.show();
            this._activitiesHidden = false;
        }
    }
}
