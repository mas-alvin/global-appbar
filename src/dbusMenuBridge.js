import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const REGISTRAR_XML = `
<node>
  <interface name="com.canonical.AppMenu.Registrar">
    <method name="RegisterWindow">
      <arg name="windowId" type="u" direction="in"/>
      <arg name="menuObjectPath" type="o" direction="in"/>
    </method>
    <method name="UnregisterWindow">
      <arg name="windowId" type="u" direction="in"/>
    </method>
    <method name="GetMenuForWindow">
      <arg name="windowId" type="u" direction="in"/>
      <arg name="service" type="s" direction="out"/>
      <arg name="menuObjectPath" type="o" direction="out"/>
    </method>
  </interface>
</node>`;

const DBUSMENU_PROPS = [
    'label',
    'enabled',
    'visible',
    'icon-name',
    'shortcut',
    'toggle-type',
    'toggle-state',
    'type',
    'children-display',
];

function cleanMnemonic(label) {
    if (!label)
        return '';
    return label.replace(/__/g, '\x00').replace(/_/g, '').replace(/\x00/g, '_');
}

function getXid(win) {
    if (!win)
        return 0;
    if (typeof win.get_xwindow === 'function') {
        const xid = win.get_xwindow();
        if (xid)
            return xid;
    }
    const desc = win.get_description?.() ?? '';
    const match = desc.match(/0x([0-9a-fA-F]+)/);
    return match ? parseInt(match[1], 16) : 0;
}

/**
 * Bridges native GTK (org.gtk.Menus) and Canonical/Qt/Electron (com.canonical.dbusmenu)
 * application menus over the session D-Bus.
 */
export class DbusMenuBridge {
    /**
     * @param {() => void} onMenusChanged
     */
    constructor(onMenusChanged) {
        this._onMenusChanged = onMenusChanged;
        this._cancellable = null;
        this._registrarMap = new Map();
        this._exportedRegistrar = null;
        this._busOwnerId = 0;
        this._nameWatcherId = 0;
        this._activeGtkSub = null;
        this._cache = new Map();

        this._startRegistrar();
    }

    _startRegistrar() {
        try {
            const nodeInfo = Gio.DBusNodeInfo.new_for_xml(REGISTRAR_XML);
            this._exportedRegistrar = Gio.DBusExportedObject.wrapJSObject(
                nodeInfo.interfaces[0],
                this
            );
            this._exportedRegistrar.export(
                Gio.DBus.session,
                '/com/canonical/AppMenu/Registrar'
            );

            this._busOwnerId = Gio.DBus.session.own_name(
                'com.canonical.AppMenu.Registrar',
                Gio.BusNameOwnerFlags.NONE,
                null,
                null
            );

            this._nameWatcherId = Gio.DBus.session.signal_subscribe(
                'org.freedesktop.DBus',
                'org.freedesktop.DBus',
                'NameOwnerChanged',
                '/org/freedesktop/DBus',
                null,
                Gio.DBusSignalFlags.NONE,
                (_conn, _sender, _path, _iface, _signal, params) => {
                    const [name, , newOwner] = params.deepUnpack();
                    if (!newOwner) {
                        for (const [xid, entry] of this._registrarMap.entries()) {
                            if (entry.service === name)
                                this._registrarMap.delete(xid);
                        }
                        this._cache.clear();
                    }
                }
            );
        } catch (_e) {
            // Another registrar may already own the name; fail softly without breaking the panel.
        }
    }

    // D-Bus method: com.canonical.AppMenu.Registrar.RegisterWindow
    RegisterWindowAsync(params, invocation) {
        const [windowId, menuObjectPath] = params;
        const sender = invocation.get_sender();
        this._registrarMap.set(Number(windowId), {service: sender, objectPath: menuObjectPath});
        this._cache.delete(`xid:${windowId}`);
        invocation.return_value(null);
        this._onMenusChanged();
    }

    // D-Bus method: com.canonical.AppMenu.Registrar.UnregisterWindow
    UnregisterWindowAsync(params, invocation) {
        const [windowId] = params;
        this._registrarMap.delete(Number(windowId));
        this._cache.delete(`xid:${windowId}`);
        invocation.return_value(null);
        this._onMenusChanged();
    }

    // D-Bus method: com.canonical.AppMenu.Registrar.GetMenuForWindow
    GetMenuForWindowAsync(params, invocation) {
        const [windowId] = params;
        const entry = this._registrarMap.get(Number(windowId));
        if (entry) {
            invocation.return_value(
                new GLib.Variant('(so)', [entry.service, entry.objectPath])
            );
        } else {
            invocation.return_dbus_error(
                'com.canonical.AppMenu.Registrar.NoMenu',
                `No menu registered for window ${windowId}`
            );
        }
    }

    /**
     * Load native D-Bus menu columns for a window asynchronously if available.
     *
     * @param {import('gi://Meta').Window|null} win
     * @returns {Promise<Array<{label: string, children: Array}>|null>}
     */
    async fetchMenusForWindow(win) {
        this._cancelPending();
        if (!win)
            return null;

        this._cancellable = new Gio.Cancellable();
        const cancellable = this._cancellable;

        const busName = win.get_gtk_unique_bus_name?.();
        const menubarPath = win.get_gtk_menubar_object_path?.();
        if (busName && menubarPath) {
            const gtkMenus = await this._fetchGtkMenus(win, busName, menubarPath, cancellable);
            if (gtkMenus && gtkMenus.length > 0)
                return gtkMenus;
        }

        const xid = getXid(win);
        if (xid) {
            const reg = await this._resolveCanonicalEntry(xid, cancellable);
            if (reg) {
                const canonicalMenus = await this._fetchCanonicalMenu(
                    reg.service,
                    reg.objectPath,
                    cancellable
                );
                if (canonicalMenus && canonicalMenus.length > 0)
                    return canonicalMenus;
            }
        }

        return null;
    }

    async _resolveCanonicalEntry(xid, cancellable) {
        if (this._registrarMap.has(xid))
            return this._registrarMap.get(xid);

        try {
            const reply = await new Promise((resolve, reject) => {
                Gio.DBus.session.call(
                    'com.canonical.AppMenu.Registrar',
                    '/com/canonical/AppMenu/Registrar',
                    'com.canonical.AppMenu.Registrar',
                    'GetMenuForWindow',
                    new GLib.Variant('(u)', [xid]),
                    new GLib.VariantType('(so)'),
                    Gio.DBusCallFlags.NONE,
                    500,
                    cancellable,
                    (conn, res) => {
                        try {
                            resolve(conn.call_finish(res));
                        } catch (e) {
                            reject(e);
                        }
                    }
                );
            });
            const [service, objectPath] = reply.deepUnpack();
            return {service, objectPath};
        } catch (_e) {
            return null;
        }
    }

    async _fetchGtkMenus(win, busName, menubarPath, cancellable) {
        try {
            const groups = await this._callGtkMenusStart(busName, menubarPath, [0], cancellable);
            if (!groups || groups.size === 0)
                return null;

            const neededGroups = new Set([0]);
            for (const menuMap of groups.values()) {
                for (const items of menuMap.values()) {
                    for (const item of items) {
                        if (item[':submenu'])
                            neededGroups.add(item[':submenu'][0]);
                        if (item[':section'])
                            neededGroups.add(item[':section'][0]);
                    }
                }
            }

            const missing = [...neededGroups].filter(g => !groups.has(g));
            if (missing.length > 0) {
                const extra = await this._callGtkMenusStart(busName, menubarPath, missing, cancellable);
                if (extra) {
                    for (const [g, m] of extra.entries())
                        groups.set(g, m);
                }
            }

            const actionPaths = {
                app: win.get_gtk_application_object_path?.() || win.get_gtk_app_menu_object_path?.() || '',
                win: win.get_gtk_window_object_path?.() || '',
                menubar: menubarPath,
            };

            const rootMenu = groups.get(0)?.get(0) ?? [];
            const columns = [];
            for (const entry of rootMenu) {
                if (entry[':section']) {
                    const [sg, sm] = entry[':section'];
                    const secItems = groups.get(sg)?.get(sm) ?? [];
                    for (const secEntry of secItems)
                        this._pushGtkTopColumn(columns, secEntry, groups, busName, actionPaths);
                } else {
                    this._pushGtkTopColumn(columns, entry, groups, busName, actionPaths);
                }
            }

            this._endGtkSubscription();
            this._activeGtkSub = {busName, menubarPath, groups: [...groups.keys()]};
            return columns;
        } catch (_e) {
            return null;
        }
    }

    _pushGtkTopColumn(columns, entry, groups, busName, actionPaths) {
        const label = cleanMnemonic(entry.label);
        if (!label || !entry[':submenu'])
            return;

        const [subGroup, subMenu] = entry[':submenu'];
        const children = this._buildGtkChildren(groups, subGroup, subMenu, busName, actionPaths, 0);
        if (children.length > 0)
            columns.push({label, children});
    }

    _buildGtkChildren(groups, groupId, menuId, busName, actionPaths, depth) {
        if (depth > 4)
            return [];
        const rawItems = groups.get(groupId)?.get(menuId) ?? [];
        const out = [];

        for (const item of rawItems) {
            if (item[':section']) {
                const [sg, sm] = item[':section'];
                const secChildren = this._buildGtkChildren(groups, sg, sm, busName, actionPaths, depth + 1);
                if (secChildren.length > 0) {
                    if (out.length > 0 && out[out.length - 1].type !== 'separator')
                        out.push({type: 'separator'});
                    out.push(...secChildren);
                    out.push({type: 'separator'});
                }
                continue;
            }

            const label = cleanMnemonic(item.label);
            if (!label)
                continue;

            if (item[':submenu']) {
                const [subG, subM] = item[':submenu'];
                const children = this._buildGtkChildren(groups, subG, subM, busName, actionPaths, depth + 1);
                out.push({
                    type: 'submenu',
                    label,
                    icon: item.icon ?? null,
                    children,
                });
                continue;
            }

            const actionName = item.action ?? '';
            if (!actionName)
                continue;

            const payload = JSON.stringify({
                busName,
                actionPaths,
                actionName,
                target: item.target ?? null,
            });
            out.push({
                label,
                icon: item.icon ?? null,
                shortcut: item.accel ?? null,
                enabled: true,
                action: `dbus-gtk:${payload}`,
            });
        }

        while (out.length > 0 && out[0].type === 'separator')
            out.shift();
        while (out.length > 0 && out[out.length - 1].type === 'separator')
            out.pop();

        return out;
    }

    _callGtkMenusStart(busName, menubarPath, groupIds, cancellable) {
        return new Promise((resolve, reject) => {
            Gio.DBus.session.call(
                busName,
                menubarPath,
                'org.gtk.Menus',
                'Start',
                new GLib.Variant('(au)', [groupIds]),
                new GLib.VariantType('(a(uuaa{sv}))'),
                Gio.DBusCallFlags.NONE,
                700,
                cancellable,
                (conn, res) => {
                    try {
                        const reply = conn.call_finish(res);
                        const [entries] = reply.deepUnpack();
                        const groups = new Map();
                        for (const [groupId, menuId, items] of entries) {
                            if (!groups.has(groupId))
                                groups.set(groupId, new Map());
                            groups.get(groupId).set(menuId, items);
                        }
                        resolve(groups);
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    }

    _endGtkSubscription() {
        if (!this._activeGtkSub)
            return;
        const {busName, menubarPath, groups} = this._activeGtkSub;
        this._activeGtkSub = null;
        try {
            Gio.DBus.session.call(
                busName,
                menubarPath,
                'org.gtk.Menus',
                'End',
                new GLib.Variant('(au)', [groups]),
                null,
                Gio.DBusCallFlags.NONE,
                300,
                null,
                null
            );
        } catch (_e) {
            // App may have exited.
        }
    }

    async _callCanonicalAboutToShow(service, objectPath, id, cancellable) {
        try {
            await new Promise((resolve, reject) => {
                Gio.DBus.session.call(
                    service,
                    objectPath,
                    'com.canonical.dbusmenu',
                    'AboutToShow',
                    new GLib.Variant('(i)', [Number(id)]),
                    new GLib.VariantType('(b)'),
                    Gio.DBusCallFlags.NONE,
                    500,
                    cancellable,
                    (conn, res) => {
                        try {
                            resolve(conn.call_finish(res));
                        } catch (e) {
                            reject(e);
                        }
                    }
                );
            });
        } catch (_e) {
            // Optional method; ignore if unsupported.
        }
    }

    async _fetchCanonicalLayout(service, objectPath, parentId, recursionDepth, cancellable) {
        const reply = await new Promise((resolve, reject) => {
            Gio.DBus.session.call(
                service,
                objectPath,
                'com.canonical.dbusmenu',
                'GetLayout',
                new GLib.Variant('(iias)', [Number(parentId), Number(recursionDepth), DBUSMENU_PROPS]),
                new GLib.VariantType('(u(ia{sv}av))'),
                Gio.DBusCallFlags.NONE,
                800,
                cancellable,
                (conn, res) => {
                    try {
                        resolve(conn.call_finish(res));
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
        const [, rootNode] = reply.deepUnpack();
        return rootNode;
    }

    async _fetchCanonicalMenu(service, objectPath, cancellable) {
        try {
            const rootNode = await this._fetchCanonicalLayout(service, objectPath, 0, -1, cancellable);
            const [, , rootChildren] = rootNode;
            const columns = [];

            for (const childVar of rootChildren) {
                const node = childVar.deepUnpack ? childVar.deepUnpack() : childVar;
                let [id, props, subChildren] = node;
                if (props.visible === false)
                    continue;
                const label = cleanMnemonic(props.label);
                if (!label)
                    continue;

                if ((!Array.isArray(subChildren) || subChildren.length === 0) &&
                    props['children-display'] === 'submenu') {
                    await this._callCanonicalAboutToShow(service, objectPath, id, cancellable);
                    try {
                        const subNode = await this._fetchCanonicalLayout(service, objectPath, id, 4, cancellable);
                        subChildren = subNode?.[2] ?? [];
                    } catch (_subErr) {
                        subChildren = [];
                    }
                }

                const children = await this._buildCanonicalChildren(subChildren, service, objectPath, id, 0, cancellable);
                if (children.length > 0)
                    columns.push({label, children});
            }
            return columns;
        } catch (_e) {
            return null;
        }
    }

    async _buildCanonicalChildren(nodes, service, objectPath, _parentId, depth, cancellable = null) {
        if (!Array.isArray(nodes) || depth > 4)
            return [];
        const out = [];

        for (const rawNode of nodes) {
            const node = rawNode.deepUnpack ? rawNode.deepUnpack() : rawNode;
            let [id, props, subChildren] = node;
            if (props.visible === false)
                continue;
            if (props.type === 'separator') {
                if (out.length > 0 && out[out.length - 1].type !== 'separator')
                    out.push({type: 'separator'});
                continue;
            }

            const label = cleanMnemonic(props.label);
            if (!label)
                continue;

            const hasSubmenu = props['children-display'] === 'submenu' ||
                (Array.isArray(subChildren) && subChildren.length > 0);
            if (hasSubmenu) {
                if ((!Array.isArray(subChildren) || subChildren.length === 0) &&
                    props['children-display'] === 'submenu' && depth < 3) {
                    await this._callCanonicalAboutToShow(service, objectPath, id, cancellable);
                    try {
                        const subNode = await this._fetchCanonicalLayout(service, objectPath, id, 3, cancellable);
                        subChildren = subNode?.[2] ?? [];
                    } catch (_subErr) {
                        subChildren = [];
                    }
                }
                const children = await this._buildCanonicalChildren(subChildren, service, objectPath, id, depth + 1, cancellable);
                out.push({
                    type: 'submenu',
                    label,
                    icon: props['icon-name'] ?? null,
                    enabled: props.enabled !== false,
                    children,
                });
                continue;
            }

            let shortcut = null;
            if (Array.isArray(props.shortcut) && props.shortcut.length > 0) {
                const firstCombo = props.shortcut[0];
                if (Array.isArray(firstCombo)) {
                    shortcut = firstCombo.map(k => (k.length > 1 ? `<${k}>` : k)).join('');
                }
            }

            const payload = JSON.stringify({service, objectPath, id});
            out.push({
                label,
                icon: props['icon-name'] ?? null,
                shortcut,
                enabled: props.enabled !== false,
                checked: props['toggle-type'] ? props['toggle-state'] === 1 : false,
                action: `dbus-canonical:${payload}`,
            });
        }

        while (out.length > 0 && out[out.length - 1].type === 'separator')
            out.pop();

        return out;
    }

    /**
     * Activate a GTK org.gtk.Actions item.
     *
     * @param {{busName: string, actionPaths: Record<string, string>, actionName: string, target: any}} payload
     */
    activateGtkAction(payload) {
        const {busName, actionPaths, actionName} = payload;
        const dot = actionName.indexOf('.');
        const prefix = dot > 0 ? actionName.slice(0, dot) : 'app';
        const shortName = dot > 0 ? actionName.slice(dot + 1) : actionName;
        const objectPath = actionPaths[prefix] || actionPaths.app || actionPaths.win || actionPaths.menubar;
        if (!objectPath)
            return;

        try {
            Gio.DBus.session.call(
                busName,
                objectPath,
                'org.gtk.Actions',
                'Activate',
                new GLib.Variant('(sava{sv})', [shortName, [], {}]),
                null,
                Gio.DBusCallFlags.NONE,
                1000,
                null,
                null
            );
        } catch (_e) {
            // Ignore failed remote call.
        }
    }

    /**
     * Activate a Canonical DBusMenu item.
     *
     * @param {{service: string, objectPath: string, id: number}} payload
     */
    activateCanonicalItem(payload) {
        const {service, objectPath, id} = payload;
        try {
            Gio.DBus.session.call(
                service,
                objectPath,
                'com.canonical.dbusmenu',
                'Event',
                new GLib.Variant('(isvu)', [
                    Number(id),
                    'clicked',
                    GLib.Variant.new_int32(0),
                    Math.floor(Date.now() / 1000),
                ]),
                null,
                Gio.DBusCallFlags.NONE,
                1000,
                null,
                null
            );
        } catch (_e) {
            // Ignore failed remote call.
        }
    }

    _cancelPending() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
    }

    destroy() {
        this._cancelPending();
        this._endGtkSubscription();

        if (this._nameWatcherId) {
            Gio.DBus.session.signal_unsubscribe(this._nameWatcherId);
            this._nameWatcherId = 0;
        }
        if (this._busOwnerId) {
            Gio.DBus.session.unown_name(this._busOwnerId);
            this._busOwnerId = 0;
        }
        if (this._exportedRegistrar) {
            this._exportedRegistrar.unexport();
            this._exportedRegistrar = null;
        }
        this._registrarMap.clear();
        this._cache.clear();
    }
}
