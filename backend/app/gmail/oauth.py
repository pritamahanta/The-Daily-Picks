from base64 import urlsafe_b64encode
from dataclasses import dataclass
from hashlib import sha256
import os
from urllib.parse import urlencode

from cryptography.fernet import Fernet, InvalidToken
import httpx2 as httpx
from pydantic import EmailStr, TypeAdapter, ValidationError


SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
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


def authorization_url(
    config: GmailConfig, state: str, verifier: str, scope: str, linked_email: str | None
) -> str:
    challenge = urlsafe_b64encode(sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    params = {
        "client_id": config.client_id,
        "redirect_uri": config.redirect_uri,
        "response_type": "code",
        "scope": f"openid email {scope}",
        "include_granted_scopes": "true",
        "access_type": "offline",
        "prompt": "consent" if linked_email else "consent select_account",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    if linked_email:
        params["login_hint"] = linked_email
    return f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"


def exchange_code(
    config: GmailConfig, code: str, verifier: str, required_scopes: set[str]
) -> tuple[str, str, str]:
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
        scopes = set(tokens["scope"].split())
        if not required_scopes.issubset(scopes) or not tokens["refresh_token"]:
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
        token = config.cipher.encrypt(tokens["refresh_token"].encode()).decode()
        return email, token, " ".join(sorted(scopes & {READ_SCOPE, SEND_SCOPE}))
    except (httpx.HTTPError, KeyError, TypeError, ValueError, ValidationError) as error:
        raise GmailOAuthError from error



def refresh_access_token(config: GmailConfig, encrypted_token: str) -> str:
    try:
        refresh_token = config.cipher.decrypt(encrypted_token.encode()).decode()
        response = httpx.post(TOKEN_URL, data={
            "client_id": config.client_id,
            "client_secret": config.client_secret,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        }, timeout=GOOGLE_TIMEOUT)
        response.raise_for_status()
        access_token = response.json()["access_token"]
        if not isinstance(access_token, str) or not access_token:
            raise GmailOAuthError
        return access_token
    except (InvalidToken, httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        raise GmailOAuthError from error
