# 2. Redirecionamento de escopo para o Trilho (CI/CD com cookbooks)

Data: 2026-12-14

## Status

Proposto (aguardando alinhamento com o time no PR)

## Contexto

O briefing do Projeto Integrador da Terabits pede uma plataforma de deploy e automação de infraestrutura semelhante a Render/Railway, voltada para:

- servidores VPS Ubuntu 24.04 LTS já existentes;
- Docker, Docker Compose, GitHub, GitHub Actions e GHCR;
- padronização entre projetos, redução de etapas manuais, logs, variáveis de ambiente, health check e rollback;
- ferramentas open source e baixo custo operacional (equipe de 1 a 3 pessoas).

A versão anterior dos requisitos previa um agente de IA em Amazon Bedrock e criação de VMs via Terraform (AWS ou VPS), o que não consta no briefing, aumenta o custo e desvia do problema principal.

## Decisão

- Renomear o produto na documentação e interface para **Trilho**.
- Substituir o escopo de provisionamento de VMs por IA por uma plataforma de **CI/CD simplificado com cookbooks por stack** e deploy em VPS existente via SSH.
- Remover `boto3`, configurações de Amazon Bedrock e o mock `/api/v1/provision`.
- Não incluir IA no MVP; quando entrar, será opcional e apenas para sugerir ajustes a partir do resumo da stack (sem substituir a geração determinística dos arquivos pelos cookbooks).
- Aproveitar a base de engenharia existente (monorepo, CI, Gitleaks, Bandit, Semgrep, pip-audit, Dependabot e proteção de branches).

## Consequências

- Positivas: aderência direta ao briefing, custo operacional zero no MVP (testável em VPS Ubuntu/OCI existente) e arquitetura simples de demonstrar ponta a ponta.
- Negativas: parte dos requisitos anteriores deixa de valer e precisa de revisão conjunta do time.
