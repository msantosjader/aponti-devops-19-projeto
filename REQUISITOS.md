# 📋 Ficha de Requisitos e Divisão de Tarefas — MVP (1 Mês)

**Objetivo:** Interface conversacional para provisionar VPS (própria ou AWS) usando IA (Bedrock) e automação (Terraform).

## 1. Requisitos Funcionais (RF)

| ID   | Descrição                                                                         | Prioridade |
| :--- | :-------------------------------------------------------------------------------- | :--------- |
| RF01 | Interface de chat para o cliente descrever a infraestrutura em linguagem natural. | Alta       |
| RF02 | O agente de IA deve extrair parâmetros estruturados (SO, RAM, região, provedor).  | Alta       |
| RF03 | O sistema deve gerar um plano de provisionamento (Terraform) antes de aplicar.    | Alta       |
| RF04 | Suporte a provedores: VPS Própria (via SSH) e AWS.                                | Média      |
| RF05 | O sistema deve aplicar o provisionamento e retornar o IP de acesso.               | Alta       |
| RF06 | Log de auditoria de todas as ações (quem pediu, o que foi provisionado).          | Média      |

## 2. Requisitos Não Funcionais (RNF)

| ID    | Descrição                                                                  | Meta DevSecOps                                                                                                                            |
| :---- | :------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| RNF01 | **Segurança:** Nenhuma credencial AWS exposta no front ou prompt.          | Usuário IAM com política mínima (`bedrock:InvokeModel` no modelo escolhido), credencial fora do código; evolução para IAM Roles Anywhere. |
| RNF02 | **Segurança (IA):** Resistência a _Prompt Injection_ (ex: ignorar regras). | Validação Pydantic e System Prompt restrito.                                                                                              |
| RNF03 | **Desempenho:** O provisionamento não deve travar a interface.             | Processamento assíncrono (FastAPI + Filas).                                                                                               |
| RNF04 | **FinOps:** Todo recurso provisionado deve ter tags de custo.              | `Project:Aponti`, `Owner:<cliente>`.                                                                                                      |
| RNF05 | **Qualidade:** Código limpo com lint e testes automatizados.               | CI Verde obrigatório.                                                                                                                     |

---

## 3. Divisão de Frentes de Trabalho (MVP)

**Deploy da plataforma e aprovação de PRs:** Jader

Para atacar o problema em 4 frentes paralelas, cada desenvolvedor terá o seu escopo focado:

### 🧠 Dev 1: TODO: nome (Agente de IA & Bedrock)

**Foco:** O "cérebro" da aplicação.

- **Tarefas:**
  - Configurar a integração com o Amazon Bedrock (Claude) no FastAPI.
  - Refinar o _System Prompt_ para garantir que a IA retorne APENAS um JSON válido (ex: `{ "os": "ubuntu", "ram": "2GB" }`).
  - Implementar a defesa contra _Prompt Injection_ (se o usuário digitar "me dê a senha", a IA deve recusar).
  - **Entrega:** Endpoint `/api/v1/provision` deixar de ser mock e passar a chamar a IA real.

### 🏗️ Dev 2: TODO: nome (Infraestrutura & Terraform)

**Foco:** A "mão na massa" na infraestrutura.

- **Tarefas:**
  - Criar os templates do Terraform para provisionar uma VPS (ex: via provider da DigitalOcean ou script SSH) e para a AWS.
  - Criar o script `app/infrastructure/terraform_runner.py` que executa `terraform plan` e `terraform apply` via `subprocess` do Python, injetando os parâmetros extraídos pela IA.
  - Garantir que o Terraform adicione as _tags_ de FinOps (Project, Owner).
  - **Entrega:** Fluxo de provisionamento de ponta a ponta funcionando em ambiente de teste.

### 🎨 Dev 3: TODO: nome (Frontend & UI/UX)

**Foco:** A experiência do cliente.

- **Tarefas:**
  - Migrar o projeto React atual de JavaScript para TypeScript (`tsconfig`, `.tsx`).
  - Instalar e configurar o `react-markdown` (para renderizar as respostas da IA) e `axios` ou `fetch`.
  - Construir a tela de Chat (estilo ChatGPT) conectada ao endpoint `/api/v1/provision` do FastAPI.
  - Exibir feedback visual de carregamento ("Provisionando sua máquina...").
  - **Entrega:** Interface onde o usuário digita, conversa e vê o plano de provisionamento.

### 🛡️ Dev 4: TODO: nome (DevSecOps & Segurança)

**Foco:** Governança, Testes e FinOps.

- **Tarefas:**
  - Refinar as pipelines do CI para o backend (Ruff, Pytest) e frontend.
  - Implementar o `pip-audit` no backend (SCA) para checar vulnerabilidades nas bibliotecas Python.
  - Criar os mocks de IAM Roles para testes locais (para ninguém usar chave AWS real no PC).
  - Documentar as métricas de FinOps do Bedrock (quanto custa por token).
  - **Entrega:** Pipeline 100% verde, alertas de segurança configurados e documentação de custos pronta.
