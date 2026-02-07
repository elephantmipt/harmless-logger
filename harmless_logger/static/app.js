const runsEl = document.getElementById("runs");
const metricListEl = document.getElementById("metricList");
const xAxisSelect = document.getElementById("xAxisSelect");
const smoothingRange = document.getElementById("smoothingRange");
const smoothingValue = document.getElementById("smoothingValue");
const plotsEl = document.getElementById("plots");
const emptyEl = document.getElementById("empty");
const projectEl = document.getElementById("project");
const refreshBtn = document.getElementById("refreshBtn");
const loadAllRunsBtn = document.getElementById("loadAllRunsBtn");

const RUN_COLORS = [
  "#2F6FED",
  "#00A878",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#14B8A6",
  "#F97316",
  "#84CC16",
  "#0EA5E9",
  "#EC4899",
];

const state = {
  runs: [],
  selected: new Set(),
  metricsByRun: new Map(),
  metrics: [],
  metricVisibility: new Map(),
  xKey: "step",
  runColors: new Map(),
  smoothing: 1,
  metricsMtime: new Map(),
};

function hexToRgba(hex, alpha) {
  const cleaned = hex.replace("#", "");
  if (cleaned.length !== 6) return hex;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function ema(values, window) {
  if (window <= 1) return values.slice();
  const alpha = 2 / (window + 1);
  const result = [];
  let prev = values[0];
  result.push(prev);
  for (let i = 1; i < values.length; i += 1) {
    const next = alpha * values[i] + (1 - alpha) * prev;
    result.push(next);
    prev = next;
  }
  return result;
}

function runColorKey(runId) {
  return `hl:color:${runId}`;
}

function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function colorForRun(runId) {
  if (!runId) return RUN_COLORS[0];
  if (state.runColors.has(runId)) {
    return state.runColors.get(runId);
  }
  try {
    const stored = localStorage.getItem(runColorKey(runId));
    if (stored) {
      state.runColors.set(runId, stored);
      return stored;
    }
  } catch (err) {
    // Ignore storage errors; fall back to deterministic palette.
  }
  const idx = hashString(String(runId)) % RUN_COLORS.length;
  return RUN_COLORS[idx];
}

function setRunColor(runId, color) {
  if (!runId || !color) return;
  state.runColors.set(runId, color);
  try {
    localStorage.setItem(runColorKey(runId), color);
  } catch (err) {
    // Ignore storage errors.
  }
}

function closeAllPalettes() {
  document.querySelectorAll(".color-palette.open").forEach((palette) => {
    palette.classList.remove("open");
  });
}

function formatTimestamp(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

async function loadRuns() {
  try {
    const res = await fetch("/api/runs");
    const data = await res.json();
    state.runs = data.runs || [];
    projectEl.textContent = data.project_dir ? `Project: ${data.project_dir}` : "";

    const liveIds = new Set(state.runs.map((run) => run.id));
    for (const runId of Array.from(state.selected)) {
      if (!liveIds.has(runId)) {
        state.selected.delete(runId);
        state.metricsByRun.delete(runId);
        state.metricsMtime.delete(runId);
      }
    }

    renderRuns();
    await refreshMetricsForSelected();
    updateXAxisSelect();
    updateMetricList();
    renderPlots();
  } catch (err) {
    console.error("Failed to load runs", err);
  }
}

function renderRuns() {
  runsEl.innerHTML = "";

  if (state.runs.length === 0) {
    const empty = document.createElement("div");
    empty.textContent = "No runs yet.";
    empty.className = "run-meta";
    runsEl.appendChild(empty);
    return;
  }

  state.runs.forEach((run) => {
    const row = document.createElement("div");
    row.className = "run-row";
    row.classList.toggle("selected", state.selected.has(run.id));

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.selected.has(run.id);
    checkbox.addEventListener("change", async () => {
      if (checkbox.checked) {
        state.selected.add(run.id);
        await fetchMetrics(run.id);
      } else {
        state.selected.delete(run.id);
        state.metricsByRun.delete(run.id);
      }
      row.classList.toggle("selected", checkbox.checked);
      updateXAxisSelect();
      updateMetricList();
      renderPlots();
    });

    row.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest(".run-color") || target.closest(".color-palette")) {
        return;
      }
      if (target.closest(".run-delete")) {
        return;
      }
      if (target.closest(".run-load")) {
        return;
      }
      if (target instanceof HTMLInputElement && target.type === "checkbox") {
        return;
      }
      checkbox.click();
    });

    const runKey = run.id || run.name || "";
    const colorButton = document.createElement("button");
    colorButton.type = "button";
    colorButton.className = "run-color";
    colorButton.style.background = colorForRun(runKey);
    colorButton.setAttribute("aria-label", "Select run color");

    const palette = document.createElement("div");
    palette.className = "color-palette";

    RUN_COLORS.forEach((color) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "color-swatch";
      swatch.style.background = color;
      swatch.setAttribute("aria-label", `Set color ${color}`);
      swatch.addEventListener("click", (event) => {
        event.stopPropagation();
        setRunColor(runKey, color);
        colorButton.style.background = color;
        palette.classList.remove("open");
        renderPlots();
      });
      palette.appendChild(swatch);
    });

    colorButton.addEventListener("click", (event) => {
      event.stopPropagation();
      const isOpen = palette.classList.contains("open");
      closeAllPalettes();
      if (!isOpen) {
        palette.classList.add("open");
      }
    });

    palette.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    const name = document.createElement("div");
    name.className = "run-name";
    const suffix = run.id ? run.id.slice(-6) : "";
    const label = run.name || run.id;
    name.textContent = suffix ? `${label} · ${suffix}` : label;
    name.title = label;

    const meta = document.createElement("div");
    meta.className = "run-meta";
    meta.textContent = formatTimestamp(run.created_at);

    const actions = document.createElement("div");
    actions.className = "run-actions";

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "run-load";
    loadBtn.textContent = "Load";
    loadBtn.addEventListener("click", async (event) => {
      event.stopPropagation();
      if (!state.selected.has(run.id)) {
        state.selected.add(run.id);
        checkbox.checked = true;
        row.classList.add("selected");
      }
      await fetchMetrics(run.id);
      updateXAxisSelect();
      updateMetricList();
      renderPlots();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "run-delete";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async (event) => {
      event.stopPropagation();
      const labelText = label || run.id;
      if (!window.confirm(`Delete run "${labelText}"? This cannot be undone.`)) {
        return;
      }
      try {
        const res = await fetch(`/api/runs/${run.id}`, { method: "DELETE" });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          const detail = payload.detail || "Failed to delete run.";
          alert(detail);
          return;
        }
        state.selected.delete(run.id);
        state.metricsByRun.delete(run.id);
        state.metricsMtime.delete(run.id);
        await loadRuns();
      } catch (err) {
        alert("Failed to delete run.");
      }
    });

    actions.appendChild(loadBtn);
    actions.appendChild(deleteBtn);

    const content = document.createElement("div");
    content.className = "run-content";
    content.appendChild(name);
    content.appendChild(meta);
    content.appendChild(actions);

    row.appendChild(checkbox);
    row.appendChild(colorButton);
    row.appendChild(content);
    row.appendChild(palette);
    runsEl.appendChild(row);
  });
}

async function fetchMetrics(runId) {
  try {
    const res = await fetch(`/api/runs/${runId}/metrics`);
    const data = await res.json();
    state.metricsByRun.set(runId, data);
    if (Object.prototype.hasOwnProperty.call(data, "metrics_mtime")) {
      state.metricsMtime.set(runId, data.metrics_mtime);
    }
  } catch (err) {
    console.error("Failed to load metrics", err);
  }
}

async function refreshMetricsForSelected() {
  const runById = new Map(state.runs.map((run) => [run.id, run]));
  const tasks = Array.from(state.selected).map((runId) => {
    const run = runById.get(runId);
    const latestMtime = run ? run.metrics_mtime : null;
    const cachedMtime = state.metricsMtime.get(runId);
    if (latestMtime !== null && latestMtime !== undefined
      && cachedMtime !== null && cachedMtime !== undefined
      && latestMtime === cachedMtime) {
      return Promise.resolve();
    }
    if (latestMtime === null && cachedMtime === null && state.metricsByRun.has(runId)) {
      return Promise.resolve();
    }
    return fetchMetrics(runId);
  });
  await Promise.all(tasks);
}

function updateMetricList() {
  const metricSet = new Set();

  for (const runId of state.selected) {
    const data = state.metricsByRun.get(runId);
    const entries = (data && data.entries) || [];
    for (const entry of entries) {
      if (!entry.metrics) continue;
      for (const metricName of Object.keys(entry.metrics)) {
        metricSet.add(metricName);
      }
    }
  }

  const metrics = Array.from(metricSet).sort();
  const filtered = state.xKey && metricSet.has(state.xKey)
    ? metrics.filter((metric) => metric !== state.xKey)
    : metrics;

  const nextVisibility = new Map();
  filtered.forEach((metric) => {
    if (state.metricVisibility.has(metric)) {
      nextVisibility.set(metric, state.metricVisibility.get(metric));
    } else {
      nextVisibility.set(metric, true);
    }
  });
  state.metricVisibility = nextVisibility;

  metricListEl.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "run-meta";
    empty.textContent = "No metrics";
    metricListEl.appendChild(empty);
  } else {
    filtered.forEach((metricName) => {
      const row = document.createElement("label");
      row.className = "metric-row";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = state.metricVisibility.get(metricName);
      checkbox.addEventListener("change", () => {
        state.metricVisibility.set(metricName, checkbox.checked);
        row.classList.toggle("is-off", !checkbox.checked);
        renderPlots();
      });

      const name = document.createElement("span");
      name.textContent = metricName;

      row.appendChild(checkbox);
      row.appendChild(name);
      row.classList.toggle("is-off", !checkbox.checked);
      metricListEl.appendChild(row);
    });
  }

  state.metrics = filtered;
}

function updateXAxisSelect() {
  const metricSet = new Set();
  for (const runId of state.selected) {
    const data = state.metricsByRun.get(runId);
    const entries = (data && data.entries) || [];
    for (const entry of entries) {
      if (!entry.metrics) continue;
      for (const metricName of Object.keys(entry.metrics)) {
        metricSet.add(metricName);
      }
    }
  }

  const metrics = Array.from(metricSet).sort();
  const options = [
    { value: "step", label: "step" },
    { value: "time", label: "time" },
    ...metrics.map((metric) => ({ value: metric, label: metric })),
  ];

  xAxisSelect.innerHTML = "";
  options.forEach((opt) => {
    const option = document.createElement("option");
    option.value = opt.value;
    option.textContent = opt.label;
    xAxisSelect.appendChild(option);
  });

  if (!options.find((opt) => opt.value === state.xKey)) {
    state.xKey = "step";
  }

  xAxisSelect.value = state.xKey;
}

function renderPlots() {
  const metricsToPlot = state.metrics.filter((metric) => state.metricVisibility.get(metric));
  if (state.selected.size === 0 || metricsToPlot.length === 0) {
    emptyEl.style.display = "flex";
    plotsEl.innerHTML = "";
    return;
  }

  const plotQueue = [];
  const seriesCache = new Map();

  const getSeries = (metricName, runId) => {
    const cacheKey = `${metricName}::${runId}`;
    if (seriesCache.has(cacheKey)) {
      return seriesCache.get(cacheKey);
    }
    const run = state.runs.find((item) => item.id === runId) || { id: runId, name: runId };
    const data = state.metricsByRun.get(runId);
    const entries = (data && data.entries) || [];
    const xValues = [];
    const yValues = [];
    for (const entry of entries) {
      if (!entry.metrics || !(metricName in entry.metrics)) continue;
      let xValue = null;
      if (state.xKey === "step") {
        xValue = entry.step ?? null;
      } else if (state.xKey === "time") {
        xValue = entry.t ?? null;
      } else {
        xValue = entry.metrics[state.xKey];
      }
      if (xValue === null || xValue === undefined) continue;
      xValues.push(xValue);
      yValues.push(entry.metrics[metricName]);
    }
    const series = { run, xValues, yValues };
    seriesCache.set(cacheKey, series);
    return series;
  };

  const useWebgl = true;

  const buildTraces = (metricName) => {
    const traces = [];
    for (const runId of state.selected) {
      const { run, xValues, yValues } = getSeries(metricName, runId);
      if (!xValues.length) continue;
      const color = colorForRun(run.id || run.name || runId);
      const smoothWindow = Math.max(1, Number(state.smoothing) || 1);
      const showSmoothing = smoothWindow > 1;
      const baseColor = showSmoothing ? hexToRgba(color, 0.25) : color;
      traces.push({
        x: xValues,
        y: yValues,
        mode: "lines",
        type: useWebgl ? "scattergl" : "scatter",
        name: run.name || run.id,
        line: { color: baseColor, width: 2 },
      });

      if (showSmoothing) {
        const smoothed = ema(yValues, smoothWindow);
        traces.push({
          x: xValues,
          y: smoothed,
          mode: "lines",
          type: useWebgl ? "scattergl" : "scatter",
          name: `${run.name || run.id} (EMA ${smoothWindow})`,
          line: { color, width: 3 },
        });
      }
    }
    return traces;
  };

  metricsToPlot.forEach((metricName) => {
    const traces = buildTraces(metricName);
    if (!traces.length) return;
    plotQueue.push({ metricName, traces });
  });

  if (plotQueue.length === 0) {
    emptyEl.style.display = "flex";
    plotsEl.innerHTML = "";
    return;
  }

  plotsEl.innerHTML = "";
  const fragment = document.createDocumentFragment();
  const targets = [];

  plotQueue.forEach(({ metricName, traces }) => {
    const card = document.createElement("div");
    card.className = "plot-card";
    const inner = document.createElement("div");
    inner.className = "plot-inner";
    card.appendChild(inner);
    fragment.appendChild(card);
    targets.push({ metricName, traces, inner });
  });

  plotsEl.appendChild(fragment);

  targets.forEach(({ metricName, traces, inner }) => {
    const width = inner.clientWidth || 320;
    const height = inner.clientHeight || 260;
    const titleText = metricName;
    Plotly.react(
      inner,
      traces,
      {
        title: {
          text: titleText,
          x: 0.5,
          xanchor: "center",
          font: { size: 14, color: "#173224" },
        },
        xaxis: { title: state.xKey, automargin: true },
        yaxis: { title: metricName, automargin: true },
        margin: { t: 48, r: 20, l: 40, b: 40 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        width,
        height,
        autosize: false,
        showlegend: false,
      },
      { displaylogo: false, responsive: false }
    );
  });

  emptyEl.style.display = "none";
}

refreshBtn.addEventListener("click", loadRuns);
xAxisSelect.addEventListener("change", () => {
  state.xKey = xAxisSelect.value;
  updateMetricList();
  renderPlots();
});
smoothingRange.addEventListener("input", () => {
  state.smoothing = Number(smoothingRange.value) || 1;
  smoothingValue.textContent = String(state.smoothing);
  renderPlots();
});
document.addEventListener("click", closeAllPalettes);
loadAllRunsBtn.addEventListener("click", async () => {
  if (state.runs.length === 0) {
    return;
  }
  state.selected = new Set(state.runs.map((run) => run.id));
  renderRuns();
  await refreshMetricsForSelected();
  updateXAxisSelect();
  updateMetricList();
  renderPlots();
});
loadRuns();

state.smoothing = Number(smoothingRange.value) || 1;
smoothingValue.textContent = String(state.smoothing);
