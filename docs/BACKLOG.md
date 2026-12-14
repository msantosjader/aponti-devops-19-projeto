# Backlog técnico

Itens identificados durante o trabalho e ainda não feitos. Ao assumir um item, abra uma
branch própria e remova-o daqui no mesmo PR.

## DevSecOps

- [ ] **Migrar o gitleaks do pre-commit para o subcomando atual.**
      `.husky/pre-commit` usa `gitleaks protect --staged`, deprecated desde o gitleaks
      v8.19.0 (`detect` e `protect` foram substituídos por `git`, `dir` e `stdin`).
      Trocar por `gitleaks git --pre-commit --staged --redact --verbose`.
      O CI (`.github/workflows/secret-scan.yml`) já usa `gitleaks git`.
      Referência: README do gitleaks (github.com/gitleaks/gitleaks).
