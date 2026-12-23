"""Formato das requisições e respostas HTTP (ver docs/adr/0001)."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, StringConstraints
from pydantic.alias_generators import to_camel

from app.domain.enums import UserRole

Email = Annotated[EmailStr, AfterValidator(str.lower)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class CamelModel(BaseModel):
    """Resposta em camelCase, como em frontend/src/types/domain.ts."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class MagicLinkRequest(BaseModel):
    email: Email


class MessageResponse(BaseModel):
    message: str


class VerifyRequest(BaseModel):
    token: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class AuthUserResponse(CamelModel):
    email: str
    name: str
    role: UserRole


class SessionResponse(BaseModel):
    access_token: str
    user: AuthUserResponse


class UserCreate(BaseModel):
    name: Name
    email: Email
    role: UserRole


class UserUpdate(BaseModel):
    role: UserRole | None = None
    active: bool | None = None


class UserResponse(CamelModel):
    id: str
    name: str
    email: str
    role: UserRole
    active: bool
    last_login_at: datetime | None
