from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./horario_gvt.db"
    school_days: list[str] = ["segunda", "terca", "quarta", "quinta", "sexta"]
    lessons_per_day: int = 9
    SECRET_KEY: str = "seu-secret-key-aqui-mude-em-producao"
    frontend_url: str = "http://127.0.0.1:5173"
    extra_cors_origins: str = ""
    backup_dir: str = ""

    @property
    def cors_origins(self) -> list[str]:
        origins = [
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            self.frontend_url,
        ]
        if self.extra_cors_origins:
            origins.extend(origin.strip() for origin in self.extra_cors_origins.split(",") if origin.strip())
        return list(dict.fromkeys(origins))

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
