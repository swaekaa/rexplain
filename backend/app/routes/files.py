import base64
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import requests
from app.services.github_fetcher import github_get

router = APIRouter(prefix="/files", tags=["files"])


class FileRequest(BaseModel):
    repo_url: str
    file_path: str


@router.post("/content")
def get_file_content(request: FileRequest):
    """Fetch file content from raw.githubusercontent.com first, falling back to GitHub Contents API."""
    repo_url = request.repo_url.strip().rstrip("/")
    parts = [p for p in repo_url.split("/") if p]
    if len(parts) < 2:
        raise HTTPException(
            status_code=400,
            detail="Invalid repository format. Please provide owner/repo or a valid GitHub URL.",
        )

    owner, repo = parts[-2], parts[-1].replace(".git", "")
    clean_path = request.file_path.replace("\\", "/").lstrip("/")
    if not clean_path:
        raise HTTPException(status_code=400, detail="Missing file_path.")

    # Primary path: raw.githubusercontent.com avoids GitHub REST API 60 req/hr rate limit.
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/HEAD/{clean_path}"
    try:
        raw_res = github_get(raw_url, timeout=(10, 20), accept_json=False)
        if raw_res.status_code == 200:
            return {"content": raw_res.text}
    except requests.exceptions.Timeout:
        return {"content": "", "error": "GitHub fetch timeout"}
    except Exception as exc:
        print(f"[github] raw fetch error for {clean_path}: {exc}")

    # Secondary path: GitHub Contents REST API (handles edge cases / symlinks / default ref quirks).
    api_url = f"https://api.github.com/repos/{owner}/{repo}/contents/{clean_path}"
    try:
        r = github_get(api_url, timeout=(10, 20), accept_json=True)
        if r.status_code == 200:
            data = r.json()
            if isinstance(data, dict) and data.get("encoding") == "base64":
                content = base64.b64decode(data["content"]).decode("utf-8", errors="ignore")
                return {"content": content}
            if isinstance(data, dict) and "content" in data:
                return {"content": data["content"]}
            return {"content": "", "error": "File encoding not supported."}
        if r.status_code == 403:
            return {"content": "", "error": "GitHub API rate limit reached for this file."}
        return {"content": "", "error": f"File not found or not accessible ({r.status_code})."}
    except requests.exceptions.Timeout:
        print("[github] fetch timeout")
        return {"content": "", "error": "GitHub fetch timeout"}
    except Exception as exc:
        print(f"[github] file fetch error: {exc}")
        return {"content": "", "error": "GitHub fetch failed"}
