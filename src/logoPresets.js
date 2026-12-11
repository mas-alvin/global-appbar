import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const LOGO_PRESETS = [
    {id: 'distro', label: 'System Distro', iconName: 'start-here-symbolic'},
    {id: 'ubuntu', label: 'Ubuntu', file: 'logo-ubuntu-symbolic.svg'},
    {id: 'gnome', label: 'GNOME', file: 'logo-gnome-symbolic.svg'},
    {id: 'tux', label: 'Linux Tux', file: 'logo-tux-symbolic.svg'},
    {id: 'fedora', label: 'Fedora', file: 'logo-fedora-symbolic.svg'},
    {id: 'debian', label: 'Debian', file: 'logo-debian-symbolic.svg'},
    {id: 'arch', label: 'Arch Linux', file: 'logo-arch-symbolic.svg'},
    {id: 'manjaro', label: 'Manjaro', file: 'logo-manjaro-symbolic.svg'},
    {id: 'pop', label: 'Pop!_OS', file: 'logo-pop-symbolic.svg'},
    {id: 'mint', label: 'Linux Mint', file: 'logo-mint-symbolic.svg'},
    {id: 'zorin', label: 'Zorin OS', file: 'logo-zorin-symbolic.svg'},
    {id: 'grid', label: 'App Grid', iconName: 'view-app-grid-symbolic'},
];

/**
 * Resolve the Gio.Icon and display label for the currently selected system logo.
 *
 * @param {import('gi://Gio').Settings} settings
 * @param {string} extensionPath
 * @returns {{gicon: import('gi://Gio').Icon, label: string, presetId: string}}
 */
export function resolveSystemLogo(settings, extensionPath) {
    const presetId = settings.get_string('system-logo-preset') || 'distro';
    const symbolic = settings.get_boolean('system-logo-symbolic');
    const customPath = settings.get_string('custom-logo-path');

    if (presetId === 'custom' && customPath && GLib.file_test(customPath, GLib.FileTest.EXISTS)) {
        const basename = GLib.path_get_basename(customPath);
        return {
            gicon: Gio.icon_new_for_string(customPath),
            label: basename,
            presetId: 'custom',
        };
    }

    const preset = LOGO_PRESETS.find(p => p.id === presetId) ?? LOGO_PRESETS[0];
    if (preset.file && extensionPath) {
        const iconPath = GLib.build_filenamev([extensionPath, 'icons', preset.file]);
        if (GLib.file_test(iconPath, GLib.FileTest.EXISTS)) {
            return {
                gicon: Gio.icon_new_for_string(iconPath),
                label: preset.label,
                presetId: preset.id,
            };
        }
    }

    let iconName = preset.iconName || 'start-here-symbolic';
    if (!symbolic && iconName.endsWith('-symbolic'))
        iconName = iconName.slice(0, -'-symbolic'.length);

    return {
        gicon: new Gio.ThemedIcon({name: iconName, use_default_fallbacks: true}),
        label: preset.label,
        presetId: preset.id,
    };
}
