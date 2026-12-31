"""Resultado do CI de um commit no GitHub e a regra que ele impõe ao deploy.

Os testes rodam no GitHub Actions; a plataforma só lê o resultado.
"""

from dataclasses import dataclass, field

from app.domain.enums import CiStatus, EnvironmentName
from app.infrastructure.github.client import (
    Check,
    Commit,
    GitHubClient,
    GitHubError,
    GitHubNotFoundError,
    GitHubTokenRejectedError,
)
from app.services.app_service import InvalidAppError

# Resultados que não reprovam; "skipped" e "neutral" também não provam que algo foi testado.
PASSED = "success"
IGNORED = {"skipped", "neutral"}


@dataclass(frozen=True)
class CiResult:
    status: CiStatus
    failed_checks: list[str] = field(default_factory=list)

    def describe(self) -> str:
        match self.status:
            case CiStatus.PASSED:
                return "O CI deste commit passou."
            case CiStatus.FAILED:
                return f"O CI deste commit falhou ({', '.join(self.failed_checks)})."
            case CiStatus.RUNNING:
                return "O CI deste commit ainda está em andamento."
            case CiStatus.MISSING:
                return "Este commit não tem resultado de CI."
            case CiStatus.UNKNOWN:
                return "Não foi possível consultar o CI deste commit no GitHub."


def blocks_deploy(environment: EnvironmentName, status: CiStatus) -> bool:
    return environment is EnvironmentName.PROD and status is not CiStatus.PASSED


async def read_last_commit(
    github: GitHubClient, repo_full_name: str, branch: str
) -> tuple[Commit, CiResult]:
    """Último commit da branch, que é o que o deploy publica, e o CI dele."""
    try:
        commit = await github.get_last_commit(repo_full_name, branch)
    except GitHubNotFoundError:
        raise InvalidAppError(
            f"A branch {branch} não foi encontrada em {repo_full_name}."
        ) from None
    try:
        checks = await github.list_checks(repo_full_name, commit.sha)
    except GitHubTokenRejectedError:
        raise
    except GitHubError:
        # Não impede o deploy em dev e staging.
        return commit, CiResult(CiStatus.UNKNOWN)
    return commit, summarize(checks)


def summarize(checks: list[Check]) -> CiResult:
    finished = [check for check in checks if check.conclusion is not None]
    failed = [check.name for check in finished if check.conclusion not in {PASSED, *IGNORED}]
    if failed:
        return CiResult(CiStatus.FAILED, failed)
    if len(finished) < len(checks):
        return CiResult(CiStatus.RUNNING)
    if any(check.conclusion == PASSED for check in finished):
        return CiResult(CiStatus.PASSED)
    return CiResult(CiStatus.MISSING)
