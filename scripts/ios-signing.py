#!/usr/bin/env python3
"""App Store signing for one build, made with the App Store Connect API key.

  python3 scripts/ios-signing.py create   makes a distribution certificate and an App Store
                                          profile for org.lvcyw.app, installs both on this
                                          Mac and prints profile=<name> for GitHub Actions
  python3 scripts/ios-signing.py cleanup  revokes that certificate and deletes the profile

Apps already uploaded to App Store Connect are re-signed by Apple, so revoking the certificate
after the build doesn't affect them, and certificates never pile up in the account.
Reads ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, BUNDLE_ID (default org.lvcyw.app), RUNNER_TEMP.
"""
import base64
import json
import os
import plistlib
import subprocess
import sys
import time
import urllib.error
import urllib.request

import jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

API = "https://api.appstoreconnect.apple.com"
TMP = os.environ.get("RUNNER_TEMP", "/tmp")
STATE = os.path.join(TMP, "lvcyw-signing.json")
BUNDLE = os.environ.get("BUNDLE_ID", "org.lvcyw.app")


def token():
    now = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"].strip(), "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
        os.environ["ASC_KEY_P8"].strip(), algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"].strip(), "typ": "JWT"})


def call(method, path, body=None, ok_conflict=False):
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(1, 5):
        req = urllib.request.Request(API + path, data=data, method=method,
                                     headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")
            if e.code == 409 and ok_conflict:
                return {}
            if e.code >= 500 and attempt < 4:
                print(f"App Store Connect {e.code} for {method} {path}, trying again")
                time.sleep(10 * attempt)
                continue
            sys.exit(f"App Store Connect said {e.code} for {method} {path}: {detail}")
        except (TimeoutError, urllib.error.URLError) as e:
            # Apple's API is sometimes slow; a write may still have gone through, so callers of
            # writes re-check (ok_conflict) instead of failing on a duplicate.
            if attempt == 4:
                sys.exit(f"App Store Connect did not answer {method} {path}: {e}")
            print(f"App Store Connect slow for {method} {path} ({e}), trying again")
            time.sleep(10 * attempt)


def sh(*args):
    subprocess.run(args, check=True)


def create():
    # 1. A private key and certificate request, made here and never stored anywhere else.
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    csr = (x509.CertificateSigningRequestBuilder()
           .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "LVCYW build"),
                                    x509.NameAttribute(NameOID.EMAIL_ADDRESS, "builds@lvcyw.invalid")]))
           .sign(key, hashes.SHA256()))
    csr_pem = csr.public_bytes(serialization.Encoding.PEM).decode()

    # 2. Apple issues a distribution certificate for it.
    cert = call("POST", "/v1/certificates", {"data": {"type": "certificates", "attributes": {
        "certificateType": "DISTRIBUTION", "csrContent": csr_pem}}})["data"]
    cert_id = cert["id"]
    state = {"certificate": cert_id}
    json.dump(state, open(STATE, "w"))
    print(f"certificate {cert_id} created")

    # 3. An App Store profile for the app with that certificate.
    bundles = call("GET", f"/v1/bundleIds?filter[identifier]={BUNDLE}")["data"]
    bundle = next((b for b in bundles if b["attributes"]["identifier"] == BUNDLE), None)
    if not bundle:
        # Register the App ID through the API (the key needs Admin access), so nobody has to use
        # developer.apple.com: same result as Identifiers > + > App IDs.
        bundle = call("POST", "/v1/bundleIds", {"data": {"type": "bundleIds", "attributes": {
            "identifier": BUNDLE, "name": "LVCYW Cooperative", "platform": "IOS"}}})["data"]
        print(f"App ID {BUNDLE} registered")
    # Push notifications must be switched on for the App ID before the profile is made.
    caps = call("GET", f"/v1/bundleIds/{bundle['id']}/bundleIdCapabilities")["data"]
    if not any(c["attributes"].get("capabilityType") == "PUSH_NOTIFICATIONS" for c in caps):
        call("POST", "/v1/bundleIdCapabilities", {"data": {"type": "bundleIdCapabilities",
            "attributes": {"capabilityType": "PUSH_NOTIFICATIONS"},
            "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bundle["id"]}}}}},
            ok_conflict=True)
        print("Push Notifications switched on for the App ID")
    name = f"LVCYW App Store {os.environ.get('GITHUB_RUN_NUMBER', int(time.time()))}"
    prof = call("POST", "/v1/profiles", {"data": {"type": "profiles", "attributes": {
        "name": name, "profileType": "IOS_APP_STORE"},
        "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bundle["id"]}},
                          "certificates": {"data": [{"type": "certificates", "id": cert_id}]}}}})["data"]
    state["profile"] = prof["id"]
    json.dump(state, open(STATE, "w"))
    print(f"profile '{name}' created")

    # 4. Install both on this Mac: key + certificate in a build keychain, profile where Xcode looks.
    kc = os.path.join(TMP, "lvcyw-build.keychain-db")
    kcpw = base64.b16encode(os.urandom(16)).decode()
    sh("security", "create-keychain", "-p", kcpw, kc)
    sh("security", "set-keychain-settings", "-lut", "21600", kc)
    sh("security", "unlock-keychain", "-p", kcpw, kc)
    key_path = os.path.join(TMP, "lvcyw-dist-key.pem")
    with open(key_path, "wb") as f:
        f.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                                  serialization.NoEncryption()))
    cer_path = os.path.join(TMP, "lvcyw-dist.cer")
    with open(cer_path, "wb") as f:
        f.write(base64.b64decode(cert["attributes"]["certificateContent"]))
    sh("security", "import", key_path, "-k", kc, "-A", "-T", "/usr/bin/codesign", "-T", "/usr/bin/security")
    sh("security", "import", cer_path, "-k", kc, "-A")
    os.remove(key_path)
    sh("security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", kcpw, kc)
    existing = subprocess.run(["security", "list-keychains", "-d", "user"], capture_output=True, text=True).stdout
    sh("security", "list-keychains", "-d", "user", "-s", kc, *[k.strip().strip('"') for k in existing.split()])

    content = base64.b64decode(prof["attributes"]["profileContent"])
    decoded = subprocess.run(["security", "cms", "-D"], input=content, capture_output=True, check=True).stdout
    uuid = plistlib.loads(decoded)["UUID"]
    for d in (os.path.expanduser("~/Library/MobileDevice/Provisioning Profiles"),
              os.path.expanduser("~/Library/Developer/Xcode/UserData/Provisioning Profiles")):
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, uuid + ".mobileprovision"), "wb") as f:
            f.write(content)

    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"profile={name}\n")
    print(f"profile={name}")


def cleanup():
    if not os.path.exists(STATE):
        print("nothing to clean up")
        return
    state = json.load(open(STATE))
    for kind in ("profiles", "certificates"):
        ident = state.get(kind[:-1])
        if not ident:
            continue
        req = urllib.request.Request(f"{API}/v1/{kind}/{ident}", method="DELETE",
                                     headers={"Authorization": "Bearer " + token()})
        try:
            urllib.request.urlopen(req, timeout=60)
            print(f"removed {kind[:-1]} {ident}")
        except urllib.error.HTTPError as e:
            print(f"could not remove {kind[:-1]} {ident}: {e.code}")


if __name__ == "__main__":
    {"create": create, "cleanup": cleanup}[sys.argv[1] if len(sys.argv) > 1 else "create"]()
