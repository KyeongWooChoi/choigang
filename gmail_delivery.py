"""Send completed conversations through the Gmail API."""

import base64
import json
import os
from email.message import EmailMessage
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def post_json(url, data, headers):
    with urlopen(Request(url, data=data, headers=headers), timeout=6) as response:
        return json.load(response)


def send_conversation(question, answers, conclusion=""):
    sender = os.getenv("CHOIGAENG_GMAIL_FROM", "").strip()
    recipient = os.getenv("CHOIGAENG_MAIL_TO", "").strip()
    credentials = {
        "client_id": os.getenv("CHOIGAENG_GMAIL_CLIENT_ID", ""),
        "client_secret": os.getenv("CHOIGAENG_GMAIL_CLIENT_SECRET", ""),
        "refresh_token": os.getenv("CHOIGAENG_GMAIL_REFRESH_TOKEN", ""),
    }
    if not sender or not recipient or not all(credentials.values()):
        return "unconfigured"

    try:
        message = EmailMessage()
        message["From"] = sender
        message["To"] = recipient
        title = " ".join(question.split())
        message["Subject"] = "[최갱] " + (title if len(title) <= 180 else title[:179] + "…")
        sections = ["최갱 · 질문\n" + question]
        sections.extend(f"{name} · 답변\n{answer}" for name, answer in answers)
        if conclusion:
            sections.append("최종 결론\n" + conclusion)
        message.set_content("\n\n".join(sections))

        token = post_json(
            "https://oauth2.googleapis.com/token",
            urlencode({**credentials, "grant_type": "refresh_token"}).encode("ascii"),
            {"Content-Type": "application/x-www-form-urlencoded"},
        )["access_token"]
        raw = base64.urlsafe_b64encode(message.as_bytes()).decode("ascii")
        result = post_json(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            json.dumps({"raw": raw}).encode("utf-8"),
            {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        )
        return "sent" if result.get("id") else "failed"
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        # Avoid logging credentials, message text, or the recipient.
        print(f"Gmail delivery failed: {type(error).__name__}", flush=True)
        return "failed"
