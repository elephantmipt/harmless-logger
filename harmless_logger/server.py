from __future__ import annotations

from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .storage import list_runs, read_metrics_cached, read_run_meta, runs_dir

import shutil


STATIC_DIR = Path(__file__).resolve().parent / "static"


def create_app(project_dir: str | Path) -> FastAPI:
    project_dir = Path(project_dir).expanduser().resolve()
    app = FastAPI(title="Harmless Logger")
    app.state.project_dir = project_dir

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/api/runs")
    def api_runs() -> Dict[str, Any]:
        return {
            "project_dir": str(project_dir),
            "runs": list_runs(project_dir),
        }

    @app.get("/api/runs/{run_id}")
    def api_run(run_id: str) -> Dict[str, Any]:
        run_path = runs_dir(project_dir) / run_id
        if not run_path.exists():
            raise HTTPException(status_code=404, detail="run not found")
        return {"run": read_run_meta(run_path) or {"id": run_id, "name": run_id}}

    @app.get("/api/runs/{run_id}/metrics")
    def api_metrics(run_id: str) -> Dict[str, Any]:
        run_path = runs_dir(project_dir) / run_id
        if not run_path.exists():
            raise HTTPException(status_code=404, detail="run not found")
        data = read_metrics_cached(run_path)
        return {
            "run_id": run_id,
            **data,
        }

    @app.delete("/api/runs/{run_id}")
    def api_delete_run(run_id: str) -> JSONResponse:
        runs_root = runs_dir(project_dir).resolve()
        run_path = (runs_root / run_id).resolve()
        if runs_root not in run_path.parents and run_path != runs_root:
            raise HTTPException(status_code=400, detail="invalid run id")
        if not run_path.exists():
            raise HTTPException(status_code=404, detail="run not found")
        shutil.rmtree(run_path)
        return JSONResponse({"deleted": run_id})

    return app
