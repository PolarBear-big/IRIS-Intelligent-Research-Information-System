from __future__ import annotations

from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.core.auth import get_current_user
from app.domain.auth import AuthToken, UserLogin, UserProfile, UserRegister
from app.services.auth import login_user, logout_user, register_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=AuthToken, status_code=status.HTTP_201_CREATED)
def register_user_item(payload: UserRegister) -> AuthToken:
    return register_user(payload)


@router.post("/login", response_model=AuthToken)
def login_user_item(payload: UserLogin) -> AuthToken:
    return login_user(payload)


@router.get("/me", response_model=UserProfile)
def get_me_item(current_user: UserProfile = Depends(get_current_user)) -> UserProfile:
    return current_user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout_user_item(authorization: str | None = Header(default=None)) -> None:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    logout_user(token)
