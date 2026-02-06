from __future__ import annotations

import json
import os
import socket
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional
import numbers


@dataclass
class RunInfo:
    run_id: str
    name: str
    project_dir: Path
    run_dir: Path
    metrics_path: Path
    meta_path: Path


class Run:
    def __init__(self, info: RunInfo, config: Optional[Dict[str, Any]] = None) -> None:
        self.info = info
        self.config = config or {}
        self._step = 0
        self._lock = threading.Lock()

    def log(self, metrics: Dict[str, Any], step: Optional[int] = None) -> None:
        if not isinstance(metrics, dict) or not metrics:
            raise ValueError("metrics must be a non-empty dict")

        cleaned: Dict[str, float] = {}
        for key, value in metrics.items():
            if not isinstance(key, str) or not key:
                raise ValueError("metric names must be non-empty strings")
            cleaned[key] = _coerce_number(value)

        with self._lock:
            if step is None:
                step = self._step
                self._step += 1

            entry = {
                "t": _utc_now_iso(),
                "step": step,
                "metrics": cleaned,
            }

            _append_jsonl(self.info.metrics_path, entry)

    def log_scalar(self, name: str, value: Any, step: Optional[int] = None) -> None:
        self.log({name: value}, step=step)

    def finish(self) -> None:
        meta = _read_json(self.info.meta_path) or {}
        meta["finished_at"] = _utc_now_iso()
        _write_json(self.info.meta_path, meta)

    def __enter__(self) -> "Run":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.finish()


def init(
    project_dir: str | Path = ".",
    name: Optional[str] = None,
    config: Optional[Dict[str, Any]] = None,
    run_id: Optional[str] = None,
) -> Run:
    project_dir = Path(project_dir).expanduser().resolve()
    runs_dir = project_dir / ".hl" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)

    if run_id is None:
        while True:
            candidate = _generate_run_id()
            run_dir = runs_dir / candidate
            try:
                run_dir.mkdir(parents=True, exist_ok=False)
                run_id = candidate
                break
            except FileExistsError:
                continue
    else:
        run_dir = runs_dir / run_id
        if run_dir.exists():
            raise FileExistsError(f"run_id {run_id!r} already exists")
        run_dir.mkdir(parents=True, exist_ok=False)

    meta_path = run_dir / "run.json"
    metrics_path = run_dir / "metrics.jsonl"

    meta = {
        "id": run_id,
        "name": name or run_id,
        "created_at": _utc_now_iso(),
        "config": config or {},
        "host": socket.gethostname(),
        "pid": os.getpid(),
    }
    _write_json(meta_path, meta)

    info = RunInfo(
        run_id=run_id,
        name=meta["name"],
        project_dir=project_dir,
        run_dir=run_dir,
        metrics_path=metrics_path,
        meta_path=meta_path,
    )
    return Run(info, config=config)


def _generate_run_id() -> str:
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    rand = uuid.uuid4().hex[:8]
    return f"{ts}_{rand}"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _coerce_number(value: Any) -> float:
    if isinstance(value, bool):
        raise ValueError("metric values must be numeric, not bool")
    if isinstance(value, numbers.Integral):
        return int(value)
    if isinstance(value, numbers.Real):
        return float(value)
    try:
        return float(value)
    except Exception as exc:
        raise ValueError(f"metric value {value!r} is not numeric") from exc


def _append_jsonl(path: Path, entry: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, separators=(",", ":")))
        f.write("\n")


def _write_json(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, sort_keys=True)


def _read_json(path: Path) -> Optional[Dict[str, Any]]:
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)
