from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import Header, HTTPException, status

from app.core.database import get_connection
from app.domain.auth import UserProfile


SESSION_TTL_DAYS = 30
PBKDF2_ITERATIONS = 120_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations_text, salt_hex, digest_hex = encoded.split("$", 3)
    except ValueError:
        return False
    if algorithm != "pbkdf2_sha256":
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        int(iterations_text),
    )
    return hmac.compare_digest(digest.hex(), digest_hex)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _expires_at_text() -> str:
    return (_utc_now() + timedelta(days=SESSION_TTL_DAYS)).isoformat()


def create_session(connection: sqlite3.Connection, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    connection.execute(
        """
        INSERT INTO auth_sessions (user_id, token, expires_at)
        VALUES (?, ?, ?)
        """,
        (user_id, token, _expires_at_text()),
    )
    return token


def _load_user_by_token(token: str) -> UserProfile:
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT u.id, u.username, u.created_at, s.expires_at
            FROM auth_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.")

        expires_at = datetime.fromisoformat(row["expires_at"])
        if expires_at <= _utc_now():
            connection.execute("DELETE FROM auth_sessions WHERE token = ?", (token,))
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired.")

    return UserProfile(id=row["id"], username=row["username"], created_at=row["created_at"])


def get_current_user(authorization: str | None = Header(default=None)) -> UserProfile:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    return _load_user_by_token(token)


def revoke_token(token: str) -> None:
    with get_connection() as connection:
        connection.execute("DELETE FROM auth_sessions WHERE token = ?", (token,))
