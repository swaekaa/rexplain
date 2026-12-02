"""
dependency_parser.py
--------------------
Unified framework, runtime, and database detection from repository manifests,
environment examples, schemas, compose files, and source files.

Both clone-based scanning (detect_frameworks) and in-memory GitHub fetching
(detect_frameworks_from_content) run through the same shared signal tables.
"""

from __future__ import annotations

import json
import os
import re

SKIP_DIRS = {
    ".git", "node_modules", "dist", "build", "venv", ".venv",
    "__pycache__", ".next", ".nuxt", "out", ".cache", ".tox", "coverage",
}

# Ordered by specificity so meta-frameworks beat underlying runtimes/libraries.
_JS_FRONTEND_SIGNALS: list[tuple[str, str]] = [
    ("next", "Next.js"),
    ("nuxt", "Nuxt"),
    ("@sveltejs/kit", "SvelteKit"),
    ("svelte", "Svelte"),
    ("@angular/core", "Angular"),
    ("astro", "Astro"),
    ("solid-js", "SolidJS"),
    ("@remix-run/react", "Remix"),
    ("gatsby", "Gatsby"),
    ("vue", "Vue"),
    ("react", "React"),
]

_JS_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("@nestjs/core", "NestJS"),
    ("fastify", "Fastify"),
    ("hono", "Hono"),
    ("elysia", "Elysia"),
    ("express", "Express"),
    ("koa", "Koa"),
    ("@adonisjs/core", "AdonisJS"),
    ("@trpc/server", "tRPC"),
    ("@apollo/server", "Apollo GraphQL"),
    ("apollo-server", "Apollo GraphQL"),
    ("graphql-yoga", "GraphQL Yoga"),
    ("@remix-run/node", "Remix Server"),
    ("socket.io", "Socket.io (Node.js)"),
]

_JS_DB_SIGNALS: list[tuple[str, str]] = [
    ("@supabase/supabase-js", "Supabase"),
    ("@supabase/ssr", "Supabase"),
    ("prisma", "Prisma"),
    ("@prisma/client", "Prisma"),
    ("drizzle-orm", "Drizzle ORM"),
    ("convex", "Convex"),
    ("firebase-admin", "Firebase"),
    ("firebase", "Firebase"),
    ("mongoose", "MongoDB"),
    ("mongodb", "MongoDB"),
    ("@neondatabase/serverless", "PostgreSQL (Neon)"),
    ("@vercel/postgres", "PostgreSQL"),
    ("pg", "PostgreSQL"),
    ("postgres", "PostgreSQL"),
    ("typeorm", "TypeORM"),
    ("sequelize", "Sequelize"),
    ("mysql2", "MySQL"),
    ("mysql", "MySQL"),
    ("better-sqlite3", "SQLite"),
    ("@libsql/client", "SQLite / Turso"),
    ("sqlite3", "SQLite"),
    ("@upstash/redis", "Redis"),
    ("ioredis", "Redis"),
    ("redis", "Redis"),
    ("appwrite", "Appwrite"),
    ("node-appwrite", "Appwrite"),
    ("pocketbase", "PocketBase"),
]

_PY_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("fastapi", "FastAPI"),
    ("litestar", "Litestar"),
    ("django", "Django"),
    ("flask", "Flask"),
    ("starlette", "Starlette"),
    ("sanic", "Sanic"),
    ("tornado", "Tornado"),
    ("aiohttp", "aiohttp"),
    ("bottle", "Bottle"),
    ("streamlit", "Streamlit"),
    ("gradio", "Gradio"),
]

_PY_DB_SIGNALS: list[tuple[str, str]] = [
    ("sqlalchemy", "SQLAlchemy"),
    ("sqlmodel", "SQLModel"),
    ("alembic", "PostgreSQL / SQLAlchemy"),
    ("psycopg2", "PostgreSQL"),
    ("psycopg", "PostgreSQL"),
    ("asyncpg", "PostgreSQL"),
    ("supabase", "Supabase"),
    ("pymongo", "MongoDB"),
    ("motor", "MongoDB"),
    ("beanie", "MongoDB"),
    ("redis", "Redis"),
    ("aioredis", "Redis"),
    ("firebase-admin", "Firebase"),
    ("pymysql", "MySQL"),
    ("tortoise-orm", "Tortoise ORM"),
    ("peewee", "Peewee"),
    ("sqlite3", "SQLite"),
    ("qdrant-client", "Qdrant"),
    ("pinecone", "Pinecone"),
    ("chromadb", "ChromaDB"),
]

_GO_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("github.com/gin-gonic/gin", "Gin"),
    ("github.com/gofiber/fiber", "Fiber"),
    ("github.com/labstack/echo", "Echo"),
    ("github.com/go-chi/chi", "Chi"),
    ("github.com/gorilla/mux", "Gorilla Mux"),
]

_GO_DB_SIGNALS: list[tuple[str, str]] = [
    ("gorm.io/gorm", "GORM"),
    ("github.com/jackc/pgx", "PostgreSQL"),
    ("github.com/lib/pq", "PostgreSQL"),
    ("go.mongodb.org/mongo-driver", "MongoDB"),
    ("github.com/redis/go-redis", "Redis"),
    ("github.com/go-sql-driver/mysql", "MySQL"),
]

_RUST_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("actix-web", "Actix Web"),
    ("axum", "Axum"),
    ("rocket", "Rocket"),
    ("warp", "Warp"),
]

_RUST_DB_SIGNALS: list[tuple[str, str]] = [
    ("sqlx", "SQLx"),
    ("diesel", "Diesel"),
    ("sea-orm", "SeaORM"),
    ("mongodb", "MongoDB"),
    ("redis", "Redis"),
]

_JAVA_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("spring-boot", "Spring Boot"),
    ("quarkus", "Quarkus"),
    ("ktor", "Ktor"),
    ("micronaut", "Micronaut"),
]

_RUBY_BACKEND_SIGNALS: list[tuple[str, str]] = [
    ("rails", "Ruby on Rails"),
    ("sinatra", "Sinatra"),
]

_MANIFEST_FILENAMES = {
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "pipfile",
    "setup.py",
    "go.mod",
    "cargo.toml",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "gemfile",
    "composer.json",
    "schema.prisma",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".env.example",
    ".env.sample",
    "drizzle.config.ts",
    "drizzle.config.js",
}


def _add_unique(bucket: list[str], value: str) -> None:
    if value and value not in bucket:
        bucket.append(value)


def _match_text_signals(text: str, signals: list[tuple[str, str]], target: list[str]) -> None:
    lower = text.lower()
    for needle, label in signals:
        # Word-boundary-safe check for short names like "pg" or "flask"
        if re.search(rf"(?<![a-z0-9_-]){re.escape(needle.lower())}(?![a-z0-9_-])", lower):
            _add_unique(target, label)


def _parse_package_json(
    content: str,
    rel_path: str,
    frontends: list[str],
    backends: list[str],
    databases: list[str],
) -> None:
    try:
        pkg = json.loads(content)
    except (ValueError, TypeError):
        return

    deps: dict = {}
    for key in ("dependencies", "devDependencies", "peerDependencies"):
        part = pkg.get(key)
        if isinstance(part, dict):
            deps.update(part)

    dep_keys = {k.lower(): k for k in deps.keys()}

    for needle, label in _JS_FRONTEND_SIGNALS:
        if needle.lower() in dep_keys:
            _add_unique(frontends, label)

    for needle, label in _JS_BACKEND_SIGNALS:
        if needle.lower() in dep_keys:
            _add_unique(backends, label)

    for needle, label in _JS_DB_SIGNALS:
        if needle.lower() in dep_keys:
            _add_unique(databases, label)

    # Fallback Node backend clues when package lives in server/backend/api folder
    lower_path = f"/{rel_path.lower()}"
    in_server_dir = any(seg in lower_path for seg in ("/backend/", "/server/", "/api/"))
    if in_server_dir and not backends:
        node_server_markers = {"cors", "dotenv", "jsonwebtoken", "bcryptjs", "helmet", "nodemon", "tsx", "ts-node"}
        if any(m in dep_keys for m in node_server_markers):
            _add_unique(backends, "Node.js")


def _parse_prisma_schema(content: str, databases: list[str]) -> None:
    _add_unique(databases, "Prisma")
    match = re.search(r'provider\s*=\s*["\']([a-zA-Z0-9_-]+)["\']', content)
    if match:
        provider_map = {
            "postgresql": "PostgreSQL",
            "postgres": "PostgreSQL",
            "mysql": "MySQL",
            "sqlite": "SQLite",
            "mongodb": "MongoDB",
            "sqlserver": "SQL Server",
            "cockroachdb": "CockroachDB",
        }
        mapped = provider_map.get(match.group(1).lower())
        if mapped:
            _add_unique(databases, mapped)


def _parse_infra_or_env(content: str, databases: list[str]) -> None:
    lower = content.lower()
    infra_signals = [
        (("postgres", "postgresql://", "pgvector", "psycopg", "supabase"), "PostgreSQL"),
        (("supabase",), "Supabase"),
        (("mongodb", "mongodb+srv://", "mongo:"), "MongoDB"),
        (("mysql://", "image: mysql", "mariadb"), "MySQL"),
        (("redis://", "image: redis", "upstash_redis"), "Redis"),
        (("sqlite", ".db", "libsql"), "SQLite"),
        (("firebase",), "Firebase"),
    ]
    for markers, label in infra_signals:
        if any(m in lower for m in markers):
            _add_unique(databases, label)


def _parse_source_hints(
    rel_path: str,
    content: str,
    frontends: list[str],
    backends: list[str],
    databases: list[str],
) -> None:
    lower_path = rel_path.lower()
    lower = content.lower()
    ext = os.path.splitext(lower_path)[1]

    if ext == ".py":
        if "fastapi" in lower or "@router." in lower or "@app.get" in lower or "@app.post" in lower:
            _add_unique(backends, "FastAPI")
        if "from flask" in lower or "import flask" in lower:
            _add_unique(backends, "Flask")
        if "from django" in lower or "django." in lower:
            _add_unique(backends, "Django")
        if "sqlalchemy" in lower:
            _add_unique(databases, "SQLAlchemy")
        if "psycopg" in lower or "asyncpg" in lower:
            _add_unique(databases, "PostgreSQL")
        if "pymongo" in lower or "motor" in lower:
            _add_unique(databases, "MongoDB")
        if "sqlite3" in lower:
            _add_unique(databases, "SQLite")
        if "supabase" in lower:
            _add_unique(databases, "Supabase")
        if "firebase" in lower:
            _add_unique(databases, "Firebase")

    elif ext in {".js", ".ts", ".mjs", ".tsx", ".jsx"}:
        if "express" in lower and ("require('express')" in lower or 'require("express")' in lower or "from 'express'" in lower or 'from "express"' in lower):
            _add_unique(backends, "Express")
        if "hono" in lower and ("from 'hono'" in lower or 'from "hono"' in lower):
            _add_unique(backends, "Hono")
        if "next/server" in lower or "nextrequest" in lower or "nextresponse" in lower:
            _add_unique(backends, "Next.js API")
        if "@supabase/" in lower:
            _add_unique(databases, "Supabase")
        if "@prisma/client" in lower or "new prismaclient" in lower:
            _add_unique(databases, "Prisma")
        if "mongoose" in lower:
            _add_unique(databases, "MongoDB")
        if "firebase" in lower and ("initializeapp" in lower or "getfirestore" in lower or "firebase-admin" in lower):
            _add_unique(databases, "Firebase")
        if "drizzle-orm" in lower:
            _add_unique(databases, "Drizzle ORM")

    elif ext == ".go":
        _match_text_signals(content, _GO_BACKEND_SIGNALS, backends)
        _match_text_signals(content, _GO_DB_SIGNALS, databases)
        if not backends and ("net/http" in lower or "http.listenandserve" in lower):
            _add_unique(backends, "Go (net/http)")


def _apply_tree_fallbacks(
    paths: list[str],
    languages: dict,
    frontends: list[str],
    backends: list[str],
    databases: list[str],
) -> None:
    lower_paths = [p.lower() for p in paths]

    # Next.js API routes / Server routes
    has_next_api = any(
        "/api/" in f"/{p}" and (
            p.endswith(("/route.ts", "/route.js", "/route.mjs"))
            or "/pages/api/" in f"/{p}"
            or p.startswith("pages/api/")
            or p.startswith("app/api/")
        )
        for p in lower_paths
    )
    if has_next_api and not backends:
        _add_unique(backends, "Next.js API")

    # Prisma schema anywhere in tree
    if any(p.endswith("schema.prisma") for p in lower_paths):
        _add_unique(databases, "Prisma")

    # Drizzle / Supabase / Alembic directories in tree
    if any("supabase/" in p or p.startswith("supabase/") for p in lower_paths):
        _add_unique(databases, "Supabase")
    if any("alembic/" in p or "alembic.ini" in p for p in lower_paths):
        _add_unique(databases, "PostgreSQL / Alembic")

    # If dedicated backend/server files exist without specific framework identified
    if not backends:
        if any(p.endswith(("server.js", "server.ts", "server/index.js", "server/index.ts", "backend/index.js", "backend/index.ts")) for p in lower_paths):
            _add_unique(backends, "Node.js")
        elif any(p.endswith(("main.py", "app.py", "server.py", "wsgi.py", "asgi.py")) for p in lower_paths):
            _add_unique(backends, "Python")
        elif ".go" in languages and any(p.endswith("main.go") for p in lower_paths):
            _add_unique(backends, "Go")

    # Plain HTML/JS frontend fallback when React/Next/etc. absent
    if not frontends:
        if any(p.endswith((".tsx", ".jsx")) for p in lower_paths):
            _add_unique(frontends, "React")
        elif ".html" in languages and any(p.endswith(("index.html", "frontend/index.html", "public/index.html")) for p in lower_paths):
            _add_unique(frontends, "HTML/JS")


def _format_detected(items: list[str], limit: int = 2) -> str | None:
    if not items:
        return None
    # Deduplicate redundant SQLAlchemy/Prisma generic labels when paired cleanly
    return ", ".join(items[:limit])


def detect_frameworks_from_content(file_contents: dict, scan_data: dict | None = None) -> dict:
    """
    Detect frameworks and databases purely from fetched in-memory files + file tree paths.
    Returns:
        {"backend_framework": str | None, "frontend_framework": str | None, "database": str | None}
    """
    frontends: list[str] = []
    backends: list[str] = []
    databases: list[str] = []

    file_contents = file_contents or {}
    scan_data = scan_data or {}

    for rel_path, content in file_contents.items():
        if not content:
            continue
        basename = rel_path.replace("\\", "/").rsplit("/", 1)[-1].lower()

        if basename == "package.json":
            _parse_package_json(content, rel_path, frontends, backends, databases)
        elif basename in ("requirements.txt", "pyproject.toml", "pipfile", "setup.py"):
            _match_text_signals(content, _PY_BACKEND_SIGNALS, backends)
            _match_text_signals(content, _PY_DB_SIGNALS, databases)
        elif basename == "go.mod":
            _match_text_signals(content, _GO_BACKEND_SIGNALS, backends)
            _match_text_signals(content, _GO_DB_SIGNALS, databases)
        elif basename == "cargo.toml":
            _match_text_signals(content, _RUST_BACKEND_SIGNALS, backends)
            _match_text_signals(content, _RUST_DB_SIGNALS, databases)
        elif basename in ("pom.xml", "build.gradle", "build.gradle.kts"):
            _match_text_signals(content, _JAVA_BACKEND_SIGNALS, backends)
        elif basename == "gemfile":
            _match_text_signals(content, _RUBY_BACKEND_SIGNALS, backends)
        elif basename == "composer.json":
            if "laravel/framework" in content.lower():
                _add_unique(backends, "Laravel")
            elif "symfony/" in content.lower():
                _add_unique(backends, "Symfony")
        elif basename == "schema.prisma":
            _parse_prisma_schema(content, databases)
        elif basename in ("docker-compose.yml", "docker-compose.yaml", ".env.example", ".env.sample"):
            _parse_infra_or_env(content, databases)
        else:
            _parse_source_hints(rel_path, content, frontends, backends, databases)

    paths = list(scan_data.get("file_paths", []) or [])
    languages = scan_data.get("languages", {}) or {}
    _apply_tree_fallbacks(paths, languages, frontends, backends, databases)

    return {
        "backend_framework": _format_detected(backends),
        "frontend_framework": _format_detected(frontends),
        "database": _format_detected(databases),
    }


def detect_frameworks(repo_path: str) -> dict:
    """
    Detect frameworks and databases from a locally cloned repository directory
    by collecting manifests, schemas, and key source files and running the shared detector.
    """
    file_contents: dict[str, str] = {}
    all_paths: list[str] = []
    languages: dict[str, int] = {}
    source_cap = 35
    source_read = 0

    for root, dirs, files in os.walk(repo_path):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fname in files:
            full = os.path.join(root, fname)
            rel_path = os.path.relpath(full, repo_path).replace("\\", "/")
            all_paths.append(rel_path)

            _, ext = os.path.splitext(fname)
            lower_ext = ext.lower()
            if ext:
                languages[ext] = languages.get(ext, 0) + 1

            lower_name = fname.lower()
            lower_rel = f"/{rel_path.lower()}"
            is_manifest = lower_name in _MANIFEST_FILENAMES
            is_signal_src = (
                source_read < source_cap
                and lower_ext in {".py", ".js", ".ts", ".mjs", ".go", ".prisma"}
                and (
                    lower_name in {"main.py", "app.py", "server.py", "server.js", "server.ts", "index.js", "index.ts", "db.py", "database.py"}
                    or "route" in lower_name
                    or "router" in lower_name
                    or any(d in lower_rel for d in ("/routes/", "/api/", "/server/", "/backend/"))
                )
            )
            if not (is_manifest or is_signal_src):
                continue

            try:
                with open(full, "r", encoding="utf-8", errors="ignore") as fh:
                    file_contents[rel_path] = fh.read(32_768)
                if is_signal_src and not is_manifest:
                    source_read += 1
            except OSError:
                pass

    return detect_frameworks_from_content(
        file_contents,
        {"file_paths": all_paths, "languages": languages},
    )
