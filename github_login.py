"""GitHub identity verification and signed, first-party browser sessions."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from http.cookies import CookieError, SimpleCookie
from urllib.parse import urlencode
from urllib.request import Request, urlopen


PUBLIC_ORIGIN = os.getenv("CHOIGAENG_PUBLIC_ORIGIN", os.getenv("RENDER_EXTERNAL_URL", "")).rstrip("/")
CLIENT_ID = os.getenv("GITHUB_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET", "")
OWNER_ID = os.getenv("CHOIGAENG_GITHUB_USER_ID", "368754321")
SESSION_KEY = os.getenv("CHOIGAENG_TOKEN", "").encode()
SESSION_AGE = 30 * 24 * 60 * 60
STATE_AGE = 600
SESSION_COOKIE = "__Host-choigaeng_session"
STATE_COOKIE = "__Host-choigaeng_oauth"


def enabled():
    return bool(PUBLIC_ORIGIN.startswith("https://") and CLIENT_ID and CLIENT_SECRET and len(SESSION_KEY) >= 24)


def encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def signed(purpose, value, age):
    payload = encode(json.dumps([int(time.time()) + age, value]).encode())
    signature = hmac.digest(SESSION_KEY, f"{purpose}:{payload}".encode(), "sha256")
    return f"{payload}.{encode(signature)}"


def read_cookie(headers, cookie_name):
    try:
        cookies = SimpleCookie(headers.get("Cookie", ""))
        return cookies[cookie_name].value if cookie_name in cookies else ""
    except CookieError:
        return ""


def verified(headers, cookie_name, purpose):
    value = read_cookie(headers, cookie_name)
    payload, dot, signature = value.partition(".")
    if not dot or len(payload) > 1024 or not signature.isascii():
        return None
    expected = encode(hmac.digest(SESSION_KEY, f"{purpose}:{payload}".encode(), "sha256"))
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        expiry, data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data if expiry > time.time() else None
    except (ValueError, TypeError):
        return None


def cookie(name, value, age):
    return f"{name}={value}; Max-Age={age}; Path=/; Secure; HttpOnly; SameSite=Lax"


def signed_in(headers):
    return enabled() and verified(headers, SESSION_COOKIE, "session") == OWNER_ID


def start():
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    params = {
        "client_id": CLIENT_ID,
        "redirect_uri": PUBLIC_ORIGIN + "/auth/github/callback",
        "state": state,
        "code_challenge_method": "S256",
        "code_challenge": encode(hashlib.sha256(verifier.encode()).digest()),
    }
    location = "https://github.com/login/oauth/authorize?" + urlencode(params)
    return location, cookie(STATE_COOKIE, signed("state", [state, verifier], STATE_AGE), STATE_AGE)


def finish(headers, params):
    previous = verified(headers, STATE_COOKIE, "state")
    state, code = params.get("state", [""])[0], params.get("code", [""])[0]
    if not previous or not code or not hmac.compare_digest(previous[0].encode(), state.encode()):
        return "expired", ""
    data = urlencode({
        "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET, "code": code,
        "redirect_uri": PUBLIC_ORIGIN + "/auth/github/callback", "code_verifier": previous[1],
    }).encode()
    token_request = Request("https://github.com/login/oauth/access_token", data=data,
                            headers={"Accept": "application/json"})
    with urlopen(token_request, timeout=12) as response:
        token = json.load(response).get("access_token")
    if not token:
        return "failed", ""
    profile_request = Request("https://api.github.com/user", headers={
        "Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}", "User-Agent": "Choigaeng",
    })
    with urlopen(profile_request, timeout=12) as response:
        account = json.load(response)
    if str(account.get("id")) != OWNER_ID:
        return "denied", ""
    return "", cookie(SESSION_COOKIE, signed("session", OWNER_ID, SESSION_AGE), SESSION_AGE)
