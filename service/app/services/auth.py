from __future__ import annotations

import sqlite3

from fastapi import HTTPException, status

from app.core.auth import create_session, hash_password, revoke_token, verify_password
from app.core.database import get_connection
from app.domain.auth import AuthToken, UserLogin, UserProfile, UserRegister


def _adopt_orphaned_resources(connection: sqlite3.Connection, user_id: int) -> None:
    connection.execute(
        "UPDATE libraries SET owner_user_id = ? WHERE owner_user_id IS NULL",
        (user_id,),
    )
    connection.execute(
        "UPDATE apps SET owner_user_id = ? WHERE owner_user_id IS NULL",
        (user_id,),
    )


def register_user(payload: UserRegister) -> AuthToken:
    username = payload.username.strip()
    with get_connection() as connection:
        existing_count_row = connection.execute("SELECT COUNT(*) AS count FROM users").fetchone()
        try:
            row = connection.execute(
                """
                INSERT INTO users (username, password_hash)
                VALUES (?, ?)
                RETURNING id, username, created_at
                """,
                (username, hash_password(payload.password)),
            ).fetchone()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Username '{username}' already exists.",
            ) from exc

        if existing_count_row["count"] == 0:
            _adopt_orphaned_resources(connection, row["id"])

        token = create_session(connection, row["id"])

    user = UserProfile(id=row["id"], username=row["username"], created_at=row["created_at"])
    return AuthToken(access_token=token, user=user)


def login_user(payload: UserLogin) -> AuthToken:
    username = payload.username.strip()
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT id, username, password_hash, created_at
            FROM users
            WHERE username = ?
            """,
            (username,),
        ).fetchone()
        if row is None or not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password.",
            )
        token = create_session(connection, row["id"])

    user = UserProfile(id=row["id"], username=row["username"], created_at=row["created_at"])
    return AuthToken(access_token=token, user=user)


def logout_user(token: str) -> None:
    revoke_token(token)
