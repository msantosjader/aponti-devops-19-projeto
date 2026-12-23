import json

import pytest

from app.infrastructure.ssh import deployer
from app.services.deploy_service import _mask


def make_release(**variables: str) -> deployer.Release:
    return deployer.Release(
        project="portal-dev",
        image="ghcr.io/org/portal:abc",
        host_port=20000,
        container_port=3000,
        domain="portal.example.com",
        health_path="/health",
        variables=variables,
    )


def test_compose_file_is_valid_for_a_yaml_reader():
    """O YAML recusa caracteres de controle crus e emojis escapados como no JSON."""
    content = deployer.compose_file(make_release(X="🚀 ção \x7f\u2028"))

    assert "🚀 ção" in content
    assert "\\u007f\\u2028" in content
    assert json.loads(content)["services"]["app"]["environment"]["X"] == "🚀 ção \x7f\u2028"


def test_no_free_port():
    every_port = range(deployer.FIRST_PORT, deployer.LAST_PORT + 1)

    with pytest.raises(deployer.NoFreePortError):
        deployer.choose_port(every_port)


@pytest.mark.parametrize("output", ["", "healthy\nconexão perdida", "qualquer coisa"])
def test_interrupted_switch_has_no_result(output):
    assert deployer.parse_switch(output)[1] is None


def test_mask_hides_each_line_and_the_longest_secret_first():
    secrets = ["segredo", "segredo-maior", "linha-um\nlinha-dois", "1", ""]

    masked = _mask("a segredo-maior\nb segredo\nc linha-dois\n1 ok", secrets)

    assert masked == "a ***\nb ***\nc ***\n1 ok"
