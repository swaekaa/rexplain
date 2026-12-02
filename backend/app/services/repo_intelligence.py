"""
repo_intelligence.py
--------------------
Intelligence layer operating purely in memory on already-fetched file contents
and normalized repo-relative paths.
"""

from __future__ import annotations

import os
import re
from typing import Optional


# ---------------------------------------------------------------------------
# 1. README Detection
# ---------------------------------------------------------------------------

_README_VARIANTS = [
    "README.md",
    "README.MD",
    "readme.md",
    "README.rst",
    "README.txt",
    "README",
]


def extract_readme(file_contents: dict) -> Optional[str]:
    """Return the root (or first nested) README text if fetched, else None."""
    if not file_contents:
        return None

    for name in _README_VARIANTS:
        content = file_contents.get(name)
        if content:
            return content[:50_000]

    # Fallback: check nested READMEs if repo lives inside a subfolder
    for key, content in file_contents.items():
        base = key.replace("\\", "/").rsplit("/", 1)[-1]
        if base in _README_VARIANTS and content:
            return content[:50_000]
    return None


# ---------------------------------------------------------------------------
# 2. Important File Detection
# ---------------------------------------------------------------------------

_IMPORTANT_EXACT = {
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".env.example",
    ".env.sample",
    "requirements.txt",
    "pyproject.toml",
    "setup.py",
    "Pipfile",
    "package.json",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "go.mod",
    "Cargo.toml",
    "Gemfile",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "Makefile",
    "makefile",
    "CMakeLists.txt",
    ".gitignore",
    ".dockerignore",
    "README.md",
    "LICENSE",
    "LICENSE.md",
    "CONTRIBUTING.md",
    "CHANGELOG.md",
    "vercel.json",
    "netlify.toml",
    "render.yaml",
    "fly.toml",
    "heroku.yml",
    "app.yaml",
    "serverless.yml",
    "terraform.tf",
    "ansible.cfg",
    "pytest.ini",
    "setup.cfg",
    "tox.ini",
    "alembic.ini",
    "drizzle.config.ts",
    "drizzle.config.js",
    ".pre-commit-config.yaml",
    "babel.config.js",
    "webpack.config.js",
    "vite.config.ts",
    "vite.config.js",
    "next.config.js",
    "next.config.mjs",
    "next.config.ts",
    "tsconfig.json",
    ".eslintrc.json",
    ".eslintrc.js",
    ".prettierrc",
}

_IMPORTANT_PATH_PATTERNS = [
    ".github/workflows",
    ".github/CODEOWNERS",
    "k8s/",
    "helm/",
    "charts/",
    "terraform/",
    "ansible/",
    "scripts/",
    "migrations/",
    "alembic/",
    "prisma/schema.prisma",
    "supabase/config.toml",
]


def detect_important_files(paths: list[str]) -> list[str]:
    """Return sorted, deduplicated architecturally significant repo-relative paths (max 60)."""
    found: set[str] = set()

    for raw_path in paths or []:
        path = raw_path.replace("\\", "/")
        basename = path.rsplit("/", 1)[-1]

        if basename in _IMPORTANT_EXACT or basename.startswith("Dockerfile"):
            found.add(path)
            continue

        for pattern in _IMPORTANT_PATH_PATTERNS:
            if pattern in path:
                found.add(path)
                break

    return sorted(found)[:60]


# ---------------------------------------------------------------------------
# 3. API Route Detection
# ---------------------------------------------------------------------------

_FASTAPI_PATTERN = re.compile(
    r"""@(?:app|router|api)\.(get|post|put|patch|delete|head|options)\s*\(\s*["']([^"']+)["']""",
    re.IGNORECASE,
)

_FASTAPI_PREFIX_PATTERN = re.compile(
    r"""APIRouter\s*\([^)]*prefix\s*=\s*["']([^"']+)["']""",
    re.IGNORECASE,
)

_FLASK_PATTERN = re.compile(
    r"""@(?:app|blueprint|bp)\.(route)\s*\(\s*["']([^"']+)["'](?:[^)]*methods\s*=\s*\[([^\]]*)\])?""",
    re.IGNORECASE,
)

_JS_ROUTE_PATTERN = re.compile(
    r"""\b(?:app|router|fastify|hono|elysia|server|api)\.(get|post|put|patch|delete|all)\s*\(\s*["'`]([^"'`]+)["'`]""",
    re.IGNORECASE,
)

_DJANGO_PATTERN = re.compile(
    r"""\b(?:path|re_path|url)\s*\(\s*["']([^"']+)["']""",
    re.IGNORECASE,
)

_NEXT_APP_METHOD_PATTERN = re.compile(
    r"""export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b"""
)

_GO_ROUTE_PATTERN = re.compile(
    r"""\b(?:r|router|app|e|g|api|v1)\.(GET|POST|PUT|PATCH|DELETE)\s*\(\s*"([^"]+)\""""
)

_METHOD_DISPLAY = {
    "get": "GET",
    "post": "POST",
    "put": "PUT",
    "patch": "PATCH",
    "delete": "DELETE",
    "head": "HEAD",
    "options": "OPTIONS",
    "all": "ALL",
    "route": "ALL",
}


def _normalise_path(p: str) -> str:
    cleaned = p.strip()
    if not cleaned:
        return "/"
    return cleaned if cleaned.startswith("/") else f"/{cleaned}"


def _join_prefix(prefix: str, subpath: str) -> str:
    p = _normalise_path(prefix).rstrip("/")
    s = _normalise_path(subpath)
    if s == "/" and p:
        return p
    return f"{p}{s}" if p else s


def _next_app_route_from_path(rel_path: str) -> Optional[str]:
    norm = rel_path.replace("\\", "/")
    match = re.search(r"""(?:^|/)(?:src/)?app(/api/.*)/route\.[jt]sx?$""", norm)
    if not match:
        return None
    route = match.group(1)
    # Strip Next.js route groups like /(auth)/
    route = re.sub(r"""/\([^)]+\)""", "", route)
    return _normalise_path(route)


def _next_pages_route_from_path(rel_path: str) -> Optional[str]:
    norm = rel_path.replace("\\", "/")
    match = re.search(r"""(?:^|/)(?:src/)?pages(/api/.*)\.[jt]sx?$""", norm)
    if not match:
        return None
    route = re.sub(r"""/index$""", "", match.group(1))
    return _normalise_path(route)


def extract_api_routes(file_contents: dict) -> list[str]:
    """
    Scan fetched file contents (and Next.js file-based route filenames) for HTTP endpoints.
    Returns a deduplicated, sorted list like ["DELETE /items/{id}", "GET /users", ...].
    """
    routes: set[str] = set()

    for filepath, content in (file_contents or {}).items():
        norm_path = filepath.replace("\\", "/")
        lower_path = norm_path.lower()

        # File-based Next.js Pages API routes don't require body parsing unless specific
        pages_api = _next_pages_route_from_path(norm_path)
        if pages_api:
            routes.add(f"ALL {pages_api}")

        if content is None:
            continue

        # Next.js App Router (app/api/**/route.ts)
        app_api = _next_app_route_from_path(norm_path)
        if app_api:
            methods = _NEXT_APP_METHOD_PATTERN.findall(content)
            if methods:
                for mth in methods:
                    routes.add(f"{mth.upper()} {app_api}")
            else:
                routes.add(f"ALL {app_api}")
            continue

        # Python files — FastAPI + Flask + Django
        if lower_path.endswith(".py"):
            prefix_match = _FASTAPI_PREFIX_PATTERN.search(content)
            router_prefix = prefix_match.group(1) if prefix_match else ""

            for m in _FASTAPI_PATTERN.finditer(content):
                method = _METHOD_DISPLAY.get(m.group(1).lower(), m.group(1).upper())
                raw_subpath = m.group(2).strip()
                if not any(ch.isspace() for ch in raw_subpath) and len(raw_subpath) < 100:
                    full_route = _join_prefix(router_prefix, raw_subpath)
                    routes.add(f"{method} {full_route}")

            for m in _FLASK_PATTERN.finditer(content):
                path = _normalise_path(m.group(2))
                if m.group(3):
                    raw_methods = re.findall(r"""["']([A-Za-z]+)["']""", m.group(3))
                    for mth in raw_methods:
                        routes.add(f"{mth.upper()} {path}")
                else:
                    routes.add(f"ALL {path}")

            for m in _DJANGO_PATTERN.finditer(content):
                raw_path = m.group(1)
                if "<" in raw_path or "/" in raw_path:
                    routes.add(f"ALL {_normalise_path(raw_path)}")

        # JS / TS files — Express / Fastify / Hono / Koa / Elysia
        elif lower_path.endswith((".js", ".ts", ".mjs", ".cjs")):
            for m in _JS_ROUTE_PATTERN.finditer(content):
                method = _METHOD_DISPLAY.get(m.group(1).lower(), m.group(1).upper())
                raw_path = m.group(2).strip()
                if raw_path.startswith("/") and not any(ch.isspace() for ch in raw_path) and len(raw_path) < 100:
                    routes.add(f"{method} {raw_path}")

        # Go files — Gin / Fiber / Echo / Chi
        elif lower_path.endswith(".go"):
            for m in _GO_ROUTE_PATTERN.finditer(content):
                method = m.group(1).upper()
                raw_path = m.group(2).strip()
                if raw_path.startswith("/") and len(raw_path) < 100:
                    routes.add(f"{method} {raw_path}")

    return sorted(routes, key=lambda r: (r.split(" ", 1)[-1], r.split(" ", 1)[0]))[:100]


# ---------------------------------------------------------------------------
# 4. Folder Purpose Explanation
# ---------------------------------------------------------------------------

_FOLDER_KNOWLEDGE: dict[str, tuple[str, str]] = {
    # Backend / Python / Node / Go
    "routes":        ("API Endpoints",       "Defines HTTP route handlers that map URLs to logic."),
    "route":         ("API Endpoints",       "Defines HTTP route handlers that map URLs to logic."),
    "routers":       ("API Routers",         "Modular router definitions grouped by domain."),
    "controllers":   ("Controllers",         "Handles request processing and delegates to services."),
    "services":      ("Business Logic",      "Contains core application logic, independent of HTTP."),
    "service":       ("Business Logic",      "Contains core application logic, independent of HTTP."),
    "models":        ("Data Models",         "Defines database schemas and ORM entity classes."),
    "model":         ("Data Models",         "Defines database schemas and ORM entity classes."),
    "schemas":       ("Validation Schemas",  "Pydantic / Zod / Marshmallow models for validation."),
    "utils":         ("Utilities",           "Shared helper functions used across the codebase."),
    "helpers":       ("Helpers",             "Reusable utility functions and common abstractions."),
    "middleware":    ("Middleware",           "Request/response lifecycle hooks (auth, logging, CORS)."),
    "config":        ("Configuration",       "Application settings and environment bindings."),
    "migrations":    ("DB Migrations",       "Version-controlled database schema change scripts."),
    "alembic":       ("DB Migrations",       "Alembic migration scripts for SQLAlchemy schema changes."),
    "prisma":        ("Prisma ORM",          "Prisma database schema and migration definitions."),
    "supabase":      ("Supabase",            "Supabase database migrations, edge functions, and config."),
    "tests":         ("Test Suite",          "Automated tests (unit, integration, e2e)."),
    "test":          ("Test Suite",          "Automated tests (unit, integration, e2e)."),
    "__tests__":     ("Test Suite",          "Jest / Vitest test files."),
    "tasks":         ("Background Tasks",    "Async job definitions (Celery, RQ, etc.)."),
    "workers":       ("Workers",             "Background processing workers and queues."),
    "jobs":          ("Scheduled Jobs",      "Periodic / cron-style background jobs."),
    "core":          ("Core Module",         "Foundational logic shared across the application."),
    "api":           ("API Layer",           "API endpoints, versioned routers, and serializers."),
    "db":            ("Database Layer",      "Database connections, queries, and client wrappers."),
    "database":      ("Database Layer",      "Database engine setup and connection lifecycle."),
    # Frontend
    "components":    ("UI Components",       "Reusable UI building blocks (buttons, cards, modals)."),
    "pages":         ("Pages",               "Top-level route views — one file per screen."),
    "hooks":         ("Custom Hooks",        "React custom hooks for shared stateful logic."),
    "store":         ("State Store",         "Global state management (Redux, Zustand, Pinia, etc.)."),
    "context":       ("React Context",       "React context providers for shared component state."),
    "assets":        ("Static Assets",       "Images, fonts, icons, and static media files."),
    "styles":        ("Stylesheets",         "CSS / SCSS / Tailwind stylesheets and design tokens."),
    "lib":           ("Libraries",           "Shared client utilities and SDK wrappers."),
    "layouts":       ("Layouts",             "Shared page layout wrappers (header, sidebar, footer)."),
    # Infra / monorepo roots
    ".github":       ("GitHub Config",       "GitHub workflows, CI pipelines, and repo templates."),
    "workflows":     ("CI/CD Workflows",     "GitHub Actions pipeline definitions."),
    "docker":        ("Docker",              "Docker build files and compose configurations."),
    "k8s":           ("Kubernetes",          "Kubernetes manifests for container orchestration."),
    "terraform":     ("Infrastructure",      "Terraform IaC definitions for cloud provisioning."),
    "ansible":       ("Automation",          "Ansible playbooks for server configuration."),
    "scripts":       ("Scripts",             "Automation, build, and maintenance scripts."),
    "docs":          ("Documentation",       "Project documentation, guides, and API references."),
    "doc":           ("Documentation",       "Project documentation, guides, and API references."),
    "examples":      ("Examples",            "Sample code and usage demonstrations."),
    "notebooks":     ("Jupyter Notebooks",   "Exploratory data analysis and experiment notebooks."),
    "data":          ("Data",                "Datasets, fixtures, and static data files."),
    "fixtures":      ("Test Fixtures",       "Static data used to seed tests or development."),
    "bin":           ("Executables",         "CLI entry-point scripts and binary wrappers."),
    "cmd":           ("CLI Commands",        "Command definitions for CLI applications."),
    "pkg":           ("Packages",            "Internal reusable packages."),
    "internal":      ("Internal Modules",    "Private application packages not exported externally."),
    "src":           ("Source Root",         "Primary source code directory."),
    "app":           ("Application Root",    "Main application package / module root."),
    "frontend":      ("Frontend App",        "Client-side web application and UI views."),
    "backend":       ("Backend App",         "Server-side API, services, and data access."),
    "client":        ("Frontend Client",     "Client-side application code."),
    "server":        ("Backend Server",      "Server-side application code."),
    "shared":        ("Shared Code",         "Code shared across packages (monorepo)."),
    "common":        ("Common Utilities",    "Cross-cutting concerns shared across modules."),
    "types":         ("Type Definitions",    "TypeScript type and interface declarations."),
    "constants":     ("Constants",           "Application-wide constant values and enums."),
    "validators":    ("Validators",          "Input validation logic separate from schemas."),
    "repositories":  ("Repositories",        "Data access layer abstracting database queries."),
    "repository":    ("Repository",          "Data access layer abstracting database queries."),
    "events":        ("Events",              "Event emitters, listeners, and pub-sub handlers."),
    "graphql":       ("GraphQL",             "GraphQL schema, resolvers, and queries."),
    "proto":         ("Protobuf",            "Protocol Buffer definitions for gRPC services."),
    "grpc":          ("gRPC",                "gRPC client and server implementations."),
    "cache":         ("Cache Layer",         "Caching helpers and Redis wrappers."),
    "email":         ("Email",               "Email templates and mailer logic."),
    "templates":     ("Templates",           "Server-side rendering templates."),
    "static":        ("Static Files",        "Static assets served directly."),
    "public":        ("Public Assets",       "Publicly served static assets."),
}


def explain_folders(paths: list[str]) -> dict[str, str]:
    """
    Inspect directory segments (up to 4 levels deep) to identify architectural folders
    even inside monorepos (e.g. backend/app/routes, frontend/src/components).
    """
    seen_folders: set[str] = set()

    for raw_path in paths or []:
        parts = raw_path.replace("\\", "/").split("/")
        for depth in range(min(4, max(0, len(parts) - 1))):
            folder = parts[depth]
            if folder:
                seen_folders.add(folder)

    result: dict[str, str] = {}
    for folder in sorted(seen_folders):
        if folder.lower() in _FOLDER_KNOWLEDGE:
            label, desc = _FOLDER_KNOWLEDGE[folder.lower()]
            result[folder] = f"{label} — {desc}"

    return result


# ---------------------------------------------------------------------------
# 5. Entry Point & Doc Links Detection
# ---------------------------------------------------------------------------

def detect_entry_points(paths: list[str]) -> list[str]:
    """Detect likely project entry points from normalized file paths."""
    entry_candidates = {
        "main.py", "app.py", "run.py", "wsgi.py", "asgi.py",
        "src/main.tsx", "src/index.js", "src/index.tsx", "src/main.js",
        "src/App.tsx", "src/App.jsx", "src/App.js", "app/page.tsx", "app/layout.tsx",
        "src/app/page.tsx", "src/app/layout.tsx",
        "index.js", "index.ts", "server.js", "server.ts", "app.js", "app.ts",
        "main.go", "cmd/main.go",
    }
    found = []
    for raw_path in paths or []:
        path = raw_path.replace("\\", "/")
        if path in entry_candidates or path.endswith((
            "/main.py", "/app.py", "/server.py", "/server.js", "/server.ts",
            "/index.js", "/index.ts", "/main.tsx", "/main.go",
        )):
            found.append(path)

    return sorted(set(found))[:12]


def detect_doc_links(paths: list[str]) -> list[str]:
    """Detect important documentation files."""
    docs = []
    root_docs = {
        "readme.md", "readme", "readme.rst", "readme.txt",
        "contributing.md", "contributing", "license", "license.md",
        "changelog.md", "changelog",
    }
    for raw_path in paths or []:
        path = raw_path.replace("\\", "/")
        lower_path = path.lower()
        if "/" not in path and lower_path in root_docs:
            docs.append(path)
        elif path.startswith("docs/") and lower_path.endswith((".md", ".rst", ".txt")):
            docs.append(path)

    return sorted(set(docs))[:20]
