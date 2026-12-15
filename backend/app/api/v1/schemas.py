from pydantic import BaseModel, Field

# --- Servidores (VPS) ---


class ServerCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    host: str = Field(..., min_length=3, max_length=255)
    port: int = Field(default=22, ge=1, le=65535)
    ssh_user: str = Field(..., min_length=1, max_length=64)
    ssh_key: str = Field(..., min_length=10, description="Chave privada SSH (nunca retornada).")


class ServerResponse(BaseModel):
    id: str
    name: str
    host: str
    port: int
    ssh_user: str
    has_ssh_key: bool
    status: str
    last_checked_at: str | None = None
    created_at: str


class ServerTestResponse(BaseModel):
    server_id: str
    status: str
    message: str
    last_checked_at: str


class FreePortResponse(BaseModel):
    server_id: str
    preferred: int
    suggested_port: int
    used_ports: list[int]


# --- Cookbooks ---


class CookbookFileDef(BaseModel):
    template: str
    output: str
    purpose: str


class CookbookResponse(BaseModel):
    id: str
    name: str
    stack: str
    description: str
    default_port: int
    default_healthcheck_path: str
    default_runtime_version: str
    files: list[CookbookFileDef]


class CookbookPreviewRequest(BaseModel):
    app_name: str = Field(..., pattern=r"^[a-z0-9][a-z0-9-]{1,48}$")
    repo_full_name: str = Field(..., pattern=r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
    branch: str = Field(default="main", min_length=1, max_length=100)
    port: int | None = Field(default=None, ge=1, le=65535)
    healthcheck_path: str | None = Field(default=None, pattern=r"^/.*")
    runtime_version: str | None = Field(default=None, min_length=1, max_length=20)
    image_tag: str = Field(default="latest", min_length=1, max_length=80)


class RenderedFile(BaseModel):
    output: str
    purpose: str
    content: str


class CookbookPreviewResponse(BaseModel):
    cookbook_id: str
    files: list[RenderedFile]


class CookbookFileInput(BaseModel):
    output: str = Field(..., min_length=1, max_length=120)
    purpose: str = Field(default="Arquivo gerado pelo cookbook.", max_length=200)
    content: str = Field(..., min_length=1)


class CookbookCreateRequest(BaseModel):
    id: str = Field(..., pattern=r"^[a-z0-9][a-z0-9-]{1,48}$")
    name: str = Field(..., min_length=2, max_length=80)
    stack: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="Cookbook customizado criado pelo Trilho.", max_length=300)
    default_port: int = Field(default=8000, ge=1, le=65535)
    default_healthcheck_path: str = Field(default="/health", pattern=r"^/.*")
    default_runtime_version: str = Field(default="latest", min_length=1, max_length=20)
    files: list[CookbookFileInput] = Field(..., min_length=1)


# --- Aplicações e Deploys ---


class AppCreate(BaseModel):
    name: str = Field(..., pattern=r"^[a-z0-9][a-z0-9-]{1,48}$")
    repo_full_name: str = Field(..., pattern=r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
    branch: str = Field(default="main", min_length=1, max_length=100)
    cookbook_id: str = Field(..., min_length=2, max_length=60)
    server_id: str = Field(..., min_length=2, max_length=64)
    port: int | None = Field(default=None, ge=1, le=65535)
    healthcheck_path: str | None = Field(default=None, pattern=r"^/.*")


class EnvItemMeta(BaseModel):
    key: str
    kind: str


class AppResponse(BaseModel):
    id: str
    name: str
    repo_full_name: str
    branch: str
    cookbook_id: str
    server_id: str
    port: int
    healthcheck_path: str
    active_tag: str | None = None
    status: str
    env_keys: list[str]
    env_items: list[EnvItemMeta] = Field(default_factory=list)
    created_at: str


class AppEnvUpdate(BaseModel):
    env_vars: dict[str, str] = Field(default_factory=dict)
    kinds: dict[str, str] = Field(default_factory=dict)


class WebhookTokenResponse(BaseModel):
    app_id: str
    webhook_token: str


class DeployRequest(BaseModel):
    image_tag: str | None = Field(default=None, max_length=80)


class DeploymentResponse(BaseModel):
    id: str
    app_id: str
    image_tag: str
    action: str
    status: str
    healthcheck_http: int
    created_at: str


class AppLogsResponse(BaseModel):
    app_id: str
    lines: list[str]


# --- GitHub ---


class GitHubConnectRequest(BaseModel):
    token: str = Field(..., min_length=10, max_length=255)


class GitHubStatusResponse(BaseModel):
    connected: bool
    login: str | None = None
    connected_at: str | None = None


class GitHubRepoResponse(BaseModel):
    full_name: str
    default_branch: str
    private: bool


class PrepareRepoResponse(BaseModel):
    app_id: str
    pr_number: int
    pr_url: str
    branch: str
    files_count: int


class RepoAnalysisResponse(BaseModel):
    repo_full_name: str
    branch: str
    detected_stack: str
    suggested_cookbook: str | None = None
    existing_files: list[str]
    suggested_env_keys: list[str] = Field(default_factory=list)
    warnings: list[str]
