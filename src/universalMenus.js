import {isWindowMaximized} from './compat.js';

const item = (label, action, icon = null, shortcut = null, extra = {}) => ({
    label,
    action,
    icon,
    shortcut,
    enabled: true,
    ...extra,
});

const separator = () => ({type: 'separator'});
const header = label => ({type: 'section-header', label});
const submenu = (label, icon, children) => ({type: 'submenu', label, icon, children});

/**
 * Build the System Logo dropdown menu items.
 *
 * @param {string} osName
 * @returns {Array}
 */
export function buildSystemMenuItems(osName) {
    return [
        item(`About ${osName}`, 'system-about', 'dialog-information-symbolic'),
        separator(),
        item('System Settings…', 'system-settings', 'preferences-system-symbolic'),
        item('App Center', 'system-software', 'software-store-symbolic'),
        item('Global AppBar Preferences…', 'appbar-preferences', 'preferences-other-symbolic'),
        separator(),
        item('Terminal', 'system-terminal', 'utilities-terminal-symbolic'),
        item('System Monitor', 'system-monitor', 'utilities-system-monitor-symbolic'),
        item('Extensions', 'system-extensions-app', 'application-x-addon-symbolic'),
        separator(),
        item('Force Quit Application…', 'system-force-quit', 'process-stop-symbolic'),
        separator(),
        item('Lock Screen', 'system-lock', 'system-lock-screen-symbolic', '<Super>l'),
        item('Suspend', 'system-suspend', 'weather-clear-night-symbolic'),
        item('Restart…', 'system-restart', 'system-reboot-symbolic'),
        item('Log Out…', 'system-logout', 'system-log-out-symbolic'),
        item('Power Off…', 'system-poweroff', 'system-shutdown-symbolic'),
    ];
}

/**
 * Build the bold Active Application menu items.
 *
 * @param {{win: import('gi://Meta').Window|null, app: import('gi://Shell').App|null, appName: string}} ctx
 * @returns {Array}
 */
export function buildActiveAppMenuItems(ctx) {
    const {win, app, appName} = ctx;

    if (!win) {
        return [
            item(`Open ${appName}`, 'app-new-window', 'folder-symbolic'),
            item('Activities Overview', 'go-overview', 'view-grid-symbolic'),
            item('Show Applications', 'go-apps', 'view-app-grid-symbolic'),
            separator(),
            item('System Settings…', 'system-settings', 'preferences-system-symbolic'),
        ];
    }

    const canMin = win.can_minimize?.() ?? true;
    const canMax = win.can_maximize?.() ?? true;
    const maximized = isWindowMaximized(win);

    const items = [
        item(`New ${appName} Window`, 'app-new-window', 'window-new-symbolic', '<Control>n'),
        item('Preferences…', 'shortcut:<Control>comma', 'preferences-system-symbolic', '<Control>comma'),
        separator(),
        item('Hide Window', 'win-minimize', 'window-minimize-symbolic', '<Super>h', {enabled: canMin}),
        item(maximized ? 'Restore Window' : 'Maximize Window', 'win-maximize', 'window-maximize-symbolic', null, {enabled: canMax}),
        item('Hide Other Windows', 'app-hide-others', 'focus-windows-symbolic'),
        separator(),
        item(`Quit ${appName}`, 'app-quit', 'application-exit-symbolic', '<Control>q'),
    ];

    return items;
}

/**
 * Build the Universal Interactive top-panel menu columns (File, Edit, View, Go, Window, Help).
 *
 * @param {{
 *   win: import('gi://Meta').Window|null,
 *   app: import('gi://Shell').App|null,
 *   appName: string,
 *   settings: import('gi://Gio').Settings,
 * }} ctx
 * @returns {Array<{id: string, label: string, children: Array}>}
 */
export function buildUniversalMenuColumns(ctx) {
    const {win, settings} = ctx;
    const hasWin = Boolean(win);
    const isMax = isWindowMaximized(win);
    const isFs = win?.is_fullscreen?.() ?? false;
    const isAbove = win?.is_above?.() ?? false;
    const wm = global.workspace_manager;
    const activeWsIdx = wm.get_active_workspace_index();
    const totalWs = wm.n_workspaces;

    // Collect open non-skip-taskbar windows for the Window switcher section.
    const openWindowItems = [];
    for (const actor of global.get_window_actors()) {
        const w = actor.meta_window;
        if (!w || w.skip_taskbar)
            continue;
        const title = w.get_title() || w.get_wm_class() || 'Window';
        const shortTitle = title.length > 42 ? `${title.slice(0, 39)}…` : title;
        openWindowItems.push(
            item(shortTitle, `activate-window:${w.get_id()}`, 'window-symbolic', null, {
                checked: w === win,
            })
        );
    }

    const columns = [
        {
            id: 'file',
            settingKey: 'show-file-menu',
            label: 'File',
            children: [
                item('New Window', 'app-new-window', 'window-new-symbolic', '<Control>n'),
                item('New Tab', 'shortcut:<Control>t', 'tab-new-symbolic', '<Control>t', {enabled: hasWin}),
                item('Open…', 'shortcut:<Control>o', 'document-open-symbolic', '<Control>o', {enabled: hasWin}),
                separator(),
                item('Save', 'shortcut:<Control>s', 'document-save-symbolic', '<Control>s', {enabled: hasWin}),
                item('Save As…', 'shortcut:<Control><Shift>s', 'document-save-as-symbolic', '<Control><Shift>s', {enabled: hasWin}),
                separator(),
                item('Print…', 'shortcut:<Control>p', 'document-print-symbolic', '<Control>p', {enabled: hasWin}),
                separator(),
                item('Close Tab', 'shortcut:<Control>w', 'window-close-symbolic', '<Control>w', {enabled: hasWin}),
                item('Close Window', 'win-close', 'window-close-symbolic', '<Alt>F4', {enabled: hasWin}),
            ],
        },
        {
            id: 'edit',
            settingKey: 'show-edit-menu',
            label: 'Edit',
            children: [
                item('Undo', 'shortcut:<Control>z', 'edit-undo-symbolic', '<Control>z', {enabled: hasWin}),
                item('Redo', 'shortcut:<Control><Shift>z', 'edit-redo-symbolic', '<Control><Shift>z', {enabled: hasWin}),
                separator(),
                item('Cut', 'shortcut:<Control>x', 'edit-cut-symbolic', '<Control>x', {enabled: hasWin}),
                item('Copy', 'shortcut:<Control>c', 'edit-copy-symbolic', '<Control>c', {enabled: hasWin}),
                item('Paste', 'shortcut:<Control>v', 'edit-paste-symbolic', '<Control>v', {enabled: hasWin}),
                item('Delete', 'shortcut:Delete', 'edit-delete-symbolic', 'Delete', {enabled: hasWin}),
                item('Select All', 'shortcut:<Control>a', 'edit-select-all-symbolic', '<Control>a', {enabled: hasWin}),
                separator(),
                item('Find…', 'shortcut:<Control>f', 'edit-find-symbolic', '<Control>f', {enabled: hasWin}),
                item('Find & Replace…', 'shortcut:<Control>h', 'edit-find-replace-symbolic', '<Control>h', {enabled: hasWin}),
            ],
        },
        {
            id: 'view',
            settingKey: 'show-view-menu',
            label: 'View',
            children: [
                item('Zoom In', 'shortcut:<Control>plus', 'zoom-in-symbolic', '<Control>plus', {enabled: hasWin}),
                item('Zoom Out', 'shortcut:<Control>minus', 'zoom-out-symbolic', '<Control>minus', {enabled: hasWin}),
                item('Actual Size', 'shortcut:<Control>0', 'zoom-original-symbolic', '<Control>0', {enabled: hasWin}),
                separator(),
                item('Reload / Refresh', 'shortcut:<Control>r', 'view-refresh-symbolic', '<Control>r', {enabled: hasWin}),
                item(isFs ? 'Exit Full Screen' : 'Enter Full Screen', 'win-fullscreen', 'view-fullscreen-symbolic', 'F11', {
                    enabled: hasWin,
                    checked: isFs,
                }),
                separator(),
                item('Activities Overview', 'go-overview', 'view-grid-symbolic'),
                item('Application Grid', 'go-apps', 'view-app-grid-symbolic'),
            ],
        },
        {
            id: 'go',
            settingKey: 'show-go-menu',
            label: 'Go',
            children: [
                item('Back', 'shortcut:<Alt>Left', 'go-previous-symbolic', '<Alt>Left', {enabled: hasWin}),
                item('Forward', 'shortcut:<Alt>Right', 'go-next-symbolic', '<Alt>Right', {enabled: hasWin}),
                separator(),
                item('Home', 'place:home', 'user-home-symbolic'),
                item('Documents', 'place:documents', 'folder-documents-symbolic'),
                item('Downloads', 'place:downloads', 'folder-download-symbolic'),
                item('Pictures', 'place:pictures', 'folder-pictures-symbolic'),
                item('Recent Files', 'place:recent', 'document-open-recent-symbolic'),
                item('Trash', 'place:trash', 'user-trash-symbolic'),
                separator(),
                submenu('Workspace', 'preferences-desktop-workspaces-symbolic', [
                    item('Previous Workspace', 'go-workspace-prev', 'go-previous-symbolic', null, {
                        enabled: activeWsIdx > 0,
                    }),
                    item('Next Workspace', 'go-workspace-next', 'go-next-symbolic', null, {
                        enabled: activeWsIdx < totalWs - 1,
                    }),
                ]),
            ],
        },
        {
            id: 'window',
            settingKey: 'show-window-menu',
            label: 'Window',
            children: [
                item('Minimize', 'win-minimize', 'window-minimize-symbolic', null, {
                    enabled: hasWin && (win.can_minimize?.() ?? true),
                }),
                item(isMax ? 'Restore' : 'Maximize', 'win-maximize', 'window-maximize-symbolic', null, {
                    enabled: hasWin && (win.can_maximize?.() ?? true),
                    checked: isMax,
                }),
                separator(),
                item('Tile Left Half', 'win-tile-left', 'view-dual-symbolic', null, {enabled: hasWin}),
                item('Tile Right Half', 'win-tile-right', 'view-dual-symbolic', null, {enabled: hasWin}),
                item('Always on Top', 'win-always-on-top', 'go-top-symbolic', null, {
                    enabled: hasWin,
                    checked: isAbove,
                }),
                separator(),
                item('Move to Previous Workspace', 'win-workspace-prev', 'go-previous-symbolic', null, {
                    enabled: hasWin && activeWsIdx > 0,
                }),
                item('Move to Next Workspace', 'win-workspace-next', 'go-next-symbolic', null, {
                    enabled: hasWin && activeWsIdx < totalWs - 1,
                }),
                ...(openWindowItems.length > 0
                    ? [separator(), header('Open Windows'), ...openWindowItems]
                    : []),
            ],
        },
        {
            id: 'help',
            settingKey: 'show-help-menu',
            label: 'Help',
            children: [
                item('App Help', 'shortcut:F1', 'help-browser-symbolic', 'F1', {enabled: hasWin}),
                item('Ubuntu / GNOME Help', 'help-system', 'help-contents-symbolic'),
                separator(),
                item('Global AppBar Preferences…', 'appbar-preferences', 'preferences-system-symbolic'),
                item('About This System', 'system-about', 'dialog-information-symbolic'),
            ],
        },
    ];

    return columns.filter(col => settings.get_boolean(col.settingKey));
}
