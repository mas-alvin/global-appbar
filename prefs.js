import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const MENU_MODES = [
    {nick: 'hybrid', label: 'Smart Hybrid (D-Bus + Universal)'},
    {nick: 'universal', label: 'Universal Interactive Only'},
    {nick: 'dbus-only', label: 'Native D-Bus Only'},
];

const LOGO_STYLES = [
    {nick: 'distro', label: 'Ubuntu / Distro Logo'},
    {nick: 'gnome', label: 'GNOME Foot Logo'},
    {nick: 'grid', label: 'App Grid Icon'},
    {nick: 'custom', label: 'Custom Image File'},
];

export default class GlobalAppBarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(620, 660);

        const generalPage = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });

        // --- Menu Behavior Group ---
        const behaviorGroup = new Adw.PreferencesGroup({
            title: 'Menu Architecture',
            description: 'Configure how Global AppBar builds and displays menus for active applications.',
        });

        const modeRow = new Adw.ComboRow({
            title: 'Menu Mode',
            subtitle: 'Smart Hybrid uses native D-Bus menus when available and universal interactive menus otherwise.',
            model: new Gtk.StringList({strings: MENU_MODES.map(m => m.label)}),
        });
        const syncModeFromSettings = () => {
            const nick = settings.get_string('menu-mode');
            const idx = MENU_MODES.findIndex(m => m.nick === nick);
            modeRow.set_selected(idx >= 0 ? idx : 0);
        };
        syncModeFromSettings();
        modeRow.connect('notify::selected', () => {
            const entry = MENU_MODES[modeRow.get_selected()];
            if (entry)
                settings.set_string('menu-mode', entry.nick);
        });
        behaviorGroup.add(modeRow);

        behaviorGroup.add(this._switchRow(
            settings,
            'hover-switch-menus',
            'Hover to Switch Menus',
            'Move the pointer across top-bar menu titles while a menu is open to switch directly.'
        ));
        behaviorGroup.add(this._switchRow(
            settings,
            'show-menu-icons',
            'Show Dropdown Menu Icons',
            'Display symbolic icons beside menu items.'
        ));
        behaviorGroup.add(this._switchRow(
            settings,
            'show-shortcuts',
            'Show Keyboard Shortcut Hints',
            'Display right-aligned keyboard shortcut hints inside dropdown menus.'
        ));
        generalPage.add(behaviorGroup);

        // --- Top Panel & Logo Group ---
        const panelGroup = new Adw.PreferencesGroup({
            title: 'Top Panel & System Logo',
            description: 'Customize the left panel layout, system button, and active application title.',
        });

        panelGroup.add(this._switchRow(
            settings,
            'hide-activities-button',
            'Replace Activities Button',
            'Hide the default Activities pill on the left panel for a clean unified bar.'
        ));
        panelGroup.add(this._switchRow(
            settings,
            'show-system-menu',
            'Show System Logo Menu',
            'Display the system logo button with About, Settings, Force Quit, and Power options.'
        ));

        const logoStyleRow = new Adw.ComboRow({
            title: 'System Logo Style',
            model: new Gtk.StringList({strings: LOGO_STYLES.map(l => l.label)}),
        });
        const customRow = new Adw.ActionRow({
            title: 'Custom Logo File',
            subtitle: settings.get_string('custom-logo-path') || 'No file selected',
        });

        const syncLogoStyle = () => {
            const nick = settings.get_string('system-logo-style');
            const idx = LOGO_STYLES.findIndex(l => l.nick === nick);
            logoStyleRow.set_selected(idx >= 0 ? idx : 0);
            customRow.set_sensitive(nick === 'custom');
        };
        syncLogoStyle();
        logoStyleRow.connect('notify::selected', () => {
            const entry = LOGO_STYLES[logoStyleRow.get_selected()];
            if (entry) {
                settings.set_string('system-logo-style', entry.nick);
                customRow.set_sensitive(entry.nick === 'custom');
            }
        });
        panelGroup.add(logoStyleRow);

        const browseBtn = new Gtk.Button({
            label: 'Choose…',
            valign: Gtk.Align.CENTER,
        });
        browseBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({title: 'Select Custom Logo Image'});
            const filter = new Gtk.FileFilter();
            filter.set_name('Images (SVG, PNG)');
            filter.add_mime_type('image/svg+xml');
            filter.add_mime_type('image/png');
            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            filters.append(filter);
            dialog.set_filters(filters);

            dialog.open(window, null, (dlg, res) => {
                try {
                    const file = dlg.open_finish(res);
                    const path = file?.get_path();
                    if (path) {
                        settings.set_string('custom-logo-path', path);
                        customRow.set_subtitle(path);
                    }
                } catch (_e) {
                    // User cancelled file dialog.
                }
            });
        });

        const clearBtn = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Clear custom logo',
        });
        clearBtn.connect('clicked', () => {
            settings.set_string('custom-logo-path', '');
            customRow.set_subtitle('No file selected');
        });
        customRow.add_suffix(browseBtn);
        customRow.add_suffix(clearBtn);
        panelGroup.add(customRow);

        panelGroup.add(this._switchRow(
            settings,
            'show-app-icon',
            'Show Active Application Icon',
            'Display the focused application icon next to its bold title.'
        ));

        const fallbackRow = new Adw.EntryRow({
            title: 'Desktop Fallback Title',
            text: settings.get_string('desktop-fallback-name'),
        });
        fallbackRow.connect('changed', () => {
            settings.set_string('desktop-fallback-name', fallbackRow.get_text() || 'Desktop');
        });
        panelGroup.add(fallbackRow);

        generalPage.add(panelGroup);
        window.add(generalPage);

        // --- Visible Universal Menus Page ---
        const menusPage = new Adw.PreferencesPage({
            title: 'Menus',
            icon_name: 'view-list-symbolic',
        });

        const menusGroup = new Adw.PreferencesGroup({
            title: 'Universal Menu Columns',
            description: 'Choose which universal menus appear when an application uses the interactive fallback bar.',
        });

        const menuKeys = [
            ['show-file-menu', 'File', 'New Window, New Tab, Open, Save, Print, Close'],
            ['show-edit-menu', 'Edit', 'Undo, Redo, Cut, Copy, Paste, Select All, Find'],
            ['show-view-menu', 'View', 'Zoom In/Out, Reload, Fullscreen, Overview, App Grid'],
            ['show-go-menu', 'Go', 'Back, Forward, Home, Documents, Downloads, Workspaces'],
            ['show-window-menu', 'Window', 'Minimize, Maximize, Tile Left/Right, Always on Top, Open Windows'],
            ['show-help-menu', 'Help', 'App Help, Ubuntu/GNOME Help, Preferences, About'],
        ];

        for (const [key, title, subtitle] of menuKeys)
            menusGroup.add(this._switchRow(settings, key, title, subtitle));

        menusPage.add(menusGroup);
        window.add(menusPage);
    }

    _switchRow(settings, key, title, subtitle) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }
}
