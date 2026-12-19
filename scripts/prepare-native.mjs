// Finishes the Android and iPhone projects after `npx cap add android` / `npx cap add ios`:
// store targets, version numbers, permissions, notifications (Firebase) and signing.
// Usage: node scripts/prepare-native.mjs android|ios
// Reads: VERSION_NAME, VERSION_CODE (build number), IOS_TEAM_ID, IOS_PROFILE_NAME (optional).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const versionName = process.env.VERSION_NAME || pkg.version;
// Build number = GitHub run number + 100, so it is always above the website APK's (6) and phones
// with the old LVCYW app (same signing key) can update to the store version.
const versionCode = String((parseInt(process.env.VERSION_CODE || '1', 10) || 1) + 100);
const which = process.argv[2] || 'both';

function edit(file, fn) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) { console.log('skip (missing) ' + file); return; }
  const before = fs.readFileSync(p, 'utf8');
  const after = fn(before);
  if (after !== before) { fs.writeFileSync(p, after); console.log('updated ' + file); }
}
function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const a = path.join(from, f), b = path.join(to, f);
    if (fs.statSync(a).isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}
function cmpVer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}
// The portal reads the app's user agent: "LVCYWApp/<version>" marks the app, " LVCYWPush" says this
// build has Firebase, so the portal may ask for notification permission (without Firebase,
// registering for notifications closes an Android app).
function setUserAgent(push) {
  edit('capacitor.config.json', (s) => {
    const c = JSON.parse(s);
    c.appendUserAgent = `LVCYWApp/${versionName}` + (push ? ' LVCYWPush' : '');
    return JSON.stringify(c, null, 2) + '\n';
  });
}

// Google Play requires new apps and updates to target Android 16 (API level 36) from 31 August 2026.
const ANDROID_SDK = 36;
const MIN_AGP = '8.9.1';
const MIN_GRADLE = '8.11.1';
const MIN_ANDROID = 24;
const MIN_IOS = '15.0';

if (which === 'android' || which === 'both') {
  const gs = path.join(root, 'google-services.json');
  const hasFirebase = fs.existsSync(gs);
  setUserAgent(hasFirebase);

  edit('android/variables.gradle', (s) => s
    .replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = ' + ANDROID_SDK)
    .replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = ' + ANDROID_SDK)
    .replace(/minSdkVersion\s*=\s*(\d+)/, (m, v) => Number(v) < MIN_ANDROID ? 'minSdkVersion = ' + MIN_ANDROID : m));
  edit('android/build.gradle', (s) => s.replace(/(com\.android\.tools\.build:gradle:)([\d.]+)/, (m, pre, v) =>
    cmpVer(v, MIN_AGP) < 0 ? pre + MIN_AGP : m));
  edit('android/gradle/wrapper/gradle-wrapper.properties', (s) => s.replace(/gradle-([\d.]+)-(all|bin)\.zip/, (m, v, kind) =>
    cmpVer(v, MIN_GRADLE) < 0 ? `gradle-${MIN_GRADLE}-${kind}.zip` : m));

  const vg = path.join(root, 'android/variables.gradle');
  if (fs.existsSync(vg)) {
    const t = (fs.readFileSync(vg, 'utf8').match(/targetSdkVersion\s*=\s*(\d+)/) || [])[1];
    if (Number(t) !== ANDROID_SDK) { console.error(`targetSdkVersion is ${t}, expected ${ANDROID_SDK}.`); process.exit(1); }
    console.log(`Android target and compile SDK: ${ANDROID_SDK}`);
  }

  edit('android/app/build.gradle', (s) => s
    .replace(/versionCode \d+/, 'versionCode ' + versionCode)
    .replace(/versionName "[^"]*"/, `versionName "${versionName}"`));

  if (hasFirebase) { fs.copyFileSync(gs, path.join(root, 'android/app/google-services.json')); console.log('added google-services.json'); }
  else console.log('NOTE: no google-services.json, so this build has notifications switched off.');

  copyDir(path.join(root, 'assets/android-notification'), path.join(root, 'android/app/src/main/res'));

  const colors = 'android/app/src/main/res/values/colors.xml';
  if (!fs.existsSync(path.join(root, colors)) && fs.existsSync(path.join(root, 'android/app/src/main/res/values'))) {
    fs.writeFileSync(path.join(root, colors), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n');
  }
  edit(colors, (s) => s.includes('lvcyw_green') ? s : s.replace('</resources>', '    <color name="lvcyw_green">#123F2C</color>\n</resources>'));

  edit('android/app/src/main/AndroidManifest.xml', (s) => {
    const perms = ['android.permission.POST_NOTIFICATIONS', 'android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE',
      // App lock (fingerprint / face) and dues reminders that survive a phone restart.
      'android.permission.USE_BIOMETRIC', 'android.permission.RECEIVE_BOOT_COMPLETED'];
    for (const p of perms) if (!s.includes(p)) s = s.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
    const meta = [
      ['com.google.firebase.messaging.default_notification_icon', 'android:resource="@drawable/ic_stat_lvcyw"'],
      ['com.google.firebase.messaging.default_notification_color', 'android:resource="@color/lvcyw_green"'],
      ['com.google.firebase.messaging.default_notification_channel_id', 'android:value="lvcyw"'],
    ];
    for (const [k, v] of meta) if (!s.includes(k)) s = s.replace('</application>', `        <meta-data android:name="${k}" ${v} />\n    </application>`);
    return s;
  });
}

if (which === 'ios' || which === 'both') {
  const iosFirebase = fs.existsSync(path.join(root, 'ios/App/App/GoogleService-Info.plist'));
  setUserAgent(iosFirebase);

  edit('ios/App/Podfile', (s) => s.replace(/platform :ios, '([\d.]+)'/, (m, v) =>
    cmpVer(v, MIN_IOS) < 0 ? `platform :ios, '${MIN_IOS}'` : m));
  edit('ios/App/App.xcodeproj/project.pbxproj', (s) => s
    .replace(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g, (m, v) => cmpVer(v, MIN_IOS) < 0 ? `IPHONEOS_DEPLOYMENT_TARGET = ${MIN_IOS};` : m)
    // iPhone app (iPads run it in iPhone mode): the App Store then asks for iPhone screenshots only.
    .replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, 'TARGETED_DEVICE_FAMILY = 1;'));

  const plistKeys = {
    NSCameraUsageDescription: '<string>Take a photo of your ID, passport photo or payment receipt to upload to your LVCYW account.</string>',
    NSPhotoLibraryUsageDescription: '<string>Choose a photo of your ID, passport photo or payment receipt to upload to your LVCYW account.</string>',
    NSPhotoLibraryAddUsageDescription: '<string>Save your LVCYW certificates and receipts to your photos.</string>',
    NSFaceIDUsageDescription: '<string>Unlock the LVCYW app and your membership card with Face ID.</string>',
    ITSAppUsesNonExemptEncryption: '<false/>',
    UIBackgroundModes: '<array>\n\t\t<string>remote-notification</string>\n\t</array>',
  };
  edit('ios/App/App/Info.plist', (s) => {
    for (const [k, v] of Object.entries(plistKeys)) {
      if (!s.includes(`<key>${k}</key>`)) s = s.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${k}</key>\n\t${v}\n</dict>\n</plist>\n`);
    }
    return s.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, '$1LVCYW$2');
  });

  const ent = path.join(root, 'ios/App/App/App.entitlements');
  if (fs.existsSync(path.dirname(ent)) && !fs.existsSync(ent)) {
    fs.writeFileSync(ent, '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>aps-environment</key>\n\t<string>production</string>\n</dict>\n</plist>\n');
    console.log('added App.entitlements');
  }

  // Notifications: the portal sends through Firebase, so the iPhone's Apple push token is handed
  // to Firebase Messaging and the Firebase token is what the app registers.
  if (iosFirebase) {
    edit('ios/App/Podfile', (s) => s.includes("pod 'FirebaseMessaging'") ? s
      : s.replace(/(target 'App' do\s*\n\s*capacitor_pods\s*\n)/, "$1  pod 'FirebaseMessaging'\n"));
  }
  edit('ios/App/App/AppDelegate.swift', (s) => {
    if (s.includes('capacitorDidRegisterForRemoteNotifications')) return s;
    if (iosFirebase) {
      s = s.replace(/import UIKit\n/, 'import UIKit\nimport FirebaseCore\nimport FirebaseMessaging\n');
      s = s.replace(/(didFinishLaunchingWithOptions[^{]*\{\n)/, '$1        FirebaseApp.configure()\n');
    }
    const forward = iosFirebase ? `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Messaging.messaging().apnsToken = deviceToken
        Messaging.messaging().token { token, error in
            if let error = error {
                NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
            } else if let token = token {
                NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
            }
        }
    }
` : `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }
`;
    const add = forward + `
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;
    const k = s.lastIndexOf('}');
    return s.slice(0, k) + add + s.slice(k);
  });

  edit('ios/App/App.xcodeproj/project.pbxproj', (s) => {
    s = s.replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${versionCode};`)
      .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${versionName};`);
    if (!s.includes('CODE_SIGN_ENTITLEMENTS')) s = s.replace(/(\n(\s*)INFOPLIST_FILE = App\/Info\.plist;)/g, '\n$2CODE_SIGN_ENTITLEMENTS = App/App.entitlements;$1');
    const team = process.env.IOS_TEAM_ID, prof = process.env.IOS_PROFILE_NAME;
    if (team && !prof && !s.includes('DEVELOPMENT_TEAM = ' + team)) {
      s = s.replace(/(\n(\s*)CODE_SIGN_STYLE = Automatic;)/g, `$1\n$2DEVELOPMENT_TEAM = ${team};`);
    }
    if (team && prof) {
      s = s.replace(/CODE_SIGN_STYLE = Automatic;/g, 'CODE_SIGN_STYLE = Manual;')
        .replace(/(\n(\s*)CODE_SIGN_STYLE = Manual;)/g, `$1\n$2DEVELOPMENT_TEAM = ${team};\n$2PROVISIONING_PROFILE_SPECIFIER = "${prof}";\n$2"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Distribution";`);
    }
    return s;
  });
}
console.log(`prepared ${which} ${versionName} (${versionCode})`);
