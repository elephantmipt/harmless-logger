# Harmless Logger

A small local experiment logger with a lightweight web UI.

## Install

```bash
pip install -e .
```

## Log scalars

```python
from harmless_logger import init

run = init("./my_project", name="baseline")
run.log({"loss": 0.9, "acc": 0.1})
run.log({"loss": 0.7, "acc": 0.2})
run.finish()
```

Or run the included example:

```bash
python examples/simple.py
```

### Custom x-axis

Log a metric like `training_step` and then select it in the UI under **X Axis**:

```python
run.log({"training_step": 100, "loss": 0.9})
run.log({"training_step": 200, "loss": 0.7})
```

You can also just pass `step=...` to `run.log(...)` and keep the x-axis as `step`.

## Start the UI

```bash
hl serve --project ./my_project --host 127.0.0.1 --port 8000
```

Then open `http://127.0.0.1:8000` in your browser.

## Data layout

Logs are stored under the project directory:

```
my_project/
  .hl/
    runs/
      <run_id>/
        run.json
        metrics.jsonl
```

`metrics.jsonl` contains one JSON object per line with a timestamp, step, and metric dict.
