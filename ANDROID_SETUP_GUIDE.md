# Android setup and build

To install the app, use the [ready Android download](./README.md#download-and-install). To build it yourself, start with the [beginner setup guide](./README.md#run-or-build-it-yourself), then follow [Part 6](./README.md#part-6-build-and-install-the-android-apk-optional).

## Short version (Windows PowerShell)

Use Node.js 22 or 24 LTS, Android Studio with Android SDK Platform 36, and JDK 21.

From the project root, set `JAVA_HOME` to the JDK folder on your computer, then build and test:

```powershell
$env:JAVA_HOME = (Read-Host "Paste the JDK 21 folder path").Trim('"')
$env:ANDROID_HOME = (Read-Host "Paste the Android SDK Location from SDK Manager").Trim('"')
npm.cmd ci
npm.cmd run mobile:build
Set-Location ".\android"
.\gradlew.bat testDebugUnitTest assembleRelease
```

The APK is created at `android\app\build\outputs\apk\release\app-release.apk`.

If no private release signing key is configured, the APK uses the standard debug key and is intended for local testing. To sign releases for updates, keep the same private key secure and use the `DAILY_TRACKER_KEYSTORE`, `DAILY_TRACKER_KEYSTORE_PASSWORD`, `DAILY_TRACKER_KEY_ALIAS`, and `DAILY_TRACKER_KEY_PASSWORD` environment variables described in the README. Never commit the keystore or its passwords.

The Android app-limits feature requires the user to grant Usage Access and enable the Daily Tracker Accessibility service in Android Settings. This is separate from build setup.

Some banking apps may refuse to run while any Accessibility service is enabled. The in-app **Pause all** control does not disable Android's Accessibility service. For banking-app compatibility, manually disable **Daily Tracker app limits** in Android **Settings → Accessibility → Downloaded/Installed apps** before opening the banking app, and re-enable it afterward if automatic blocking is desired. Alternatively, leave the service disabled and use Android **Digital Wellbeing** Focus mode/App timers for Android-managed app restrictions. Daily Tracker cannot bypass a bank's security checks or automatically change the Android permission.
