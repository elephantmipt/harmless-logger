from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional


def runs_dir(project_dir: str | Path) -> Path:
    return Path(project_dir).expanduser().resolve() / ".hl" / "runs"


def read_run_meta(run_dir: Path) -> Optional[Dict[str, Any]]:
    meta_path = run_dir / "run.json"
    if not meta_path.exists():
        return None
    try:
        with meta_path.open("r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def list_runs(project_dir: str | Path) -> List[Dict[str, Any]]:
    root = runs_dir(project_dir)
    if not root.exists():
        return []

    runs: List[Dict[str, Any]] = []
    for run_path in root.iterdir():
        if not run_path.is_dir():
            continue
        meta = read_run_meta(run_path) or {
            "id": run_path.name,
            "name": run_path.name,
        }
        meta["id"] = meta.get("id", run_path.name)
        meta["name"] = meta.get("name", run_path.name)
        runs.append(meta)

    runs.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return runs


def read_metrics(run_dir: Path) -> Dict[str, Any]:
    metrics_path = run_dir / "metrics.jsonl"
    if not metrics_path.exists():
        return {"metrics": {}, "entries": [], "metric_names": []}

    series: Dict[str, List[Dict[str, Any]]] = {}
    entries: List[Dict[str, Any]] = []
    metric_names = set()
    with metrics_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except Exception:
                continue

            metrics = entry.get("metrics", {})
            step = entry.get("step")
            ts = entry.get("t")
            if not isinstance(metrics, dict):
                continue

            entries.append({
                "step": step,
                "t": ts,
                "metrics": metrics,
            })

            for name, value in metrics.items():
                metric_names.add(name)
                series.setdefault(name, []).append({
                    "step": step,
                    "value": value,
                    "t": ts,
                })

    return {
        "metrics": series,
        "entries": entries,
        "metric_names": sorted(metric_names),
    }
