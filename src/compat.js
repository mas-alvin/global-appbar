import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

const TEXT_DECODER = new TextDecoder('utf-8');

/**
 * Read a UTF-8 file safely without throwing on missing files.
 *
 * @param {string} path
 * @returns {string|null}
 */
export function readTextFile(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok || !bytes)
            return null;
        return TEXT_DECODER.decode(bytes);
    } catch (_e) {
        return null;
    }
}

/**
 * Parse /etc/os-release into a key-value map.
 *
 * @returns {Record<string, string>}
 */
export function getOsRelease() {
    const raw = readTextFile('/etc/os-release') ?? readTextFile('/usr/lib/os-release') ?? '';
    const result = {};

    for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#'))
            continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0)
            continue;
        const key = trimmed.slice(0, eq).trim();
        let val = trimmed.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'")))
            val = val.slice(1, -1);
        result[key] = val;
    }

    return result;
}

/**
 * Gather basic hardware and OS details for the About This System dialog.
 *
 * @returns {{osName: string, kernel: string, cpu: string, memory: string, session: string}}
 */
export function getSystemSummary() {
    const osRelease = getOsRelease();
    const osName = osRelease.PRETTY_NAME || osRelease.NAME || 'Linux';
    const kernel = (readTextFile('/proc/sys/kernel/osrelease') ?? 'Unknown').trim();

    let cpu = 'Unknown Processor';
    const cpuinfo = readTextFile('/proc/cpuinfo');
    if (cpuinfo) {
        const match = cpuinfo.match(/^model name\s*:\s*(.+)$/m) ||
            cpuinfo.match(/^Hardware\s*:\s*(.+)$/m);
        if (match)
            cpu = match[1].trim();
    }

    let memory = 'Unknown';
    const meminfo = readTextFile('/proc/meminfo');
    if (meminfo) {
        const match = meminfo.match(/^MemTotal:\s+(\d+)\s+kB$/m);
        if (match) {
            const gb = Number(match[1]) / (1024 * 1024);
            memory = `${gb.toFixed(1)} GiB`;
        }
    }

    const session = Meta.is_wayland_compositor?.()
        ? 'Wayland'
        : (GLib.getenv('XDG_SESSION_TYPE') || 'X11');

    return {osName, kernel, cpu, memory, session};
}

/**
 * Check whether a Meta.Window is maximized across GNOME 46-50 APIs.
 *
 * @param {Meta.Window|null} win
 * @returns {boolean}
 */
export function isWindowMaximized(win) {
    if (!win)
        return false;
    if (typeof win.is_maximized === 'function')
        return win.is_maximized();
    if (typeof win.get_maximized === 'function')
        return win.get_maximized() !== 0;
    return false;
}

/**
 * Maximize a Meta.Window across GNOME 46-50 APIs.
 *
 * @param {Meta.Window|null} win
 */
export function maximizeWindow(win) {
    if (!win || !win.can_maximize?.())
        return;
    if (win.maximize.length === 0)
        win.maximize();
    else
        win.maximize(Meta.MaximizeFlags.BOTH);
}

/**
 * Unmaximize a Meta.Window across GNOME 46-50 APIs.
 *
 * @param {Meta.Window|null} win
 */
export function unmaximizeWindow(win) {
    if (!win)
        return;
    if (win.unmaximize.length === 0)
        win.unmaximize();
    else
        win.unmaximize(Meta.MaximizeFlags.BOTH);
}

/**
 * Toggle maximized state for a Meta.Window.
 *
 * @param {Meta.Window|null} win
 */
export function toggleMaximizeWindow(win) {
    if (!win)
        return;
    if (isWindowMaximized(win))
        unmaximizeWindow(win);
    else
        maximizeWindow(win);
}

/**
 * Tile a Meta.Window to left or right half of its current monitor work area.
 *
 * @param {Meta.Window|null} win
 * @param {'left'|'right'} side
 */
export function tileWindow(win, side) {
    if (!win)
        return;
    if (isWindowMaximized(win))
        unmaximizeWindow(win);
    if (win.is_fullscreen?.())
        win.unmake_fullscreen();

    const area = win.get_work_area_current_monitor();
    const halfWidth = Math.floor(area.width / 2);
    const x = side === 'left' ? area.x : area.x + halfWidth;
    const width = side === 'left' ? halfWidth : area.width - halfWidth;
    win.move_resize_frame(true, x, area.y, width, area.height);
}

/**
 * Resolve the default Clutter.Seat across GNOME 46-50.
 *
 * @returns {Clutter.Seat|null}
 */
export function getDefaultSeat() {
    if (typeof Clutter.get_default_backend === 'function')
        return Clutter.get_default_backend()?.get_default_seat?.() ?? null;
    return global.stage?.context?.get_backend?.()?.get_default_seat?.() ?? null;
}

/**
 * Launch the first installed desktop application ID from a candidate list.
 *
 * @param {string[]} desktopIds
 * @returns {boolean}
 */
export function launchFirstDesktopApp(desktopIds) {
    for (const id of desktopIds) {
        try {
            const info = Gio.DesktopAppInfo.new(id);
            if (info) {
                info.launch([], null);
                return true;
            }
        } catch (_e) {
            // Try next candidate.
        }
    }
    return false;
}

/**
 * Find the first executable command available in PATH and spawn it asynchronously.
 *
 * @param {string[]} commands
 * @returns {boolean}
 */
export function spawnFirstAvailable(commands) {
    for (const cmd of commands) {
        try {
            const [ok, argv] = GLib.shell_parse_argv(cmd);
            if (!ok || !argv.length)
                continue;
            if (!GLib.find_program_in_path(argv[0]))
                continue;
            GLib.spawn_async(null, argv, null, GLib.SpawnFlags.SEARCH_PATH, null);
            return true;
        } catch (_e) {
            // Try next candidate.
        }
    }
    return false;
}
