"""Network sources: the IMD API (IP-bound key plus a one-hour login token) and the NDMA Sachet alert feed."""
from __future__ import annotations

import http.client
import json
import os
import time
import urllib.error
import urllib.request

IMD_BASE = os.environ.get("IMD_BASE", "https://api.imd.gov.in/api/")
SACHET_URL = os.environ.get("SACHET_URL", "https://sachet.ndma.gov.in/cap_public_website/FetchIMDNowcastAlerts")
HEADERS = {"User-Agent": "dicra-weather-sync", "Accept": "application/json"}
RETRY_PAUSE = 10  # seconds, times the attempt number


class SourceError(RuntimeError):
    """A source answered with an error or could not be reached."""


def log(event: str, **fields) -> None:
    """One JSON line per event; CloudWatch keeps them, including the IMD usage record."""
    print(json.dumps({"event": event, **fields}), flush=True)


def request(url: str, headers: dict | None = None, data: bytes | None = None, attempts: int = 3) -> tuple[int, bytes]:
    """One HTTP call (POST when data is given), retried with back-off on network errors and 5xx answers."""
    for attempt in range(1, attempts + 1):
        req = urllib.request.Request(url, data=data, headers={**HEADERS, **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as err:
            if err.code < 500 or attempt == attempts:
                return err.code, err.read()
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ConnectionError) as err:
            if attempt == attempts:
                raise SourceError(f"{url} unreachable: {err}") from err
        time.sleep(RETRY_PAUSE * attempt)
    raise AssertionError("unreachable")


class IMDClient:
    """Every IMD data call needs the key in X-API-KEY and a JWT from the account login as Bearer."""

    def __init__(self, key: str, email: str, password: str):
        self._key, self._email, self._password = key, email, password
        self._token: str | None = None

    def _hide(self, message: str) -> str:
        for secret in (self._key, self._email, self._password, self._token):
            if secret:
                message = message.replace(secret, "[hidden]")
        return message

    def _login(self) -> None:
        status, body = request(IMD_BASE + "oauth/token.php", {"Content-Type": "application/json"},
                               json.dumps({"email": self._email, "password": self._password}).encode())
        try:
            token = json.loads(body).get("access_token") if status == 200 else None
        except (ValueError, AttributeError):
            token = None
        if not token:
            raise SourceError(self._hide(f"IMD login failed with {status}: {body[:200].decode('utf-8', 'replace')}"))
        self._token = token

    def get(self, endpoint: str) -> bytes:
        """GET one data endpoint. Logs in on first use, and once more if IMD refuses the token."""
        for attempt in (1, 2):
            if self._token is None:
                self._login()
            started = time.time()
            status, body = request(IMD_BASE + "v1/" + endpoint,
                                   {"X-API-KEY": self._key, "Authorization": f"Bearer {self._token}"})
            log("imd_call", endpoint=endpoint, status=status, bytes=len(body), seconds=round(time.time() - started, 2))
            if status == 401 and attempt == 1:
                self._token = None
                continue
            if status != 200:
                raise SourceError(self._hide(f"IMD {endpoint} returned {status}: {body[:200].decode('utf-8', 'replace')}"))
            return body
        raise AssertionError("unreachable")


def fetch_sachet() -> bytes:
    """Current IMD nowcast alerts as published by NDMA Sachet (public, no key)."""
    status, body = request(SACHET_URL, data=b"")
    log("sachet_call", status=status, bytes=len(body))
    if status != 200:
        raise SourceError(f"Sachet returned {status}: {body[:200].decode('utf-8', 'replace')}")
    return body
