# Security Policy

## Versões Suportadas

| Versão | Suportada |
|--------|-----------|
| 1.x    | ✅        |

## Reportando uma Vulnerabilidade

**Não abra uma issue pública.** Envie um e-mail para **walissonoliveira1@outlook.com** com:

- Descrição da vulnerabilidade
- Passos para reproduzir
- Impacto potencial
- Versão afetada

Você receberá uma resposta em até **72 horas**. Por favor, não divulgue publicamente até que um patch seja liberado.

## Escopo

Este projeto segue os princípios de **DevSecOps**: SAST, SCA, secret scanning e DAST são executados em cada pipeline.

### Ferramentas em uso

| Camada | Ferramenta | Onde |
|--------|-----------|------|
| Secret scanning | Gitleaks | Pre-commit + CI |
| SAST | Semgrep | CI (push/PR) |
| SCA | Dependabot + npm audit | Semanal + CI |
| DAST | OWASP ZAP Baseline | Semanal/manual |

### Práticas obrigatórias

1. Nunca commitar `.env`, chaves ou tokens.
2. Todo PR precisa de CI verde antes do merge.
3. Dependências com CVE crítica bloqueiam o merge.
4. Segredos detectados devem ser **rotacionados imediatamente**.

## Agradecimentos

Agradecemos a divulgação responsável de vulnerabilidades. Colaboradores que reportarem problemas válidos serão creditados (com permissão).
