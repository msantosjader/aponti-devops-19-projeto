# Preparar uma VPS

Prepara uma VPS **Ubuntu 24.04 que já existe**, em qualquer provedor, para receber deploys da plataforma. Instala Docker, Docker Compose, Nginx e Certbot, configura o firewall (UFW) e cria o usuário `deploy`. Não cria servidores nem gera custos.

## Antes de começar

- **OpenTofu** 1.6 ou mais novo (adotado no projeto por licença open source MPL-2.0; Terraform 1.4+ também é compatível).
- Acesso SSH à VPS por chave, como `root` ou com um usuário que use `sudo` sem senha.

> **VPS já em uso?** O firewall passa a bloquear tudo, exceto SSH, 80 e 443. Se algum serviço usa outra porta, libere-a antes com `ufw allow <porta>/tcp`.

## Como usar

1. Crie um par de chaves só para a plataforma, sem senha:

   ```bash
   ssh-keygen -t ed25519 -N '' -C plataforma -f ~/.ssh/aponti_deploy
   ```

2. Preencha as variáveis. Em `deploy_public_key`, cole o conteúdo de `~/.ssh/aponti_deploy.pub`:

   ```bash
   cd infra/terraform
   cp terraform.tfvars.example terraform.tfvars
   ```

3. Aplique:

   ```bash
   tofu init
   tofu apply
   ```

4. Cadastre a VPS no painel com os dados que aparecem em `server_registration` e a chave **privada** (`~/.ssh/aponti_deploy`). Depois, use o teste de conexão.

## Bom saber

- **Repetir é seguro.** Com o bootstrap concluído, `tofu apply` só executa de novo se o script ou as variáveis mudarem. Para forçar: `tofu apply -replace=terraform_data.bootstrap`.
- **Várias VPS:** use um workspace e um arquivo de variáveis para cada uma, por exemplo `tofu workspace new vps-02` e `tofu apply -var-file=vps-02.tfvars`.
- **`tofu destroy` não desfaz nada na VPS.** Só apaga o registro local.
- **Usuário `deploy`:** quem está no grupo `docker` tem, na prática, poder de administrador na VPS. Guarde a chave privada com esse cuidado.
- **Portas de containers:** o Docker ignora o UFW em portas publicadas para fora. A plataforma só publica em `127.0.0.1`; faça o mesmo se subir containers manualmente.
- **Acesso por rede privada `172.17.x.x`:** o Docker usa essa faixa por padrão, e a conexão cai quando ele é instalado. Nesse caso, defina antes outra faixa (`bip`) em `/etc/docker/daemon.json`.
- **Domínio e HTTPS:** a plataforma publica o domínio a cada deploy, com certificado do Let's Encrypt renovado automaticamente. Antes, crie no seu DNS um registro `A` apontando para a VPS (e `AAAA`, só se ela tiver IPv6) e libere as portas 80 e 443 no provedor. Usar a plataforma implica aceitar os [termos do Let's Encrypt](https://letsencrypt.org/repository/).
- **VPS preparada antes desta versão:** rode `tofu apply` de novo para instalar o comando `aponti-site`, que publica os domínios.
