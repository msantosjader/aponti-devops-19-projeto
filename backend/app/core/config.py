from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Configurações da aplicação carregadas de variáveis de ambiente (.env)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Trilho API"
    environment: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"
    cookbooks_dir: Path = BACKEND_ROOT / "cookbooks"
    db_path: Path = BACKEND_ROOT / "trilho.db"
    encryption_key_path: Path = BACKEND_ROOT / ".trilho.key"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
