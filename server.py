"""Serve the web UI locally or act as its authenticated remote AI API."""

import hmac
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import gmail_delivery
import github_login

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "desktop"))
from engine import ANSWER_RULE, ApiError, ask, compare, load_settings

SETTINGS = {name: pair for name, pair in load_settings().items() if pair[0]}
ORIGIN = os.getenv("CHOIGAENG_ORIGIN", "").rstrip("/")
TOKEN = os.getenv("CHOIGAENG_TOKEN", "")
DISPLAY_NAMES = {"ChatGPT": "지니", "Claude": "로디", "Gemini": "미나"}


def chat(data):
    mode, question, model = (data.get(name) for name in ("mode", "question", "model"))
    if mode not in ("chat", "single", "team") or not isinstance(question, str) or not 0 < len(question.strip()) <= 8000:
        raise ValueError
    if not isinstance(model, str) or model not in SETTINGS:
        raise ValueError
    members = data.get("members", [] if mode == "team" else [model])
    if (
        not isinstance(members, list) or len(members) > len(SETTINGS)
        or not all(isinstance(name, str) and name in SETTINGS for name in members)
        or model not in members
    ):
        raise ValueError
    if mode != "team":
        history = data.get("history", []) if mode == "chat" else []
        if not isinstance(history, list) or len(history) > 12:
            raise ValueError
        for index, item in enumerate(history):
            role = "user" if index % 2 == 0 else "assistant"
            if not isinstance(item, dict) or item.get("role") != role or not isinstance(item.get("content"), str) or len(item["content"]) > 24000:
                raise ValueError
        if len(history) % 2:
            raise ValueError
        instruction = "대화방의 주최자이자 질문자는 최갱입니다. AI 참여자로서 대화 맥락을 이어 자연스럽게 답하세요. " if mode == "chat" else ""
        final = ask(model, SETTINGS[model], instruction + ANSWER_RULE, question, history)
        return {"final": final}

    manual = data.get("manual", {})
    if not isinstance(manual, dict) or not all(name in ("뮤즈", "피클") and isinstance(text, str) and 0 < len(text.strip()) <= 8000 for name, text in manual.items()):
        raise ValueError
    final, answers, errors = compare(
        question, list(dict.fromkeys(members)), manual, SETTINGS, model, lambda _: None,
        answer_labels=DISPLAY_NAMES,
    )
    return {"final": final, "answers": answers, "errors": errors}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT / "docs", **kwargs)

    def end_headers(self):
        if ORIGIN and self.headers.get("Origin") == ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Vary", "Origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if urlsplit(self.path).path in ("/", "/index.html", "/room.js", "/room.css", "/chat-tools.js", "/attachment-archive.js", "/workbox.js"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        # The callback query contains a short-lived authorization code.
        self.log_message('"%s %s %s" %s %s', self.command, urlsplit(self.path).path,
                         self.request_version, str(code), str(size))

    def redirect(self, location, *cookies):
        self.send_response(303)
        self.send_header("Location", location)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        for value in cookies:
            if value:
                self.send_header("Set-Cookie", value)
        self.end_headers()

    def reply(self, code, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        expected = ("Bearer " + TOKEN).encode("utf-8")
        actual = self.headers.get("Authorization", "").encode("utf-8")
        origin = self.headers.get("Origin")
        if github_login.signed_in(self.headers) and (
            origin == github_login.PUBLIC_ORIGIN or (self.command == "GET" and not origin)
        ):
            return True
        local = origin == f"http://{self.headers.get('Host')}"
        if (origin and origin != ORIGIN and not local) or not hmac.compare_digest(expected, actual):
            self.reply(403, {"error": "서버 접속 토큰이나 허용된 웹사이트 주소를 확인하세요."})
            return False
        return True

    def do_OPTIONS(self):
        if not ORIGIN or self.headers.get("Origin") != ORIGIN:
            self.reply(403, {"error": "허용되지 않은 웹사이트입니다."})
            return
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path
        if path == "/auth/github":
            if not github_login.enabled():
                self.redirect("/?login=unavailable")
            elif github_login.signed_in(self.headers):
                self.redirect("/")
            else:
                self.redirect(*github_login.start())
        elif path == "/auth/github/callback":
            if not github_login.enabled():
                self.redirect("/?login=unavailable")
                return
            try:
                error, session = github_login.finish(self.headers, parse_qs(url.query))
            except (OSError, ValueError):
                error, session = "failed", ""
            target = f"/?login={error}" if error else "/"
            self.redirect(target, github_login.cookie(github_login.STATE_COOKIE, "", 0), session)
        elif path == "/api/session":
            self.reply(200, {"enabled": github_login.enabled(), "signedIn": github_login.signed_in(self.headers)})
        elif path == "/api/providers":
            if self.authorized():
                self.reply(200, {"providers": list(SETTINGS)})
        elif path.startswith("/api/"):
            self.reply(404, {"error": "지원하지 않는 경로입니다."})
        else:
            super().do_GET()

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/auth/logout":
            if not github_login.enabled() or self.headers.get("Origin") != github_login.PUBLIC_ORIGIN:
                self.reply(403, {"error": "최갱 사이트에서 로그아웃해 주세요."})
                return
            self.redirect("/", github_login.cookie(github_login.SESSION_COOKIE, "", 0))
            return
        if path != "/api/chat":
            self.reply(404, {"error": "지원하지 않는 경로입니다."})
            return
        if not self.authorized():
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1_000_000:
                raise ValueError
            self.connection.settimeout(10)
            data = json.loads(self.rfile.read(size))
            self.connection.settimeout(None)
            if not isinstance(data, dict):
                raise ValueError
            result = chat(data)
            team = data["mode"] == "team"
            expected = list(dict.fromkeys(data["members"])) + list(data.get("manual", {})) if team else [data["model"]]
            answers = result["answers"] if team else {data["model"]: result["final"]}
            if all(answers.get(name, "").strip() for name in expected):
                labeled = [(DISPLAY_NAMES.get(name, name), answers[name]) for name in expected]
                result["email"] = gmail_delivery.send_conversation(
                    data["question"].strip(), labeled, result["final"] if team else "",
                )
            self.reply(200, result)
        except (ValueError, OSError):
            self.reply(400, {"error": "요청의 형식과 길이를 확인하세요."})
        except ApiError as error:
            self.reply(502, {"error": str(error)})


if __name__ == "__main__":
    if len(TOKEN) < 24:
        raise SystemExit("Set CHOIGAENG_TOKEN to a random token of at least 24 characters.")
    address = os.getenv("CHOIGAENG_HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8765"))
    with ThreadingHTTPServer((address, port), Handler) as server:
        print(f"Choigaeng listening on {address}:{port}", flush=True)
        server.serve_forever()
