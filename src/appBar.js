import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {getOsRelease} from './compat.js';
import {resolveSystemLogoIcon} from './dialogs.js';
import {formatAccelerator} from './keyDispatcher.js';
import {
    buildActiveAppMenuItems,
    buildSystemMenuItems,
    buildUniversalMenuColumns,
} from './universalMenus.js';

/**
 * Populates a PopupMenu or PopupSubMenuMenuItem recursively from descriptor items.
 *
 * @param {PopupMenu.PopupMenuBase} menu
 * @param {Array} items
 * @param {import('gi://Gio').Settings} settings
 * @param {(action: string) => void} onActivate
 */
function populateMenu(menu, items, settings, onActivate) {
    menu.removeAll();
    const showIcons = settings.get_boolean('show-menu-icons');
    const showShortcuts = settings.get_boolean('show-shortcuts');

    for (const entry of items) {
        if (entry.type === 'separator') {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            continue;
        }

        if (entry.type === 'section-header') {
            const hdr = new PopupMenu.PopupMenuItem(entry.label, {reactive: false});
            hdr.label.add_style_class_name('global-appbar-section-header');
            menu.addMenuItem(hdr);
            continue;
        }

        if (entry.type === 'submenu') {
            const sub = new PopupMenu.PopupSubMenuMenuItem(entry.label, Boolean(showIcons && entry.icon));
            if (showIcons && entry.icon && sub.icon)
                sub.icon.icon_name = entry.icon;
            if (entry.enabled === false)
                sub.setSensitive(false);
            populateMenu(sub.menu, entry.children ?? [], settings, onActivate);
            menu.addMenuItem(sub);
            continue;
        }

        const menuItem = new PopupMenu.PopupMenuItem(entry.label);
        menuItem.label.set_x_expand(true);

        if (showIcons && entry.icon) {
            const icon = new St.Icon({
                icon_name: entry.icon,
                style_class: 'popup-menu-icon',
            });
            menuItem.insert_child_at_index(icon, 1);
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

const AppBarButton = GObject.registerClass(
class AppBarButton extends PanelMenu.Button {
    _init(labelText, styleClass = '') {
        super._init(0.0, labelText);
        this.add_style_class_name('global-appbar-button');
        if (styleClass)
            this.add_style_class_name(styleClass);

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
});

const SystemLogoButton = GObject.registerClass(
class SystemLogoButton extends PanelMenu.Button {
    _init(settings) {
        super._init(0.0, 'System Menu');
        this.add_style_class_name('global-appbar-button');
        this.add_style_class_name('global-appbar-system-button');

        this._icon = new St.Icon({
            gicon: resolveSystemLogoIcon(settings),
            style_class: 'global-appbar-system-icon system-status-icon',
        });
        this.add_child(this._icon);
    }

    updateIcon(settings) {
        this._icon.gicon = resolveSystemLogoIcon(settings);
    }
});

/**
 * Manages the top-panel System button, Active Application button, and Smart Hybrid menu bar.
 */
export class AppBarController {
    /**
     * @param {{
     *   uuid: string,
     *   settings: import('gi://Gio').Settings,
     *   dbusBridge: import('./dbusMenuBridge.js').DbusMenuBridge,
     *   actionExecutor: import('./actionExecutor.js').ActionExecutor,
     * }} deps
     */
    constructor(deps) {
        this._uuid = deps.uuid;
        this._settings = deps.settings;
        this._dbusBridge = deps.dbusBridge;
        this._actionExecutor = deps.actionExecutor;

        this._windowTracker = Shell.WindowTracker.get_default();
        this._osName = getOsRelease().NAME || 'Ubuntu';
        this._systemButton = null;
        this._activeAppButton = null;
        this._columnButtons = [];
        this._activitiesHidden = false;
        this._syncToken = 0;

        this._connectSignals();
        this.syncAll();
    }

    _connectSignals() {
        this._settings.connectObject('changed', (_s, key) => {
            if (key === 'hide-activities-button')
                this._syncActivities();
            else if (key === 'show-system-menu' || key === 'system-logo-style' || key === 'custom-logo-path')
                this._syncSystemButton();
            this.syncMenus();
        }, this);

        global.display.connectObject('notify::focus-window', () => this.syncMenus(), this);
        this._windowTracker.connectObject('notify::focus-app', () => this.syncMenus(), this);
    }

    syncAll() {
        this._syncActivities();
        this._syncSystemButton();
        this.syncMenus();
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
            Main.panel._leftBox.set_child_at_index(this._activeAppButton.container, idx);
    }

    _basePanelIndex() {
        const hideActivities = this._settings.get_boolean('hide-activities-button');
        return hideActivities ? 0 : 1;
    }

    _syncSystemButton() {
        const show = this._settings.get_boolean('show-system-menu');
        if (show && !this._systemButton) {
            this._systemButton = new SystemLogoButton(this._settings);
            this._systemButton.menu.connect('open-state-changed', (_menu, isOpen) => {
                if (isOpen) {
                    const items = buildSystemMenuItems(this._osName);
                    populateMenu(this._systemButton.menu, items, this._settings, action => {
                        this._actionExecutor.execute(action, this._currentContext());
                    });
                }
            });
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
            this._systemButton.updateIcon(this._settings);
        }
    }

    _ensureActiveAppButton() {
        if (this._activeAppButton)
            return;

        this._activeAppButton = new AppBarButton('Desktop', 'global-appbar-active-app');
        this._activeAppButton.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                const ctx = this._currentContext();
                const items = buildActiveAppMenuItems(ctx);
                populateMenu(this._activeAppButton.menu, items, this._settings, action => {
                    this._actionExecutor.execute(action, ctx);
                });
            }
        });

        const index = this._basePanelIndex() + (this._systemButton ? 1 : 0);
        Main.panel.addToStatusArea(`${this._uuid}-app`, this._activeAppButton, index, 'left');
    }

    _currentContext() {
        const win = global.display.focus_window ?? null;
        const app = win
            ? (this._windowTracker.get_window_app(win) ?? this._windowTracker.focus_app)
            : null;
        const fallbackName = this._settings.get_string('desktop-fallback-name') || 'Desktop';
        const appName = app?.get_name() || win?.get_wm_class() || fallbackName;
        return {win, app, appName};
    }

    async syncMenus() {
        const token = ++this._syncToken;
        this._syncSystemButton();
        this._ensureActiveAppButton();

        const ctx = this._currentContext();
        this._activeAppButton.setLabel(ctx.appName);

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
                columns = buildUniversalMenuColumns({...ctx, settings: this._settings});
        }

        this._rebuildColumnButtons(columns, ctx);
    }

    _rebuildColumnButtons(columns, ctx) {
        for (const btn of this._columnButtons)
            btn.destroy();
        this._columnButtons = [];

        const startIndex = this._basePanelIndex() +
            (this._systemButton ? 1 : 0) +
            (this._activeAppButton ? 1 : 0);

        columns.forEach((col, i) => {
            const btn = new AppBarButton(col.label, 'global-appbar-menu-item');
            btn.menu.connect('open-state-changed', (_menu, isOpen) => {
                if (!isOpen)
                    return;

                // Refresh universal columns on open so window list & checkmarks are live.
                const liveCtx = this._currentContext();
                let items = col.children;
                if (col.id) {
                    const liveCols = buildUniversalMenuColumns({...liveCtx, settings: this._settings});
                    const matching = liveCols.find(c => c.id === col.id);
                    if (matching)
                        items = matching.children;
                }
                populateMenu(btn.menu, items, this._settings, action => {
                    this._actionExecutor.execute(action, liveCtx);
                });
            });

            if (this._settings.get_boolean('hover-switch-menus')) {
                btn.connect('enter-event', () => this._onHoverSwitch(btn));
            }

            Main.panel.addToStatusArea(`${this._uuid}-col-${i}`, btn, startIndex + i, 'left');
            this._columnButtons.push(btn);
        });

        // Also allow hover-switching onto System and Active App buttons when a menu is already open.
        if (this._settings.get_boolean('hover-switch-menus')) {
            if (this._systemButton && !this._systemButton._hoverBound) {
                this._systemButton._hoverBound = true;
                this._systemButton.connect('enter-event', () => this._onHoverSwitch(this._systemButton));
            }
            if (this._activeAppButton && !this._activeAppButton._hoverBound) {
                this._activeAppButton._hoverBound = true;
                this._activeAppButton.connect('enter-event', () => this._onHoverSwitch(this._activeAppButton));
            }
        }
    }

    _onHoverSwitch(targetButton) {
        const allButtons = [
            ...(this._systemButton ? [this._systemButton] : []),
            ...(this._activeAppButton ? [this._activeAppButton] : []),
            ...this._columnButtons,
        ];
        const openButton = allButtons.find(b => b !== targetButton && b.menu?.isOpen);
        if (openButton) {
            openButton.menu.close(false);
            targetButton.menu.open(true);
        }
    }

    destroy() {
        this._syncToken++;
        global.display.disconnectObject(this);
        this._windowTracker.disconnectObject(this);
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
