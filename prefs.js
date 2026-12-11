import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {LOGO_PRESETS, resolveSystemLogo} from './src/logoPresets.js';

const MENU_MODES = [
    {nick: 'hybrid', label: 'Smart Hybrid (D-Bus + Universal)'},
    {nick: 'universal', label: 'Universal Interactive Only'},
    {nick: 'dbus-only', label: 'Native D-Bus Only'},
];

const FONT_WEIGHTS = [
    {nick: 'regular', label: 'Regular (400)'},
    {nick: 'medium', label: 'Medium (500)'},
    {nick: 'semibold', label: 'Semi-Bold (600)'},
    {nick: 'bold', label: 'Bold (700)'},
];

const PREFS_CSS = `
.appbar-icon-tile {
    padding: 8px;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
}
.appbar-icon-tile:hover {
    background: alpha(@theme_fg_color, 0.08);
}
.appbar-icon-tile.selected-tile {
    background: @accent_bg_color;
    color: @accent_fg_color;
}
`;

export default class GlobalAppBarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(640, 740);

        const cssProvider = new Gtk.CssProvider();
        cssProvider.load_from_string(PREFS_CSS);
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(),
            cssProvider,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        );

        window.add(this._buildGeneralPage(settings));
        window.add(this._buildSystemIconPage(window, settings));
        window.add(this._buildTypographyPage(settings));
        window.add(this._buildMenusPage(settings));
    }

    _buildGeneralPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });

        const behaviorGroup = new Adw.PreferencesGroup({
            title: 'Menu Architecture',
            description: 'Configure how Global AppBar builds and displays menus for active applications.',
        });

        const modeRow = new Adw.ComboRow({
            title: 'Menu Mode',
            subtitle: 'Smart Hybrid uses native D-Bus menus when available and universal interactive menus otherwise.',
            model: new Gtk.StringList({strings: MENU_MODES.map(m => m.label)}),
        });
        const syncMode = () => {
            const nick = settings.get_string('menu-mode');
            const idx = MENU_MODES.findIndex(m => m.nick === nick);
            modeRow.set_selected(idx >= 0 ? idx : 0);
        };
        syncMode();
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
        page.add(behaviorGroup);

        const panelGroup = new Adw.PreferencesGroup({
            title: 'Top Panel & Active App',
            description: 'Customize left panel behavior and active application display.',
        });

        panelGroup.add(this._switchRow(
            settings,
            'hide-activities-button',
            'Replace Activities Button',
            'Hide the default Activities pill on the left panel for a clean unified bar.'
        ));
        panelGroup.add(this._switchRow(
            settings,
            'show-app-icon',
            'Show Active Application Icon',
            'Display the focused application icon next to its title.'
        ));

        const fallbackRow = new Adw.EntryRow({
            title: 'Desktop Fallback Title',
            text: settings.get_string('desktop-fallback-name'),
        });
        fallbackRow.connect('changed', () => {
            settings.set_string('desktop-fallback-name', fallbackRow.get_text() || 'Desktop');
        });
        panelGroup.add(fallbackRow);

        const gjsNameRow = new Adw.EntryRow({
            title: 'GJS Windows Display Name (use {title} for window title)',
            text: settings.get_string('gjs-app-name'),
        });
        gjsNameRow.connect('changed', () => {
            settings.set_string('gjs-app-name', gjsNameRow.get_text());
        });
        panelGroup.add(gjsNameRow);

        page.add(panelGroup);

        // --- Custom App Name Overrides Group ---
        const overridesGroup = new Adw.PreferencesGroup({
            title: 'Custom Application Name Overrides',
            description: 'Rename any application title shown in the top bar (match by WM Class, Desktop ID, or app name).',
        });

        const addMatchRow = new Adw.EntryRow({title: 'Match App ID / WM Class (e.g. gjs, code, firefox)'});
        const addLabelRow = new Adw.EntryRow({title: 'Custom Display Name (e.g. Extensions, VS Code, {title})'});
        const addBtnRow = new Adw.ActionRow({title: 'Add Override Rule'});
        const addBtn = new Gtk.Button({
            label: 'Add',
            css_classes: ['suggested-action'],
            valign: Gtk.Align.CENTER,
        });
        addBtnRow.add_suffix(addBtn);

        overridesGroup.add(addMatchRow);
        overridesGroup.add(addLabelRow);
        overridesGroup.add(addBtnRow);

        const listGroup = new Adw.PreferencesGroup({
            title: 'Active Name Overrides',
        });
        const dynamicRows = [];

        const readOverrides = () => {
            try {
                return settings.get_value('app-name-overrides').deepUnpack() ?? {};
            } catch (_e) {
                return {};
            }
        };

        const writeOverrides = map => {
            settings.set_value('app-name-overrides', new GLib.Variant('a{ss}', map));
        };

        const rebuildOverridesList = () => {
            for (const row of dynamicRows)
                listGroup.remove(row);
            dynamicRows.length = 0;

            const map = readOverrides();
            const entries = Object.entries(map);
            if (entries.length === 0) {
                const emptyRow = new Adw.ActionRow({
                    title: 'No custom app overrides yet',
                    subtitle: 'Add a rule above to rename any app such as gjs, code, or chrome.',
                });
                listGroup.add(emptyRow);
                dynamicRows.push(emptyRow);
                return;
            }

            for (const [matchKey, customName] of entries) {
                const row = new Adw.ActionRow({
                    title: customName,
                    subtitle: `Matches: ${matchKey}`,
                });
                const delBtn = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    valign: Gtk.Align.CENTER,
                    tooltip_text: 'Remove override',
                });
                delBtn.connect('clicked', () => {
                    const next = readOverrides();
                    delete next[matchKey];
                    writeOverrides(next);
                });
                row.add_suffix(delBtn);
                listGroup.add(row);
                dynamicRows.push(row);
            }
        };

        addBtn.connect('clicked', () => {
            const matchKey = addMatchRow.get_text().trim();
            const customName = addLabelRow.get_text().trim();
            if (!matchKey || !customName)
                return;
            const next = readOverrides();
            next[matchKey] = customName;
            writeOverrides(next);
            addMatchRow.set_text('');
            addLabelRow.set_text('');
        });

        rebuildOverridesList();
        settings.connect('changed::app-name-overrides', rebuildOverridesList);

        page.add(overridesGroup);
        page.add(listGroup);
        return page;
    }

    _buildSystemIconPage(window, settings) {
        const page = new Adw.PreferencesPage({
            title: 'System Icon',
            icon_name: 'start-here-symbolic',
        });

        const group = new Adw.PreferencesGroup({
            title: 'System Menu Button',
            description: 'A customizable button on the far left of the top panel.',
        });

        group.add(this._switchRow(
            settings,
            'show-system-menu',
            'Show System Menu Button',
            'If disabled, the active application title starts directly on the left.'
        ));

        // Current icon live preview row
        const previewImage = new Gtk.Image({pixel_size: 28});
        const currentRow = new Adw.ActionRow({
            title: 'Current Icon',
            subtitle: 'System Distro',
        });
        currentRow.add_prefix(previewImage);
        group.add(currentRow);

        // Symbolic toggle
        group.add(this._switchRow(
            settings,
            'system-logo-symbolic',
            'Symbolic (single-color) Style',
            'Match top panel monochrome tint automatically for light and dark themes.'
        ));

        // Icon size slider (live)
        group.add(this._scaleRow(
            settings,
            'system-logo-size',
            'Icon Size (px)',
            null,
            12,
            32,
            1,
            [16, 20, 24, 28]
        ));

        // Preset icon FlowBox grid
        const flowBox = new Gtk.FlowBox({
            selection_mode: Gtk.SelectionMode.NONE,
            max_children_per_line: 8,
            min_children_per_line: 4,
            row_spacing: 6,
            column_spacing: 6,
            margin_top: 10,
            margin_bottom: 10,
            margin_start: 12,
            margin_end: 12,
        });

        const presetButtons = new Map();

        const noneBtn = new Gtk.Button({
            css_classes: ['appbar-icon-tile'],
            tooltip_text: 'Hide System Menu Button',
            child: new Gtk.Image({icon_name: 'action-unavailable-symbolic', pixel_size: 26}),
        });
        noneBtn.connect('clicked', () => {
            settings.set_boolean('show-system-menu', false);
        });
        flowBox.append(noneBtn);

        for (const preset of LOGO_PRESETS) {
            const iconImg = new Gtk.Image({pixel_size: 26});
            if (preset.file) {
                const filePath = `${this.path}/icons/${preset.file}`;
                iconImg.set_from_gicon(Gio.icon_new_for_string(filePath));
            } else {
                iconImg.set_from_icon_name(preset.iconName || 'start-here-symbolic');
            }

            const btn = new Gtk.Button({
                css_classes: ['appbar-icon-tile'],
                tooltip_text: preset.label,
                child: iconImg,
            });
            btn.connect('clicked', () => {
                settings.set_boolean('show-system-menu', true);
                settings.set_string('system-logo-preset', preset.id);
            });
            flowBox.append(btn);
            presetButtons.set(preset.id, btn);
        }

        const gridRow = new Adw.PreferencesRow({activatable: false, child: flowBox});
        group.add(gridRow);

        // Custom Icon File row
        const customRow = new Adw.ActionRow({
            title: 'Custom Icon File',
            subtitle: settings.get_string('custom-logo-path') || 'None',
        });

        const chooseBtn = new Gtk.Button({
            label: 'Choose File…',
            valign: Gtk.Align.CENTER,
        });
        chooseBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({title: 'Select Custom System Logo'});
            const filter = new Gtk.FileFilter();
            filter.set_name('Images (SVG, PNG, ICO)');
            filter.add_mime_type('image/svg+xml');
            filter.add_mime_type('image/png');
            filter.add_mime_type('image/x-icon');
            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            filters.append(filter);
            dialog.set_filters(filters);

            dialog.open(window, null, (dlg, res) => {
                try {
                    const file = dlg.open_finish(res);
                    const path = file?.get_path();
                    if (path) {
                        settings.set_boolean('show-system-menu', true);
                        settings.set_string('custom-logo-path', path);
                        settings.set_string('system-logo-preset', 'custom');
                    }
                } catch (_e) {
                    // Cancelled by user.
                }
            });
        });

        const clearBtn = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Clear custom icon file',
        });
        clearBtn.connect('clicked', () => {
            settings.set_string('custom-logo-path', '');
            if (settings.get_string('system-logo-preset') === 'custom')
                settings.set_string('system-logo-preset', 'distro');
        });

        customRow.add_suffix(chooseBtn);
        customRow.add_suffix(clearBtn);
        group.add(customRow);

        const refreshPreview = () => {
            const enabled = settings.get_boolean('show-system-menu');
            const {gicon, label, presetId} = resolveSystemLogo(settings, this.path);
            previewImage.set_from_gicon(gicon);
            currentRow.set_subtitle(enabled ? label : 'Hidden');

            const customPath = settings.get_string('custom-logo-path');
            customRow.set_subtitle(customPath || 'None');

            if (!enabled)
                noneBtn.add_css_class('selected-tile');
            else
                noneBtn.remove_css_class('selected-tile');

            for (const [id, btn] of presetButtons.entries()) {
                if (enabled && id === presetId)
                    btn.add_css_class('selected-tile');
                else
                    btn.remove_css_class('selected-tile');
            }
        };

        refreshPreview();
        settings.connect('changed', (_s, key) => {
            if ([
                'show-system-menu',
                'system-logo-preset',
                'system-logo-symbolic',
                'custom-logo-path',
            ].includes(key)) {
                refreshPreview();
            }
        });

        page.add(group);
        return page;
    }

    _buildTypographyPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'Style & Font',
            icon_name: 'font-x-generic-symbolic',
        });

        const group = new Adw.PreferencesGroup({
            title: 'Top Bar Text & Typography',
            description: 'Changes apply immediately in real time on the top panel.',
        });

        const matchRow = this._switchRow(
            settings,
            'match-app-menu-style',
            'Match Active App Style to Menus',
            'Give the active application title the exact same weight as File, Edit, View, Go, Window, Help.'
        );
        group.add(matchRow);

        // Font Family picker
        const fontDialog = new Gtk.FontDialog({title: 'Select Top Bar Font'});
        const fontButton = new Gtk.FontDialogButton({
            dialog: fontDialog,
            level: Gtk.FontLevel.FAMILY,
            valign: Gtk.Align.CENTER,
        });

        const fam = settings.get_string('font-family').trim();
        if (fam)
            fontButton.set_font_desc(Pango.FontDescription.from_string(`${fam} 11`));

        fontButton.connect('notify::font-desc', () => {
            const desc = fontButton.get_font_desc();
            const family = desc?.get_family?.() ?? '';
            if (family)
                settings.set_string('font-family', family);
        });

        const resetFontBtn = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Reset to system default font',
        });
        resetFontBtn.connect('clicked', () => {
            settings.set_string('font-family', '');
        });

        const fontRow = new Adw.ActionRow({
            title: 'Font Family',
            subtitle: settings.get_string('font-family') || 'System Default',
        });
        settings.connect('changed::font-family', () => {
            fontRow.set_subtitle(settings.get_string('font-family') || 'System Default');
        });
        fontRow.add_suffix(fontButton);
        fontRow.add_suffix(resetFontBtn);
        group.add(fontRow);

        // Font Size real-time slider (0 = theme default)
        group.add(this._scaleRow(
            settings,
            'font-size',
            'Font Size (px)',
            '0 uses the default GNOME Shell panel font size.',
            0,
            24,
            1,
            [0, 12, 14, 16, 20]
        ));

        // Active App Weight ComboRow
        const appWeightRow = this._weightComboRow(
            settings,
            'active-app-weight',
            'Active App Font Weight',
            'Font weight for the active application title (default: Bold).'
        );
        const syncAppWeightSensitive = () => {
            appWeightRow.set_sensitive(!settings.get_boolean('match-app-menu-style'));
        };
        syncAppWeightSensitive();
        settings.connect('changed::match-app-menu-style', syncAppWeightSensitive);
        group.add(appWeightRow);

        // Menu Items Weight ComboRow
        group.add(this._weightComboRow(
            settings,
            'menu-item-weight',
            'Menu Items Font Weight',
            'Font weight for File, Edit, View, Go, Window, and Help (default: Regular).'
        ));

        page.add(group);

        const spacingGroup = new Adw.PreferencesGroup({
            title: 'Dynamic Spacing & Margins',
            description: 'Automatically match the right panel edge distance or fine-tune spacing in real time.',
        });

        spacingGroup.add(this._switchRow(
            settings,
            'auto-left-margin',
            'Auto-Match Right Panel Edge',
            'Dynamically mirror the right-side panel indicator spacing onto the left edge.'
        ));

        const leftEdgeRow = this._scaleRow(
            settings,
            'system-logo-left-margin',
            'Left Edge Margin (px)',
            'Manual distance from the left screen edge when Auto-Match is turned off.',
            0,
            32,
            1,
            [0, 6, 12, 18, 24]
        );
        const syncLeftEdgeSensitive = () => {
            leftEdgeRow.set_sensitive(!settings.get_boolean('auto-left-margin'));
        };
        syncLeftEdgeSensitive();
        settings.connect('changed::auto-left-margin', syncLeftEdgeSensitive);
        spacingGroup.add(leftEdgeRow);

        spacingGroup.add(this._scaleRow(
            settings,
            'system-logo-padding',
            'System Logo Pill Padding (px)',
            'Inner horizontal padding inside the leftmost system logo button.',
            2,
            16,
            1,
            [4, 6, 10, 12]
        ));

        spacingGroup.add(this._scaleRow(
            settings,
            'system-logo-margin',
            'Logo-to-App Margin (px)',
            'Gap between the leftmost system logo and the active application title (negative pulls closer).',
            -8,
            32,
            1,
            [-4, 0, 6, 12, 24]
        ));

        spacingGroup.add(this._scaleRow(
            settings,
            'menu-item-spacing',
            'Menu Item Horizontal Padding (px)',
            'Adjust horizontal spacing around each top bar menu title in real time.',
            2,
            20,
            1,
            [4, 8, 12, 16]
        ));

        page.add(spacingGroup);
        return page;
    }

    _buildMenusPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'Menus',
            icon_name: 'view-list-symbolic',
        });

        const group = new Adw.PreferencesGroup({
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
            group.add(this._switchRow(settings, key, title, subtitle));

        page.add(group);
        return page;
    }

    _scaleRow(settings, key, title, subtitle, min, max, step, marks = []) {
        const row = new Adw.ActionRow({title});
        if (subtitle)
            row.set_subtitle(subtitle);

        const scale = new Gtk.Scale({
            orientation: Gtk.Orientation.HORIZONTAL,
            adjustment: new Gtk.Adjustment({
                lower: min,
                upper: max,
                step_increment: step,
                page_increment: step * 2,
                value: settings.get_int(key),
            }),
            draw_value: true,
            digits: 0,
            value_pos: Gtk.PositionType.TOP,
            hexpand: true,
            width_request: 220,
        });
        for (const mark of marks)
            scale.add_mark(mark, Gtk.PositionType.BOTTOM, null);

        scale.connect('value-changed', () => {
            const val = Math.round(scale.get_value());
            if (settings.get_int(key) !== val)
                settings.set_int(key, val);
        });
        settings.connect(`changed::${key}`, () => {
            const val = settings.get_int(key);
            if (Math.round(scale.get_value()) !== val)
                scale.set_value(val);
        });

        row.add_suffix(scale);
        return row;
    }

    _weightComboRow(settings, key, title, subtitle) {
        const row = new Adw.ComboRow({
            title,
            subtitle,
            model: new Gtk.StringList({strings: FONT_WEIGHTS.map(w => w.label)}),
        });
        const sync = () => {
            const nick = settings.get_string(key);
            const idx = FONT_WEIGHTS.findIndex(w => w.nick === nick);
            row.set_selected(idx >= 0 ? idx : 0);
        };
        sync();
        row.connect('notify::selected', () => {
            const entry = FONT_WEIGHTS[row.get_selected()];
            if (entry)
                settings.set_string(key, entry.nick);
        });
        return row;
    }

    _switchRow(settings, key, title, subtitle) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }
}
