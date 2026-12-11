import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {getSystemSummary, launchFirstDesktopApp, spawnFirstAvailable} from './compat.js';

/**
 * Native Wayland-safe "About This System" modal dialog.
 */
export const AboutSystemDialog = GObject.registerClass(
class AboutSystemDialog extends ModalDialog.ModalDialog {
    _init() {
        super._init({styleClass: 'global-appbar-dialog'});

        const summary = getSystemSummary();

        const box = new St.BoxLayout({
            vertical: true,
            style_class: 'global-appbar-dialog-box',
        });
        this.contentLayout.add_child(box);

        const header = new St.BoxLayout({
            style_class: 'global-appbar-about-header',
        });
        header.add_child(new St.Icon({
            icon_name: 'start-here-symbolic',
            icon_size: 48,
            style_class: 'global-appbar-about-logo',
        }));

        const titleCol = new St.BoxLayout({vertical: true});
        titleCol.add_child(new St.Label({
            text: summary.osName,
            style_class: 'global-appbar-dialog-title',
        }));
        titleCol.add_child(new St.Label({
            text: `GNOME Shell ${Config.PACKAGE_VERSION} (${summary.session})`,
            style_class: 'global-appbar-dialog-subtitle',
        }));
        header.add_child(titleCol);
        box.add_child(header);

        const rows = [
            ['Processor', summary.cpu],
            ['Memory', summary.memory],
            ['Kernel', summary.kernel],
            ['Session', summary.session],
        ];

        for (const [label, value] of rows) {
            const row = new St.BoxLayout({style_class: 'global-appbar-about-row'});
            row.add_child(new St.Label({
                text: label,
                style_class: 'global-appbar-about-key',
            }));
            row.add_child(new St.Label({
                text: value,
                x_expand: true,
                style_class: 'global-appbar-about-val',
            }));
            box.add_child(row);
        }

        this.setButtons([
            {
                label: 'System Settings…',
                action: () => {
                    this.close();
                    if (!launchFirstDesktopApp(['org.gnome.Settings.desktop', 'gnome-control-center.desktop']))
                        spawnFirstAvailable(['gnome-control-center']);
                },
            },
            {
                label: 'Close',
                default: true,
                key: Clutter.KEY_Escape,
                action: () => this.close(),
            },
        ]);
    }
});

/**
 * Native Wayland-safe "Force Quit Application" modal dialog.
 */
export const ForceQuitDialog = GObject.registerClass(
class ForceQuitDialog extends ModalDialog.ModalDialog {
    _init() {
        super._init({styleClass: 'global-appbar-dialog'});

        this._selectedApp = null;
        this._rowButtons = [];

        const box = new St.BoxLayout({
            vertical: true,
            style_class: 'global-appbar-dialog-box',
        });
        this.contentLayout.add_child(box);

        box.add_child(new St.Label({
            text: 'Force Quit Application',
            style_class: 'global-appbar-dialog-title',
        }));
        box.add_child(new St.Label({
            text: 'Select an unresponsive application to terminate immediately:',
            style_class: 'global-appbar-dialog-subtitle',
        }));

        const listBox = new St.BoxLayout({
            vertical: true,
            style_class: 'global-appbar-forcequit-list',
        });

        const scroll = new St.ScrollView({
            style_class: 'global-appbar-forcequit-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        scroll.set_child(listBox);
        box.add_child(scroll);

        const runningApps = Shell.AppSystem.get_default().get_running();
        if (runningApps.length === 0) {
            listBox.add_child(new St.Label({
                text: 'No running GUI applications found.',
                style_class: 'global-appbar-dialog-subtitle',
            }));
        } else {
            const focusedApp = Shell.WindowTracker.get_default().focus_app;
            for (const app of runningApps) {
                const btn = new St.Button({
                    style_class: 'global-appbar-forcequit-item',
                    can_focus: true,
                    x_expand: true,
                });
                const row = new St.BoxLayout({style_class: 'global-appbar-forcequit-row'});
                const icon = app.create_icon_texture?.(20);
                if (icon)
                    row.add_child(icon);
                row.add_child(new St.Label({
                    text: app.get_name() || app.get_id(),
                    y_align: Clutter.ActorAlign.CENTER,
                    x_expand: true,
                }));
                btn.set_child(row);

                btn.connect('clicked', () => this._selectApp(app, btn));
                listBox.add_child(btn);
                this._rowButtons.push({app, btn});

                if (app === focusedApp)
                    this._selectApp(app, btn);
            }
            if (!this._selectedApp && this._rowButtons.length > 0)
                this._selectApp(this._rowButtons[0].app, this._rowButtons[0].btn);
        }

        this.setButtons([
            {
                label: 'Cancel',
                key: Clutter.KEY_Escape,
                action: () => this.close(),
            },
            {
                label: 'Force Quit',
                default: true,
                action: () => this._forceQuitSelected(),
            },
        ]);
    }

    _selectApp(app, activeBtn) {
        this._selectedApp = app;
        for (const entry of this._rowButtons) {
            if (entry.btn === activeBtn)
                entry.btn.add_style_pseudo_class('checked');
            else
                entry.btn.remove_style_pseudo_class('checked');
        }
    }

    _forceQuitSelected() {
        const app = this._selectedApp;
        this.close();
        if (!app)
            return;

        // First attempt polite window kill via Mutter, then SIGKILL process PIDs if still alive.
        const pids = app.get_pids?.() ?? [];
        for (const win of app.get_windows())
            win.kill?.();

        for (const pid of pids) {
            try {
                GLib.spawn_command_line_async(`kill -KILL ${Number(pid)}`);
            } catch (_e) {
                // Ignore already exited PID.
            }
        }
    }
});

/**
 * Helper to resolve Gio.Icon for the system logo button.
 *
 * @param {import('gi://Gio').Settings} settings
 * @returns {import('gi://Gio').Icon}
 */
export function resolveSystemLogoIcon(settings) {
    const style = settings.get_string('system-logo-style');
    if (style === 'custom') {
        const customPath = settings.get_string('custom-logo-path');
        if (customPath && GLib.file_test(customPath, GLib.FileTest.EXISTS))
            return Gio.icon_new_for_string(customPath);
    }
    if (style === 'gnome')
        return new Gio.ThemedIcon({name: 'gnome-logo-icon-symbolic', use_default_fallbacks: true});
    if (style === 'grid')
        return new Gio.ThemedIcon({name: 'view-app-grid-symbolic'});
    return new Gio.ThemedIcon({name: 'start-here-symbolic'});
}
