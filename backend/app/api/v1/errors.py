"""Tradução dos erros dos serviços para respostas HTTP."""

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import HTTPException, status

from app.infrastructure.github.client import GitHubError, GitHubTokenRejectedError
from app.infrastructure.ssh.client import SSHError
from app.services.app_service import ConflictError, InvalidAppError, NotFoundError
from app.services.github_service import IntegrationNotConfiguredError


@contextmanager
def http_errors() -> Iterator[None]:
    try:
        yield
    except NotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from None
    except ConflictError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None
    except InvalidAppError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None
    except IntegrationNotConfiguredError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Configure a integração com o GitHub antes."
        ) from None
    except GitHubTokenRejectedError:
        # Não repassa o 401: o frontend entenderia que a sessão do usuário expirou.
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "O GitHub recusou o token da plataforma. Peça a um admin para atualizá-lo.",
        ) from None
    except (GitHubError, SSHError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None
