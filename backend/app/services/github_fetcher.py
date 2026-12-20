"""
github_fetcher.py
-----------------
Fast metadata-first GitHub repository analysis.

Strategy (same approach as Sourcegraph, Snyk, CodeClimate):
  1. Call GitHub Trees API  → get full file path list as JSON (no file content)
  2. Fetch priority manifest files in parallel via raw.githubusercontent.com
  3. Build scan_data + file_contents entirely in memory
  4. Never clone the repository

This replaces the clone + os.walk pipeline for analysis of public repos.
Falls back to None so the caller can trigger a clone-based fallback.
"""

import os
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

class LoggingRetry(Retry):
    def increment(self, *args, **kwargs):
        print("[github] retrying request")
        return super().increment(*args, **kwargs)

def get_github_session() -> requests.Session:
    session = requests.Session()
    retry_strategy = LoggingRetry(
        total=3,
        backoff_factor=1,
        status_forcelist=[429, 500, 502, 503, 504],
    )
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session

github_session = get_github_session()

# Track any token that GitHub rejected with 401 so parallel workers stop
# resending invalid credentials and use unauthenticated public access cleanly.
_rejected_token: str | None = None

# ---------------------------------------------------------------------------
# GitHub auth token (raises rate limit from 60 -> 5000 req/hr when valid)
# ---------------------------------------------------------------------------

def _auth_headers(accept_json: bool = True, allow_token: bool = True) -> dict:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    headers = {"Accept": "application/vnd.github.v3+json"} if accept_json else {}
    if allow_token and token and token != _rejected_token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def github_get(
    url: str,
    timeout=None,
    accept_json: bool = True,
    session: requests.Session | None = None,
) -> requests.Response:
    """
    Perform a GET against GitHub API / raw URLs with automatic unauthenticated
    fallback if GITHUB_TOKEN returns 401 Bad credentials.
    """
    global _rejected_token
    client = session or github_session
    req_timeout = timeout if timeout is not None else TREE_TIMEOUT
    headers = _auth_headers(accept_json=accept_json, allow_token=True)
    resp = client.get(url, timeout=req_timeout, headers=headers)
    if resp.status_code == 401 and "Authorization" in headers:
        token = os.environ.get("GITHUB_TOKEN", "").strip()
        if token and _rejected_token != token:
            _rejected_token = token
            print("[github] GITHUB_TOKEN returned 401; retrying without auth header")
        fallback_headers = _auth_headers(accept_json=accept_json, allow_token=False)
        resp = client.get(url, timeout=req_timeout, headers=fallback_headers)
    return resp

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

# Files we always want — fetched at root level first.
PRIORITY_FILES = [
    "requirements.txt",
    "package.json",
    "pyproject.toml",
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".env.example",
    "setup.py",
    "pom.xml",
    "build.gradle",
    "go.mod",
    "Cargo.toml",
    "Gemfile",
    "composer.json",
    "prisma/schema.prisma",
    "README.md",
    "readme.md",
    "main.py",
    "app.py",
    "server.py",
    "server.js",
    "server.ts",
    "index.js",
    "index.ts",
    ".gitignore",
]

# These bare filenames carry dependency / schema signals wherever they appear in the tree.
MANIFEST_NAMES = {
    "requirements.txt", "package.json", "pyproject.toml",
    "setup.py", "Pipfile", "go.mod", "Cargo.toml", "Gemfile",
    "pom.xml", "build.gradle", "build.gradle.kts", "composer.json",
    "schema.prisma", "docker-compose.yml", "docker-compose.yaml",
    "Dockerfile", ".env.example", ".env.sample", "supabase.toml",
    "config.toml", "next.config.js", "next.config.mjs", "next.config.ts",
    "drizzle.config.ts", "drizzle.config.js", "ormconfig.json",
}

# Source filenames / path patterns likely to contain backend entrypoints, DB configs, or API routes.
_SOURCE_SIGNAL_NAMES = {
    "main.py", "app.py", "server.py", "wsgi.py", "asgi.py", "urls.py",
    "server.js", "server.ts", "server.mjs", "app.js", "app.ts",
    "index.js", "index.ts", "main.go", "main.rs",
    "database.py", "db.py", "database.ts", "database.js", "db.ts", "db.js",
    "supabase.ts", "supabase.js", "firebase.ts", "firebase.js",
    "prisma.ts", "prisma.js", "drizzle.ts",
}

_SOURCE_SIGNAL_DIRS = (
    "/routes/", "/route/", "/routers/", "/api/", "/endpoints/",
    "/controllers/", "/server/", "/backend/",
)

# Paths containing these segments carry no useful source signal.
SKIP_SEGMENTS = {
    ".git", "node_modules", "dist", "build",
    "venv", ".venv", "__pycache__", ".next",
    ".nuxt", "out", ".cache", ".tox", "coverage",
}

# Files we surface as key entry-points in the response.
IMPORTANT_NAMES = {
    "main.py", "app.py", "server.py", "server.js", "server.ts",
    "index.js", "index.ts", "main.go", "package.json", "requirements.txt",
    "pyproject.toml", "go.mod", "Cargo.toml", "schema.prisma",
}

# Network timeouts
TREE_TIMEOUT = (10, 30)    # seconds — GitHub Trees API
FILE_TIMEOUT = (10, 30)    # seconds — per raw file fetch
MAX_FILE_WORKERS = 10  # parallel HTTP workers for priority files


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _parse_repo_url(repo_url: str) -> tuple[str, str]:
    """Extract (owner, repo_name) from a github.com URL."""
    parts = repo_url.rstrip("/").split("/")
    return parts[-2], parts[-1].replace(".git", "")


def _fetch_raw_file(owner: str, repo: str, path: str, ref: str = "HEAD") -> tuple[str, str | None]:
    """
    Fetch a single file from raw.githubusercontent.com for a specific git ref.
    Pinning ref to a commit SHA bypasses Fastly's 5-minute branch/HEAD CDN cache.
    """
    target_ref = ref or "HEAD"
    url = f"https://raw.githubusercontent.com/{owner}/{repo}/{target_ref}/{path}"
    try:
        r = github_get(url, timeout=FILE_TIMEOUT, accept_json=False)
        if r.status_code == 200:
            return path, r.text
    except Exception as e:
        print(f"[github] raw file fetch failed for {path}: {e}")
    return path, None


def _fetch_file_tree(owner: str, repo: str, ref: str = "HEAD") -> list[str] | None:
    """
    Call GitHub Trees API to get every file path in the repo as a list.
    Returns None on failure (rate limit, private repo, network error).

    Note: 'truncated' is True for repos with > 100,000 files.
    We still use the partial list, which covers 99%+ of real repos.
    """
    target_ref = ref or "HEAD"
    url = (
        f"https://api.github.com/repos/{owner}/{repo}"
        f"/git/trees/{target_ref}?recursive=1"
    )
    try:
        r = github_get(url, timeout=TREE_TIMEOUT, accept_json=True)
        if r.status_code == 200:
            data = r.json()
            return [
                item["path"]
                for item in data.get("tree", [])
                if item["type"] == "blob"
            ]
        else:
            print(f"[github] tree API returned {r.status_code}: {r.text[:200]}")
    except requests.exceptions.Timeout:
        print(f"[github] fetch timeout")
    except Exception as e:
        print(f"[github] tree API error: {e}")
    return None


def _build_scan_data(paths: list[str]) -> dict:
    """Convert a list of file paths (from Trees API) into the same dict
    shape that repo_scanner.scan_repository() produces."""
    ext_counts = defaultdict(int)
    key_files = []
    included = 0

    for path in paths:
        segments = path.split("/")
        # Skip paths that go through a heavy directory
        if any(seg in SKIP_SEGMENTS for seg in segments[:-1]):
            continue

        included += 1
        filename = segments[-1]
        ext = os.path.splitext(filename)[1]
        if ext:
            ext_counts[ext] += 1

        if filename in IMPORTANT_NAMES and len(key_files) < 10:
            key_files.append(path)

    return {
        "total_files": included,
        "languages": dict(ext_counts),
        "key_files": key_files,
        # Phase 10: full filtered path list for intelligence enrichment
        "file_paths": [p for p in paths if not any(seg in SKIP_SEGMENTS for seg in p.split("/")[:-1])],
    }


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def fetch_repo_fast(repo_url: str, ref: str = "HEAD") -> tuple[dict, dict] | tuple[None, None]:
    """
    Attempt a fast, clone-free analysis of a public GitHub repository.

    Returns:
        (scan_data, file_contents)  — on success
        (None, None)                — on any failure (caller should clone instead)

    scan_data    matches the shape returned by repo_scanner.scan_repository()
    file_contents is a dict of {filename: text_content} for priority files found
    """
    try:
        owner, repo = _parse_repo_url(repo_url)
    except (IndexError, ValueError):
        return None, None

    target_ref = ref or "HEAD"

    # ── Step 1: File tree (gives us counts + language breakdown) ──────────
    t0 = time.perf_counter()
    paths = _fetch_file_tree(owner, repo, ref=target_ref)
    print(f"[timing] tree API done in {time.perf_counter() - t0:.2f}s "
          f"({'truncated' if paths and len(paths) >= 100000 else f'{len(paths)} files' if paths else 'failed'})")

    if paths is None:
        print("[info] tree API unavailable — falling back to clone")
        return None, None

    scan_data = _build_scan_data(paths)

    # ── Step 2: Build fetch list ───────────────────────────────────────────
    # Only request PRIORITY_FILES that actually exist in the tree (plus README)
    # so we don't waste HTTP requests on missing root files, and also gather
    # nested manifests, backend entrypoints, route files, and DB schemas.
    tree_set = set(paths)
    fetch_paths: list[str] = [p for p in PRIORITY_FILES if p in tree_set]
    seen_fetch: set[str] = set(fetch_paths)

    nested_manifest_cap = 14
    source_caps = {"py": 15, "js": 15, "other": 8}

    for tree_path in paths:
        segments = tree_path.split("/")
        if any(seg.lower() in SKIP_SEGMENTS for seg in segments[:-1]):
            continue

        basename = os.path.basename(tree_path)
        lower_base = basename.lower()
        lower_path = f"/{tree_path.lower()}"

        if basename in MANIFEST_NAMES and tree_path not in seen_fetch:
            if nested_manifest_cap > 0:
                fetch_paths.append(tree_path)
                seen_fetch.add(tree_path)
                nested_manifest_cap -= 1
            continue

        if tree_path not in seen_fetch:
            ext = os.path.splitext(lower_base)[1]
            bucket = "py" if ext == ".py" else "js" if ext in {".js", ".ts", ".mjs"} else "other" if ext in {".go", ".rs", ".prisma"} else None
            if bucket is None or source_caps[bucket] <= 0:
                continue

            is_route_name = (
                lower_base in _SOURCE_SIGNAL_NAMES
                or "route" in lower_base
                or "router" in lower_base
                or "controller" in lower_base
                or "urls.py" == lower_base
                or any(d in lower_path for d in _SOURCE_SIGNAL_DIRS)
            )
            if is_route_name and not lower_base.endswith((".test.ts", ".test.js", ".spec.ts", ".spec.js")):
                fetch_paths.append(tree_path)
                seen_fetch.add(tree_path)
                source_caps[bucket] -= 1

    # ── Step 3: Parallel raw file fetches ────────────────────────────────
    t1 = time.perf_counter()
    file_contents: dict[str, str] = {}

    with ThreadPoolExecutor(max_workers=MAX_FILE_WORKERS) as pool:
        futures = {
            pool.submit(_fetch_raw_file, owner, repo, fpath, target_ref): fpath
            for fpath in fetch_paths
        }
        for fut in as_completed(futures):
            path, content = fut.result()
            if content is not None:
                # Preserve full repo-relative path so monorepos (frontend/ + backend/)
                # and file-based routers (app/api/.../route.ts) stay distinguishable.
                file_contents[path] = content[:100_000]

    print(f"[timing] file fetches done in {time.perf_counter() - t1:.2f}s "
          f"({len(file_contents)}/{len(fetch_paths)} fetched)")

    return scan_data, file_contents
