"""
graph_builder.py
----------------
Constructs a clean, compact, non-overlapping React Flow architecture graph
from detected frameworks, folders, API routes, and important files.

Columns represent active architectural tiers (left to right):
  frontend -> route -> backend -> database
with an optional infra / tooling lane positioned cleanly below.
Only active tiers consume horizontal column slots, eliminating dead gaps and
keeping complex monorepo diagrams legible without overlapping nodes.
"""

from __future__ import annotations

from collections import defaultdict
import os


_FOLDER_LAYER: dict[str, tuple[str, str, str]] = {
    # Frontend
    "frontend":     ("frontend", "Frontend App",   "devices"),
    "client":       ("frontend", "Frontend Client","devices"),
    "components":   ("frontend", "UI Components",  "widgets"),
    "pages":        ("frontend", "Pages",          "web"),
    "hooks":        ("frontend", "Custom Hooks",   "tune"),
    "store":        ("frontend", "State Store",    "memory"),
    "context":      ("frontend", "React Context",  "share"),
    "layouts":      ("frontend", "Layouts",        "dashboard"),
    "styles":       ("frontend", "Stylesheets",    "palette"),
    "public":       ("frontend", "Public Assets",  "folder_open"),
    # API Routes
    "routes":       ("route",    "API Endpoints",  "route"),
    "route":        ("route",    "API Endpoints",  "route"),
    "routers":      ("route",    "API Routers",    "route"),
    "controllers":  ("route",    "Controllers",    "alt_route"),
    "api":          ("route",    "API Layer",      "api"),
    "graphql":      ("route",    "GraphQL",        "hub"),
    "grpc":         ("route",    "gRPC",           "hub"),
    # Backend Logic
    "backend":      ("backend",  "Backend App",    "dns"),
    "server":       ("backend",  "Backend Server", "dns"),
    "services":     ("backend",  "Business Logic", "settings"),
    "service":      ("backend",  "Business Logic", "settings"),
    "core":         ("backend",  "Core Module",    "deployed_code"),
    "middleware":   ("backend",  "Middleware",     "security"),
    "utils":        ("backend",  "Utilities",      "build"),
    "helpers":      ("backend",  "Helpers",        "build"),
    "tasks":        ("backend",  "Async Tasks",    "schedule"),
    "workers":      ("backend",  "Workers",        "engineering"),
    "repositories": ("backend",  "Repositories",   "storage"),
    "lib":          ("backend",  "Libraries",      "code"),
    "shared":       ("backend",  "Shared Code",    "folder_shared"),
    # Models & Database
    "models":       ("model",    "Data Models",    "schema"),
    "model":        ("model",    "Data Models",    "schema"),
    "schemas":      ("model",    "Schemas",        "data_object"),
    "prisma":       ("database", "Prisma ORM",     "table_chart"),
    "supabase":     ("database", "Supabase",       "cloud_sync"),
    "db":           ("database", "Database Layer", "database"),
    "database":     ("database", "Database Layer", "database"),
    "migrations":   ("database", "Migrations",     "swap_vert"),
    "alembic":      ("database", "DB Migrations",  "swap_vert"),
    "cache":        ("database", "Cache Layer",    "bolt"),
    # Infra
    ".github":      ("infra",    "GitHub CI/CD",   "deployed_code"),
    "workflows":    ("infra",    "CI Workflows",   "deployed_code"),
    "docker":       ("infra",    "Docker",         "view_in_ar"),
    "k8s":          ("infra",    "Kubernetes",     "cloud"),
    "terraform":    ("infra",    "Infrastructure", "cloud_queue"),
    "scripts":      ("infra",    "Scripts",        "terminal"),
    "config":       ("infra",    "Configuration",  "tune"),
}

_LAYER_ORDER = ["frontend", "route", "backend", "database"]
_COL_X_STEP = 310
_BASE_Y = 60

_LAYER_META = {
    "frontend": ("Frontend", "User interface and client application", "web_asset"),
    "route":    ("API Routes", "HTTP endpoints and request routers", "route"),
    "backend":  ("Backend", "Server application logic and services", "dns"),
    "database": ("Data & DB", "Database engine, ORM models, and migrations", "database"),
    "infra":    ("DevOps & Config", "Containers, CI/CD, and repo configuration", "settings_applications"),
}

_NODE_HEIGHT = {
    "layerNode": 96,
    "frameworkNode": 76,
    "folderNode": 90,
    "routeNode": 76,
    "fileNode": 72,
}


def _collect_folder_files(file_tree_paths: list[str]) -> dict[str, list[str]]:
    """Map folder name (lowercase and exact) to repo-relative file paths inside it."""
    folder_files: dict[str, list[str]] = defaultdict(list)
    for raw_path in file_tree_paths or []:
        path = raw_path.replace("\\", "/")
        parts = path.split("/")
        for seg in parts[:-1]:
            if seg.lower() in _FOLDER_LAYER and len(folder_files[seg.lower()]) < 12:
                folder_files[seg.lower()].append(path)
    return folder_files


def _classify_key_file_layer(rel_path: str) -> str:
    lower = f"/{rel_path.lower()}"
    base = lower.rsplit("/", 1)[-1]
    if any(k in lower for k in ("schema.prisma", "alembic", "supabase", "/db/", "/database/", "drizzle")):
        return "database"
    if any(k in lower for k in ("/routes/", "/router", "/api/", "urls.py")):
        return "route"
    if any(k in lower for k in ("/frontend/", "/client/", "/components/", "/pages/", "vite.config", "next.config", "tailwind")):
        return "frontend"
    if base in {"dockerfile", "docker-compose.yml", "docker-compose.yaml"} or ".github/" in lower:
        return "infra"
    return "backend"


def _add_node(nodes: list[dict], node_id: str, node_type: str, x: int, y: int, data: dict) -> int:
    nodes.append({
        "id": node_id,
        "type": node_type,
        "position": {"x": x, "y": y},
        "data": data,
    })
    return y + _NODE_HEIGHT.get(node_type, 82)


def build_interactive_graph(
    framework_data: dict | None = None,
    scan_data: dict | None = None,
    api_routes: list[str] | None = None,
    important_files: list[str] | None = None,
    folder_explanations: dict | None = None,
    entry_points: list[str] | None = None,
    file_tree_paths: list[str] | None = None,
    *,
    framework_detection: dict | None = None,
    total_files: int = 0,
    languages: dict | None = None,
) -> dict:
    """
    Build a structured, non-overlapping React Flow architecture graph.
    Returns: {"nodes": [...], "edges": [...], "stats": {...}}
    """
    fw = framework_data or framework_detection or {}
    scan = scan_data or {}
    total_files = total_files or scan.get("total_files", 0)
    fe_fw = fw.get("frontend_framework")
    be_fw = fw.get("backend_framework")
    db_fw = fw.get("database")
    routes = list(api_routes or [])
    imp_files = [f.replace("\\", "/") for f in (important_files or entry_points or [])]
    all_paths = [p.replace("\\", "/") for p in (file_tree_paths or scan.get("file_paths") or [])]
    folder_files = _collect_folder_files(all_paths)

    # Group folders into their primary column buckets ("model" merges under "database").
    folders_by_col: dict[str, list[tuple[str, str, str, str]]] = defaultdict(list)
    seen_folder_keys: set[str] = set()
    for folder_name, desc in (folder_explanations or {}).items():
        key = folder_name.lower()
        if key in _FOLDER_LAYER and key not in seen_folder_keys:
            raw_layer, label, icon = _FOLDER_LAYER[key]
            col_layer = "database" if raw_layer == "model" else raw_layer
            folders_by_col[col_layer].append((folder_name, label, icon, desc))
            seen_folder_keys.add(key)

    # Determine which architectural tiers are genuinely active for this repo.
    has_fe = bool(fe_fw or folders_by_col["frontend"])
    has_routes = bool(routes or folders_by_col["route"])
    has_be = bool(be_fw or folders_by_col["backend"] or has_routes)
    has_db = bool(db_fw or folders_by_col["database"])

    active_cols = [
        col for col, active in (
            ("frontend", has_fe),
            ("route", has_routes),
            ("backend", has_be),
            ("database", has_db),
        ) if active
    ]
    if not active_cols:
        active_cols = ["backend"]

    nodes: list[dict] = []
    edges: list[dict] = []
    edge_counter = 0

    def add_edge(src: str, tgt: str, edge_type: str = "contains", label: str = "") -> None:
        nonlocal edge_counter
        edge_counter += 1
        edges.append({
            "id": f"e{edge_counter}",
            "source": src,
            "target": tgt,
            "type": "smoothstep",
            "animated": edge_type == "tier-flow",
            "label": label,
            "data": {"edgeType": edge_type},
        })

    # Place primary columns sequentially so there are no empty horizontal gaps.
    col_x = {col: idx * _COL_X_STEP for idx, col in enumerate(active_cols)}
    col_bottom: dict[str, int] = {}

    for col in active_cols:
        x = col_x[col]
        y = _BASE_Y
        title, layer_desc, icon = _LAYER_META[col]
        layer_id = f"layer-{col}"

        # Top-level layer summary badge lists child files relevant to this layer.
        layer_files: list[str] = []
        for fn, *_ in folders_by_col[col]:
            layer_files.extend(folder_files.get(fn.lower(), [])[:3])
        if not layer_files:
            layer_files = [f for f in imp_files if _classify_key_file_layer(f) == col][:4]

        y = _add_node(nodes, layer_id, "layerNode", x, y, {
            "label": title,
            "description": layer_desc,
            "files": layer_files[:6],
            "layer": col,
            "icon": icon,
            "meta": {"folder_count": len(folders_by_col[col])},
        })

        # Framework badge node (supports comma-separated dual stacks cleanly)
        fw_value = {"frontend": fe_fw, "backend": be_fw, "database": db_fw}.get(col)
        if fw_value:
            for f_idx, part in enumerate([p.strip() for p in fw_value.split(",")[:2] if p.strip()]):
                fw_id = f"fw-{col}-{f_idx}"
                y = _add_node(nodes, fw_id, "frameworkNode", x + 12, y, {
                    "label": part,
                    "description": f"Detected {col} technology: {part}",
                    "files": layer_files[:5],
                    "layer": col,
                    "icon": "layers" if col != "database" else "database",
                    "meta": {"framework": part},
                })
                add_edge(layer_id, fw_id, "tech", "uses")

        # Routes preview inside the API Routes column
        if col == "route" and routes:
            for r_idx, route in enumerate(routes[:6]):
                parts = route.split(" ", 1)
                method = parts[0] if len(parts) > 1 else "GET"
                path_str = parts[1] if len(parts) > 1 else route
                route_id = f"route-{r_idx}"
                y = _add_node(nodes, route_id, "routeNode", x + 12, y, {
                    "label": route,
                    "description": f"HTTP {method} handler mapped to {path_str}",
                    "files": layer_files[:4],
                    "layer": "route",
                    "icon": "route",
                    "meta": {"method": method, "path": path_str},
                })
                add_edge(layer_id, route_id, "contains")

        # Architectural folders (cap 4 per column so vertical height stays scannable)
        for fn, short_label, f_icon, f_desc in folders_by_col[col][:4]:
            fid = f"folder-{col}-{fn.lower()}"
            matched = folder_files.get(fn.lower(), [])
            raw_layer = _FOLDER_LAYER[fn.lower()][0]
            y = _add_node(nodes, fid, "folderNode", x + 12, y, {
                "label": fn,
                "subtitle": short_label,
                "description": f_desc,
                "files": matched[:8],
                "layer": raw_layer,
                "icon": f_icon,
                "meta": {"folder": fn, "file_count": len(matched)},
            })
            add_edge(layer_id, fid, "contains")

        # Entry-point / schema key files only when column has sparse folder coverage
        if len(folders_by_col[col]) < 2:
            col_entry_files = [
                f for f in imp_files
                if _classify_key_file_layer(f) == col
                and os.path.basename(f).lower() not in {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", ".gitignore"}
            ][:2]
            for idx, fpath in enumerate(col_entry_files):
                node_id = f"file-{col}-{idx}"
                y = _add_node(nodes, node_id, "fileNode", x + 12, y, {
                    "label": os.path.basename(fpath),
                    "description": fpath,
                    "files": [fpath],
                    "layer": col,
                    "icon": "description",
                    "meta": {"path": fpath},
                })
                add_edge(layer_id, node_id, "contains")

        col_bottom[col] = y

    # Connect primary architectural tiers left -> right
    tier_labels = {
        ("frontend", "route"): "HTTP / API",
        ("frontend", "backend"): "HTTP",
        ("route", "backend"): "dispatches",
        ("backend", "database"): "ORM / Queries",
        ("frontend", "database"): "BaaS SDK",
    }
    for i in range(len(active_cols) - 1):
        src_col = active_cols[i]
        tgt_col = active_cols[i + 1]
        label = tier_labels.get((src_col, tgt_col), "connects")
        add_edge(f"layer-{src_col}", f"layer-{tgt_col}", "tier-flow", label)

    # Optional DevOps / Config lane anchored safely below all primary columns
    infra_folders = folders_by_col.get("infra", [])[:3]
    infra_files = [
        f for f in imp_files
        if _classify_key_file_layer(f) == "infra"
    ][:2]
    if infra_folders or infra_files:
        max_primary_y = max(col_bottom.values()) if col_bottom else 260
        infra_y = max_primary_y + 56
        # Center horizontally under the active columns
        infra_x = max(0, ((len(active_cols) - 1) * _COL_X_STEP) // 2)
        _add_node(nodes, "layer-infra", "layerNode", infra_x, infra_y, {
            "label": "DevOps & Config",
            "description": "Containers, CI/CD pipelines, and configuration",
            "files": [f for fn, *_ in infra_folders for f in folder_files.get(fn.lower(), [])[:2]] + infra_files,
            "layer": "infra",
            "icon": "settings_applications",
            "meta": {"folder_count": len(infra_folders)},
        })
        if "layer-backend" in {n["id"] for n in nodes}:
            add_edge("layer-infra", "layer-backend", "infra", "configures")

        child_x = infra_x + 280
        child_y = infra_y
        for fn, short_label, f_icon, f_desc in infra_folders[:2]:
            matched = folder_files.get(fn.lower(), [])
            fid = f"folder-infra-{fn.lower()}"
            child_y = _add_node(nodes, fid, "folderNode", child_x, child_y, {
                "label": fn,
                "subtitle": short_label,
                "description": f_desc,
                "files": matched[:6],
                "layer": "infra",
                "icon": f_icon,
                "meta": {"folder": fn, "file_count": len(matched)},
            })
            add_edge("layer-infra", fid, "contains")

        if not infra_folders:
            for idx, fpath in enumerate(infra_files[:2]):
                fid = f"file-infra-{idx}"
                child_y = _add_node(nodes, fid, "fileNode", child_x, child_y, {
                    "label": os.path.basename(fpath),
                    "description": fpath,
                    "files": [fpath],
                    "layer": "infra",
                    "icon": "description",
                    "meta": {"path": fpath},
                })
                add_edge("layer-infra", fid, "contains")

    return {
        "nodes": nodes,
        "edges": edges,
        "stats": {
            "total_nodes": len(nodes),
            "total_edges": len(edges),
            "layers": active_cols,
            "total_files": total_files,
        },
    }
