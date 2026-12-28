import * as fs from "fs";
import type AppMenu from "./AppMenu";
import type { AppUpdater } from "electron-updater";

type State = "idle" | "checking" | "downloading" | "relaunch";
type Desktop = Pick<typeof import("electron"), "app" | "dialog" | "BrowserWindow">;
type Settings = {days: number, download: boolean, install: boolean, notify: boolean};

const DAY = 24 * 60 * 60 * 1000;
// Grist Desktop works offline. Only contact the release server after an explicit
// check or after the user has chosen a schedule.
const defaults: Settings = {days: 0, download: false, install: false, notify: true};

export class UpdateManager {
  private state: State = "idle";
  private settings = defaults;
  private lastCheck = 0;
  private timer?: NodeJS.Timeout;
  private installing = false;

  constructor(
    private menu: AppMenu,
    private updater: AppUpdater,
    private desktop: Desktop,
    private settingsPath?: string,
  ) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;

    // Checks and downloads also reject their promises. Handle those failures
    // once in check(), and handle asynchronous installer errors here.
    updater.on("error", error => {
      if (this.installing) {
        this.installing = false;
        desktop.dialog.showErrorBox("Could not install Grist Desktop", error.message);
      }
    });
    updater.on("download-progress", ({percent}) => {
      if (this.state === "downloading" && Number.isFinite(percent)) {
        const value = Math.min(100, Math.max(0, Math.round(percent)));
        this.menu.setUpdateState("downloading", value);
        this.progress(value / 100);
      }
    });
    menu.on("check-for-updates", () => this.check(false));
    menu.on("quit-and-install", () => this.install());

    if (settingsPath) {
      this.loadSettings(settingsPath);
      menu.setUpdateSettings(this.settings);
      menu.on("update-settings", (settings: Settings) => this.changeSettings(settings));
      this.schedule();
      desktop.app.once("before-quit", () => clearTimeout(this.timer));
    }
  }

  private loadSettings(file: string) {
    if (!fs.existsSync(file)) { return; }
    try {
      const {days, download, install, notify, lastCheck} = JSON.parse(fs.readFileSync(file, "utf8"));
      if (![0, 1, 7, 30].includes(days) ||
          [download, install, notify].some(value => typeof value !== "boolean")) {
        throw new Error("Invalid update settings");
      }
      this.settings = {days, download, install, notify};
      if (Number.isSafeInteger(lastCheck) && lastCheck > 0 && lastCheck <= Date.now()) {
        this.lastCheck = lastCheck;
      }
    } catch (error) {
      this.updater.logger?.warn(`Ignoring update preferences: ${error.message}`);
    }
  }

  private saveSettings(settings: Settings) {
    if (!this.settingsPath) { return; }
    const tmp = this.settingsPath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({...settings, lastCheck: this.lastCheck}));
    fs.renameSync(tmp, this.settingsPath);
  }

  private changeSettings(settings: Settings) {
    try {
      this.saveSettings(settings);
      this.settings = settings;
      // The updater registers its quit handler when a download completes.
      // Opting out cancels a pending install. Opting in applies to future downloads.
      if (!this.installOnExit()) { this.updater.autoInstallOnAppQuit = false; }
      this.schedule();
    } catch (error) {
      this.desktop.dialog.showErrorBox("Could not save update settings", error.message);
    }
    this.menu.setUpdateSettings(this.settings);
  }

  private installOnExit() {
    return this.settings.days > 0 && this.settings.download && this.settings.install;
  }

  private schedule() {
    clearTimeout(this.timer);
    if (!this.settings.days || this.state !== "idle") { return; }
    const remaining = this.lastCheck + this.settings.days * DAY - Date.now();
    // 30 days exceeds the maximum Node timeout. Also re-evaluate after sleep.
    this.timer = setTimeout(() => {
      if (Date.now() >= this.lastCheck + this.settings.days * DAY) {
        void this.check(true);
      } else {
        this.schedule();
      }
    }, Math.min(DAY, Math.max(0, remaining)));
    this.timer.unref();
  }

  private setState(state: State) {
    this.state = state;
    this.menu.setUpdateState(state);
  }

  private progress(value: number) {
    this.desktop.BrowserWindow.getAllWindows()[0]?.setProgressBar(value);
  }

  private async check(background: boolean) {
    if (this.state !== "idle") { return; }
    clearTimeout(this.timer);
    this.setState("checking");
    const {app, dialog} = this.desktop;
    let interactive = !background;
    let downloaded = false;
    try {
      const result = await this.updater.checkForUpdates();
      if (background && !this.settings.days) { return; }
      if (!result) { throw new Error("Updates are unavailable in this build."); }
      // electron-updater 5 returns updateInfo even for an ineligible release.
      // Only an available update has a cancellation token.
      if (!result.cancellationToken) {
        if (interactive) {
          await dialog.showMessageBox({
            type: "info", message: "No update available",
            detail: `Installed version: Grist Desktop ${app.getVersion()}.`,
          });
        }
        return;
      }

      const version = result.updateInfo.version;
      if (!background || !this.settings.download) {
        interactive = true;
        const {response} = await dialog.showMessageBox({
          type: "info", title: "Update Available", noLink: true,
          buttons: ["Download Update", "Remind Me Later"], defaultId: 0, cancelId: 1,
          message: `Grist Desktop ${version} is available.`,
          detail: `You have Grist Desktop ${app.getVersion()}. ` +
            (this.installOnExit() ? "Download now and install when you exit?" : "Download the update now?"),
        });
        if (response !== 0) { return; }
      }

      this.setState("downloading");
      this.progress(0);
      this.updater.autoInstallOnAppQuit = this.installOnExit();
      await this.updater.downloadUpdate(result.cancellationToken);
      downloaded = true;
      this.progress(-1);
      this.setState("relaunch");
      if (interactive || this.settings.notify) {
        const onExit = this.updater.autoInstallOnAppQuit;
        const {response} = await dialog.showMessageBox({
          type: "info", title: "Update Ready", noLink: true,
          buttons: ["Relaunch to Update", onExit ? "Install on Exit" : "Later"],
          defaultId: 1, cancelId: 1,
          message: `Grist Desktop ${version} is ready to install.`,
          detail: onExit ? "The update will install when you quit Grist Desktop." :
            "You can also choose Relaunch to Update from the menu later.",
        });
        if (response === 0) { this.install(); }
      }
    } catch (error) {
      this.updater.logger?.warn(`Grist Desktop update failed: ${error.message}`);
      if (interactive) { dialog.showErrorBox("Grist Desktop update failed", error.message); }
    } finally {
      if (this.settings.days) {
        this.lastCheck = Date.now();
        try { this.saveSettings(this.settings); } catch (error) { this.updater.logger?.warn(error.message); }
      }
      if (!downloaded) {
        this.progress(-1);
        this.setState("idle");
        this.schedule();
      }
    }
  }

  private install() {
    if (this.state !== "relaunch" || this.installing) { return; }
    this.installing = true;
    try {
      this.updater.quitAndInstall();
    } catch (error) {
      this.installing = false;
      this.desktop.dialog.showErrorBox("Could not install Grist Desktop", error.message);
    }
  }
}
