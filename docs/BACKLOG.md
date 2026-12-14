# Backlog técnico

Itens identificados durante o trabalho e ainda não feitos. Ao assumir um item, abra uma
branch própria e remova-o daqui no mesmo PR.

## DevSecOps

- [x] **Migrar o gitleaks do pre-commit para o subcomando atual.**
      `.husky/pre-commit` atualizado de `gitleaks protect --staged` (deprecated
      desde o gitleaks v8.19.0) para `gitleaks git --pre-commit --staged --redact --verbose`.
