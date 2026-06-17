from __future__ import annotations

from pydantic import BaseModel, Field


class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=6, max_length=128)


class UserLogin(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=6, max_length=128)


class UserProfile(BaseModel):
    id: int
    username: str
    created_at: str


class AuthToken(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile
