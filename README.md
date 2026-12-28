# Grist Desktop

This is an Electron build of [Grist](https://github.com/gristlabs/grist-core/).
Use it to easily open and edit Grist spreadsheets on your computer. It does not
need the internet, and will work fine on a desert island (assuming you can find a
power outlet). It is not tied to any online account or service.

This build is handy for all sorts of things, like editing splits for
ML training runs, analyzing some CSV or JSON data, or preparing some
structured lists for a batch job.

It is also the quickest way to demonstrate to the skeptical that a
Grist spreadsheet on a hosted service really is fully self-contained,
and that you could download it and work with it on your own hardware
if you needed to.

For hosting Grist spreadsheets on a server for use by a team,
better options are [grist-core](https://github.com/gristlabs/grist-core/)
and [grist-omnibus](https://github.com/gristlabs/grist-omnibus/).

## Download

See https://github.com/gristlabs/grist-desktop/releases

## Screenshots

The Grist [Meme Generator](https://templates.getgrist.com/gtzQwTXkgzFG/Meme-Generator) template being edited on an Intel Mac.

![Grist on Intel Mac](https://user-images.githubusercontent.com/118367/219882277-4dd1e60f-adde-463c-9a79-71e1924db6c1.png)

A [Wedding Planner](https://templates.getgrist.com/mNp9G2bZ1uaE/Wedding-Planner) on Ubuntu.

![Grist on Linux](https://user-images.githubusercontent.com/118367/221054013-60d7bde0-c524-4185-972a-703b45141b56.png)

A [D&D Encounter Tracker](https://templates.getgrist.com/3r2i6U4zhQLb/DD-Encounter-Tracker) on an ARM Mac (M1).

![Grist on Mac M1](https://user-images.githubusercontent.com/118367/221052545-a1024710-b368-4f4b-a727-9d54c0b43cb5.png)

A [Doggy Daycare](https://templates.getgrist.com/vAcfEKLQf3YF/Doggie-Daycare) spreadsheet running on an old super-low-resolution Windows 7 setup.

![Grist on Windows 7](https://user-images.githubusercontent.com/118367/215295214-83c46e03-16f6-45d2-84dd-d26d34cb5f95.jpeg)

Grist Desktop being used as a server on a LAN, on Windows 10 Pro (credit: [Sylvain_Page](https://community.getgrist.com/t/packaging-grist-as-an-electron-app/1233/29)).

![Grist on Windows 10 Pro](https://user-images.githubusercontent.com/118367/221203024-ac8ad72d-bb08-43dd-9447-f9a06cfbce3e.jpeg)


## How to build from source

You'll need an environment with `bash`, `git`, and `yarn`.

```
git submodule init
git submodule update
yarn install
yarn run setup
yarn run build
yarn run electron:preview
yarn run electron
```

## Build as Flatpak (Linux) - additional steps

Requirements: Flatpak and Flatpak Builder, plus Electron Builder.

On a Debian/Ubuntu system you can install prerequisites with:

- flatpak
- flatpak-builder
- librsvg2-bin (For icon generation)

You can then prepare for the Flatpak build using: 
```
./scripts/prepare-flatpak.sh
```

This will generate the icons and ensure all flatpak runtimes are installed. 
The flatpak can then be built using the normal build process above.

> **Note:** Grist needs two additional environment variables set in order to run with Python sandboxed inside a Flatpak,
> or `GRIST_SANDBOX_FLAVOR=unsandboxed` (which isn't recommended).
>
> These environment variables are:
> - `GRIST_SANDBOX="/app/bin/grist-desktop"`
> - `GRIST_SANDBOX_APPEND_ARGS="--type=unimportant"`
>
> This is a workaround for a Flatpak electron(-builder) issue that prevents Grist spawning workers when using the Pyodide sandbox.
> Electron-builder uses the Zypak sandbox wrapper, which causes errors when Grist tries to spawn itself via the same inode.
>
> `--type=X` causes Zypak to skip the inode check, allowing Grist to fork a new Pyodide sandbox process.

## Note for Windows users on importing documents

Due to technical limitations, Grist Desktop relies on symlinks to manage imported
Grist documents. This feature will not work correctly on Windows by default, due
to a Windows security policy: non-admin users must obtain a specific permission
to be able to create symlinks. Please note that Microsoft suggests granting this
permission only to trusted users, as it could expose security vulnerabilities if
used improperly. If you are aware of the security implications and still want to
let Grist Desktop work with imported Grist documents properly, see [here](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-vista/cc766301(v=ws.10)?redirectedfrom=MSDN#create-symbolic-links)
for details about the permission you need to grant yourself, and use the Group
Policy Editor (`gpedit.msc`) to enable it for your Windows user.

Grist Desktop 0.2.10 has been confirmed to work with this permission granted. If
you are unwilling to grant it, please stay tuned as we work on a new solution
that does not involve symlinks.

## Windows updates

In the installed Windows app, choose **Help → Check for Updates** to compare
the installed Desktop version with the latest stable release. Choose
**Download Update** to start the download. You can check progress in Help
and choose **Relaunch to Update** when you finish working.

**Help → Update Settings** defaults to **Manual Only**. Choose **Daily**,
**Weekly**, or **Every 30 Days** to check in the background while the app is
running. If a check is due when you open the app, it runs then. You can
enable **Download Automatically**, then choose **Notify When Ready** and
**Install on Exit** independently. Enabling installation on exit applies to
future downloads. Switching to **Manual Only** also cancels a pending
installation on exit. Windows may ask for administrator approval. The ZIP
build does not enable scheduled updates.

Checks contact the release provider (GitHub for official builds). The updater
uses a persistent random installation ID for staged rollouts. Preferences
and the last check time are stored in `update-settings.json` in the Desktop
user data folder. No separate scheduled task is required.

## Configure

There's no configuration needed if you are just running Grist Desktop as a
regular app to view and edit Grist spreadsheets on your laptop.
However, some aspects of Grist Desktop can be tuned with environment variables.

For developers: You can create a `.env` file in the root directory of the app
and set the environment variables there. If you are a Grist Desktop end user,
consider using the config file instead.

### Environment variables

**`GRIST_DEFAULT_USERNAME`**: The name of the default user. Only effective when
Grist Desktop initializes its database during the first launch. Default: `You`

**`GRIST_DEFAULT_EMAIL`**: The email of the default user. This is only effective
when Grist Desktop initializes its database during the first launch. If you want
to change this after initialization, you need to manually reset the database,
re-initialize it and import your documents back. Usually you should not need to
worry about this. Default: `you@example.com`

**`GRIST_HOST`**: The IP address to serve the Grist server from. It is not
recommended to set this. See this [note](#note-on-using-grist-desktop-as-a-server)
for more info. Default: `localhost`

**`GRIST_PORT`**: The port number to listen on. It is not recommended to set this.
Default: Grist Desktop will randomly pick an available port.

**`GRIST_DESKTOP_AUTH`**: The authentication mode to use. Must be one of `strict`,
`mixed` and `none`. `none` allows network access as you. `mixed` allows anonymous
network access. `strict` disallows network access. This used to be `GRIST_ELECTRON_AUTH`,
which is still supported but deprecated. When both are set, `GRIST_DESKTOP_AUTH`
has higher precedence. If you are still using `GRIST_ELECTRON_AUTH`, please consider
switching to `GRIST_DESKTOP_AUTH`. Default: `strict`

**`GRIST_DESKTOP_USE_UPDATE`** controls the update menu in packaged builds with
an update feed. The default is `true`. Set it to `false` to disable both manual
and scheduled checks, regardless of saved preferences.

**`GRIST_SANDBOX_FLAVOR`**: The sandbox mechanism to use. It is recommended to stick
to the default. Must be one of `pyodide`, `gvisor`, `macSandboxExec` and
`unsandboxed`. See this [note](#note-on-sandboxing) for more info. Default: `pyodide`

**`GRIST_INST_DIR`**, **`GRIST_DATA_DIR`** and **`TYPEORM_DATABASE`**: These are a bit
technical and require some understanding of how Grist Desktop works. For the time being,
Grist Desktop works by launching a Grist server in the background. These variables can
configure where the Grist server should store its files. By default,
`GRIST_INST_DIR` is set to `getPath("userData")` defined by Electron;
`GRIST_DATA_DIR` is set to `getPath("documents")`;
`TYPEORM_DATABASE` is set to `landing.db` under `getPath("appData")`.
If you change them, make sure to move existing data accordingly.  See [grist-core
documentation](https://github.com/gristlabs/grist-core) for details.  You might
want to store your Grist documents somewhere else and have a clean "Documents"
folder. In this case, set `GRIST_DATA_DIR` to your desired location and move
all `.grist` files there.

**`GRIST_USER_ROOT`**: for installing local plugins. By default, this is set to
`getPath("userData")`, which would be `~/.config/Grist Desktop` on Linux. Note that if
`~/.grist/plugins` exists (and not `~/.config/Grist Desktop/plugins`), `~/.grist` is
used instead, for backwards compatibility.
For Windows the default location is `%APPDATA%\Grist Desktop`, and for the
Flatpak from Flathub `~/.var/app/com.getgrist.grist/config/Grist Desktop`.

### Note on using Grist Desktop as a server

If you are sure you are in a trusted environment, you can use the app as a
quick way to set up a simple Grist server, but be aware that data is being
sent using plain http and not encrypted https, so network traffic could be
readable in transit. And there is no login mechanism built in.

If you have security concerns, we recommend switching to a proper Grist server
installation instead - see https://support.getgrist.com/self-managed/

### Note on sandboxing

Sandboxing limits the effects of formulas in spreadsheets. It is recommended to use `pyodide`,
as `gvisor` and `macSandboxExec` are not yet easy to use.

If you turn sandboxing off, the full raw power of Python will be available to any Grist
spreadsheet you open, without limitation to the spreadsheet itself. So if you do this:

 * Use only with your own Grist spreadsheets, or
 * Use only with spreadsheets you trust, or
 * Consider before opening any spreadsheet whether it may contain malicious instructions.


## History

Learn the back-story of this work in the
[Packaging Grist as an Electron app](https://community.getgrist.com/t/packaging-grist-as-an-electron-app/1233)
forum thread.

It draws on some ideas from https://github.com/stan-donarise/grist-core-electron/
and from an early standalone version of Grist developed at Grist Labs.

## Roadmap

 * [x] Set up a Windows x86 build
 * [x] Set up a Windows x64 build
 * [x] Set up a Linux x64 build
 * [x] Set up a Mac x64 build
 * [x] Set up a Mac ARM build
 * [x] Sign and notarize Mac builds
 * [ ] Revive the File items in the menu
 * [x] Revive opening a Grist spreadsheet from the command line
 * [ ] Revive the updater
 * [ ] Add Linux ARM builds
 * [x] Land grist-core changes upstream
 * [x] Land node-sqlite3 build changes in @gristlabs fork
 * [x] Get python sandboxing going. [Considering using WASM](https://github.com/gristlabs/grist-core/pull/437); could also use runsc on Linux and sandbox-exec on Mac
 * [x] Turn sandboxing on by default
 * [x] Become an official [gristlabs](https://github.com/gristlabs/) project :-)

# License

[Apache License, Version 2.0](http://www.apache.org/licenses/LICENSE-2.0)
