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

const IDE_WINDOW_PATTERNS = [
    'antigravity',
    'code',
    'vscodium',
    'codium',
    'cursor',
    'windsurf',
];

function isIdeWindow(ctx) {
    const win = ctx?.win;
    if (!win)
        return false;

    const candidates = [
        win.get_wm_class?.(),
        win.get_wm_class_instance?.(),
        win.get_gtk_application_id?.(),
        ctx?.app?.get_id?.(),
        ctx?.appName,
    ]
        .filter(Boolean)
        .map(v => String(v).toLowerCase());

    return candidates.some(candidate =>
        IDE_WINDOW_PATTERNS.some(pat => candidate === pat || candidate.includes(pat))
    );
}

function buildIdeMenuColumns(ctx) {
    const {win, settings} = ctx;
    const isFs = win?.is_fullscreen?.() ?? false;

    const columns = [
        {
            id: 'ide-file',
            settingKey: 'show-file-menu',
            label: 'File',
            children: [
                item('New Text File', 'shortcut:<Control>n', 'document-new-symbolic', '<Control>n'),
                item('New Window', 'shortcut:<Control><Shift>n', 'window-new-symbolic', '<Control><Shift>n'),
                separator(),
                item('Open File…', 'shortcut:<Control>o', 'document-open-symbolic', '<Control>o'),
                item('Open Folder…', 'shortcut:<Control>k <Control>o', 'folder-open-symbolic', '<Control>k <Control>o'),
                separator(),
                item('Save', 'shortcut:<Control>s', 'document-save-symbolic', '<Control>s'),
                item('Save As…', 'shortcut:<Control><Shift>s', 'document-save-as-symbolic', '<Control><Shift>s'),
                item('Save All', 'shortcut:<Control>k s', 'document-save-symbolic', '<Control>k s'),
                separator(),
                submenu('Preferences', 'preferences-system-symbolic', [
                    item('Settings', 'shortcut:<Control>comma', 'preferences-system-symbolic', '<Control>comma'),
                    item('Keyboard Shortcuts', 'shortcut:<Control>k <Control>s', 'preferences-desktop-keyboard-shortcuts-symbolic', '<Control>k <Control>s'),
                    item('Color Theme', 'shortcut:<Control>k <Control>t', 'preferences-desktop-theme-symbolic', '<Control>k <Control>t'),
                ]),
                separator(),
                item('Close Editor', 'shortcut:<Control>w', 'window-close-symbolic', '<Control>w'),
                item('Close Folder', 'shortcut:<Control>k f', 'folder-symbolic', '<Control>k f'),
                item('Close Window', 'win-close', 'window-close-symbolic', '<Alt>F4'),
            ],
        },
        {
            id: 'ide-edit',
            settingKey: 'show-edit-menu',
            label: 'Edit',
            children: [
                item('Undo', 'shortcut:<Control>z', 'edit-undo-symbolic', '<Control>z'),
                item('Redo', 'shortcut:<Control><Shift>z', 'edit-redo-symbolic', '<Control><Shift>z'),
                separator(),
                item('Cut', 'shortcut:<Control>x', 'edit-cut-symbolic', '<Control>x'),
                item('Copy', 'shortcut:<Control>c', 'edit-copy-symbolic', '<Control>c'),
                item('Paste', 'shortcut:<Control>v', 'edit-paste-symbolic', '<Control>v'),
                separator(),
                item('Find', 'shortcut:<Control>f', 'edit-find-symbolic', '<Control>f'),
                item('Replace', 'shortcut:<Control>h', 'edit-find-replace-symbolic', '<Control>h'),
                separator(),
                item('Find in Files', 'shortcut:<Control><Shift>f', 'edit-find-symbolic', '<Control><Shift>f'),
                item('Replace in Files', 'shortcut:<Control><Shift>h', 'edit-find-replace-symbolic', '<Control><Shift>h'),
                separator(),
                item('Toggle Line Comment', 'shortcut:<Control>slash', null, '<Control>slash'),
                item('Toggle Block Comment', 'shortcut:<Control><Shift>a', null, '<Control><Shift>a'),
            ],
        },
        {
            id: 'ide-selection',
            label: 'Selection',
            children: [
                item('Select All', 'shortcut:<Control>a', 'edit-select-all-symbolic', '<Control>a'),
                item('Expand Selection', 'shortcut:<Shift><Alt>Right', null, '<Shift><Alt>Right'),
                item('Shrink Selection', 'shortcut:<Shift><Alt>Left', null, '<Shift><Alt>Left'),
                separator(),
                item('Copy Line Up', 'shortcut:<Control><Shift><Alt>Up', null, '<Control><Shift><Alt>Up'),
                item('Copy Line Down', 'shortcut:<Control><Shift><Alt>Down', null, '<Control><Shift><Alt>Down'),
                item('Move Line Up', 'shortcut:<Alt>Up', 'go-up-symbolic', '<Alt>Up'),
                item('Move Line Down', 'shortcut:<Alt>Down', 'go-down-symbolic', '<Alt>Down'),
                separator(),
                item('Add Cursor Above', 'shortcut:<Control><Alt>Up', null, '<Control><Alt>Up'),
                item('Add Cursor Below', 'shortcut:<Control><Alt>Down', null, '<Control><Alt>Down'),
                item('Add Cursors to Line Ends', 'shortcut:<Shift><Alt>i', null, '<Shift><Alt>i'),
                separator(),
                item('Add Next Occurrence', 'shortcut:<Control>d', null, '<Control>d'),
                item('Select All Occurrences', 'shortcut:<Control><Shift>l', null, '<Control><Shift>l'),
            ],
        },
        {
            id: 'ide-view',
            settingKey: 'show-view-menu',
            label: 'View',
            children: [
                item('Command Palette…', 'shortcut:<Control><Shift>p', 'system-search-symbolic', '<Control><Shift>p'),
                separator(),
                submenu('Appearance', 'view-grid-symbolic', [
                    item(isFs ? 'Exit Full Screen' : 'Full Screen', 'win-fullscreen', 'view-fullscreen-symbolic', 'F11', {checked: isFs}),
                    item('Zen Mode', 'shortcut:<Control>k z', null, '<Control>k z'),
                    separator(),
                    item('Primary Side Bar', 'shortcut:<Control>b', 'sidebar-show-symbolic', '<Control>b'),
                    item('Secondary Side Bar / Agent', 'shortcut:<Control><Alt>b', 'sidebar-show-symbolic', '<Control><Alt>b'),
                    item('Panel', 'shortcut:<Control>j', 'view-dual-symbolic', '<Control>j'),
                ]),
                separator(),
                item('Explorer', 'shortcut:<Control><Shift>e', 'folder-symbolic', '<Control><Shift>e'),
                item('Search', 'shortcut:<Control><Shift>f', 'edit-find-symbolic', '<Control><Shift>f'),
                item('Source Control', 'shortcut:<Control><Shift>g', 'vcs-branch-symbolic', '<Control><Shift>g'),
                item('Run', 'shortcut:<Control><Shift>d', 'media-playback-start-symbolic', '<Control><Shift>d'),
                item('Extensions', 'shortcut:<Control><Shift>x', 'application-x-addon-symbolic', '<Control><Shift>x'),
                separator(),
                item('Problems', 'shortcut:<Control><Shift>m', 'dialog-warning-symbolic', '<Control><Shift>m'),
                item('Output', 'shortcut:<Control><Shift>u', null, '<Control><Shift>u'),
                item('Debug Console', 'shortcut:<Control><Shift>y', null, '<Control><Shift>y'),
                item('Terminal', 'shortcut:<Control>grave', 'utilities-terminal-symbolic', '<Control>grave'),
                separator(),
                item('Word Wrap', 'shortcut:<Alt>z', null, '<Alt>z'),
            ],
        },
        {
            id: 'ide-go',
            settingKey: 'show-go-menu',
            label: 'Go',
            children: [
                item('Back', 'shortcut:<Control><Alt>minus', 'go-previous-symbolic', '<Control><Alt>minus'),
                item('Forward', 'shortcut:<Control><Shift>minus', 'go-next-symbolic', '<Control><Shift>minus'),
                item('Last Edit Location', 'shortcut:<Control>k <Control>q', null, '<Control>k <Control>q'),
                separator(),
                submenu('Switch Editor', 'view-paged-symbolic', [
                    item('Next Editor', 'shortcut:<Control>Page_Down', 'go-next-symbolic', '<Control>Page_Down'),
                    item('Previous Editor', 'shortcut:<Control>Page_Up', 'go-previous-symbolic', '<Control>Page_Up'),
                ]),
                separator(),
                item('Go to File…', 'shortcut:<Control>p', 'document-open-symbolic', '<Control>p'),
                item('Go to Symbol in Workspace…', 'shortcut:<Control>t', 'system-search-symbolic', '<Control>t'),
                item('Go to Symbol in Editor…', 'shortcut:<Control><Shift>o', null, '<Control><Shift>o'),
                item('Go to Definition', 'shortcut:F12', null, 'F12'),
                item('Go to References', 'shortcut:<Shift>F12', null, '<Shift>F12'),
                separator(),
                item('Go to Line/Column…', 'shortcut:<Control>g', null, '<Control>g'),
                item('Next Problem', 'shortcut:F8', 'go-down-symbolic', 'F8'),
                item('Previous Problem', 'shortcut:<Shift>F8', 'go-up-symbolic', '<Shift>F8'),
            ],
        },
        {
            id: 'ide-run',
            label: 'Run',
            children: [
                item('Start Debugging', 'shortcut:F5', 'media-playback-start-symbolic', 'F5'),
                item('Run Without Debugging', 'shortcut:<Control>F5', 'media-playback-start-symbolic', '<Control>F5'),
                item('Stop Debugging', 'shortcut:<Shift>F5', 'media-playback-stop-symbolic', '<Shift>F5'),
                item('Restart Debugging', 'shortcut:<Control><Shift>F5', 'view-refresh-symbolic', '<Control><Shift>F5'),
                separator(),
                item('Step Over', 'shortcut:F10', null, 'F10'),
                item('Step Into', 'shortcut:F11', null, 'F11'),
                item('Step Out', 'shortcut:<Shift>F11', null, '<Shift>F11'),
                item('Continue', 'shortcut:F5', null, 'F5'),
                separator(),
                item('Toggle Breakpoint', 'shortcut:F9', null, 'F9'),
            ],
        },
        {
            id: 'ide-terminal',
            label: 'Terminal',
            children: [
                item('New Terminal', 'shortcut:<Control><Shift>grave', 'utilities-terminal-symbolic', '<Control><Shift>grave'),
                item('Split Terminal', 'shortcut:<Control><Shift>5', 'view-dual-symbolic', '<Control><Shift>5'),
                separator(),
                item('Run Build Task…', 'shortcut:<Control><Shift>b', 'system-run-symbolic', '<Control><Shift>b'),
                item('Toggle Terminal', 'shortcut:<Control>grave', 'utilities-terminal-symbolic', '<Control>grave'),
            ],
        },
        {
            id: 'ide-help',
            settingKey: 'show-help-menu',
            label: 'Help',
            children: [
                item('Show All Commands', 'shortcut:<Control><Shift>p', 'system-search-symbolic', '<Control><Shift>p'),
                item('Documentation', 'shortcut:F1', 'help-browser-symbolic', 'F1'),
                separator(),
                item('Keyboard Shortcuts Reference', 'shortcut:<Control>k <Control>r', 'preferences-desktop-keyboard-shortcuts-symbolic', '<Control>k <Control>r'),
                separator(),
                item('Global AppBar Preferences…', 'appbar-preferences', 'preferences-system-symbolic'),
                item('About This System', 'system-about', 'dialog-information-symbolic'),
            ],
        },
    ];

    return columns.filter(col => !col.settingKey || settings.get_boolean(col.settingKey));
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
    if (isIdeWindow(ctx))
        return buildIdeMenuColumns(ctx);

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
