"""Formato das requisições e respostas HTTP (ver docs/adr/0001)."""

import re
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, StringConstraints
from pydantic.alias_generators import to_camel

from app.domain.enums import UserRole

Email = Annotated[EmailStr, AfterValidator(str.lower)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
JobTitleName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
JobTitleDescription = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


def _normalize_phone(value: str) -> str:
    """Guarda só os dígitos, com `+` se houver código do país: "(81) 9..." -> "819..."."""
    phone = re.sub(r"[\s().-]", "", value)
    if not re.fullmatch(r"\+?\d{10,15}", phone):
        raise ValueError("Telefone inválido: informe o DDD e o número.")
    return phone


Phone = Annotated[str, AfterValidator(_normalize_phone)]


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


class JobTitleCreate(BaseModel):
    name: JobTitleName
    description: JobTitleDescription = ""


class JobTitleUpdate(BaseModel):
    """Só os campos enviados são alterados (`exclude_unset`)."""

    name: JobTitleName = ""
    description: JobTitleDescription = ""


class JobTitleResponse(CamelModel):
    id: str
    name: str
    description: str


class JobTitleSummary(CamelModel):
    id: str
    name: str


class UserCreate(CamelModel):
    name: Name
    email: Email
    phone: Phone | None = None
    role: UserRole = UserRole.VIEWER
    job_title_id: str | None = None


class UserUpdate(CamelModel):
    """Só os campos enviados são alterados; `null` limpa o telefone ou o cargo."""

    name: Name = ""
    phone: Phone | None = None
    role: UserRole = UserRole.VIEWER
    job_title_id: str | None = None
    active: bool = True


class UserResponse(CamelModel):
    id: str
    name: str
    email: str
    phone: str | None
    role: UserRole
    job_title: JobTitleSummary | None
    active: bool
    last_login_at: datetime | None
