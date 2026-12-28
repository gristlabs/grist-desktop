const assert = require('node:assert/strict');
const {EventEmitter, once} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {UpdateManager} = require('../../core/_build/ext/app/electron/UpdateManager');

const weekly = {days: 7, download: true, install: true, notify: false};
const available = {updateInfo: {version: '0.3.18'}, cancellationToken: {}};

function setup(t, initial, answers = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grist-updates-'));
  const file = path.join(dir, 'update-settings.json');
  if (initial) { fs.writeFileSync(file, JSON.stringify(initial)); }
  const menu = new EventEmitter();
  const app = new EventEmitter();
  t.after(() => {
    app.emit('before-quit');
    fs.rmSync(dir, {recursive: true, force: true});
  });
  const updater = new EventEmitter();
  const states = [], prompts = [], errors = [], progress = [];
  menu.setUpdateSettings = value => { menu.settings = value; };
  menu.setUpdateState = (state, percent) => {
    states.push(state);
    menu.emit(state, percent);
  };
  app.getVersion = () => '0.3.17';
  const dialog = {
    async showMessageBox(options) {
      prompts.push(options);
      return {response: answers.shift()};
    },
    showErrorBox(title, message) { errors.push(message); },
  };
  const BrowserWindow = {getAllWindows: () => [{setProgressBar: n => progress.push(n)}]};
  const calls = {checks: 0, downloads: 0, installs: 0};
  updater.checkForUpdates = async () => { calls.checks++; return available; };
  updater.downloadUpdate = async token => {
    assert.equal(token, available.cancellationToken);
    calls.downloads++;
    updater.emit('download-progress', {percent: 57});
  };
  updater.quitAndInstall = () => calls.installs++;
  new UpdateManager(menu, updater, {app, dialog, BrowserWindow}, file);
  const check = async () => {
    menu.emit('check-for-updates');
    await new Promise(resolve => setImmediate(resolve));
  };
  return {updater, menu, file, calls, prompts, errors, states, progress, check};
}

test('manual download uses Desktop versions, shows progress and asks before relaunch', async t => {
  const s = setup(t, null, [0, 0]);
  assert.equal(s.menu.settings.days, 0);
  assert.equal(s.updater.autoDownload, false);
  assert.equal(s.updater.allowPrerelease, false);
  await s.check();
  assert.match(s.prompts[0].detail, /0\.3\.17/);
  assert.match(s.prompts[0].message, /0\.3\.18/);
  assert.deepEqual(s.calls, {checks: 1, downloads: 1, installs: 1});
  assert.deepEqual(s.progress, [0, 0.57, -1]);
  assert.equal(s.updater.autoInstallOnAppQuit, false);
});

test('deferring a download allows retry and deferring relaunch keeps the menu action', async t => {
  const s = setup(t, null, [1, 0, 1]);
  await s.check();
  assert.equal(s.states.at(-1), 'idle');
  assert.equal(s.calls.downloads, 0);
  await Promise.all([s.check(), s.check()]);
  assert.equal(s.states.at(-1), 'relaunch');
  assert.deepEqual(s.calls, {checks: 2, downloads: 1, installs: 0});
  s.menu.emit('quit-and-install');
  s.menu.emit('quit-and-install');
  assert.equal(s.calls.installs, 1);
});

test('no release, inactive updater, check and download failures each allow a new check', async t => {
  const s = setup(t, null, [0, 0]);
  const fail = async () => {
    const error = new Error('offline');
    s.updater.emit('error', error);
    throw error;
  };
  s.updater.checkForUpdates = async () => ({updateInfo: available.updateInfo});
  await s.check();
  assert.equal(s.calls.downloads, 0);
  assert.equal(s.prompts.length, 1);
  s.updater.checkForUpdates = async () => null;
  await s.check();
  s.updater.checkForUpdates = fail;
  await s.check();
  s.updater.checkForUpdates = async () => available;
  s.updater.downloadUpdate = fail;
  await s.check();
  assert.equal(s.states.at(-1), 'idle');
  assert.equal(s.progress.at(-1), -1);
  assert.deepEqual(s.errors, ['Updates are unavailable in this build.', 'offline', 'offline']);
});

test('due checks persist across sessions and never force a restart', {timeout: 3000}, async t => {
  const s = setup(t, weekly);
  const ready = once(s.menu, 'relaunch');
  // The scheduler intentionally does not keep the app running by itself.
  const guard = setTimeout(() => {}, 2500);
  try { await ready; } finally { clearTimeout(guard); }
  assert.deepEqual(s.calls, {checks: 1, downloads: 1, installs: 0});
  assert.equal(s.prompts.length, 0);
  assert.equal(s.updater.autoInstallOnAppQuit, true);
  const saved = JSON.parse(fs.readFileSync(s.file, 'utf8'));
  assert.ok(saved.lastCheck > 0);
  const reopened = setup(t, saved);
  assert.deepEqual(reopened.menu.settings, weekly);
  s.menu.emit('update-settings', {...weekly, days: 0});
  assert.equal(s.updater.autoInstallOnAppQuit, false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(reopened.calls.checks, 0);
});

test('invalid local preferences never opt a user in', async t => {
  const s = setup(t, {...weekly, days: -1});
  assert.equal(s.menu.settings.days, 0);
  assert.equal(s.updater.autoInstallOnAppQuit, false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(s.calls.checks, 0);
});

test('opting out while a background check is in flight prevents a download', async t => {
  const s = setup(t, null);
  let finish;
  s.updater.checkForUpdates = () => new Promise(resolve => { finish = resolve; });
  s.menu.emit('update-settings', weekly);
  await new Promise(resolve => setTimeout(resolve, 10));
  s.menu.emit('update-settings', {...weekly, days: 0});
  finish(available);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(s.calls.downloads, 0);
  assert.equal(s.prompts.length, 0);
  assert.equal(s.states.at(-1), 'idle');
  assert.equal(JSON.parse(fs.readFileSync(s.file, 'utf8')).days, 0);
});

test('an installer failure leaves the relaunch option available for retry', async t => {
  const s = setup(t, null, [0, 0]);
  s.updater.quitAndInstall = () => {
    s.calls.installs++;
    s.updater.emit('error', new Error('installer unavailable'));
  };
  await s.check();
  assert.deepEqual(s.errors, ['installer unavailable']);
  assert.equal(s.states.at(-1), 'relaunch');
  s.menu.emit('quit-and-install');
  assert.equal(s.calls.installs, 2);
});
