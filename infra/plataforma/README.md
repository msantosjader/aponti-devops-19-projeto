# Colocar a plataforma em produção

Sobe o painel, a API e o PostgreSQL em uma VPS com Docker Compose. O Nginx da VPS atende a internet com HTTPS e repassa para o painel, que só escuta em `127.0.0.1`.

## Antes de começar

- Uma VPS Ubuntu 24.04 preparada com [`infra/terraform`](../terraform/README.md). Prefira uma só para a plataforma: ela guarda o acesso a todas as outras.
- Um domínio para o painel, com o DNS apontando para essa VPS.
- Um servidor de e-mail (SMTP) com STARTTLS. O login é só por e-mail.

## Instalar

Como `root` na VPS:

1. Baixe o projeto e crie o `.env` com senhas e chaves novas:

   ```bash
   git clone https://github.com/msantosjader/aponti-devops-19-projeto.git /opt/aponti
   cd /opt/aponti/infra/plataforma
   ./gerar-chaves.sh
   ```

2. Preencha no `.env` o domínio, o admin e o SMTP.

3. **Guarde a `ENCRYPTION_KEY` fora da VPS**, em um gerenciador de senhas. Sem ela, nenhum backup recupera as chaves SSH, o token do GitHub e as variáveis secretas.

4. Suba e publique o domínio com HTTPS, usando os valores de `PANEL_DOMAIN` e `PANEL_PORT`:

   ```bash
   docker compose up -d --build --wait
   aponti-site publish plataforma painel.example.com 8088
   ```

5. Abra o painel e entre com o e-mail do admin.

## Backup

Crie a pasta e agende um backup por dia, às 3h:

```bash
install -d -m 0700 /var/backups/aponti
echo '0 3 * * * root /opt/aponti/infra/plataforma/backup.sh 2>&1 | logger -t aponti-backup' >/etc/cron.d/aponti-backup
/opt/aponti/infra/plataforma/backup.sh
```

O último comando faz o primeiro backup na hora. Cada arquivo é conferido ao ser criado e fica guardado por 14 dias (`BACKUP_DAYS`). Para ver as execuções: `journalctl -t aponti-backup`.

**Copie os arquivos para fora da VPS**, por exemplo a partir de outra máquina. Se a VPS for perdida, os backups dela vão junto:

```bash
rsync -a root@painel.example.com:/var/backups/aponti/ ./backups-aponti/
```

A chave não vai no backup. Mantenha os dois em lugares diferentes: juntos, eles abrem todos os segredos.

## Restaurar

```bash
./restore.sh /var/backups/aponti/aponti-AAAAMMDD-HHMMSS-chave-XXXX.dump
```

O `.env` precisa ter a mesma `ENCRYPTION_KEY` de quando o backup foi feito; o script confere. O banco atual não é apagado, só muda de nome. Em uma VPS nova, siga a instalação, coloque a chave guardada no `.env` antes de subir e depois restaure.

## Atualizar

```bash
./backup.sh
git pull
docker compose up -d --build --wait
```

O painel fica alguns segundos fora do ar. Se houver um deploy em andamento, a API espera ele terminar, por até 15 minutos. Para voltar a uma versão anterior, use `git checkout <commit>`, suba de novo e, se o banco mudou entre as versões, restaure o backup.

## Bom saber

- **Um só processo:** não aumente o número de workers nem de cópias da API. Ao iniciar, ela marca como falhos os deploys em andamento.
- **Senha do banco:** só vale na criação. Mudar `POSTGRES_PASSWORD` depois impede a API de conectar.
- **Logs:** `docker compose logs api`.
- **`docker compose down -v` apaga o banco.** Sem o `-v`, os dados ficam.
- **Testar tudo:** `./testar.sh` sobe uma cópia descartável e confere partida, backup e restauração. Só roda onde não há `.env`. O CI o executa a cada mudança.
