# Daily Life Tracker

Daily Life Tracker helps you plan your day, track study and habits, save notes, set alarms, and manage money. Open **Watch app tour** on the dashboard for an English walkthrough.

## Download and install

| Device | Ready-to-use download |
| --- | --- |
| Windows PC (x64) | [Download the Windows installer (.exe)](https://github.com/hemugithub6329/daily-life-tracker/releases/download/v1.6.3/Daily-Tracker-Setup-1.6.3.exe) |
| Android phone or tablet (Android 7.0 or newer) | [Download the Android app (.apk)](https://github.com/hemugithub6329/daily-life-tracker/releases/download/v1.6.3/Daily-Tracker-1.6.3.apk) |

On Windows, open the downloaded `.exe`, follow the installer, then open **Daily Tracker** from the Start menu. This installer is unsigned.

On Android, open the downloaded `.apk` from **Downloads** and tap **Install**, then **Open**. If Android asks you to allow installs from the app that opened the file, follow its install prompt. The APK uses a development signing key. If your phone reports that an existing copy uses a different key, export both backups from the old app before replacing it. [Android install help](https://support.google.com/android/answer/9457058?hl=en)

See [the v1.6.3 release](https://github.com/hemugithub6329/daily-life-tracker/releases/tag/v1.6.3) for release notes and file checksums.

## Run or build it yourself

This guide starts from a fresh Windows PC. Complete Parts 1–3 once, then choose what you want to do.

- [Run it in a browser or as a Windows desktop app](#part-4-run-the-app).
- [Build a Windows installer or portable app](#part-5-build-the-windows-exe-files-optional).
- [Build and install an Android APK](#part-6-build-and-install-the-android-apk-optional).

To open PowerShell, press the **Windows key**, search for **PowerShell**, and open it. Paste one block of commands at a time and press **Enter**.

## What the app does

- **Calendar and daily records:** select a date and work with that date's habits, study targets, notes, home tasks, and study sessions.
- **Habit tracking:** track the built-in habits and add custom habits; see daily progress and streaks.
- **Study time:** run a study stopwatch, see the selected day's saved study time, and reset that day's saved time when needed. On Android, the running timer can continue in a notification.
- **Timers and alarms:** open **Time & Study** and choose **Timer** for a countdown or **Alarms** for one-time and repeating alarms. A new alarm list starts with ten editable alarms that are switched off. Add more at any time. Choose a built-in tone, a phone alarm sound on Android, or an audio file up to 10 MB. Ringing alerts offer dismissal and a five-minute snooze.

On Android, grant exact-alarm and notification access in **Time & Study → Alarms** to ring with the screen locked. The phone must be powered on. A system force-stop cancels Android scheduling until the app is opened again. On Windows and in the browser, keep Daily Tracker open and the device awake.
- **Study targets and home tasks:** choose **Manage** on today's dashboard to add, edit, or delete fixed items that repeat every day. Add custom items for any selected date. Completion resets each day, and fixed-list changes start on the current date. Calendar progress includes fixed and custom study targets and appears after at least one item is checked.
- **Calendar and notes:** navigate dates, see habit and study-target progress, and create daily notes.
- **Episode trackers:** track episodes and progress for supported trackers, including Misfits, PSIR, PYQ, and mock tests.
- **Money workspace** has one monthly transaction list with an optional starting balance, quick expenses, Borrow & lend, Payment notes, an Interest calculator, and History. Use **More** for search, the Money calendar, and Money settings, including Money-only JSON backups and CSV, Excel, and PDF transaction exports. Clear transactions, people and loans, or activity history from their own screens, or reset the entire Money workspace in Money settings.
- **Money notes:** open **Money → Payment notes → Money notes** to create a notebook entry for payments, extra amounts, and any other money-related details. Add more lines with **Add update**, search your saved notes, and select **Manage** to edit or delete an entry. Notes are included in Money and tracker backups.
- **Goals and countdown:** manage goals and a countdown.
- **Quotes:** manage motivational quotes shown in the app.
- **Things to Remember:** keep errands, reminders, and notes in a list below Daily Home Tasks. Entries stay visible across dates. Check an item to remove it when finished. The list is separate from daily progress.
- **Manage lists:** select **Manage** in Daily Study Targets, Daily Home Tasks, or Things to Remember to edit or delete entries. Select **Done** to hide those controls.
- **Video walkthrough** opens from **Watch app tour** on the dashboard. Follow the recorded app actions with English narration, or jump to a chapter from the player.
- **Episode notes and files:** select the folder icon beside any Tracker episode, paper, or custom item. Save notes and add, rename, open, copy, or delete attachments. When removing a tracker entry, its saved folder is archived by default. Find it in **Settings → Storage and Episode Library**.
- **Local storage and transfer:** Windows can move tracker records and the Episode Library to a folder you choose. Android can move attachments to a device folder and keeps tracker records and notes in internal app storage. The first launch shows the current locations. Export both a tracker backup and an Episode Library backup for a full transfer between devices.
- **Backup and restore:** open **Settings** to export or import a backup. An export includes tracker records, Things to Remember, Money, saved alarms, and uploaded sounds used by those alarms. Running timers, snoozes, Android ringtones, and App Limits are managed on the device. A legacy backup restores records without changing current alarms. Before import or reset, the app creates one local recovery copy. **Restore recovery copy** swaps that copy with the current records so you can recover from a mistaken restore.
- **Protected notes and Money:** locked notes and password-protected Money records are encrypted in app storage and JSON backups. Existing locks migrate after successful authentication. Save the notes recovery code when it appears. A legacy recovery pattern still works when migrating an older password. Previous exports and historical backups keep their original format. CSV, Excel, and PDF exports are readable reports.
- **Android app limits:** optionally select installed Android apps and set daily usage limits, allowed time windows, or both. Automatic blocking requires Android Usage Access and the Daily Tracker Accessibility service. When blocked, an app is sent back to Home; it is not force-stopped or uninstalled. This Android feature does not block Windows programs.

Data is stored locally on the device/browser. Different devices do not automatically share data. Use the app's export/import functions to move a backup between devices.

## Part 1: Install the tools

Use an internet connection for the first setup.

1. Install **Git for Windows**. Keep the default installer options. [Git for Windows download](https://git-scm.com/download/win)
2. Install the **Node.js 24 LTS** Windows installer. Node.js 22 LTS also works. npm comes with Node.js. [Node.js downloads](https://nodejs.org/en/download)
3. Close any open PowerShell windows and open a new one. Run these commands.

```powershell
git --version
node --version
npm.cmd --version
```

Each command should print a version number. If a command is missing, check that the tool installed and try again in a new PowerShell window.

## Part 2: Download the source code

Run these commands in PowerShell. They create a folder called **daily-life-tracker** inside your Windows user folder and open it in PowerShell.

```powershell
Set-Location -LiteralPath $env:USERPROFILE
git clone https://github.com/hemugithub6329/daily-life-tracker.git
Set-Location -LiteralPath .\daily-life-tracker
Get-Item -LiteralPath package.json
```

If you already have a copy, open that folder instead. Seeing `package.json` confirms that you are in the project folder.

## Part 3: Install the project packages

Stay in the folder with `package.json` and run the command below. The first install can take a few minutes. Wait until PowerShell returns to its prompt before running the next command.

```powershell
npm.cmd ci
```

This installs the versions listed in the project’s lock file. It is also the command to run again after the lock file changes.

## Part 4: Run the app

Choose whichever view you want to open.

### In a browser

```powershell
npm.cmd run dev
```

Wait for PowerShell to print a local link, usually `http://localhost:5173`. Copy that link into your browser and press **Enter**. The Daily Tracker dashboard should open. Keep PowerShell running while you use the app. Press **Ctrl+C** in PowerShell to stop it.

### As a Windows desktop app

Stop the browser development server with **Ctrl+C** if it is running. Then run the following command in the project folder.

```powershell
npm.cmd run electron:dev
```

A separate **Daily Tracker** window opens. On first launch, review the storage locations shown and select **Use this location** or choose a folder. When you finish, close the app window and press **Ctrl+C** in PowerShell to stop the development server.

To run either view again later, open PowerShell and return to the folder before repeating the command for that view.

```powershell
Set-Location -LiteralPath (Join-Path $env:USERPROFILE 'daily-life-tracker')
```

You can also run the automated tests from this same folder.

```powershell
npm.cmd test
```

## Part 5: Build the Windows EXE files (optional)

Complete Parts 1–3, then run this in the project folder on Windows. Keep the internet connected for the first build while Electron Builder downloads its tools.

```powershell
npm.cmd run dist:win
```

When the build finishes, open the output folder.

```powershell
Invoke-Item -LiteralPath .\release-new
```

Open **Daily Tracker Setup 1.6.3.exe** to install the app. **DailyTracker-Portable.exe** opens the portable app directly. You can also build the portable file by itself.

```powershell
npm.cmd run dist:portable
```

## Part 6: Build and install the Android APK (optional)

Complete Parts 1–3 on your Windows PC first.

1. Install **Android Studio**, then open **SDK Manager** from the welcome screen’s **More Actions** menu. If you already have a project open, choose **Tools → SDK Manager**. [Android Studio download](https://developer.android.com/studio)
2. Under **SDK Platforms**, select **Android 16 (API 36)**. Under **SDK Tools**, select **Android SDK Build-Tools** and **Android SDK Platform-Tools**. Click **Apply** and wait for the downloads. Keep the **Android SDK Location** shown in SDK Manager handy. [Capacitor Android environment setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup#android-requirements)
3. Install **JDK 21** if you need it. Find the JDK 21 folder in File Explorer. For example, a Temurin install is usually in `C:\Program Files\Eclipse Adoptium\`, inside a folder whose name starts with `jdk-21`. Use that folder path. [Temurin JDK 21 download](https://adoptium.net/temurin/releases/?version=21)
4. Open PowerShell in the project folder. Run the block below and enter the two paths at the prompts. Java should show version 21, and the SDK check should print `True`. Use the same PowerShell window for the build. [How Gradle chooses its JDK](https://developer.android.com/build/jdks)

```powershell
$env:JAVA_HOME = (Read-Host "Paste the JDK 21 folder path").Trim('"')
$env:ANDROID_HOME = (Read-Host "Paste the Android SDK Location from SDK Manager").Trim('"')
& (Join-Path $env:JAVA_HOME 'bin\java.exe') -version
Test-Path -LiteralPath (Join-Path $env:ANDROID_HOME 'platforms\android-36')
```

5. Build the web screens and sync them into the Android project.

```powershell
npm.cmd run mobile:build
```

When the sync finishes, run the Android tests and build the APK.

```powershell
Set-Location -LiteralPath .\android
.\gradlew.bat :app:testDebugUnitTest :app:assembleRelease
```

6. Wait for `BUILD SUCCESSFUL`. The next command opens the folder containing **app-release.apk**.

```powershell
Invoke-Item -LiteralPath .\app\build\outputs\apk\release
```

7. Copy **app-release.apk** to your Android phone by USB or another file-transfer method. Open it from **Downloads** or **Files** on the phone and follow the same [Android install steps](#download-and-install).

The APK is created at `android\app\build\outputs\apk\release\app-release.apk` relative to the project folder. From the project folder, `npm.cmd run mobile:apk` also builds the APK after you sync the web assets. A source build uses your local development signing key by default. Future in-place updates need the same signing key as the installed copy. Export both backups before replacing an app signed with a different key.

### Sign Android releases with your own private key

Never upload a keystore or its passwords to GitHub. Keep the original release keystore in a secure place. If an app has already been distributed with a signing key, future updates need the same key.

To sign a release with a private key, open a fresh PowerShell window and set these environment variables for that window. Use your own existing keystore path, passwords, and alias:

```powershell
$env:DAILY_TRACKER_KEYSTORE = "C:\secure-keys\daily-tracker-release.jks"
$env:DAILY_TRACKER_KEY_ALIAS = "your-key-alias"
$secureStorePassword = Read-Host "Keystore password" -AsSecureString
$secureKeyPassword = Read-Host "Key password" -AsSecureString
$env:DAILY_TRACKER_KEYSTORE_PASSWORD = [System.Net.NetworkCredential]::new("", $secureStorePassword).Password
$env:DAILY_TRACKER_KEY_PASSWORD = [System.Net.NetworkCredential]::new("", $secureKeyPassword).Password
Set-Location "C:\path\to\daily-life-tracker"
npm run mobile:build
Set-Location ".\android"
.\gradlew.bat assembleRelease
```

Replace the example paths and alias. The passwords are held in that PowerShell process's environment; close that window when finished. Do not paste passwords into project files or commit them.

Useful Android commands:

```powershell
# Open the native Android project in Android Studio
npm run mobile:open

# After changing React/web code, rebuild and copy assets into Android
npm run mobile:build

# From the android folder, run the native unit tests
.\gradlew.bat testDebugUnitTest
```

For app limits on a phone, grant both permissions in Android Settings: **Usage Access** and **Accessibility → Daily Tracker app limits**. Some Android versions first require **Allow restricted settings** in Daily Tracker's App info page. Permission menu names differ by phone manufacturer.

### App limits, pause/resume, and banking-app compatibility

The **Pause all / Resume** control in Daily Tracker stops or restarts app-limit enforcement inside Daily Tracker. **Pausing does not turn off the Android Accessibility service.** A banking app such as YONO SBI may refuse to run whenever it detects an enabled Accessibility service, even if Daily Tracker's limits are paused. That behavior belongs to the banking app's security policy; Daily Tracker cannot safely make the bank ignore it.

Choose the option that fits the phone user's needs:

1. **Keep Daily Tracker's automatic blocking:** leave its Accessibility service enabled. Some banking or other security-sensitive apps may refuse to open. Before using one of those apps, manually turn off **Daily Tracker app limits** under Android **Settings → Accessibility → Downloaded/Installed apps**. Turn it back on afterward to resume enforcement. The precise Settings path varies by manufacturer. Remember that automatic blocking does not operate while the service is off.
2. **Avoid an Accessibility-service conflict:** do not enable Daily Tracker's Accessibility service. Android's built-in **Digital Wellbeing → Focus mode** can pause chosen apps, often on a schedule, and **App timers** can set daily usage caps. Menu names and features vary by Android version and phone. In this setup, Digital Wellbeing—not Daily Tracker—does the blocking. Daily Tracker cannot remotely switch those Android controls for the user.

**Do not confuse the controls:** the in-app Pause all / Resume button controls Daily Tracker's blocker; the Android Accessibility switch controls whether the service is enabled at all. The current app does not automatically disable or re-enable Android's Accessibility service when a banking app opens. Users must make that choice in Android Settings.

## For maintainers: publish future changes to GitHub

This project is already connected to `https://github.com/hemugithub6329/daily-life-tracker`. After editing code or documentation, open PowerShell in the project folder and review the changed files:

```powershell
git status --short
```

The root `.gitignore` excludes `node_modules`, generated build files, local `data`, installer/APK output, local settings, Firebase configuration, and Android signing keys. Make sure `android/app/release.jks`, any other `.jks`/`.keystore` files, passwords, and personal backup data do **not** appear in the status output. If they do, stop; do not upload them.

To publish reviewed changes:

```powershell
git add .
git status --short
git commit -m "Describe your change"
git push
```

If GitHub asks you to sign in, finish authentication in the browser or Git Credential Manager; never put a password or access token in a Git command. Confirm the upload by refreshing the repository page.

Publish the ready Windows installer and Android APK as [GitHub release assets](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository). Attach both finished files to the release for the source tag and update the download links at the top of this README. Use the app’s own backups for personal records and the Episode Library.

## Project map

```text
src\                         React interface and application logic
  components\                Calendar, trackers, notes, goals, and dialogs
  pages\                     Dashboard and top-level navigation
  utils\                     Date logic, storage, events, navigation, history
android\                     Capacitor Android project and native Java services
public\                      Icons and static web files
scripts\                     Project helper scripts
electron-main.mjs            Electron main process and desktop data I/O
electron-preload.cjs         Small controlled API exposed to the UI
capacitor.config.ts          Capacitor app identity and web output location
vite.config.js               Vite development and production build settings
package.json                 Commands and direct dependencies
package-lock.json            Exact dependency versions for repeatable npm ci
```

## Common fixes

- **`git`, `node`, or `npm` is not recognized:** install it, close PowerShell, open a new PowerShell, and retry the version commands.
- **`npm ci` fails:** check the error and internet connection. If it mentions native build tools, run the install from a fresh PowerShell after Node.js installation. Do not delete the lock file without a reason.
- **The browser page does not open:** make sure `npm run dev` is still running and use the exact URL printed in the terminal.
- **Android says it cannot find Java:** set `$env:JAVA_HOME` to the real JDK installation folder and retry Gradle in that same PowerShell window.
- **Android can’t find the SDK** check that `ANDROID_HOME` matches the path shown in SDK Manager and that Android SDK Platform 36 is installed.
- **A phone refuses to update the installed APK:** Android only allows an in-place update when the APK uses the same signing key. Export app data before uninstalling an old build.
- **A GitHub push is rejected:** inspect `git status` and `git remote -v`; authenticate with GitHub and make sure the target repository URL is correct.

## License

No license has been selected for this project. Making the repository public lets people view the source, but does not automatically grant permission to reuse or redistribute it. Add a license only after choosing one.

## Project commands

| Command | What it does |
| --- | --- |
| `npm.cmd ci` | Installs exact JavaScript dependencies from the lock file |
| `npm.cmd run dev` | Starts the browser development server |
| `npm.cmd run build` | Builds the web assets into `dist\` |
| `npm.cmd run electron:dev` | Runs the desktop app in development |
| `npm.cmd run dist:win` | Builds the Windows installer and portable app |
| `npm.cmd run dist:portable` | Builds the Windows portable app |
| `npm.cmd run mobile:build` | Builds web assets and syncs them to Capacitor |
| `npm.cmd run mobile:open` | Opens the Android project in Android Studio |
| `.\gradlew.bat testDebugUnitTest` | Runs Android unit tests (from `android\`) |
| `npm.cmd test` | Runs backup, privacy, alarm, and ledger regression tests |
| `.\gradlew.bat assembleRelease` | Builds Android APK (from `android\`) |
