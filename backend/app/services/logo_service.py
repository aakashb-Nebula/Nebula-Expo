"""Logo discovery, validation, hashing, and Supabase storage service."""
import hashlib
import io
import mimetypes
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
import httpx
from app.core.logging import get_logger
from app.database.supabase import supabase_manager

logger = get_logger("services.logo_service")

# Allowed MIME types and max size (5MB)
ALLOWED_MIME_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/gif": ".gif",
    "image/x-icon": ".ico",
    "image/vnd.microsoft.icon": ".ico",
}
MAX_IMAGE_SIZE = 5 * 1024 * 1024  # 5 MB


class LogoService:
    """Discovers, validates, and uploads official company logos to Supabase Storage."""

    def __init__(self) -> None:
        self.supabase = supabase_manager
        self.bucket_name = "company-logos"

    @staticmethod
    def calculate_image_hash(data: bytes) -> str:
        """Compute SHA-256 hash of image data."""
        return hashlib.sha256(data).hexdigest()

    def discover_logo_candidates(self, base_url: str, html_content: str) -> List[str]:
        """Discover candidate logo URLs from HTML markup."""
        soup = BeautifulSoup(html_content, "html.parser")
        candidates = []

        # 1. Look for explicit logo classes/ids/attributes in <img> tags
        for img in soup.find_all("img"):
            src = img.get("src") or img.get("data-src")
            if not src:
                continue
            alt = (img.get("alt") or "").lower()
            classes = " ".join(img.get("class", [])).lower()
            img_id = (img.get("id") or "").lower()
            src_lower = src.lower()

            if any("logo" in token for token in [alt, classes, img_id, src_lower]):
                full_url = urljoin(base_url, src)
                if full_url not in candidates and not full_url.endswith(".svgz"):
                    candidates.append(full_url)

        # 2. OpenGraph Image
        og_image = soup.find("meta", property="og:image") or soup.find("meta", attrs={"name": "og:image"})
        if og_image and og_image.get("content"):
            og_url = urljoin(base_url, og_image["content"])
            if og_url not in candidates:
                candidates.append(og_url)

        # 3. Favicon / Apple Touch Icon fallback
        for link in soup.find_all("link", rel=lambda r: r and any(x in r.lower() for x in ["icon", "apple-touch-icon"])):
            href = link.get("href")
            if href:
                fav_url = urljoin(base_url, href)
                if fav_url not in candidates:
                    candidates.append(fav_url)

        return candidates

    async def fetch_and_validate_logo(self, url: str) -> Optional[Dict[str, Any]]:
        """Fetch image bytes from URL, validate format and size."""
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        }
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=False) as client:
                resp = await client.get(url, headers=headers)
                if resp.status_code != 200:
                    return None

                data = resp.content
                if len(data) == 0 or len(data) > MAX_IMAGE_SIZE:
                    return None

                # Detect MIME type
                content_type = resp.headers.get("content-type", "").split(";")[0].strip().lower()
                if content_type not in ALLOWED_MIME_TYPES:
                    # Guess by URL
                    guessed_type, _ = mimetypes.guess_type(url)
                    if guessed_type in ALLOWED_MIME_TYPES:
                        content_type = guessed_type
                    else:
                        return None

                extension = ALLOWED_MIME_TYPES.get(content_type, ".png")
                image_hash = self.calculate_image_hash(data)

                return {
                    "source_url": url,
                    "bytes": data,
                    "mime_type": content_type,
                    "extension": extension,
                    "size_bytes": len(data),
                    "image_hash": image_hash,
                }
        except Exception as exc:
            logger.debug("Failed to fetch logo candidate %s: %s", url, exc)
            return None

    def upload_logo_to_storage(
        self,
        company_slug: str,
        image_data: Dict[str, Any],
    ) -> Optional[str]:
        """Upload validated logo to Supabase 'company-logos' storage bucket."""
        client = self.supabase.get_client()
        image_hash = image_data["image_hash"]
        ext = image_data["extension"]
        storage_path = f"{company_slug}/{image_hash[:16]}{ext}"

        try:
            # Check if file exists or upload directly with upsert=True
            client.storage.from_(self.bucket_name).upload(
                path=storage_path,
                file=image_data["bytes"],
                file_options={"content-type": image_data["mime_type"], "upsert": "true"},
            )
            logger.info("Uploaded logo for %s to %s", company_slug, storage_path)
            return storage_path
        except Exception as exc:
            logger.error("Failed to upload logo to Supabase bucket: %s", exc)
            return None


logo_service = LogoService()
