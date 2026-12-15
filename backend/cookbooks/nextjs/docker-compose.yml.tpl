services:
  ${app_name}:
    image: ghcr.io/${repo_full_name}:${image_tag}
    container_name: ${app_name}
    restart: unless-stopped
    ports:
      - "${port}:${port}"
    env_file:
      - .env
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:${port}${healthcheck_path}"]
      interval: 30s
      timeout: 5s
      retries: 3
