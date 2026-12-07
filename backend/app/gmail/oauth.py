from base64 import urlsafe_b64encode
from dataclasses import dataclass
from hashlib import sha256
import os
from urllib.parse import urlencode

from cryptography.fernet import Fernet
import httpx2 as httpx
from pydantic import EmailStr, TypeAdapter, ValidationError


SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
GOOGLE_TIMEOUT = 10.0
email_adapter = TypeAdapter(EmailStr)


@dataclass(frozen=True, repr=False)
class GmailConfig:
    client_id: str
    client_secret: str
    redirect_uri: str
    cipher: Fernet


class GmailOAuthError(Exception):
    pass


def gmail_config() -> GmailConfig | None:
    client_id = os.getenv("GMAIL_CLIENT_ID", "").strip()
    client_secret = os.getenv("GMAIL_CLIENT_SECRET", "").strip()
    redirect_uri = os.getenv("GMAIL_REDIRECT_URI", "").strip()
    key = os.getenv("GMAIL_TOKEN_KEY", "").strip()
    if not all((client_id, client_secret, redirect_uri, key)):
        return None
    try:
        cipher = Fernet(key.encode())
    except ValueError:
        return None
    return GmailConfig(client_id, client_secret, redirect_uri, cipher)


def authorization_url(config: GmailConfig, state: str, verifier: str) -> str:
    challenge = urlsafe_b64encode(sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    query = urlencode({
        "client_id": config.client_id,
        "redirect_uri": config.redirect_uri,
        "response_type": "code",
        "scope": f"openid email {SEND_SCOPE}",
        "access_type": "offline",
        "prompt": "consent select_account",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    })
    return f"https://accounts.google.com/o/oauth2/v2/auth?{query}"


def exchange_code(config: GmailConfig, code: str, verifier: str) -> tuple[str, str]:
    try:
        token_response = httpx.post(TOKEN_URL, data={
            "client_id": config.client_id,
            "client_secret": config.client_secret,
            "redirect_uri": config.redirect_uri,
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": verifier,
        }, timeout=GOOGLE_TIMEOUT)
        token_response.raise_for_status()
        tokens = token_response.json()
        if SEND_SCOPE not in tokens["scope"].split() or not tokens["refresh_token"]:
            raise GmailOAuthError
        profile_response = httpx.get(
            USERINFO_URL,
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
            timeout=GOOGLE_TIMEOUT,
        )
        profile_response.raise_for_status()
        profile = profile_response.json()
        if profile.get("email_verified") is not True:
            raise GmailOAuthError
        email = email_adapter.validate_python(profile["email"])
        return email, config.cipher.encrypt(tokens["refresh_token"].encode()).decode()
    except (httpx.HTTPError, KeyError, TypeError, ValueError, ValidationError) as error:
        raise GmailOAuthError from error
