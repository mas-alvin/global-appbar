import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';

import {
    launchFirstDesktopApp,
    spawnFirstAvailable,
    tileWindow,
    toggleMaximizeWindow,
} from './compat.js';

const USER_DIR_URIS = {
    home: () => GLib.filename_to_uri(GLib.get_home_dir(), null),
    documents: () => GLib.filename_to_uri(
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS) || GLib.get_home_dir(), null),
    downloads: () => GLib.filename_to_uri(
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) || GLib.get_home_dir(), null),
    pictures: () => GLib.filename_to_uri(
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) || GLib.get_home_dir(), null),
    music: () => GLib.filename_to_uri(
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_MUSIC) || GLib.get_home_dir(), null),
    videos: () => GLib.filename_to_uri(
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_VIDEOS) || GLib.get_home_dir(), null),
    recent: () => 'recent:///',
    trash: () => 'trash:///',
};

/**
 * Executes system, application, window, navigation, and keyboard shortcut actions.
 */
export class ActionExecutor {
    /**
     * @param {{
     *   extension: import('resource:///org/gnome/shell/extensions/extension.js').Extension,
     *   keyDispatcher: import('./keyDispatcher.js').KeyDispatcher,
     *   dbusBridge: import('./dbusMenuBridge.js').DbusMenuBridge,
     *   openAboutDialog: () => void,
     *   openForceQuitDialog: () => void,
     * }} deps
     */
    constructor(deps) {
        this._extension = deps.extension;
        this._keyDispatcher = deps.keyDispatcher;
        this._dbusBridge = deps.dbusBridge;
        this._openAboutDialog = deps.openAboutDialog;
        this._openForceQuitDialog = deps.openForceQuitDialog;
        this._systemActions = SystemActions.getDefault();
    }

    /**
     * Execute a built-in action descriptor or shortcut.
     *
     * @param {string} action
     * @param {{win: import('gi://Meta').Window|null, app: import('gi://Shell').App|null}} context
     */
    execute(action, context) {
        const win = context?.win ?? global.display.focus_window ?? null;
        const app = context?.app ?? null;

        if (!action)
            return;

        if (action.startsWith('shortcut:')) {
            const accel = action.slice('shortcut:'.length);
            this._keyDispatcher.sendShortcut(accel, win);
            return;
        }

        if (action.startsWith('palette:')) {
            const cmdText = action.slice('palette:'.length);
            this._keyDispatcher.sendPaletteCommand(cmdText, win);
            return;
        }

        if (action.startsWith('place:')) {
            const place = action.slice('place:'.length);
            this._openPlace(place);
            return;
        }

        if (action.startsWith('uri:')) {
            const uri = action.slice('uri:'.length);
            try {
                Gio.AppInfo.launch_default_for_uri(uri, null);
            } catch (_e) {
                // Ignore unsupported URI.
            }
            return;
        }

        if (action.startsWith('activate-window:')) {
            const targetId = Number(action.slice('activate-window:'.length));
            this._activateWindowById(targetId);
            return;
        }

        if (action.startsWith('dbus-gtk:')) {
            const payload = JSON.parse(action.slice('dbus-gtk:'.length));
            this._dbusBridge.activateGtkAction(payload);
            return;
        }

        if (action.startsWith('dbus-canonical:')) {
            const payload = JSON.parse(action.slice('dbus-canonical:'.length));
            this._dbusBridge.activateCanonicalItem(payload);
            return;
        }

        switch (action) {
        // System actions
        case 'system-about':
            this._openAboutDialog();
            break;
        case 'system-settings':
            if (!launchFirstDesktopApp(['org.gnome.Settings.desktop', 'gnome-control-center.desktop']))
                spawnFirstAvailable(['gnome-control-center']);
            break;
        case 'system-software':
            if (!launchFirstDesktopApp([
                'snap-store_snap-store.desktop',
                'snap-store_ubuntu-software.desktop',
                'org.gnome.Software.desktop',
            ])) {
                spawnFirstAvailable(['snap-store', 'gnome-software']);
            }
            break;
        case 'system-monitor':
            if (!launchFirstDesktopApp(['org.gnome.SystemMonitor.desktop']))
                spawnFirstAvailable(['gnome-system-monitor', 'mission-center']);
            break;
        case 'system-terminal':
            if (!launchFirstDesktopApp([
                'org.gnome.Ptyxis.desktop',
                'org.gnome.Terminal.desktop',
                'org.gnome.Console.desktop',
            ])) {
                spawnFirstAvailable(['ptyxis', 'gnome-terminal', 'kgx', 'x-terminal-emulator']);
            }
            break;
        case 'system-extensions-app':
            if (!launchFirstDesktopApp([
                'com.mattjakeman.ExtensionManager.desktop',
                'org.gnome.Extensions.desktop',
            ])) {
                this._extension.openPreferences();
            }
            break;
        case 'appbar-preferences':
            this._extension.openPreferences();
            break;
        case 'system-force-quit':
            this._openForceQuitDialog();
            break;
        case 'system-lock':
            this._systemActions.activateLockScreen();
            break;
        case 'system-suspend':
            this._systemActions.activateSuspend();
            break;
        case 'system-restart':
            this._systemActions.activateRestart();
            break;
        case 'system-logout':
            this._systemActions.activateLogout();
            break;
        case 'system-poweroff':
            this._systemActions.activatePowerOff();
            break;

        // Application actions
        case 'app-new-window':
            if (app && app.can_open_new_window?.()) {
                app.open_new_window(-1);
            } else if (!win) {
                launchFirstDesktopApp(['org.gnome.Nautilus.desktop']);
            } else {
                this._keyDispatcher.sendShortcut('<Control>n', win);
            }
            break;
        case 'app-hide-others':
            this._hideOtherWindows(app);
            break;
        case 'app-quit':
            if (app)
                app.request_quit();
            else if (win)
                win.delete(global.get_current_time());
            break;

        // Window actions
        case 'win-minimize':
            if (win?.can_minimize?.())
                win.minimize();
            break;
        case 'win-maximize':
            toggleMaximizeWindow(win);
            break;
        case 'win-tile-left':
            tileWindow(win, 'left');
            break;
        case 'win-tile-right':
            tileWindow(win, 'right');
            break;
        case 'win-fullscreen':
            if (win) {
                if (win.is_fullscreen?.())
                    win.unmake_fullscreen();
                else
                    win.make_fullscreen();
            }
            break;
        case 'win-always-on-top':
            if (win) {
                if (win.is_above?.())
                    win.unmake_above();
                else
                    win.make_above();
            }
            break;
        case 'win-close':
            if (win)
                win.delete(global.get_current_time());
            break;
        case 'win-workspace-prev':
            this._moveWindowToAdjacentWorkspace(win, -1);
            break;
        case 'win-workspace-next':
            this._moveWindowToAdjacentWorkspace(win, 1);
            break;

        // Shell navigation actions
        case 'go-overview':
            Main.overview.toggle();
            break;
        case 'go-apps':
            Main.overview.showApps();
            break;
        case 'go-workspace-prev':
            this._switchWorkspace(-1);
            break;
        case 'go-workspace-next':
            this._switchWorkspace(1);
            break;
        case 'help-system':
            if (!launchFirstDesktopApp(['org.gnome.Yelp.desktop', 'yelp.desktop']))
                spawnFirstAvailable(['yelp']);
            break;
        default:
            break;
        }
    }

    _openPlace(place) {
        const uriBuilder = USER_DIR_URIS[place];
        if (!uriBuilder)
            return;
        try {
            Gio.AppInfo.launch_default_for_uri(uriBuilder(), null);
        } catch (e) {
            Main.notifyError('Global AppBar', `Could not open ${place}: ${e.message}`);
        }
    }

    _activateWindowById(windowId) {
        const actors = global.get_window_actors();
        for (const actor of actors) {
            const w = actor.meta_window;
            if (w && w.get_id() === windowId) {
                Main.activateWindow(w);
                return;
            }
        }
    }

    _hideOtherWindows(activeApp) {
        const activeWorkspace = global.workspace_manager.get_active_workspace();
        for (const win of activeWorkspace.list_windows()) {
            if (!win || win.skip_taskbar || win.minimized)
                continue;
            if (activeApp && activeApp.get_windows().includes(win))
                continue;
            if (win.can_minimize?.())
                win.minimize();
        }
    }

    _moveWindowToAdjacentWorkspace(win, delta) {
        if (!win)
            return;
        const wm = global.workspace_manager;
        const current = win.get_workspace()?.index() ?? wm.get_active_workspace_index();
        const targetIndex = current + delta;
        if (targetIndex < 0 || targetIndex >= wm.n_workspaces)
            return;
        const targetWs = wm.get_workspace_by_index(targetIndex);
        if (targetWs) {
            win.change_workspace(targetWs);
            targetWs.activate(global.get_current_time());
        }
    }

    _switchWorkspace(delta) {
        const wm = global.workspace_manager;
        const current = wm.get_active_workspace_index();
        const targetIndex = current + delta;
        if (targetIndex < 0 || targetIndex >= wm.n_workspaces)
            return;
        const ws = wm.get_workspace_by_index(targetIndex);
        ws?.activate(global.get_current_time());
    }
}
