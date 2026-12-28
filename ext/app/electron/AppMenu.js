const electron   = require('electron');
const events     = require('events');
const path       = require('path');

const isMac      = process.platform === 'darwin';

const app        = electron.app;
const appName    = electron.app.getName();

class AppMenu extends events.EventEmitter {
  // loadConfig sets defaults after this module is imported.
  constructor(recentItems, useUpdate = process.env.GRIST_DESKTOP_USE_UPDATE === 'true') {
    super();
    this.recentItems = recentItems;
    this._useUpdate = useUpdate;
    this._updateSettings = null;
    this._updateState = 'idle';
    this._menu = null;
    this.rebuildMenu();
  }

  addRecentItem(entry) {
    this.recentItems.addItem(entry);
  }

  getMenu() { return this._menu; }

  rebuildMenu() {
    const isActive = electron.Menu.getApplicationMenu() === this.getMenu();
    this._menu = electron.Menu.buildFromTemplate(this.buildTemplate());
    this.setUpdateState(this._updateState, this._updatePercent);
    // TODO: Electron does not yet support updating the menu except by reassigning the entire
    // menu.  There are proposals to allow menu templates include callbacks that
    // are called on menu open. https://github.com/electron/electron/issues/528
    if (isActive) {
      this.setAsCurrentElectronMenu();
    }
  }

  setAsCurrentElectronMenu() {
    electron.Menu.setApplicationMenu(this.getMenu());
  }

  buildOpenRecentSubmenu() {
    let subMenu = [];
    this.recentItems.listItems().reverse().forEach(filePath => {
       subMenu.push({
          label: path.basename(filePath),
          click: () => app.emit('open-file', undefined, filePath)
       });
    });
    return subMenu;
  }

  buildTemplate() {
    let menuTemplate = [];

    if (isMac) {
      menuTemplate.push({
        label: appName,
        submenu: [
          { role: 'about' },
          // On Mac, the "Check for Updates" item goes into the leftmost "Grist" menu.
          ...(this._useUpdate ? this.buildUpdateItemsTemplate() : []),

          { type: 'separator' },
          { role: 'services', },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideothers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
      ]});
    }

    menuTemplate.push({
      label: 'File',
      submenu: [{
        label: 'New',
        accelerator: 'CmdOrCtrl+N',
        click: (item, focusedWindow) => this.emit('menu-file-new', focusedWindow)
      }, {
        label: 'Open...',
        accelerator: 'CmdOrCtrl+O',
        click: (item, focusedWindow) => this.emit('menu-file-open', focusedWindow)
      }, {
        label: 'Open Recent',
        submenu: this.buildOpenRecentSubmenu()
      }, {
        role: 'close'
      }]
      .concat(!isMac ? [
        { type: 'separator' },
        { role: 'quit' }
      ] : [])
    }, {
      label: 'Edit',
      submenu: [{
        label: 'Undo',
        accelerator: 'CmdOrCtrl+Z',
        // Not setting role because we're firing a custom action in click
        click: (item, win) => win.webContents.executeJavaScript('gristApp.allCommands.undo.run()')
      }, {
        label: 'Redo',
        accelerator: 'Shift+CmdOrCtrl+Z',
        // Not setting role because we're firing a custom action in click
        click: (item, win) => win.webContents.executeJavaScript('gristApp.allCommands.redo.run()')
      },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectall' } ]
    }, {
      label: 'View',
      submenu: [{
        role: 'togglefullscreen'
      }, {
        label: 'Toggle Developer Tools',
        accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I',
        click: function (item, focusedWindow) {
          if (focusedWindow) {
            focusedWindow.toggleDevTools();
          }
        }
      }]
    }, {
      role: 'window',
      submenu: [{
        role: 'minimize'
      }]
      .concat(isMac ? [
        { type: 'separator' },
        { role: 'front' }
      ] : [])
    }, {
      label: 'Help',
      role: 'help',
      submenu: (
        // On Windows, the "Check for Updates" item goes in the rightmost Help menu.
        ((this._useUpdate && !isMac) ? [ ...this.buildUpdateItemsTemplate(), { type: 'separator' }] : [])
        .concat({
          label: 'Grist User Help',
          click: (item, win) => win.webContents.executeJavaScript('gristApp.allCommands.help.run()')
        })
      )
    });

    return menuTemplate;
  }

  setUpdateSettings(settings) {
    this._updateSettings = settings;
    this.rebuildMenu();
  }

  setUpdateState(state, percent) {
    this._updateState = state;
    this._updatePercent = percent;
    if (!this._useUpdate) { return; }
    for (const id of ['idle', 'checking', 'downloading', 'relaunch']) {
      const item = this._menu.getMenuItemById('update-' + id);
      item.visible = state === id;
      if (id === 'downloading' && item.visible) {
        const suffix = Number.isFinite(percent) ? ' ' + Math.round(percent) + '%' : '';
        item.label = 'Downloading Update...' + suffix;
      }
    }
  }

  buildUpdateItemsTemplate() {
    const items = [
      { id: 'update-idle', label: 'Check for Updates', click: () => this.emit('check-for-updates') },
      { id: 'update-checking', label: 'Checking for Updates...', enabled: false },
      { id: 'update-downloading', label: 'Downloading Update...', enabled: false },
      { id: 'update-relaunch', label: 'Relaunch to Update', click: () => this.emit('quit-and-install') },
    ];
    const settings = this._updateSettings;
    if (!settings) { return items; }

    const change = patch => this.emit('update-settings', {...settings, ...patch});
    const interval = (days, label) => ({
      type: 'radio', label, checked: settings.days === days, click: () => change({days}),
    });
    const toggle = (key, label, enabled) => ({
      type: 'checkbox', label, enabled, checked: enabled && settings[key],
      click: item => change({[key]: item.checked}),
    });
    const automatic = settings.days > 0;
    items.push({label: 'Update Settings', submenu: [
      interval(0, 'Manual Only'),
      interval(1, 'Daily'),
      interval(7, 'Weekly'),
      interval(30, 'Every 30 Days'),
      {type: 'separator'},
      toggle('download', 'Download Automatically', automatic),
      toggle('install', 'Install on Exit', automatic && settings.download),
      toggle('notify', 'Notify When Ready', automatic && settings.download),
    ]});
    return items;
  }
}

module.exports = AppMenu;
