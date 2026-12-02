"""
repo_scanner.py
---------------
Walks a locally cloned repository directory and produces a structured summary
matching the shape returned by github_fetcher._build_scan_data().
"""

import os
from collections import defaultdict

SKIP_DIRS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    "venv",
    ".venv",
    "__pycache__",
    ".next",
    ".nuxt",
    "out",
    ".cache",
    ".tox",
    "coverage",
}

IMPORTANT_NAMES = {
    "main.py",
    "app.py",
    "server.py",
    "wsgi.py",
    "asgi.py",
    "server.js",
    "server.ts",
    "index.js",
    "index.ts",
    "main.go",
    "main.rs",
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "go.mod",
    "Cargo.toml",
    "schema.prisma",
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
}


def scan_repository(repo_path: str) -> dict:
    """Scan a cloned repo directory and return counts, language breakdown, key files, and POSIX paths."""
    total_files = 0
    languages: dict[str, int] = defaultdict(int)
    key_files: list[str] = []
    file_paths: list[str] = []

    for root, dirs, files in os.walk(repo_path):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]

        for file in files:
            total_files += 1
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, repo_path).replace("\\", "/")
            file_paths.append(rel_path)

            _, ext = os.path.splitext(file)
            if ext:
                languages[ext] += 1

            if file in IMPORTANT_NAMES and len(key_files) < 20:
                key_files.append(rel_path)

    return {
        "total_files": total_files,
        "languages": dict(languages),
        "key_files": key_files,
        "file_paths": file_paths,
    }
