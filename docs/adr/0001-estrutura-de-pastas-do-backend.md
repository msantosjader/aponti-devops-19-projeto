# 1. Estrutura de pastas do backend

Data: 2026-12-05

## Status

Proposto (aguardando revisão do time no PR)

## Contexto

O esqueleto inicial do backend (`back-end/app/`) tinha estruturas duplicadas:

- a rota de provisionamento estava em `app/api/routes_provision.py`, enquanto
  `app/api/v1/endpoints/` existia vazia;
- os schemas Pydantic (`ProvisionRequest`, `ProvisionResponse`) estavam em
  `app/models/schemas.py`, enquanto `app/domain/schemas/` existia vazia;
- `tests/conftest.py` alterava o `sys.path`, o que já é feito por
  `pythonpath = ["."]` em `pyproject.toml`.

Com dois lugares possíveis para cada coisa, cada integrante do time escolheria um,
e o código se espalharia.

O projeto segue Clean Architecture (Robert C. Martin) com portas e adaptadores
(Hexagonal Architecture, Alistair Cockburn): o domínio não depende de framework,
banco ou HTTP, e as dependências apontam para dentro.

Os schemas em questão descrevem o **formato da requisição e da resposta HTTP**
(tamanho do prompt, regex do provedor) e dependem do Pydantic, uma biblioteca
usada pelo FastAPI para validar entrada.

## Decisão

- A rota fica em `app/api/v1/endpoints/provision.py`.
- Os schemas de requisição/resposta ficam em `app/api/v1/schemas.py`, junto do
  adaptador de entrada HTTP que os usa, e versionados com a API (`v1`).
- `app/models/` e `app/domain/schemas/` são removidos.
- O teste da API, que exercita a aplicação via `TestClient`, fica em
  `tests/integration/`. `tests/unit/` fica reservado para testes do domínio.
- `tests/conftest.py` é removido.

### Alternativa descartada: `app/domain/schemas/`

A especificação original da task previa os schemas em `app/domain/schemas/`.
Foi descartada porque:

1. colocaria uma dependência de biblioteca de validação/serialização HTTP
   (Pydantic) dentro do domínio, invertendo a regra de dependência da Clean
   Architecture;
2. acoplaria o domínio ao contrato público da API: uma mudança na API (ex.: `v2`)
   forçaria mudanças no domínio, e vice-versa;
3. confundiria "modelo de domínio" (regras de negócio) com "DTO de transporte"
   (formato de dados na borda).

## Consequências

- Positivas: um único lugar para cada responsabilidade; o domínio (`app/domain/`)
  fica livre para receber entidades e regras puras, sem framework; uma futura
  `api/v2` pode ter seus próprios schemas sem tocar no domínio.
- Negativas: quando o domínio ganhar entidades, será preciso mapear schema HTTP →
  entidade de domínio na borda (um pouco de código repetido, aceito em troca do
  desacoplamento).
- Neutras: as pastas vazias `agents/`, `services/` e `infrastructure/{ai,iac}/`
  são mantidas por ora como parte do esqueleto inicial; na divisão de tarefas do
  `CONTRIBUTING.md`, apenas `app/infrastructure/` é citada (frente de Terraform:
  `app/infrastructure/terraform_runner.py`), e as demais ainda não têm responsável
  definido. Se continuarem vazias, podem ser removidas (YAGNI).

## Referências

- Robert C. Martin, *Clean Architecture* (2017), cap. 22 "The Clean Architecture".
- Alistair Cockburn, "Hexagonal Architecture" (2005).
- Michael Nygard, "Documenting Architecture Decisions" (2011).
