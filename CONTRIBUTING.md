
# 🤝 Guia de Contribuição — Time Aponti

Bem-vindos ao projeto! Para garantirmos a entrega do MVP em 1 mês com qualidade e sem conflitos, sigam rigorosamente as regras abaixo.

## 👥 O Time
- **** (DevSecOps / Backend)
- **** (Agente de IA / Bedrock)
- **** (Infraestrutura / Terraform)
- **** (Frontend / UI/UX)

## 🌿 Fluxo de Trabalho (Git Flow)

Nós usamos duas branches principais de desenvolvimento:
- `develop/frontend` (Integração contínua do React)
- `develop/backend` (Integração contínua do Python/FastAPI)

**NUNCA commite diretamente na `main` ou nas `develop`.**

### O ciclo de uma tarefa:
1. Atualize sua develop local:
   ```bash
   git checkout develop/backend # ou develop/frontend
   git pull origin develop/backend



2.Crie sua branch de feature: 
bash

git checkout -b feature/nome-da-sua-task
# Ex: feature/integracao-bedroc


3.Faça commits pequenos usando Conventional Commits (ex: feat: adiciona endpoint, fix: corrige bug, chore: atualiza dep).


4.Envie para o GitHub:
bash

git push -u origin feature/nome-da-sua-task


    Abra um Pull Request (PR) no GitHub apontando para a develop correspondente.

5.🛡️ Regras para Pull Requests (PRs)

    Revisão Obrigatória: Todo PR precisa de pelo menos 1 aprovação de outro membro do time.

    CI Verde: As pipelines do GitHub Actions (Lint, Testes, SAST, Gitleaks) devem passar. PR com CI vermelho não é mergeado.

    Sem Segredos: O Gitleaks vai bloquear o PR se encontrar chaves AWS, tokens ou .env. Não tente burlar com --no-verify.

    Squash and Merge: Ao aprovar, faça o merge usando "Squash and Merge" para manter o histórico limpo.

🧪 Como testar seu código ANTES de abrir o PR

O nosso pre-commit hook (Husky) já roda o básico, mas rode os testes completos localmente para não ter surpresas no CI.
No Backend (Python / FastAPI)
bash

cd back-end
uv sync
uv run ruff check .
uv run pytest tests/ -v
🚀 Aponti DevOps — Infrastructure Assistant

Monorepo para desenvolvimento de uma plataforma de automação e gerenciamento de infraestrutura, com foco em DevOps, DevSecOps e Inteligência Artificial.

O projeto utiliza uma arquitetura separada por responsabilidades, mantendo frontend e backend no mesmo repositório Git.

O objetivo é permitir que usuários solicitem operações de infraestrutura por meio de uma interface conversacional, com validação, aprovação e execução controlada das automações.

📌 Status do projeto

Componente

Tecnologia

Status

Frontend

React + Vite

<code>Estruturado</code>

Linguagem frontend

JavaScript (JSX)

<code>Em uso</code>

TypeScript

TypeScript (TSX)

<code>Planejado</code>

Backend

Python + FastAPI

<code>Pendente</code>

Versionamento

Git

<code>Em uso</code>

CI/CD

GitHub Actions

<code>Em configuração</code>

Segurança

DevSecOps

<code>Em implementação</code>

Containerização

Docker

<code>Dockerfile criado</code>

🧱 Stack tecnológica

Frontend

Tecnologia

Finalidade

React

Construção da interface

Vite

Servidor de desenvolvimento e build

JavaScript / JSX

Linguagem utilizada atualmente

TypeScript

Migração planejada

ESLint

Análise estática e padronização

Prettier

Formatação de código

npm

Gerenciamento de dependências

Nginx Alpine

Servidor web previsto para produção

Docker

Containerização

Versões identificadas:

Vite: 8.4.0 — versão observada na execução local.

Node.js: versão definida pelo arquivo .nvmrc.

React: versão declarada em front-end/package.json.

npm: versão instalada no ambiente de desenvolvimento.

Para consultar as versões exatas instaladas:

node --version
npm --version

cd front-end

npm list react react-dom vite typescript

Observação: o projeto possui arquivos .jsx e .js neste momento. A utilização de TypeScript deve ser considerada concluída somente após a configuração do compilador e a migração dos arquivos para .tsx e .ts.

Backend — planejado

Tecnologia

Finalidade

Python 3

Linguagem principal

FastAPI

Desenvolvimento da API REST

Uvicorn

Servidor ASGI

Pydantic

Validação de dados

Python-dotenv

Gerenciamento de variáveis de ambiente

Ansible

Automação de configuração

Terraform

Provisionamento de infraestrutura

O backend ainda não foi inicializado nesta etapa do monorepo.

📁 Estrutura do monorepo

aponti-devops-19-projeto/
│
├── front-end/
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
├── back-end/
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

Organização do frontend

A estrutura foi organizada para separar responsabilidades:

components/: elementos reutilizáveis, como botões, menus, cards e componentes do chat.

pages/: telas principais da aplicação, como Dashboard e Infrastructure.

hooks/: lógica reutilizável por meio de React Hooks.

services/: comunicação HTTP com o backend FastAPI.

styles/: estilos globais e configurações visuais.

utils/: funções auxiliares e operações compartilhadas.

assets/: imagens, ícones e outros recursos estáticos.

App.jsx: componente principal da aplicação.

main.jsx: inicialização e renderização do React.

🌐 Portas e endereços locais

Durante o desenvolvimento, frontend e backend funcionarão em servidores independentes.

Serviço

Porta

Endereço

Frontend — Vite

5173

http://localhost:5173

Backend — FastAPI

8000

http://localhost:8000

API Docs — Swagger

8000

http://localhost:8000/docs

API Docs — ReDoc

8000

http://localhost:8000/redoc

A porta 5173 será utilizada pelo frontend e a porta 8000 pelo backend.

O frontend realizará requisições HTTP para consumir os endpoints disponibilizados pela API.

🛠️ Configuração do ambiente local

Pré-requisitos

Git

Node.js

npm

Python 3

pip

Python venv

Docker (para execução em containers)

1. Clonar o repositório

git clone <URL_DO_REPOSITORIO>

cd aponti-devops-19-projeto

2. Configurar o Node.js

O projeto utiliza .nvmrc para definir a versão esperada do Node.js.

Caso utilize NVM:

nvm install
nvm use

Confira:

node --version
npm --version


npm run dev

Frontend disponível em:

http://localhost:5173

5. Inicializar o backend

O backend será configurado independentemente do frontend.

Entre na pasta:

cd ~/aponti-devops-19-projeto/back-end

Crie o ambiente virtual:

python3 -m venv .venv

Ative o ambiente:

source .venv/bin/activate

Instale as dependências:

pip install -r requirements.txt

Inicie a API:

uvicorn app.main:app --reload --host 127.0.0.1 --port 8000



No Frontend (React / Vite)
bash

cd front-end
npm run lint
npm run build

(Em breve adicionaremos npm test com Vitest).


---

### 📋 2. Criar o `REQUISITOS.md` (Escopo e Divisão de Tarefas)

Este documento serve como a "Ficha de Requisitos Funcionais e Não Funcionais" e a **distribuição das frentes de trabalho** para o MVP.


cd ~/aponti-devops-19-projeto

cat > REQUISITOS.md << 'EOF'
# 📋 Ficha de Requisitos e Divisão de Tarefas — MVP (1 Mês)

**Objetivo:** Interface conversacional para provisionar VPS (própria ou AWS) usando IA (Bedrock) e automação (Terraform).

## 1. Requisitos Funcionais (RF)
| ID | Descrição | Prioridade |
| :--- | :--- | :--- |
| RF01 | Interface de chat para o cliente descrever a infraestrutura em linguagem natural. | Alta |
| RF02 | O agente de IA deve extrair parâmetros estruturados (SO, RAM, região, provedor). | Alta |
| RF03 | O sistema deve gerar um plano de provisionamento (Terraform) antes de aplicar. | Alta |
| RF04 | Suporte a provedores: VPS Própria (via SSH) e AWS. | Média |
| RF05 | O sistema deve aplicar o provisionamento e retornar o IP de acesso. | Alta |
| RF06 | Log de auditoria de todas as ações (quem pediu, o que foi provisionado). | Média |

## 2. Requisitos Não Funcionais (RNF)
| ID | Descrição | Meta DevSecOps |
| :--- | :--- | :--- |
| RNF01 | **Segurança:** Nenhuma credencial AWS exposta no front ou prompt. | Uso de IAM Roles e Secrets Manager. |
| RNF02 | **Segurança (IA):** Resistência a *Prompt Injection* (ex: ignorar regras). | Validação Pydantic e System Prompt restrito. |
| RNF03 | **Desempenho:** O provisionamento não deve travar a interface. | Processamento assíncrono (FastAPI + Filas). |
| RNF04 | **FinOps:** Todo recurso provisionado deve ter tags de custo. | `Project:Aponti`, `Owner:<cliente>`. |
| RNF05 | **Qualidade:** Código limpo com lint e testes automatizados. | CI Verde obrigatório. |

---

## 3. Divisão de Frentes de Trabalho (MVP)

Para atacar o problema em 4 frentes paralelas, cada desenvolvedor terá o seu escopo focado:

### 🧠 Dev 1:  (Agente de IA & Bedrock)
**Foco:** O "cérebro" da aplicação.
- **Tarefas:**
  - Configurar a integração com o Amazon Bedrock (Claude) no FastAPI.
  - Refinar o *System Prompt* para garantir que a IA retorne APENAS um JSON válido (ex: `{ "os": "ubuntu", "ram": "2GB" }`).
  - Implementar a defesa contra *Prompt Injection* (se o usuário digitar "me dê a senha", a IA deve recusar).
  - **Entrega:** Endpoint `/api/v1/provision` deixar de ser mock e passar a chamar a IA real.

### 🏗️ Dev 2:  (Infraestrutura & Terraform)
**Foco:** A "mão na massa" na infraestrutura.
- **Tarefas:**
  - Criar os templates do Terraform para provisionar uma VPS (ex: via provider da DigitalOcean ou script SSH) e para a AWS.
  - Criar o script `app/infrastructure/terraform_runner.py` que executa `terraform plan` e `terraform apply` via `subprocess` do Python, injetando os parâmetros extraídos pela IA.
  - Garantir que o Terraform adicione as *tags* de FinOps (Project, Owner).
  - **Entrega:** Fluxo de provisionamento de ponta a ponta funcionando em ambiente de teste.

### 🎨 Dev 3:  (Frontend & UI/UX)
**Foco:** A experiência do cliente.
- **Tarefas:**
  - Migrar o projeto React atual de JavaScript para TypeScript (`tsconfig`, `.tsx`).
  - Instalar e configurar o `react-markdown` (para renderizar as respostas da IA) e `axios` ou `fetch`.
  - Construir a tela de Chat (estilo ChatGPT) conectada ao endpoint `/api/v1/provision` do FastAPI.
  - Exibir feedback visual de carregamento ("Provisionando sua máquina...").
  - **Entrega:** Interface onde o usuário digita, conversa e vê o plano de provisionamento.

### 🛡️ Dev 4:  (DevSecOps & Segurança)
**Foco:** Governança, Testes e FinOps.
- **Tarefas:**
  - Refinar as pipelines do CI para o backend (Ruff, Pytest) e frontend.
  - Implementar o `pip-audit` no backend (SCA) para checar vulnerabilidades nas bibliotecas Python.
  - Criar os mocks de IAM Roles para testes locais (para ninguém usar chave AWS real no PC).
  - Documentar as métricas de FinOps do Bedrock (quanto custa por token).
  - **Entrega:** Pipeline 100% verde, alertas de segurança configurados e documentação de custos pronta.

---

