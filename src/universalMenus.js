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

function isObsWindow(ctx) {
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

    return candidates.some(
        c => c === 'obs' || c.includes('obs-studio') || c.includes('obsproject') || c.includes('obs studio')
    );
}

function buildObsMenuColumns(ctx) {
    const {win, settings} = ctx;
    const isMax = isWindowMaximized(win);
    const isFs = win?.is_fullscreen?.() ?? false;
    const isAbove = win?.is_above?.() ?? false;

    const columns = [
        {
            id: 'obs-file',
            settingKey: 'show-file-menu',
            label: 'File',
            children: [
                item('Show Recordings', 'place:videos', 'folder-videos-symbolic'),
                item('Show Settings Folder', 'uri:file:///home/dev-alvin/snap/obs-studio/common/.config/obs-studio', 'folder-open-symbolic'),
                separator(),
                item('Close Window', 'win-close', 'window-close-symbolic', '<Alt>F4'),
                item('Exit OBS Studio', 'app-quit', 'application-exit-symbolic', '<Control>q'),
            ],
        },
        {
            id: 'obs-edit',
            settingKey: 'show-edit-menu',
            label: 'Edit',
            children: [
                item('Undo', 'shortcut:<Control>z', 'edit-undo-symbolic', '<Control>z'),
                item('Redo', 'shortcut:<Control><Shift>z', 'edit-redo-symbolic', '<Control><Shift>z'),
                separator(),
                item('Copy Source', 'shortcut:<Control>c', 'edit-copy-symbolic', '<Control>c'),
                item('Paste Source', 'shortcut:<Control>v', 'edit-paste-symbolic', '<Control>v'),
                item('Copy Filters', 'shortcut:<Control><Shift>c', 'edit-copy-symbolic', '<Control><Shift>c'),
                item('Paste Filters', 'shortcut:<Control><Shift>v', 'edit-paste-symbolic', '<Control><Shift>v'),
                item('Remove Selected', 'shortcut:Delete', 'edit-delete-symbolic', 'Delete'),
                separator(),
                submenu('Transform', 'view-restore-symbolic', [
                    item('Edit Transform…', 'shortcut:<Control>e', null, '<Control>e'),
                    item('Reset Transform', 'shortcut:<Control>r', 'edit-clear-symbolic', '<Control>r'),
                    separator(),
                    item('Fit to Screen', 'shortcut:<Control>f', 'zoom-fit-best-symbolic', '<Control>f'),
                    item('Stretch to Screen', 'shortcut:<Control>s', null, '<Control>s'),
                    item('Center to Screen', 'shortcut:<Control>d', null, '<Control>d'),
                ]),
                submenu('Order', 'view-sort-ascending-symbolic', [
                    item('Move Up', 'shortcut:<Control>Up', 'go-up-symbolic', '<Control>Up'),
                    item('Move Down', 'shortcut:<Control>Down', 'go-down-symbolic', '<Control>Down'),
                    item('Move to Top', 'shortcut:<Control>Home', 'go-top-symbolic', '<Control>Home'),
                    item('Move to Bottom', 'shortcut:<Control>End', 'go-bottom-symbolic', '<Control>End'),
                ]),
            ],
        },
        {
            id: 'obs-view',
            settingKey: 'show-view-menu',
            label: 'View',
            children: [
                item(isFs ? 'Exit Fullscreen Interface' : 'Fullscreen Interface', 'shortcut:F11', 'view-fullscreen-symbolic', 'F11', {checked: isFs}),
                separator(),
                item('Always On Top', 'win-always-on-top', 'go-top-symbolic', null, {checked: isAbove}),
                item('Minimize', 'win-minimize', 'window-minimize-symbolic'),
                item(isMax ? 'Restore' : 'Maximize', 'win-maximize', 'window-maximize-symbolic', null, {checked: isMax}),
            ],
        },
        {
            id: 'obs-docks',
            label: 'Docks',
            children: [
                item('Tile Left Half', 'win-tile-left', 'view-dual-symbolic'),
                item('Tile Right Half', 'win-tile-right', 'view-dual-symbolic'),
            ],
        },
        {
            id: 'obs-profile',
            label: 'Profile',
            children: [
                item('Open Profiles Folder', 'uri:file:///home/dev-alvin/snap/obs-studio/common/.config/obs-studio/basic/profiles', 'folder-open-symbolic'),
            ],
        },
        {
            id: 'obs-scenes',
            label: 'Scene Collection',
            children: [
                item('Open Scenes Folder', 'uri:file:///home/dev-alvin/snap/obs-studio/common/.config/obs-studio/basic/scenes', 'folder-open-symbolic'),
            ],
        },
        {
            id: 'obs-tools',
            label: 'Tools',
            children: [
                item('Show Log Files', 'uri:file:///home/dev-alvin/snap/obs-studio/common/.config/obs-studio/logs', 'text-x-generic-symbolic'),
            ],
        },
        {
            id: 'obs-help',
            settingKey: 'show-help-menu',
            label: 'Help',
            children: [
                item('OBS Help Portal', 'uri:https://obsproject.com/help', 'help-browser-symbolic'),
                item('Show Log Files', 'uri:file:///home/dev-alvin/snap/obs-studio/common/.config/obs-studio/logs', 'folder-open-symbolic'),
                separator(),
                item('Global AppBar Preferences…', 'appbar-preferences', 'preferences-system-symbolic'),
            ],
        },
    ];

    return columns.filter(col => !col.settingKey || settings.get_boolean(col.settingKey));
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
                item('New File…', 'palette:File: New File...', 'document-new-symbolic'),
                item('New Window', 'shortcut:<Control><Shift>n', 'window-new-symbolic', '<Control><Shift>n'),
                item('New Window with Profile', 'palette:Workspaces: New Window with Profile', 'window-new-symbolic'),
                separator(),
                item('Open File…', 'shortcut:<Control>o', 'document-open-symbolic', '<Control>o'),
                item('Open Folder…', 'shortcut:<Control>k <Control>o', 'folder-open-symbolic', '<Control>k <Control>o'),
                item('Open Workspace from File…', 'shortcut:<Control>k <Alt>o', 'folder-open-symbolic'),
                submenu('Open Recent', 'document-open-recent-symbolic', [
                    item('Reopen Closed Editor', 'shortcut:<Control><Shift>t', null, '<Control><Shift>t'),
                    separator(),
                    item('Open Recent…', 'shortcut:<Control>r', 'document-open-recent-symbolic', '<Control>r'),
                    item('Clear Recently Opened…', 'palette:File: Clear Recently Opened', 'edit-clear-symbolic'),
                ]),
                separator(),
                item('Add Folder to Workspace…', 'shortcut:<Control>k <Alt>a', 'folder-new-symbolic'),
                item('Save Workspace As…', 'shortcut:<Control>k <Alt>s', 'document-save-as-symbolic'),
                item('Duplicate Workspace', 'palette:Workspaces: Duplicate As Workspace in New Window'),
                separator(),
                item('Save', 'shortcut:<Control>s', 'document-save-symbolic', '<Control>s'),
                item('Save As…', 'shortcut:<Control><Shift>s', 'document-save-as-symbolic', '<Control><Shift>s'),
                item('Save All', 'palette:File: Save All', 'document-save-symbolic'),
                separator(),
                submenu('Share', 'emblem-shared-symbolic', [
                    item('Export Profile…', 'palette:Profiles: Export Profile...'),
                ]),
                separator(),
                item('Auto Save', 'palette:File: Toggle Auto Save'),
                item('Revert File', 'palette:File: Revert File', 'document-revert-symbolic'),
                separator(),
                submenu('Preferences', 'preferences-system-symbolic', [
                    item('Profiles', 'palette:Profiles: Switch Profile...'),
                    item('Settings', 'shortcut:<Control>comma', 'preferences-system-symbolic', '<Control>comma'),
                    item('Extensions', 'shortcut:<Control><Shift>x', 'application-x-addon-symbolic', '<Control><Shift>x'),
                    item('Keyboard Shortcuts', 'shortcut:<Control>k <Control>s', 'preferences-desktop-keyboard-shortcuts-symbolic', '<Control>k <Control>s'),
                    item('Snippets', 'palette:Snippets: Configure Snippets'),
                    separator(),
                    item('Color Theme', 'shortcut:<Control>k <Control>t', 'preferences-desktop-theme-symbolic', '<Control>k <Control>t'),
                    item('File Icon Theme', 'palette:Preferences: File Icon Theme'),
                    separator(),
                    item('Backup and Sync Settings…', 'palette:Settings Sync: Backup and Sync Settings'),
                ]),
                separator(),
                item('Close Editor', 'shortcut:<Control>w', 'window-close-symbolic', '<Control>w'),
                item('Close Folder', 'shortcut:<Control>k f', 'folder-symbolic', '<Control>k f'),
                item('Close Window', 'shortcut:<Control><Shift>w', 'window-close-symbolic', '<Control><Shift>w'),
                separator(),
                item('Exit', 'shortcut:<Control>q', 'application-exit-symbolic', '<Control>q'),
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
                submenu('Copy As', 'edit-copy-symbolic', [
                    item('Copy Path', 'shortcut:<Shift><Alt>c', null, '<Shift><Alt>c'),
                    item('Copy Relative Path', 'shortcut:<Control>k <Control><Shift>c', null, '<Control>k <Control><Shift>c'),
                ]),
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
                item('Emmet: Expand Abbreviation', 'palette:Emmet: Expand Abbreviation'),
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
                item('Duplicate Selection', 'palette:Duplicate Selection'),
                separator(),
                item('Add Cursor Above', 'shortcut:<Control><Alt>Up', null, '<Control><Alt>Up'),
                item('Add Cursor Below', 'shortcut:<Control><Alt>Down', null, '<Control><Alt>Down'),
                item('Add Cursors to Line Ends', 'shortcut:<Shift><Alt>i', null, '<Shift><Alt>i'),
                item('Add Next Occurrence', 'shortcut:<Control>d', null, '<Control>d'),
                item('Add Previous Occurrence', 'palette:Add Selection To Previous Find Match'),
                item('Select All Occurrences', 'shortcut:<Control><Shift>l', null, '<Control><Shift>l'),
                separator(),
                item('Switch to Alt+Click for Multi-Cursor', 'palette:Toggle Multi-Cursor Modifier'),
                item('Column Selection Mode', 'palette:Toggle Column Selection Mode'),
            ],
        },
        {
            id: 'ide-view',
            settingKey: 'show-view-menu',
            label: 'View',
            children: [
                item('Command Palette…', 'shortcut:<Control><Shift>p', 'system-search-symbolic', '<Control><Shift>p'),
                item('Open View…', 'palette:View: Open View'),
                separator(),
                submenu('Appearance', 'view-grid-symbolic', [
                    item(isFs ? 'Exit Full Screen' : 'Full Screen', 'win-fullscreen', 'view-fullscreen-symbolic', 'F11', {checked: isFs}),
                    item('Zen Mode', 'shortcut:<Control>k z', null, '<Control>k z'),
                    item('Centered Layout', 'palette:View: Toggle Centered Layout'),
                    separator(),
                    item('Menu Bar', 'palette:View: Toggle Menu Bar'),
                    item('Primary Side Bar', 'shortcut:<Control>b', 'sidebar-show-symbolic', '<Control>b'),
                    item('Secondary Side Bar / Agent', 'shortcut:<Control><Alt>b', 'sidebar-show-symbolic', '<Control><Alt>b'),
                    item('Status Bar', 'palette:View: Toggle Status Bar Visibility'),
                    item('Panel', 'shortcut:<Control>j', 'view-dual-symbolic', '<Control>j'),
                    separator(),
                    item('Move Primary Side Bar Right/Left', 'palette:View: Toggle Primary Side Bar Position'),
                    submenu('Activity Bar Position', null, [
                        item('Default (Side)', 'palette:View: Move Activity Bar to Side'),
                        item('Top', 'palette:View: Move Activity Bar to Top'),
                        item('Bottom', 'palette:View: Move Activity Bar to Bottom'),
                        item('Hidden', 'palette:View: Hide Activity Bar'),
                    ]),
                    submenu('Panel Position', null, [
                        item('Top', 'palette:View: Move Panel To Top'),
                        item('Left', 'palette:View: Move Panel Left'),
                        item('Right', 'palette:View: Move Panel Right'),
                        item('Bottom', 'palette:View: Move Panel To Bottom'),
                    ]),
                    separator(),
                    item('Minimap', 'palette:View: Toggle Minimap'),
                    item('Breadcrumbs', 'palette:View: Toggle Breadcrumbs'),
                    item('Sticky Scroll', 'palette:View: Toggle Sticky Scroll'),
                    item('Render Whitespace', 'palette:View: Toggle Render Whitespace'),
                    item('Render Control Characters', 'palette:View: Toggle Control Characters'),
                    separator(),
                    item('Zoom In', 'shortcut:<Control>equal', 'zoom-in-symbolic', '<Control>equal'),
                    item('Zoom Out', 'shortcut:<Control>minus', 'zoom-out-symbolic', '<Control>minus'),
                    item('Reset Zoom', 'shortcut:<Control>0', 'zoom-original-symbolic', '<Control>0'),
                ]),
                submenu('Editor Layout', 'view-dual-symbolic', [
                    item('Split Up', 'palette:View: Split Editor Up'),
                    item('Split Down', 'palette:View: Split Editor Down'),
                    item('Split Left', 'palette:View: Split Editor Left'),
                    item('Split Right', 'shortcut:<Control>backslash', null, '<Control>backslash'),
                    item('Split in Group', 'shortcut:<Control>k <Control><Shift>backslash', null, '<Control>k <Control><Shift>backslash'),
                    item('Join in Group', 'palette:View: Join Editor in Group'),
                    separator(),
                    item('Move Editor into New Window', 'palette:View: Move Editor into New Window'),
                    item('Copy Editor into New Window', 'palette:View: Copy Editor into New Window'),
                    separator(),
                    item('Single', 'palette:View: Single Column Editor Layout'),
                    item('Two Columns', 'palette:View: Two Columns Editor Layout'),
                    item('Three Columns', 'palette:View: Three Columns Editor Layout'),
                    item('Two Rows', 'palette:View: Two Rows Editor Layout'),
                    item('Three Rows', 'palette:View: Three Rows Editor Layout'),
                    item('Grid (2x2)', 'palette:View: Grid Editor Layout (2x2)'),
                    item('Two Rows Right', 'palette:View: Two Rows Right Editor Layout'),
                    item('Two Columns Bottom', 'palette:View: Two Columns Bottom Editor Layout'),
                    separator(),
                    item('Flip Layout', 'shortcut:<Shift><Alt>0', null, '<Shift><Alt>0'),
                ]),
                separator(),
                item('Explorer', 'shortcut:<Control><Shift>e', 'folder-symbolic', '<Control><Shift>e'),
                item('Search', 'shortcut:<Control><Shift>f', 'edit-find-symbolic', '<Control><Shift>f'),
                item('Source Control', 'shortcut:<Control><Shift>g', 'vcs-branch-symbolic', '<Control><Shift>g'),
                item('Run', 'shortcut:<Control><Shift>d', 'media-playback-start-symbolic', '<Control><Shift>d'),
                item('Extensions', 'shortcut:<Control><Shift>x', 'application-x-addon-symbolic', '<Control><Shift>x'),
                item('Chat / Agent', 'shortcut:<Control>l', 'user-available-symbolic', '<Control>l'),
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
                    separator(),
                    item('Next Used Editor', 'shortcut:<Control>Tab', null, '<Control>Tab'),
                    item('Previous Used Editor', 'shortcut:<Control><Shift>Tab', null, '<Control><Shift>Tab'),
                    separator(),
                    item('Next Editor in Group', 'shortcut:<Control>k <Control>Page_Down', null, '<Control>k <Control>Page_Down'),
                    item('Previous Editor in Group', 'shortcut:<Control>k <Control>Page_Up', null, '<Control>k <Control>Page_Up'),
                ]),
                submenu('Switch Group', 'view-grid-symbolic', [
                    item('Group 1', 'shortcut:<Control>1', null, '<Control>1'),
                    item('Group 2', 'shortcut:<Control>2', null, '<Control>2'),
                    item('Group 3', 'shortcut:<Control>3', null, '<Control>3'),
                    separator(),
                    item('Next Group', 'shortcut:<Control>k <Control>Right', null, '<Control>k <Control>Right'),
                    item('Previous Group', 'shortcut:<Control>k <Control>Left', null, '<Control>k <Control>Left'),
                ]),
                separator(),
                item('Go to File…', 'shortcut:<Control>p', 'document-open-symbolic', '<Control>p'),
                item('Go to Symbol in Workspace…', 'shortcut:<Control>t', 'system-search-symbolic', '<Control>t'),
                separator(),
                item('Go to Symbol in Editor…', 'shortcut:<Control><Shift>o', null, '<Control><Shift>o'),
                item('Go to Definition', 'shortcut:F12', null, 'F12'),
                item('Go to Declaration', 'palette:Go to Declaration'),
                item('Go to Type Definition', 'palette:Go to Type Definition'),
                item('Go to Implementations', 'shortcut:<Control>F12', null, '<Control>F12'),
                item('Go to References', 'shortcut:<Shift>F12', null, '<Shift>F12'),
                separator(),
                item('Go to Line/Column…', 'shortcut:<Control>g', null, '<Control>g'),
                item('Go to Bracket', 'shortcut:<Control><Shift>backslash', null, '<Control><Shift>backslash'),
                separator(),
                item('Next Problem', 'shortcut:F8', 'go-down-symbolic', 'F8'),
                item('Previous Problem', 'shortcut:<Shift>F8', 'go-up-symbolic', '<Shift>F8'),
                separator(),
                item('Next Change', 'shortcut:<Alt>F5', null, '<Alt>F5'),
                item('Previous Change', 'shortcut:<Shift><Alt>F5', null, '<Shift><Alt>F5'),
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
                item('Open Configurations', 'palette:Debug: Open launch.json'),
                item('Add Configuration…', 'palette:Debug: Add Configuration...'),
                separator(),
                item('Step Over', 'shortcut:F10', null, 'F10'),
                item('Step Into', 'shortcut:F11', null, 'F11'),
                item('Step Out', 'shortcut:<Shift>F11', null, '<Shift>F11'),
                item('Continue', 'shortcut:F5', null, 'F5'),
                separator(),
                item('Toggle Breakpoint', 'shortcut:F9', null, 'F9'),
                item('Inline Breakpoint', 'shortcut:<Shift>F9', null, '<Shift>F9'),
                submenu('New Breakpoint', 'list-add-symbolic', [
                    item('Conditional Breakpoint…', 'palette:Debug: Add Conditional Breakpoint...'),
                    item('Edit Breakpoint', 'palette:Debug: Edit Breakpoint'),
                    item('Function Breakpoint…', 'palette:Debug: Add Function Breakpoint'),
                    item('Logpoint…', 'palette:Debug: Add Logpoint...'),
                    item('Triggered Breakpoint…', 'palette:Debug: Add Triggered Breakpoint...'),
                ]),
                separator(),
                item('Enable All Breakpoints', 'palette:Debug: Enable All Breakpoints'),
                item('Disable All Breakpoints', 'palette:Debug: Disable All Breakpoints'),
                item('Remove All Breakpoints', 'palette:Debug: Remove All Breakpoints'),
                separator(),
                item('Install Additional Debuggers…', 'palette:Debug: Install Additional Debuggers...'),
            ],
        },
        {
            id: 'ide-terminal',
            label: 'Terminal',
            children: [
                item('New Terminal', 'shortcut:<Control><Shift>grave', 'utilities-terminal-symbolic', '<Control><Shift>grave'),
                item('New Terminal Window', 'shortcut:<Control><Shift><Alt>grave', 'window-new-symbolic', '<Control><Shift><Alt>grave'),
                item('Split Terminal', 'shortcut:<Control><Shift>5', 'view-dual-symbolic', '<Control><Shift>5'),
                separator(),
                item('Run Task…', 'palette:Tasks: Run Task', 'system-run-symbolic'),
                item('Run Build Task…', 'shortcut:<Control><Shift>b', 'system-run-symbolic', '<Control><Shift>b'),
                item('Run Active File', 'palette:Terminal: Run Active File In Active Terminal'),
                item('Run Selected Text', 'palette:Terminal: Run Selected Text In Active Terminal'),
                separator(),
                item('Show Running Tasks…', 'palette:Tasks: Show Running Tasks'),
                item('Restart Running Task…', 'palette:Tasks: Restart Running Task'),
                item('Terminate Task…', 'palette:Tasks: Terminate Task'),
                separator(),
                item('Configure Tasks…', 'palette:Tasks: Configure Task'),
                item('Configure Default Build Task…', 'palette:Tasks: Configure Default Build Task'),
            ],
        },
        {
            id: 'ide-help',
            settingKey: 'show-help-menu',
            label: 'Help',
            children: [
                item('Welcome', 'palette:Help: Welcome'),
                item('Show All Commands', 'shortcut:<Control><Shift>p', 'system-search-symbolic', '<Control><Shift>p'),
                item('Documentation', 'palette:Help: Documentation', 'help-browser-symbolic'),
                item('Editor Playground', 'palette:Help: Interactive Editor Playground'),
                item('Show Release Notes', 'palette:Help: Show Release Notes'),
                separator(),
                item('Keyboard Shortcuts Reference', 'shortcut:<Control>k <Control>r', 'preferences-desktop-keyboard-shortcuts-symbolic', '<Control>k <Control>r'),
                item('Video Tutorials', 'palette:Help: Video Tutorials'),
                item('Tips and Tricks', 'palette:Help: Tips and Tricks'),
                separator(),
                item('Download Diagnostics', 'palette:Help: Download Diagnostics'),
                item('Open Process Explorer', 'palette:Developer: Open Process Explorer'),
                item('Toggle Developer Tools', 'shortcut:<Control><Shift>i', null, '<Control><Shift>i'),
                separator(),
                item('Global AppBar Preferences…', 'appbar-preferences', 'preferences-system-symbolic'),
                item('About', 'palette:Help: About', 'dialog-information-symbolic'),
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
    if (isObsWindow(ctx))
        return buildObsMenuColumns(ctx);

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
