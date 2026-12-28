const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const {compileFunction} = require('node:vm');

// Load the real menu with a minimal Electron main process. Keep the platform and
// configuration local to each test so Windows menu behavior is testable on CI.
const loadMenu = compileFunction(
  fs.readFileSync(require.resolve('../../ext/app/electron/AppMenu.js'), 'utf8'),
  ['module', 'require', 'process']
);

function createMenu({platform = 'win32', flag = 'true', enabled} = {}) {
  const Menu = {
    getApplicationMenu: () => Menu.active,
    setApplicationMenu: menu => { Menu.active = menu; },
    buildFromTemplate(items) {
      const children = items.map(item => item.submenu ? {...item, submenu: this.buildFromTemplate(item.submenu)} : item);
      const getMenuItemById = id => children.find(item => item.id === id) ||
        children.map(item => item.submenu?.getMenuItemById(id)).find(Boolean);
      return {items: children, getMenuItemById};
    },
  };
  const electron = {app: {getName: () => 'Grist'}, Menu};
  const mod = {};
  const env = {};
  loadMenu(mod, name => name === 'electron' ? electron : require(name), {platform, env});
  env.GRIST_DESKTOP_USE_UPDATE = flag;  // As in main.ts, config loads after imports.
  const menu = new mod.exports({listItems: () => []}, enabled);
  menu.setAsCurrentElectronMenu();
  const items = (label = 'Help') => Menu.active.items.find(i => i.label === label).submenu.items;
  const options = () => items().find(i => i.label === 'Update Settings').submenu.items;
  const visible = label => items(label).filter(i => i.visible !== false && i.label);
  return {menu, options, visible};
}

test('late configuration controls update visibility and respects explicit disable', () => {
  assert.deepEqual(createMenu().visible().map(i => i.label), ['Check for Updates', 'Grist User Help']);
  assert.equal(createMenu({platform: 'darwin'}).visible('Grist')[0].label, 'Check for Updates');
  for (const config of [{flag: 'false'}, {enabled: false}]) {
    const {menu, visible} = createMenu(config);
    menu.setUpdateSettings({days: 7, download: true, install: true, notify: true});
    assert.deepEqual(visible().map(i => i.label), ['Grist User Help']);
  }
});

test('rebuilding recent files preserves progress and the relaunch action', () => {
  const {menu, visible} = createMenu();
  const events = [];
  menu.on('check-for-updates', () => events.push('check'));
  menu.on('quit-and-install', () => events.push('install'));
  visible()[0].click();
  menu.setUpdateState('checking');
  assert.equal(visible()[0].enabled, false);
  menu.setUpdateState('downloading', 37.6);
  menu.rebuildMenu();
  assert.equal(visible()[0].label, 'Downloading Update... 38%');
  menu.setUpdateState('relaunch');
  menu.rebuildMenu();
  assert.deepEqual(visible().map(i => i.label), ['Relaunch to Update', 'Grist User Help']);
  visible()[0].click();
  assert.deepEqual(events, ['check', 'install']);
});

test('schedule and download options emit complete settings without mutating previous values', () => {
  const {menu, options} = createMenu();
  const initial = Object.freeze({days: 0, download: false, install: false, notify: true});
  menu.setUpdateSettings(initial);
  let current;
  menu.on('update-settings', settings => {
    current = settings;
    menu.setUpdateSettings(settings);
  });
  const option = label => options().find(i => i.label === label);
  assert.equal(option('Download Automatically').enabled, false);
  option('Weekly').click();
  assert.deepEqual(current, {...initial, days: 7});
  assert.equal(option('Weekly').checked, true);
  assert.equal(option('Install on Exit').enabled, false);
  option('Download Automatically').click({checked: true});
  assert.equal(option('Install on Exit').enabled, true);
  assert.equal(option('Notify When Ready').checked, true);
  option('Install on Exit').click({checked: true});
  assert.deepEqual(current, {...initial, days: 7, download: true, install: true});
});
