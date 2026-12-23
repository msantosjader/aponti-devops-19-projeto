from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import IntegrationStatus
from app.infrastructure.db.models import AuditLog, GitHubIntegration
from app.infrastructure.github.client import (
    GitHubClient,
    GitHubNotFoundError,
    GitHubTokenRejectedError,
    Repository,
)
from app.infrastructure.security.crypto import decrypt_secret, encrypt_secret

# A plataforma tem uma única integração; o id fixo impede uma segunda linha.
INTEGRATION_ID = "github"
FINE_GRAINED_PREFIX = "github_pat_"


class InvalidIntegrationError(Exception):
    """Dados recusados; a mensagem pode ser mostrada ao admin."""


class IntegrationNotConfiguredError(Exception):
    pass


async def get_integration(session: AsyncSession) -> GitHubIntegration | None:
    return await session.get(GitHubIntegration, INTEGRATION_ID)


async def save_integration(
    session: AsyncSession, *, organization: str, token: str, actor: str
) -> GitHubIntegration:
    """Confere o token no GitHub e só então o grava, cifrado."""
    if token.startswith(FINE_GRAINED_PREFIX):
        raise InvalidIntegrationError(
            "O GHCR não aceita tokens fine-grained. Use um token clássico (ghp_...) com os"
            " escopos repo e read:packages."
        )
    async with GitHubClient(token) as github:
        try:
            scopes = await github.get_token_scopes()
        except GitHubTokenRejectedError as exc:
            raise InvalidIntegrationError("Token inválido, expirado ou revogado.") from exc
        if missing := _missing_scopes(scopes):
            raise InvalidIntegrationError(f"Faltam escopos no token: {', '.join(missing)}.")
        try:
            login = await github.get_account_login(organization)
        except GitHubNotFoundError as exc:
            raise InvalidIntegrationError(
                f"Organização '{organization}' não encontrada no GitHub."
            ) from exc

    integration = await get_integration(session)
    if integration is None:
        integration = GitHubIntegration(id=INTEGRATION_ID)
        session.add(integration)
    integration.organization = login
    integration.token_encrypted = encrypt_secret(token)
    integration.token_masked = f"{token[:4]}••••••••{token[-4:]}"
    integration.status = IntegrationStatus.CONNECTED
    integration.scopes = scopes
    integration.updated_by = actor
    session.add(
        AuditLog(
            actor=actor,
            action="integration_update",
            target=login,
            details="Token do GitHub/GHCR atualizado",
        )
    )
    await session.commit()
    return integration


async def list_repositories(session: AsyncSession) -> list[Repository]:
    integration = await get_integration(session)
    if integration is None:
        raise IntegrationNotConfiguredError
    async with GitHubClient(decrypt_secret(integration.token_encrypted)) as github:
        return await github.list_repositories(integration.organization)


def _missing_scopes(scopes: list[str]) -> list[str]:
    granted = set(scopes)
    if "write:packages" in granted:  # inclui leitura
        granted.add("read:packages")
    return [scope for scope in ("repo", "read:packages") if scope not in granted]
