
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

