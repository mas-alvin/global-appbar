import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {ActionExecutor} from './src/actionExecutor.js';
import {AppBarController} from './src/appBar.js';
import {DbusMenuBridge} from './src/dbusMenuBridge.js';
import {AboutSystemDialog, ForceQuitDialog} from './src/dialogs.js';
import {KeyDispatcher} from './src/keyDispatcher.js';

export default class GlobalAppBarExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._activeDialog = null;

        this._keyDispatcher = new KeyDispatcher();
        this._dbusBridge = new DbusMenuBridge(() => this._appBar?.syncMenus());
        this._actionExecutor = new ActionExecutor({
            extension: this,
            keyDispatcher: this._keyDispatcher,
            dbusBridge: this._dbusBridge,
            openAboutDialog: () => this._openDialog(AboutSystemDialog),
            openForceQuitDialog: () => this._openDialog(ForceQuitDialog),
        });

        this._appBar = new AppBarController({
            uuid: this.uuid,
            extensionPath: this.path,
            settings: this._settings,
            dbusBridge: this._dbusBridge,
            actionExecutor: this._actionExecutor,
        });
    }

    _openDialog(DialogClass) {
        if (this._activeDialog) {
            this._activeDialog.close();
            this._activeDialog = null;
        }
        const dialog = new DialogClass();
        this._activeDialog = dialog;
        dialog.connect('closed', () => {
            if (this._activeDialog === dialog)
                this._activeDialog = null;
        });
        dialog.open();
    }

    disable() {
        if (this._activeDialog) {
            this._activeDialog.close();
            this._activeDialog = null;
        }

        this._appBar?.destroy();
        this._appBar = null;

        this._dbusBridge?.destroy();
        this._dbusBridge = null;

        this._keyDispatcher?.destroy();
        this._keyDispatcher = null;

        this._actionExecutor = null;
        this._settings = null;
    }
}
