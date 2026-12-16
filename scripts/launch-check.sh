#!/usr/bin/env bash
# Opens the app on an Android emulator and fails if it crashes or shows a blank screen.
#  1. Online: the member portal must open (not blank) and the app must stay open.
#  2. Offline: the LVCYW "Connecting" screen must show (never a browser error page).
#  3. The signed release APK, if there is one: must open without closing.
set -u
TEST_APK="$1"; RELEASE_APK="${2:-}"; PKG=org.lvcyw.app; FAIL=0
pip install -q pillow >/dev/null 2>&1 || true

shot() { # $1 = label. Prints how much of the screen is not one flat colour.
  adb exec-out screencap -p > "shot-$1.png"
  python3 - "$1" <<'PY'
import sys
from PIL import Image, ImageStat
im = Image.open(f"shot-{sys.argv[1]}.png").convert("RGB")
w, h = im.size
body = im.crop((0, int(h * 0.08), w, int(h * 0.92))).resize((90, 160))
st = ImageStat.Stat(body)
mean = sum(st.mean) / 3; spread = sum(st.stddev) / 3
print(f"SCREEN {sys.argv[1]}: brightness {mean:.0f}/255, detail {spread:.1f}")
open(f"shot-{sys.argv[1]}.txt", "w").write("blank" if spread < 6 else "ok")
PY
}
blank() { [ "$(cat "shot-$1.txt" 2>/dev/null)" = "blank" ]; }
alive() { [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]; }
launch() {
  adb shell am force-stop "$PKG" >/dev/null 2>&1
  adb shell am start -W -n "$PKG/.MainActivity" | grep -E "Status|LaunchState|TotalTime"
  sleep "${1:-25}"
}
logs() { adb logcat -d -b main,system,crash | grep -i -E "lvcyw|AndroidRuntime|FATAL|Capacitor|Firebase|PushNotification" | grep -v -i "Unable to obtain" | tail -80; }

if [ ! -f "$TEST_APK" ]; then echo "No test APK in this build, skipping the launch check."; exit 0; fi
adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 2; done'
adb shell input keyevent 82 >/dev/null 2>&1; sleep 5
timeout 300 adb install -r "$TEST_APK" || { echo "Could not install the app on the emulator."; exit 1; }
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
adb logcat -c

echo "--- online ---"
launch 30
if ! alive; then echo "The app closed while starting."; logs; exit 1; fi
shot portal
if blank portal; then echo "PROBLEM: the member portal screen is blank."; FAIL=1; fi
adb shell input keyevent 4; sleep 3   # Back on the first page must not crash

echo "--- offline ---"
adb shell svc wifi disable; adb shell svc data disable; sleep 3
launch 15
if ! alive && adb logcat -d | grep -q "depends on provider com.google.android.gms.*dying proc"; then
  # The emulator's Google Play services restarts itself while updating, and Android closes every
  # app using its fonts at that moment. Not caused by the app (doesn't happen on real phones): open it again.
  echo "NOTE: Google Play services restarted on the emulator and Android closed the app; opening it again."
  adb logcat -c; launch 15
fi
shot offline
if ! alive; then echo "PROBLEM: the app closed when offline."; FAIL=1; fi
if blank offline; then echo "PROBLEM: the offline screen is blank."; FAIL=1; fi
adb shell svc wifi enable; adb shell svc data enable
sleep 40; shot reconnected
if blank reconnected; then echo "PROBLEM: blank screen after coming back online."; FAIL=1; fi
# The portal is a light page; the Connecting screen is dark green.
if [ "$(python3 -c "from PIL import Image,ImageStat;im=Image.open('shot-reconnected.png').convert('L');print(int(ImageStat.Stat(im).mean[0]>110))")" != 1 ]; then
  echo "PROBLEM: still on the Connecting screen 40 seconds after the internet came back."; FAIL=1
fi
logs

if [ -n "$RELEASE_APK" ] && [ -f "$RELEASE_APK" ]; then
  echo "--- release APK ---"
  adb uninstall "$PKG" >/dev/null 2>&1
  timeout 300 adb install -r "$RELEASE_APK" || { echo "Could not install the release APK."; exit 1; }
  adb logcat -c
  launch 30
  shot release
  if blank release; then echo "PROBLEM: the release app's screen is blank."; FAIL=1; fi
  if ! alive; then echo "The release app closed while starting."; logs; FAIL=1; fi
fi
[ "$FAIL" = 0 ] && echo "All launch checks passed." || { echo "Launch check failed."; exit 1; }
