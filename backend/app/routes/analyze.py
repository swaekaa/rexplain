"""
analyze.py  (Phase 14: PostgreSQL cache)
-----------------------------------------
Cache-first analysis endpoint.

Flow
----
1. Check DB for repo_url
2. Fetch latest commit SHA via GitHub API
3a. SHA matches → return cached analysis + restore RAG store → done (<1 s)
3b. SHA changed / not cached → run full pipeline → store result + RAG

Safety
------
* Every DB operation is wrapped in try/except; failures fall back gracefully.
* If DATABASE_URL is missing the route works exactly as before (no cache).

Logs
----
  [cache] hit      — returned from DB, no pipeline
  [cache] miss     — not in DB
  [cache] stale    — SHA changed, re-analysing
  [cache] updated  — new result written to DB
"""

import time
import logging
import gc
import psutil
import os
from concurrent.futures import ThreadPoolExecutor, as_completed

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from app.services.repo_cloner import clone_repository, delete_repository, CloneTimeoutError, CloneError, RepoNotAccessibleError
from app.services.repo_scanner import scan_repository
from app.services.dependency_parser import detect_frameworks, detect_frameworks_from_content
from app.services.github_fetcher import fetch_repo_fast
from app.services.architecture_builder import build_architecture
from app.services.diagram_generator import generate_architecture_diagram
from app.services.ai_explainer import generate_repo_explanation
from app.services.repo_intelligence import (
    extract_readme,
    detect_important_files,
    extract_api_routes,
    explain_folders,
    detect_entry_points,
    detect_doc_links,
)
from app.services.repo_metadata import fetch_repo_metadata
import app.services.cache_db as cache_db
from app.services.graph_builder import build_interactive_graph
from app.routes.deps import get_optional_user
import app.services.user_db as user_db

log = logging.getLogger("analyze")

router = APIRouter(prefix="/analyze", tags=["analysis"])


class RepoRequest(BaseModel):
    repo_url: str
    # Optional: if the frontend sends the thread_id to continue, returned back
    thread_id: str | None = None


# ── helpers ───────────────────────────────────────────────────────────────────

def _normalize_url(url: str) -> str:
    """Canonical form: lowercase, no trailing slash, no .git suffix."""
    url = url.strip().rstrip("/")
    if url.endswith(".git"):
        url = url[:-4]
        
    # Validate it has at least owner/repo format to prevent slow git timeouts
    temp = url
    if temp.startswith("http://"):
        temp = temp[7:]
    elif temp.startswith("https://"):
        temp = temp[8:]
    if temp.startswith("www."):
        temp = temp[4:]
    if temp.startswith("github.com/"):
        temp = temp[11:]
        
    if "/" not in temp:
        raise HTTPException(status_code=400, detail="Invalid format. Please enter a valid GitHub repository (e.g., username/repository).")

    if not url.startswith("http"):
        url = f"https://github.com/{url}"
    return url.lower()


def _try_restore_rag(repo_url: str, cached: dict) -> bool:
    """
    Attempt to restore the in-memory RAG store from cached embeddings + chunks.
    Returns True on success (chat will work immediately without re-embedding).
    """
    try:
        embeddings = cached.get("embeddings")
        chunks     = cached.get("chunks")
        if embeddings is not None and chunks:
            from app.services.retriever import restore_store
            restore_store(repo_url, embeddings, chunks)
            return True
    except Exception as exc:
        log.debug("[cache] RAG restore failed: %s", exc)
    return False


# ── route ─────────────────────────────────────────────────────────────────────

@router.post("/")
def analyze_repo(
    request: RepoRequest,
    current_user: dict | None = Depends(get_optional_user),
):
    print(f"\n[analyze] START processing request for {request.repo_url}")
    t_start = time.perf_counter()
    
    repo_url   = _normalize_url(request.repo_url)
    clone_path = None

    try:
        t0 = time.perf_counter()

        # ── 1. Cache probe ────────────────────────────────────────────────────
        probed_sha: str | None = None
        if cache_db.is_available():
            try:
                cached = cache_db.get_cached_analysis(repo_url)
                if cached is not None:
                    # Fetch latest SHA to validate freshness
                    probed_sha = cache_db.fetch_latest_commit_sha(repo_url)
                    stored_sha = cached.get("sha") or "unknown"
                    if stored_sha != "unknown" and (probed_sha is None or probed_sha == stored_sha):
                        # ── Cache HIT (SHA confirmed fresh, or remote SHA temporarily unreachable) ──
                        log.info("[cache] hit  %s  (sha=%s)", repo_url, stored_sha[:7])
                        rag_ready = _try_restore_rag(repo_url, cached)
                        result = dict(cached["analysis"])
                        result["rag_ready"]   = rag_ready
                        result["cache_hit"]   = True
                        result.setdefault("commit_sha", stored_sha)

                        # Rebuild interactive_graph if it's absent (cached before feature was added)
                        # or empty (graph builder previously returned no nodes).
                        graph = result.get("interactive_graph") or {}
                        if not graph.get("nodes"):
                            try:
                                tree = result.get("scan_results", {}).get("file_paths", [])
                                result["interactive_graph"] = build_interactive_graph(
                                    framework_data      = result.get("framework_detection", {}),
                                    scan_data           = result.get("scan_results", {}),
                                    api_routes          = result.get("api_routes", []),
                                    important_files     = result.get("important_files", []),
                                    folder_explanations = result.get("folder_explanations", {}),
                                    entry_points        = result.get("entry_points", []),
                                    file_tree_paths     = tree or None,
                                )
                                print("[graph] rebuilt for cached result")
                            except Exception as graph_err:
                                print(f"[graph] rebuild skipped: {graph_err}")
                                result["interactive_graph"] = {"nodes": [], "edges": []}

                        result["response_ms"] = int((time.perf_counter() - t0) * 1000)
                        print(f"[cache] hit — served in {result['response_ms']} ms")
                        return result
                    else:
                        log.info("[cache] stale %s  (stored=%s  latest=%s)",
                                 repo_url, stored_sha[:7], (probed_sha or "unknown")[:7])
                        print(f"[cache] stale — SHA changed, re-analysing")
                else:
                    log.info("[cache] miss %s", repo_url)
                    print("[cache] miss — running full pipeline")
            except Exception as exc:
                log.warning("[cache] probe error — continuing without cache: %s", exc)

        # Reuse probed SHA when available so misses don't repeat the lookup
        latest_sha = probed_sha or cache_db.fetch_latest_commit_sha(repo_url) or "unknown"

        # ── Phase 10 intelligence containers ──────────────────────────────────
        file_tree_paths: list[str] | None = None
        file_contents_map: dict | None = None

        # ── 2. Fast path: GitHub API ───────────────────────────────────────────
        fetch_ref = latest_sha if latest_sha != "unknown" else "HEAD"
        scan_data, file_contents = fetch_repo_fast(repo_url, ref=fetch_ref)

        if scan_data is not None and file_contents is not None:
            print(f"[timing] fast fetch done in {time.perf_counter() - t0:.2f}s")

            t1 = time.perf_counter()
            framework_data = detect_frameworks_from_content(file_contents, scan_data)
            print(f"[timing] framework detection done in {time.perf_counter() - t1:.2f}s "
                  f"(detected={framework_data})")

            file_contents_map = file_contents
            file_tree_paths   = scan_data.get("file_paths", list(file_contents.keys()))

        else:
            # ── 3. Slow path: full clone fallback ──────────────────────────────
            print("[info] API path unavailable — falling back to clone")

            clone_path = clone_repository(repo_url)

            import os
            t1 = time.perf_counter()
            scan_data = scan_repository(clone_path)
            print(f"[timing] scan done in {time.perf_counter() - t1:.2f}s "
                  f"(total_files={scan_data['total_files']})")

            t2 = time.perf_counter()
            framework_data = detect_frameworks(clone_path)
            print(f"[timing] framework detection done in {time.perf_counter() - t2:.2f}s "
                  f"(detected={framework_data})")

            file_contents_map = {}
            rel_paths = list(scan_data.get("file_paths", []))
            if not rel_paths:
                skip_dirs = {
                    ".git", "node_modules", "dist", "build", "venv", ".venv",
                    "__pycache__", ".next", ".nuxt", "out", ".cache", ".tox",
                }
                for root_dir, dirs, files in os.walk(clone_path):
                    dirs[:] = [d for d in dirs if d not in skip_dirs]
                    for fname in files:
                        full = os.path.join(root_dir, fname)
                        rel_paths.append(os.path.relpath(full, clone_path).replace("\\", "/"))
            file_tree_paths = rel_paths

            manifest_names = {
                "requirements.txt", "package.json", "pyproject.toml", "setup.py",
                "Pipfile", "go.mod", "Cargo.toml", "Gemfile", "pom.xml",
                "build.gradle", "build.gradle.kts", "composer.json", "schema.prisma",
                "Dockerfile", "docker-compose.yml", "docker-compose.yaml",
                ".env.example", ".env.sample", "drizzle.config.ts", "drizzle.config.js",
            }
            signal_names = {
                "main.py", "app.py", "server.py", "wsgi.py", "asgi.py", "urls.py",
                "server.js", "server.ts", "app.js", "app.ts", "index.js", "index.ts",
                "main.go", "main.rs", "database.py", "db.py", "database.ts", "db.ts",
                "supabase.ts", "supabase.js", "firebase.ts", "firebase.js",
            }
            readme_candidates = {"readme.md", "readme.rst", "readme.txt", "readme"}
            read_count = 0
            for rel_path in rel_paths:
                base = os.path.basename(rel_path)
                lower_base = base.lower()
                lower_rel = f"/{rel_path.lower()}"
                is_readme = lower_base in readme_candidates and "/" not in rel_path
                is_manifest = base in manifest_names
                is_signal = (
                    base in signal_names
                    or "route" in lower_base
                    or "router" in lower_base
                    or "controller" in lower_base
                    or any(d in lower_rel for d in ("/routes/", "/route/", "/routers/", "/api/", "/controllers/", "/server/"))
                ) and os.path.splitext(lower_base)[1] in {".py", ".js", ".ts", ".mjs", ".go", ".prisma"}
                if not (is_readme or is_manifest or is_signal):
                    continue
                if read_count >= 45 and not (is_readme or is_manifest):
                    continue
                full_path = os.path.join(clone_path, *rel_path.split("/"))
                if os.path.exists(full_path):
                    try:
                        with open(full_path, "r", encoding="utf-8", errors="ignore") as kf:
                            file_contents_map[rel_path] = kf.read(50_000 if is_readme else 32_768)
                            read_count += 1
                    except OSError:
                        pass

        # ── 4. Shared path: architecture + diagram + explanation ───────────────
        architecture = build_architecture(framework_data)

        repo_name = repo_url.rstrip("/").split("/")[-1].replace(".git", "")

        # ── 5. Phase 10: Intelligence enrichment ──────────────────────────────
        t_intel = time.perf_counter()

        readme_content = extract_readme(file_contents_map or {})

        tree_for_intel = (
            file_tree_paths
            if file_tree_paths
            else scan_data.get("key_files", [])
        )

        important_files     = detect_important_files(tree_for_intel)
        api_routes          = extract_api_routes(file_contents_map or {})
        folder_explanations = explain_folders(tree_for_intel)
        entry_points        = detect_entry_points(tree_for_intel)
        doc_links           = detect_doc_links(tree_for_intel)

        print(f"[timing] intelligence done in {time.perf_counter() - t_intel:.2f}s "
              f"(routes={len(api_routes)}, files={len(important_files)})")

        # ── 6. Diagram ────────────────────────────────────────────────────────
        t3 = time.perf_counter()
        try:
            diagram = generate_architecture_diagram(
                architecture,
                repo_name,
                file_tree_paths=tree_for_intel,
            )
            print(f"[timing] diagram done in {time.perf_counter() - t3:.2f}s")
        except Exception as diag_err:
            print(f"[diagram] generation skipped: {diag_err}")
            diagram = None

        explanation = generate_repo_explanation(framework_data, scan_data)

        # ── 7 + 8. Metadata fetch + RAG embedding in parallel ────────────────
        t_rag            = time.perf_counter()
        rag_ready        = False
        rag_embeddings   = None
        rag_chunks_plain = None

        def _do_metadata():
            return fetch_repo_metadata(repo_url, clone_path)

        def _do_rag():
            from app.services.embeddings import build_chunks, get_model
            from app.services.retriever import build_store as _build_store, serialize_store
            _chunks = build_chunks(
                file_contents_map or {},
                extra_context={
                    "ai_explanation":      explanation,
                    "folder_explanations": folder_explanations,
                    "api_routes":          api_routes,
                    "important_files":     important_files,
                },
            )
            _model  = get_model()
            _store  = _build_store(repo_url, _chunks, _model)
            _emb, _chk = serialize_store(_store)
            return _store, _emb, _chk, _chunks

        metadata = {}
        with ThreadPoolExecutor(max_workers=2) as _ex:
            _mfut = _ex.submit(_do_metadata)
            _rfut = _ex.submit(_do_rag)

            try:
                metadata = _mfut.result(timeout=20)
            except Exception as _me:
                print(f"[metadata] fetch failed (non-fatal): {_me}")

            try:
                _rag_store, rag_embeddings, rag_chunks_plain, rag_chunks = _rfut.result(timeout=120)
                rag_ready = True
                print(f"[timing] RAG index built in {time.perf_counter() - t_rag:.2f}s "
                      f"({len(rag_chunks)} chunks)")
            except Exception as _re:
                print(f"[rag] index build skipped: {_re}")

        print(f"[timing] TOTAL pipeline: {time.perf_counter() - t0:.2f}s")

        # ── 9. Interactive graph ──────────────────────────────────────────────
        try:
            interactive_graph = build_interactive_graph(
                framework_data=framework_data,
                scan_data=scan_data,
                api_routes=api_routes,
                important_files=important_files,
                folder_explanations=folder_explanations,
                entry_points=entry_points,
                file_tree_paths=tree_for_intel,
            )
        except Exception as graph_err:
            print(f"[graph] build skipped: {graph_err}")
            interactive_graph = {"nodes": [], "edges": []}

        # ── 10. Compose response ──────────────────────────────────────────────
        result = {
            "repo_url":           repo_url,
            "scan_results":       scan_data,
            "framework_detection": framework_data,
            "architecture":       architecture,
            "diagram":            diagram,
            "ai_explanation":     explanation,
            "readme":             readme_content,
            "api_routes":         api_routes,
            "important_files":    important_files,
            "folder_explanations": folder_explanations,
            "entry_points":       entry_points,
            "doc_links":          doc_links,
            "metadata":           metadata,
            "rag_ready":          rag_ready,
            "cache_hit":          False,
            "commit_sha":         latest_sha,
            "interactive_graph":  interactive_graph,
        }

        # ── 10. Persist to cache ──────────────────────────────────────────────
        if cache_db.is_available():
            try:
                ok = cache_db.upsert_analysis(
                    repo_url   = repo_url,
                    commit_sha = latest_sha,
                    analysis   = result,
                    embeddings = rag_embeddings,
                    chunks     = rag_chunks_plain,
                )
                if ok:
                    log.info("[cache] updated %s  (sha=%s)", repo_url, latest_sha[:7])
                    print(f"[cache] updated — stored in DB")
            except Exception as exc:
                log.warning("[cache] upsert error (non-fatal): %s", exc)

        # ── 10b. If user is authenticated, track repo + create initial thread ──
        initial_thread = None
        if current_user and user_db.is_available():
            try:
                user_db.touch_user_repository(
                    user_id=current_user["id"],
                    repo_url=repo_url,
                )
                # Create initial thread only if this is a fresh analysis (not cache hit)
                if not result.get("cache_hit"):
                    initial_thread = user_db.create_thread(
                        user_id=current_user["id"],
                        repo_url=repo_url,
                        title="Initial Analysis",
                    )
            except Exception as exc:
                log.warning("[analyze] user tracking failed (non-fatal): %s", exc)

        if initial_thread:
            result["initial_thread_id"] = initial_thread["id"]
        elif request.thread_id:
            # If caller passed an existing thread_id, echo it back
            result["initial_thread_id"] = request.thread_id

        return result

    except RepoNotAccessibleError as e:
        raise HTTPException(status_code=403, detail=str(e))

    except CloneTimeoutError as e:
        raise HTTPException(status_code=408, detail=str(e))

    except CloneError as e:
        raise HTTPException(status_code=422, detail=f"Clone failed: {e}")

    finally:
        delete_repository(clone_path)
        
        # Free memory and log usage
        # Clean up local variables that hold large data
        try:
            rag_chunks_len = len(rag_chunks_plain) if 'rag_chunks_plain' in locals() else 0
            emb_size = rag_embeddings.nbytes / 1024 / 1024 if 'rag_embeddings' in locals() and hasattr(rag_embeddings, 'nbytes') else 0
            
            # Explicitly delete large variables
            if 'rag_embeddings' in locals(): del rag_embeddings
            if 'rag_chunks_plain' in locals(): del rag_chunks_plain
            if 'file_contents' in locals(): del file_contents
            if 'interactive_graph' in locals(): del interactive_graph
            
            gc.collect()
            
            import os
            process = psutil.Process(os.getpid())
            mem_info = process.memory_info()
            mem_mb = mem_info.rss / 1024 / 1024
            
            log.info(f"[memory] After analysis: RAM={mem_mb:.2f}MB, Chunks={rag_chunks_len}, EmbSize={emb_size:.2f}MB")
        except Exception as e:
            log.warning(f"[memory] Logging failed: {e}")

        print(f"[analyze] END processing request in {time.perf_counter() - t_start:.2f}s")