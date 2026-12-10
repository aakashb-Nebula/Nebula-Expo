"""Application configuration module using Pydantic Settings."""
from pathlib import Path
from typing import Optional
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Base backend directory
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Application settings loaded from environment and .env file."""

    # Application
    APP_NAME: str = "Nebula Intelligence Evolution"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = Field(default="development", description="Environment: development, staging, production")
    LOG_LEVEL: str = Field(default="INFO", description="Logging level")
    APP_HOST: str = Field(default="0.0.0.0", description="FastAPI host")
    APP_PORT: int = Field(default=8000, description="FastAPI port")
    # Browser origins allowed to call the API directly. The kiosk itself goes through the Vite proxy (same origin), so
    # only local development and preview addresses are listed; add others comma-separated in .env when needed.
    CORS_ORIGINS: str = Field(
        # final round: no laptop IP here: any private-network address or the laptop's name on the app ports is allowed
        # by app.main._LAN_ORIGIN_REGEX, so a network change needs no edit (was 192.168.242.11 / 192.168.11.243)
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        description="Comma-separated origins allowed by CORS",
    )

    # Google Gemini API
    GEMINI_API_KEY: Optional[str] = Field(default=None, description="Google Gemini API key")
    DEEPGRAM_API_KEY: Optional[str] = Field(default=None, description="Deepgram API key (online voice, Nova-3 streaming; optional)")
    GEMINI_MODEL: str = Field(default="gemini-2.5-flash", description="Default Gemini model")

    # Visitor film timing (seconds). Round 14: seven independent screens, about 180 s (approved): the laptop plays the
    # welcome + Phase 0 (8 + 18 s, one scene), display PC1 plays Phase 1 (19 s), Phases 2-6 each play on their own
    # display PC (PC2-PC6, 27 s each). Every timer (film conductor, captions, multi-screen clocks) is derived from these;
    # inside a stage the narration sets when each caption beat begins.
    FILM_WELCOME_SECONDS: float = Field(default=8.0, description="Welcome (opening of stage 1)")
    FILM_PHASE0_SECONDS: float = Field(default=18.0, description="Phase 0 (stage 1; laptop)")
    FILM_PHASE1_SECONDS: float = Field(default=19.0, description="Phase 1 (stage 1; display PC1)")
    FILM_DISPLAY_PHASE_SECONDS: float = Field(default=27.0, description="Each of Phases 2-6 (PC2-PC6)")
    # Presentation narration (Round 12): every caption of the visitor presentation is also spoken, at its own start
    # time, by the exhibition's Kokoro narrator. The voice is never replaced by another one: when a clip cannot be made
    # or played, that caption is shown without sound. The timings above are unchanged by it.
    FILM_NARRATION: bool = Field(default=True, description="Speak the presentation captions (Kokoro)")
    FILM_NARRATION_VOICE: str = Field(default="af_sarah", description="Kokoro voice of the presentation narration")

    # Tunnel ball game: the show controller of the five robot-held monitors (PC1-PC5 = M1-M5), for example
    # ws://127.0.0.1:8787/tunnel/ws. Set: a phase on PC1-PC5 starts when the team member presses Bring down and the
    # robot has brought the monitor down. Empty (default): those stations start by themselves, as before.
    TUNNEL_CONTROLLER_URL: str = Field(default="", description="Tunnel show controller WebSocket URL (empty: no robots)")
    TUNNEL_PHASE_SECONDS: float = Field(default=27.0, description="How long a robot stays in its cabin for a visitor's phase (Phases 1-5 with robots)")
    TUNNEL_AUTO_CALL: bool = Field(default=True, description="Call the robot as soon as a visitor reaches its station (no Bring down button)")
    PHASE6_ON_LAPTOP: bool = Field(default=True, description="Phase 6 plays on the laptop page (where Phase 0 plays): no TV 2 needed")
    FEEDBACK_TIMEOUT_SECONDS: float = Field(default=60.0, description="An unanswered contact form after Phase 6 closes by itself after this many seconds (0: never)")
    # Phase Zero on a screen that is NOT this PC (a TV or tablet that opens http://<this PC>:5173/): normally only this PC
    # itself may start a visitor's Phase 0. "lan": any device on the private network may; or the device addresses,
    # comma-separated ("192.168.10.55"); empty (default): only this PC, as before. Set by start/Master.bat.
    PHASE0_REMOTE: str = Field(default="", description="Devices that may run the Phase Zero page: empty (this PC only), lan, or addresses")

    # Supabase Credentials
    SUPABASE_URL: Optional[str] = Field(default=None, description="Supabase Project URL")
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = Field(default=None, description="Supabase Service Role Key")

    # Storage Paths
    STORAGE_SOURCE_DOCUMENTS_DIR: Path = Field(
        default=BACKEND_DIR / "storage" / "source_documents",
        description="Path for raw source documents (HTML, master company list)"
    )
    STORAGE_PROCESSED_DIR: Path = Field(
        default=BACKEND_DIR / "storage" / "processed",
        description="Path for processed artifacts"
    )
    LOGS_DIR: Path = Field(
        default=BACKEND_DIR / "logs",
        description="Path for application logs"
    )

    @field_validator("STORAGE_SOURCE_DOCUMENTS_DIR", "STORAGE_PROCESSED_DIR", "LOGS_DIR", mode="after")
    @classmethod
    def resolve_relative_paths(cls, v: Path) -> Path:
        """Ensure paths resolve relative to BACKEND_DIR when provided as relative strings."""
        if not v.is_absolute():
            return (BACKEND_DIR / v).resolve()
        return v

    model_config = SettingsConfigDict(
        env_file=(
            str(BACKEND_DIR / ".env"),
            str(BACKEND_DIR.parent / ".env")
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_gemini_configured(self) -> bool:
        """Check if Gemini API Key is configured and non-empty."""
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip() and not self.GEMINI_API_KEY.startswith("your_"))

    @property
    def is_supabase_configured(self) -> bool:
        """Check if Supabase credentials are configured and non-empty."""
        has_url = bool(self.SUPABASE_URL and self.SUPABASE_URL.strip() and not self.SUPABASE_URL.startswith("https://your-"))
        has_key = bool(self.SUPABASE_SERVICE_ROLE_KEY and self.SUPABASE_SERVICE_ROLE_KEY.strip() and not self.SUPABASE_SERVICE_ROLE_KEY.startswith("your_"))
        return has_url and has_key

    def get_masked_gemini_key(self) -> str:
        """Return safe masked representation of the Gemini API key."""
        if not self.GEMINI_API_KEY:
            return "NOT_CONFIGURED"
        clean = self.GEMINI_API_KEY.strip()
        if len(clean) <= 8:
            return "***"
        return f"{clean[:4]}...{clean[-4:]}"

    def get_masked_supabase_key(self) -> str:
        """Return safe masked representation of the Supabase Service Role key."""
        if not self.SUPABASE_SERVICE_ROLE_KEY:
            return "NOT_CONFIGURED"
        clean = self.SUPABASE_SERVICE_ROLE_KEY.strip()
        if len(clean) <= 8:
            return "***"
        return f"{clean[:4]}...{clean[-4:]}"


settings = Settings()

# Ensure directories exist
settings.STORAGE_SOURCE_DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True)
settings.STORAGE_PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
settings.LOGS_DIR.mkdir(parents=True, exist_ok=True)
