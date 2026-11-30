"""Polite, bounded website fetching and official-site crawling."""
import asyncio
import random
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urldefrag, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from .config import EnrichmentConfig
from .llm import UsageLedger
from .text_utils import domain_of, registrable

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
}
MAX_BYTES = 2_000_000

# (keyword, priority) for choosing internal pages that describe the business.
PAGE_PRIORITIES: List[Tuple[str, int]] = [
    ("about", 10), ("company", 9), ("profile", 9), ("who-we-are", 9), ("overview", 8),
    ("product", 9), ("service", 9), ("solution", 8), ("offering", 7), ("brand", 6),
    ("infrastructure", 8), ("facilit", 8), ("manufactur", 8), ("plant", 7), ("capabilit", 7),
    ("process", 6), ("quality", 7), ("certific", 5), ("technolog", 6), ("r-d", 5), ("research", 5),
    ("industr", 5), ("client", 5), ("customer", 5), ("sector", 5), ("market", 4),
    ("news", 4), ("media", 3), ("press", 4), ("sustainab", 4), ("contact", 4), ("location", 4),
    ("investor", 3), ("history", 5), ("milestone", 5),
]
SKIP_PATH = re.compile(r"\.(pdf|jpe?g|png|gif|svg|webp|zip|rar|docx?|xlsx?|pptx?|mp4|mp3)$|/(login|signin|cart|checkout|wp-admin|feed|tag|author)/?", re.I)


class WebFetcher:
    def __init__(self, cfg: EnrichmentConfig, ledger: UsageLedger) -> None:
        self.cfg = cfg
        self.ledger = ledger
        self.sem = asyncio.Semaphore(cfg.http_concurrency)
        self.client = httpx.AsyncClient(
            timeout=httpx.Timeout(cfg.http_timeout_s, connect=10.0),
            follow_redirects=True, verify=False, headers=HEADERS,
            limits=httpx.Limits(max_connections=cfg.http_concurrency * 2, max_keepalive_connections=cfg.http_concurrency),
        )

    async def close(self) -> None:
        await self.client.aclose()

    async def fetch(self, url: str, attempts: int = 2) -> Dict[str, Any]:
        if not url.startswith(("http://", "https://")):
            url = "https://" + url
        last_err = ""
        for i in range(attempts):
            async with self.sem:
                self.ledger.bump("http_fetches")
                try:
                    async with self.client.stream("GET", url) as r:
                        ctype = r.headers.get("content-type", "")
                        if r.status_code >= 400:
                            last_err = f"HTTP {r.status_code}"
                            if r.status_code in (404, 410, 401, 403):
                                break
                        elif "html" not in ctype and "xml" not in ctype and ctype:
                            return {"ok": False, "url": url, "final_url": str(r.url), "error": f"non-html {ctype}"}
                        else:
                            body = b""
                            async for chunk in r.aiter_bytes():
                                body += chunk
                                if len(body) > MAX_BYTES:
                                    break
                            html = body.decode(r.encoding or "utf-8", errors="replace")
                            return {"ok": True, "url": url, "final_url": str(r.url), "status": r.status_code, "html": html}
                except Exception as exc:  # noqa: BLE001
                    last_err = f"{type(exc).__name__}: {str(exc)[:150]}"
            if i < attempts - 1:
                await asyncio.sleep(1.5 * (i + 1) + random.uniform(0, 1))
        # http fallback for sites with broken TLS endpoints
        if url.startswith("https://") and ("Connect" in last_err or "SSL" in last_err):
            alt = await self.fetch("http://" + url[len("https://"):], attempts=1) if attempts > 1 else None
            if alt and alt.get("ok"):
                return alt
        self.ledger.bump("http_failures")
        return {"ok": False, "url": url, "error": last_err or "unknown"}

    async def resolve_redirect(self, url: str) -> str:
        """Resolve a grounding redirect URL to the real source URL without downloading the page."""
        try:
            async with self.sem:
                r = await self.client.get(url, follow_redirects=False, timeout=10)
            loc = r.headers.get("location")
            return loc or url
        except Exception:  # noqa: BLE001
            return url

    @staticmethod
    def parse(html: str, base_url: str, max_chars: int) -> Dict[str, Any]:
        soup = BeautifulSoup(html, "lxml")
        title = soup.title.get_text(" ", strip=True) if soup.title else ""
        meta = ""
        for attrs in ({"name": "description"}, {"property": "og:description"}):
            tag = soup.find("meta", attrs=attrs)
            if tag and tag.get("content"):
                meta = str(tag["content"]).strip()
                break
        links = []
        for a in soup.find_all("a", href=True):
            links.append((urljoin(base_url, a["href"].strip()), a.get_text(" ", strip=True)[:80]))
        for t in soup(["script", "style", "noscript", "svg", "iframe", "form"]):
            t.decompose()
        text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))
        return {"title": title, "meta_description": meta, "text": text[:max_chars], "full_len": len(text), "links": links}

    def rank_links(self, links: List[Tuple[str, str]], site_host: str) -> List[str]:
        base = registrable(site_host)
        scored: Dict[str, int] = {}
        for href, anchor in links:
            href = urldefrag(href)[0].rstrip("/")
            p = urlparse(href)
            if p.scheme not in ("http", "https") or registrable(domain_of(href)) != base:
                continue
            if SKIP_PATH.search(p.path) or p.query.count("=") > 2:
                continue
            hay = (p.path + " " + anchor).lower()
            score = max((w for k, w in PAGE_PRIORITIES if k in hay), default=0)
            if score and p.path not in ("", "/"):
                score -= min(p.path.count("/"), 4)  # prefer shallow pages
                scored[href] = max(scored.get(href, -99), score)
        return [u for u, _ in sorted(scored.items(), key=lambda kv: -kv[1])]

    async def crawl_site(self, home: Dict[str, Any], max_pages: int) -> List[Dict[str, Any]]:
        """Given a fetched homepage, fetch up to max_pages-1 prioritised internal pages."""
        host = domain_of(home["final_url"])
        parsed_home = self.parse(home["html"], home["final_url"], self.cfg.page_text_chars)
        pages = [{"url": home["final_url"], **parsed_home}]
        seen = {home["final_url"].rstrip("/")}
        targets = [u for u in self.rank_links(parsed_home["links"], host) if u not in seen][: max_pages * 2]
        results = await asyncio.gather(*(self.fetch(u, attempts=1) for u in targets[: max_pages + 2]))
        seen_text = {parsed_home["text"][:500]}
        for res in results:
            if len(pages) >= max_pages:
                break
            if not res.get("ok"):
                continue
            pp = self.parse(res["html"], res["final_url"], self.cfg.page_text_chars)
            if len(pp["text"]) < 200 or pp["text"][:500] in seen_text:
                continue  # empty or duplicate template page
            seen_text.add(pp["text"][:500])
            pages.append({"url": res["final_url"], **pp})
        for p in pages:
            p.pop("links", None)
        return pages
