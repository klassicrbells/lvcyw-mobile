# LVCYW mobile app (Google Play and App Store)

The LVCYW Cooperative app (`org.lvcyw.app`). It opens the member portal (https://portal.lvcyw.org/)
in a native app with:

- green LVCYW icon and splash screen,
- its own "Connecting to LVCYW" screen when there is no internet (it reconnects by itself),
- push notifications through Firebase (approvals, payment confirmations, notices from the admin),
- certificates and statements saved and shared through the phone's share sheet,
- the Android Back button working inside the portal.

The portal side of this is in the WordPress plugin **LVCYW Cooperative Suite 4.36.0 or later**
(module `app-native.php`). Install that first.

Built with Capacitor 7. The `android/` and `ios/` projects are generated on GitHub's builders
every time, so this repository only holds the web screens (`www/`), the icons (`assets/`), the
build settings (`capacitor.config.json`, `scripts/`) and the build (`.github/workflows/build.yml`).

## Build

GitHub › Actions › **Build LVCYW app** › Run workflow.

- Android: always builds a test APK. With the signing secrets it also builds `LVCYW.aab` for Google Play
  and a signed `LVCYW.apk`. Tick "Send to Google Play" to upload to the internal testing track.
- iPhone: without Apple secrets it only checks that the app compiles. With them it builds and signs
  the app; tick "Send to TestFlight" to upload.
- An Android emulator opens the app on Android 14 and 16, online and offline, and fails the build if
  it crashes or shows a blank screen (screenshots are kept with the build).

Build number = run number + 100, so it is always above the website APK (1.5, build 6). The store app
is signed with the same LVCYW key as the website APK, so members who installed the website app can
update to the Play Store version without uninstalling.

## Publisher

The app is published through **NIAI Nigeria's** Google Play and Apple developer accounts, as support
to the cooperative. It keeps its own name, icon, bundle ID (`org.lvcyw.app`) and LVCYW signing key, so
it can be transferred to an LVCYW developer account later (Play Console › App transfer; App Store
Connect › App transfer). NIAI's Play service account and App Store Connect API key are added below
as secrets so builds upload straight into NIAI's accounts.

## Secrets (Settings › Secrets and variables › Actions)

| Secret | What |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the LVCYW signing keystore, base64 (provided separately; keep private) |
| `ANDROID_KEYSTORE_PASSWORD` | its password |
| `ANDROID_KEY_ALIAS` | `lvcyw` |
| `ANDROID_KEY_PASSWORD` | same as the keystore password |
| `GOOGLE_SERVICES_JSON` | Firebase › Project settings › Android app `org.lvcyw.app` › google-services.json (whole file) |
| `GOOGLE_SERVICES_PLIST` | Firebase › iOS app `org.lvcyw.app` › GoogleService-Info.plist (whole file) |
| `PLAY_SERVICE_ACCOUNT_JSON` | optional: Google Cloud service account with access in Play Console › Users and permissions |
| `APPLE_TEAM_ID` | Apple Developer › Membership › Team ID (10 characters) |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | App Store Connect › Users and Access › Integrations › App Store Connect API › key with **Admin** access (the .p8 file's whole text) |

Run **Check secrets** to see which are set (it never shows the values).

## Firebase (notifications)

1. Firebase console › your project › Add app › **Android**, package `org.lvcyw.app`
   (SHA-1 of the signing key: `5B:88:19:27:74:3F:EE:0C:14:E5:7F:79:5B:E4:E2:D2:13:EE:14:87`). Download google-services.json.
2. Add app › **iOS**, bundle ID `org.lvcyw.app`. Download GoogleService-Info.plist.
3. Project settings › Cloud Messaging › Apple app configuration › upload an **APNs authentication key**
   (Apple Developer › Keys › + › Apple Push Notifications service).
4. Project settings › Service accounts › **Generate new private key**. Paste the whole file in the website:
   LVCYW › Mobile app › Store app notifications › Firebase service account key (administrators only).

## Google Play (first release)

1. Play Console › Create app › "LVCYW Cooperative", free, app.
2. Run the build with the signing secrets, download `lvcyw-android` › `LVCYW.aab`.
3. Testing › Internal testing › Create release › upload the AAB (the first upload must be done by hand;
   later builds can be sent by the workflow). Choose "Use Google-generated key" for Play App Signing
   (the LVCYW key becomes the upload key).
4. Fill in the store listing (`store/listing.md`), content rating, data safety, target audience (18+),
   and the account deletion URL. New personal developer accounts must run a closed test with
   12 testers for 14 days before production.

## App Store (first release)

1. Apple Developer › Identifiers › + › App ID `org.lvcyw.app` with **Push Notifications** on.
2. App Store Connect › Apps › + › New App › iOS, name "LVCYW Cooperative", bundle ID `org.lvcyw.app`.
3. Add the Apple secrets, run the build with "Send to TestFlight". The build appears in TestFlight in 10-30 minutes.
4. Fill in the listing, App Privacy, and a reviewer account (see `store/listing.md`), then submit.

## Phone features (2.1.0)

The portal (LVCYW Cooperative Suite 4.37.0 or later, module `app-device.php`) uses these native plugins inside the app:

| Feature | Plugin |
| --- | --- |
| App settings screen (Menu › App settings) | – |
| App lock with Face ID / Touch ID / fingerprint | `@capgo/capacitor-native-biometric` |
| Monthly dues reminders scheduled on the phone | `@capacitor/local-notifications` |
| Membership card kept on the phone, shown on the offline screen | `@capacitor/preferences` |
| Privacy and contact pages in the in-app browser | `@capacitor/browser` |
| Light taps on the tab bar | `@capacitor/haptics` |

Older app builds without these plugins just don't show the features. Signing out removes the saved card, lock and reminders from the phone.
