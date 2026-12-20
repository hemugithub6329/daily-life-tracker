# Windows desktop build

To install the app, use the [ready Windows download](./README.md#download-and-install). For Git, Node.js, and cloning steps, follow the [beginner setup guide](./README.md#run-or-build-it-yourself).

## Build on Windows

Install Node.js 22 or 24 LTS. Open PowerShell in the project folder containing `package.json` and run these commands.

```powershell
npm.cmd ci
npm.cmd run dist:win
```

The build output directory is `release-new\`:

- `Daily Tracker Setup 1.6.2.exe` is the Windows installer.
- `DailyTracker-Portable.exe` is the portable executable.

For a signed Windows release, configure your signing certificate with Electron Builder and use `npx electron-builder --win nsis --publish never --config.forceCodeSigning=true` after building the web assets. This fails if signing is unavailable. The local installer can still be built without a certificate.

To build only the portable app:

```powershell
npm.cmd run dist:portable
```

GitHub keeps installers under [Releases](https://github.com/hemugithub6329/daily-life-tracker/releases). Locally built executables go in `release-new\`.
