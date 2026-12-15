# Backlog técnico

Itens identificados e ainda pendentes. Ao assumir um item, abra uma branch própria e remova-o daqui no mesmo PR.

## Próximos passos do Trilho (MVP)

- [ ] **Persistência e criptografia:** trocar `InMemoryStore` por SQLite e criptografar chaves SSH, tokens do GitHub e variáveis de ambiente com Fernet (`cryptography`).
- [ ] **Remover `boto3` do `pyproject.toml` e atualizar `uv.lock`:** rodar `uv remove boto3 && uv lock` (fora do sandbox, com acesso ao índice PyPI).
- [ ] **Adaptador SSH restrito:** implementar conexão real com VPS Ubuntu 24.04 + Docker (`asyncssh`/`paramiko`) usando apenas comandos permitidos (`pull`, `compose up -d`, `logs`, `ps`).
- [ ] **Integração GitHub REST:** salvar token *fine-grained*, listar repositórios/branches e abrir PR automático com os arquivos do cookbook renderizado.
- [ ] **CI do front-end:** adicionar `.github/workflows/frontend-ci.yml` (`npm ci`, `npm run lint`, `npm run build`, `npm audit`).
- [ ] **Cookbooks adicionais:** `node-nestjs` e `java-spring`.
- [ ] **Pós-MVP (RF09):** revisão opcional da stack via API compatível com OpenAI (ex.: DeepSeek) usando apenas o resumo estruturado do repositório.

## Concluídos

- [x] **Migrar o gitleaks do pre-commit para o subcomando atual.**
      `.husky/pre-commit` atualizado de `gitleaks protect --staged` para `gitleaks git --pre-commit --staged --redact --verbose`.
