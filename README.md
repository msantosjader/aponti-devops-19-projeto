# 🚀 Aponti DevOps — Infrastructure Assistant

Monorepo para desenvolvimento de uma plataforma de automação e gerenciamento de infraestrutura, com foco em **DevOps, DevSecOps e Inteligência Artificial**.

O projeto utiliza uma arquitetura separada por responsabilidades, mantendo frontend e backend no mesmo repositório Git.

O objetivo é permitir que usuários solicitem operações de infraestrutura por meio de uma interface conversacional, com validação, aprovação e execução controlada das automações.

> **Teste local rápido:** veja o guia passo a passo em [`docs/teste-local.md`](docs/teste-local.md) (Mailpit, `backend/.env`, frontend, VPS simulada no Docker e OpenTofu).

---

## 📌 Status do projeto

| Componente | Tecnologia | Status |
|---|---|---|
| Frontend | React + Vite | <code>Estruturado</code> |
| Linguagem frontend | JavaScript (JSX) | <code>Em uso</code> |
| TypeScript | TypeScript (TSX) | <code>Planejado</code> |
| Backend | Python + FastAPI | <code>Pendente</code> |
| Versionamento | Git | <code>Em uso</code> |
| CI/CD | GitHub Actions | <code>Em configuração</code> |
| Segurança | DevSecOps | <code>Em implementação</code> |
| Containerização | Docker | <code>Dockerfile criado</code> |

## 🧱 Stack tecnológica

### Frontend

| Tecnologia | Finalidade |
|---|---|
| React | Construção da interface |
| Vite | Servidor de desenvolvimento e build |
| JavaScript / JSX | Linguagem utilizada atualmente |
| TypeScript | Migração planejada |
| ESLint | Análise estática e padronização |
| Prettier | Formatação de código |
| npm | Gerenciamento de dependências |
| Nginx Alpine | Servidor web previsto para produção |
| Docker | Containerização |

**Versões identificadas:**

- Vite: `8.4.0` — versão observada na execução local.
- Node.js: versão definida pelo arquivo `.nvmrc`.
- React: versão declarada em `frontend/package.json`.
- npm: versão instalada no ambiente de desenvolvimento.

Para consultar as versões exatas instaladas:

```bash
node --version
npm --version

cd frontend

npm list react react-dom vite typescript
```

> Observação: o projeto possui arquivos `.jsx` e `.js` neste momento. A utilização de TypeScript deve ser considerada concluída somente após a configuração do compilador e a migração dos arquivos para `.tsx` e `.ts`.

### Backend — planejado

| Tecnologia | Finalidade |
|---|---|
| Python 3 | Linguagem principal |
| FastAPI | Desenvolvimento da API REST |
| Uvicorn | Servidor ASGI |
| Pydantic | Validação de dados |
| Python-dotenv | Gerenciamento de variáveis de ambiente |
| Ansible | Automação de configuração |
| Terraform | Provisionamento de infraestrutura |

O backend ainda não foi inicializado nesta etapa do monorepo.

---

## 📁 Estrutura do monorepo

```text
aponti-devops-19-projeto/
│
├── frontend/
│   ├── public/
│   │   └── favicon.svg
│   │
│   ├── src/
│   │   ├── assets/             # Imagens e recursos estáticos
│   │   ├── components/         # Componentes reutilizáveis
│   │   ├── hooks/              # Hooks personalizados do React
│   │   ├── pages/              # Páginas da aplicação
│   │   ├── services/           # Comunicação com APIs
│   │   ├── styles/             # Estilos globais
│   │   │   └── global.css
│   │   ├── utils/              # Funções auxiliares
│   │   ├── App.jsx             # Componente principal
│   │   └── main.jsx            # Ponto de entrada React
│   │
│   ├── .dockerignore
│   ├── .env.example
│   ├── .gitignore
│   ├── .prettierignore
│   ├── .prettierrc.json
│   ├── Dockerfile
│   ├── eslint.config.js
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   └── vite.config.js
│
├── backend/
│   └── (estrutura a ser implementada)
│
├── .github/
│   ├── workflows/
│   │   ├── sast.yml
│   │   └── dast.yml
│   └── dependabot.yml
│
├── .husky/
│   └── pre-commit
│
├── .gitignore
├── .nvmrc
├── LICENSE
├── README.md
└── SECURITY.md
```

### Organização do frontend

A estrutura foi organizada para separar responsabilidades:

- `components/`: elementos reutilizáveis, como botões, menus, cards e componentes do chat.
- `pages/`: telas principais da aplicação, como Dashboard e Infrastructure.
- `hooks/`: lógica reutilizável por meio de React Hooks.
- `services/`: comunicação HTTP com o backend FastAPI.
- `styles/`: estilos globais e configurações visuais.
- `utils/`: funções auxiliares e operações compartilhadas.
- `assets/`: imagens, ícones e outros recursos estáticos.
- `App.jsx`: componente principal da aplicação.
- `main.jsx`: inicialização e renderização do React.

---

## 🌐 Portas e endereços locais

Durante o desenvolvimento, frontend e backend funcionarão em servidores independentes.

| Serviço | Porta | Endereço |
|---|---:|---|
| Frontend — Vite | 5173 | http://localhost:5173 |
| Backend — FastAPI | 8000 | http://localhost:8000 |
| API Docs — Swagger | 8000 | http://localhost:8000/docs |
| API Docs — ReDoc | 8000 | http://localhost:8000/redoc |

A porta 5173 será utilizada pelo frontend e a porta 8000 pelo backend.

O frontend realizará requisições HTTP para consumir os endpoints disponibilizados pela API.

---

## 🛠️ Configuração do ambiente local

### Pré-requisitos

- Git
- Node.js
- npm
- Python 3
- pip
- Python venv
- Docker (para execução em containers)

### 1. Clonar o repositório

```bash
git clone <URL_DO_REPOSITORIO>

cd aponti-devops-19-projeto
```

### 2. Configurar o Node.js

O projeto utiliza `.nvmrc` para definir a versão esperada do Node.js.

Caso utilize NVM:

```bash
nvm install
nvm use
```

Confira:

```bash
node --version
npm --version
```

### 3. Configurar os hooks compartilhados

Na raiz do monorepo:

```bash
npm install
```

Esse comando instalará as dependências declaradas no `package.json` da raiz.

### 4. Inicializar o frontend

Entre na pasta:

```bash
cd frontend
```

Instale as dependências:

```bash
npm ci
```

O `npm ci` utiliza o `package-lock.json` para instalar as versões registradas no lockfile.

Configure as variáveis de ambiente, se necessário:

```bash
cp .env.example .env
```

Execute o ESLint:

```bash
npm run lint
```

Execute o build:

```bash
npm run build
```

Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Frontend disponível em:

http://localhost:5173

### 5. Inicializar o backend

O backend será configurado independentemente do frontend.

Entre na pasta:

```bash
cd ~/aponti-devops-19-projeto/backend
```

Crie o ambiente virtual:

```bash
python3 -m venv .venv
```

Ative o ambiente:

```bash
source .venv/bin/activate
```

Instale as dependências:

```bash
pip install -r requirements.txt
```

Inicie a API:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Backend disponível em:

http://localhost:8000

Documentação interativa:

http://localhost:8000/docs

> Os comandos do backend estarão disponíveis após a criação de sua estrutura e do arquivo `requirements.txt`.

### 6. Executar frontend e backend simultaneamente

Utilize dois terminais independentes.

**Terminal 1 — Frontend**

```bash
cd ~/aponti-devops-19-projeto/frontend

npm run dev
```

**Terminal 2 — Backend**

```bash
cd ~/aponti-devops-19-projeto/backend

source .venv/bin/activate

uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

---

## 🔄 Estratégia de branches — Git Flow adaptado

O projeto utiliza um único repositório Git para organizar frontend e backend.

A estratégia de branches separa as responsabilidades e permite que os integrantes trabalhem simultaneamente.

### Branches permanentes

| Branch | Responsabilidade |
|---|---|
| `main` | Código estável e versão de produção |
| `develop/frontend` | Integração do desenvolvimento frontend |
| `develop/backend` | Integração do desenvolvimento backend |

### Branches temporárias

| Padrão | Utilização |
|---|---|
| `feature/frontend-*` | Novas funcionalidades do frontend |
| `feature/backend-*` | Novas funcionalidades do backend |
| `fix/frontend-*` | Correções do frontend |
| `fix/backend-*` | Correções do backend |
| `chore/setup-*` | Configuração e manutenção |
| `docs/*` | Atualizações da documentação |
| `release/*` | Preparação de versões |
| `hotfix/*` | Correções urgentes em produção |

### Branch atual de configuração

A configuração inicial do frontend está sendo desenvolvida em:

```bash
chore/setup-frontend
```

Após finalizar a configuração, deve ser aberto um Pull Request para:

```bash
develop/frontend
```

A configuração inicial do backend deverá seguir o mesmo padrão:

```bash
chore/setup-backend
```

Com Pull Request para:

```bash
develop/backend
```

### Fluxo de desenvolvimento

```text
                    main
                      |
          +-----------+-----------+
          |                       |
          v                       v
    develop/frontend        develop/backend
          |                       |
          v                       v
    feature/frontend-*      feature/backend-*
          |                       |
          v                       v
       Pull Request            Pull Request
          |                       |
          v                       v
    develop/frontend        develop/backend
          |                       |
          +-----------+-----------+
                      |
                      v
              Integração e testes
                      |
                      v
                    main
```

### Regras obrigatórias

1. Não desenvolver diretamente na `main`.
2. Não utilizar `main` como branch de trabalho.
3. Criar branches temporárias a partir da branch de desenvolvimento correspondente.
4. Cada Pull Request deve possuir descrição clara das alterações.
5. Executar lint, testes e build antes de solicitar revisão.
6. Não realizar merge com verificações obrigatórias falhando.
7. Revisar conflitos antes da integração.
8. Alterações compartilhadas na raiz do monorepo devem ser comunicadas aos integrantes.

### Comandos Git

Atualizar referências remotas:

```bash
git fetch origin
```

Criar branch de funcionalidade frontend:

```bash
git switch develop/frontend

git pull origin develop/frontend

git switch -c feature/frontend-chat
```

Criar branch de funcionalidade backend:

```bash
git switch develop/backend

git pull origin develop/backend

git switch -c feature/backend-infrastructure-api
```

Enviar branch para o GitHub:

```bash
git push -u origin feature/frontend-chat
```

Para backend, substitua pelo nome da branch correspondente.

---

## 🧪 DevSecOps — Segurança e qualidade

A estratégia DevSecOps integra segurança durante todo o ciclo de desenvolvimento, desde a escrita do código até a entrega da aplicação.

### Ferramentas adotadas

| Etapa | Ferramenta | Finalidade |
|---|---|---|
| Lint | ESLint | Identificar problemas no código |
| Format | Prettier | Padronizar formatação |
| Git Hooks | Husky | Executar verificações antes dos commits |
| Staged Files | lint-staged | Verificar arquivos preparados para commit |
| Secret Scanning | Gitleaks | Identificar possíveis credenciais expostas |
| SAST | Semgrep | Análise estática de segurança |
| SCA | Dependabot | Monitorar vulnerabilidades nas dependências |
| SCA | npm audit | Verificar vulnerabilidades em pacotes npm |
| DAST | OWASP ZAP | Análise dinâmica da aplicação |
| Container | Docker | Empacotamento e isolamento da aplicação |

### Pipeline planejado

| Etapa | Ferramenta | Execução |
|---|---|---|
| Lint e formatação | ESLint + Prettier | Pré-commit e CI |
| Secret Scanning | Gitleaks | Pré-commit e CI |
| SAST | Semgrep | Push e Pull Request |
| SCA | Dependabot + npm audit | Monitoramento e CI |
| DAST | OWASP ZAP | Execução programada ou manual |
| Build | Vite | Push e Pull Request |
| Testes | Ferramentas de teste do frontend e backend | CI |

Os arquivos de configuração de workflows e ferramentas já foram adicionados ao repositório. A execução de cada etapa deve ser validada individualmente antes de considerá-la operacional.

### Regras de segurança

1. Nunca versionar arquivos `.env` com credenciais reais.
2. Utilizar `.env.example` como modelo de configuração.
3. Não armazenar tokens, senhas ou chaves privadas no código.
4. Não ignorar verificações dos Git Hooks com `--no-verify`.
5. Utilizar dependências atualizadas e monitoradas.
6. Aplicar o princípio do menor privilégio.
7. Executar containers com usuário não privilegiado.
8. Revisar vulnerabilidades antes de integrar alterações.
9. Proteger credenciais utilizadas nas automações de infraestrutura.

### Se o Gitleaks bloquear um commit

1. Identifique o possível segredo indicado no log.
2. Verifique se é um falso positivo ou uma credencial real.
3. Caso seja um falso positivo, revise as regras de `.gitleaks.toml`.
4. Caso seja um segredo real, revogue ou rotacione a credencial imediatamente.
5. Remova a credencial do código e avalie a exposição no histórico Git.

**Importante:** apagar uma credencial do arquivo atual não significa que ela foi removida do histórico do Git.

---

## 🐳 Docker — Frontend

O frontend possui um `Dockerfile` e um `.dockerignore` para preparar a construção da imagem.

Entre na pasta:

```bash
cd frontend
```

Construir a imagem:

```bash
docker build -t aponti-frontend .
```

Executar o container:

```bash
docker run -d \
  --name aponti-frontend \
  -p 8080:8080 \
  aponti-frontend
```

Acessar:

http://localhost:8080

A configuração de produção deverá utilizar Nginx Alpine e executar a aplicação com usuário não privilegiado (`non-root`).

> Os comandos pressupõem que o Dockerfile configure o Nginx para escutar na porta 8080.

---

## 🧾 Testes e validações do frontend

Os primeiros testes de qualidade já foram executados localmente.

### ESLint

Comando:

```bash
npm run lint
```

Resultado observado:

```text
> frontend@0.0.0 lint
> eslint .
```

Execução concluída sem erros reportados.

### Build de produção

Comando:

```bash
npm run build
```

Resultado observado:

```text
vite v8.4.0 building client environment for production...

✓ 16 modules transformed.

dist/index.html
dist/assets/index-CKPvVWMj.css
dist/assets/index-C574JOZk.js

✓ built in 100ms
```

Build concluído com sucesso.

### Servidor de desenvolvimento

Comando:

```bash
npm run dev
```

Resultado esperado:

```text
VITE v8.4.0 ready

Local: http://localhost:5173/
```

A validação manual deve verificar:

- Aplicação renderizada corretamente.
- Ausência de erros no console do navegador.
- Comunicação com o backend quando disponível.
- Responsividade da interface.

---

## 📚 Documentação e referências

### Frontend

- [React](https://react.dev/)
- [Vite](https://vite.dev/guide/)
- [TypeScript](https://www.typescriptlang.org/docs/)
- [ESLint](https://eslint.org/docs/latest/)
- [Prettier](https://prettier.io/docs/)

### Backend

- [Python](https://docs.python.org/3/)
- [FastAPI](https://fastapi.tiangolo.com/)
- [Uvicorn](https://www.uvicorn.org/)
- [Pydantic](https://docs.pydantic.dev/)

### DevOps e DevSecOps

- [Git](https://git-scm.com/doc)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [Docker](https://docs.docker.com/)
- [GitHub Actions](https://docs.github.com/en/actions)
- [Gitleaks](https://github.com/gitleaks/gitleaks)
- [Semgrep](https://semgrep.dev/)
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [OWASP ZAP](https://www.zaproxy.org/)
- [Dependabot](https://docs.github.com/en/code-security/dependabot)

---

## 🎯 Objetivo final

Entregar uma plataforma capaz de:

- Receber solicitações de infraestrutura em linguagem natural.
- Interpretar solicitações utilizando Inteligência Artificial.
- Apresentar planos de execução para aprovação.
- Provisionar e configurar infraestrutura.
- Integrar ferramentas como Ansible e Terraform.
- Acompanhar status e logs das automações.
- Aplicar controles de segurança e rastreabilidade.

---

**Projeto:** Aponti DevOps — Infrastructure Assistant  
**Repositório:** aponti-devops-19-projeto  
**Arquitetura:** Monorepo  
**Frontend:** React + Vite  
**Linguagem frontend atual:** JavaScript / JSX  
**Backend planejado:** Python + FastAPI  
**Metodologia:** DevOps / DevSecOps