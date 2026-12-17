# 🤝 Guia de Contribuição — Time Aponti

Bem-vindos ao projeto! Para garantirmos a entrega do MVP em 2 semanas com qualidade e sem conflitos, sigam rigorosamente as regras abaixo.

## 👥 O Time

- **TODO: nome** (Backend / Motor de Deploy & GitHub API)
- **TODO: nome** (Infraestrutura / Terraform & Pipelines GHCR)
- **TODO: nome** (Frontend / UI/UX)
- **TODO: nome** (DevSecOps / Segurança & Qualidade)

## 🌿 Fluxo de Trabalho (Git Flow)

O repositório utiliza três branches protegidas:

- `develop` (integração contínua do desenvolvimento)
- `staging` (homologação e validação antes de produção)
- `main` (código estável em produção)

**NUNCA faça commit diretamente em `main`, `staging` ou `develop`.**

### O ciclo de uma tarefa

1. Atualize sua `develop` local:

   ```bash
   git checkout develop
   git pull origin develop
   ```

2. Crie sua branch de feature:

   ```bash
   git checkout -b feature/nome-da-sua-task
   # Ex: feature/github-oauth
   ```

3. Faça commits pequenos usando Conventional Commits (ex.: `feat: adiciona endpoint`, `fix: corrige bug`, `chore: atualiza dep`).

4. Envie para o GitHub:

   ```bash
   git push -u origin feature/nome-da-sua-task
   ```

5. Abra um Pull Request (PR) no GitHub apontando para `develop`. Após validação em `develop`, promova via PR para `staging` e, em seguida, para `main`.

## 🛡️ Regras para Pull Requests (PRs)

- **Revisão Obrigatória:** Todo PR precisa de pelo menos 1 aprovação de outro membro do time.
- **CI Verde:** As pipelines do GitHub Actions (Lint, Testes, SAST, Gitleaks) devem passar. PR com CI vermelho não é mergeado.
- **Sem Segredos:** O Gitleaks vai bloquear o PR se encontrar chaves AWS, tokens ou .env. Não tente burlar com `--no-verify`.
- **Squash and Merge:** Ao aprovar, faça o merge usando "Squash and Merge" para manter o histórico limpo.

## 🧪 Como testar seu código ANTES de abrir o PR

O nosso pre-commit hook (Husky) já roda o básico, mas rode os testes completos localmente para não ter surpresas no CI.

### No Backend (Python / FastAPI)

```bash
cd back-end
uv sync
uv run ruff check .
uv run ruff format --check .
uv run pytest tests/ -v
```

### No Frontend (React / Vite)

```bash
cd front-end
npm run lint
npm run build
```

(Em breve adicionaremos `npm test` com Vitest.)

## 📋 Requisitos e divisão de tarefas

Os requisitos funcionais e não funcionais do MVP e a divisão das frentes de trabalho estão em [REQUISITOS.md](REQUISITOS.md).
