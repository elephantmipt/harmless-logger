const runsEl = document.getElementById("runs");
const metricListEl = document.getElementById("metricList");
const xAxisSelect = document.getElementById("xAxisSelect");
const plotsEl = document.getElementById("plots");
const emptyEl = document.getElementById("empty");
const projectEl = document.getElementById("project");
const refreshBtn = document.getElementById("refreshBtn");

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

const PINE_VARIANTS = [
  {
    top: "#3b7f5a",
    mid: "#336f4f",
    base: "#275a41",
    trunk: "#6b4f3a",
    accent: "#4e966b",
  },
  {
    top: "#2f6f4e",
    mid: "#2a6346",
    base: "#24553e",
    trunk: "#634a36",
    accent: "#3f8a60",
  },
  {
    top: "#4a8c66",
    mid: "#3b7655",
    base: "#2f6246",
    trunk: "#6a523c",
    accent: "#5aa176",
  },
];

function pineSvg({ top, mid, base, trunk, accent }) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="140" height="220" viewBox="0 0 140 220">
      <path d="M70 12 L38 74 L102 74 Z" fill="${top}"/>
      <path d="M70 50 L30 122 L110 122 Z" fill="${mid}"/>
      <path d="M70 94 L20 180 L120 180 Z" fill="${base}"/>
      <rect x="62" y="180" width="16" height="24" rx="3" fill="${trunk}"/>
      <circle cx="46" cy="120" r="6" fill="${accent}" opacity="0.35"/>
      <circle cx="98" cy="132" r="5" fill="${accent}" opacity="0.25"/>
    </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const PINE_IMAGES = PINE_VARIANTS.map(pineSvg);

const state = {
  runs: [],
  selected: new Set(),
  metricsByRun: new Map(),
  metrics: [],
  xKey: "step",
  runColors: new Map(),
};

function randRange(min, max) {
  return Math.random() * (max - min) + min;
}

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function buildPines(layer, count, options) {
  if (!layer) return;
  const width = layer.clientWidth || window.innerWidth || 1200;
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < count; i += 1) {
    const height = randRange(options.minHeight, options.maxHeight);
    const pineWidth = height * randRange(0.48, 0.6);
    const left = randRange(0, Math.max(0, width - pineWidth));
    const pine = document.createElement("div");
    pine.className = "pine";
    pine.style.height = `${height}px`;
    pine.style.width = `${pineWidth}px`;
    pine.style.left = `${left}px`;
    pine.style.bottom = `${options.bottom}px`;
    pine.style.backgroundImage = `url("${pick(PINE_IMAGES)}")`;
    pine.style.setProperty("--duration", `${randRange(options.minDuration, options.maxDuration)}s`);
    pine.style.setProperty("--delay", `${-randRange(0, options.maxDuration)}s`);
    pine.style.setProperty("--base-rotate", `${randRange(-0.6, 0.6)}deg`);
    pine.style.setProperty("--sway", `${randRange(0.3, 0.9)}deg`);
    pine.style.setProperty("--opacity", randRange(options.minOpacity, options.maxOpacity).toFixed(2));
    fragment.appendChild(pine);
  }

  layer.innerHTML = "";
  layer.appendChild(fragment);
}

function createForest() {
  const backLayer = document.querySelector(".forest-back");
  const frontLayer = document.querySelector(".forest-front");
  if (!backLayer || !frontLayer) return;

  buildPines(backLayer, 16, {
    minHeight: 120,
    maxHeight: 210,
    minDuration: 22,
    maxDuration: 34,
    minOpacity: 0.45,
    maxOpacity: 0.8,
    bottom: -10,
  });

  buildPines(frontLayer, 24, {
    minHeight: 180,
    maxHeight: 320,
    minDuration: 18,
    maxDuration: 28,
    minOpacity: 0.65,
    maxOpacity: 1,
    bottom: -8,
  });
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

    const meta = document.createElement("div");
    meta.className = "run-meta";
    meta.textContent = formatTimestamp(run.created_at);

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
        await loadRuns();
      } catch (err) {
        alert("Failed to delete run.");
      }
    });

    row.appendChild(checkbox);
    row.appendChild(colorButton);
    row.appendChild(name);
    row.appendChild(meta);
    row.appendChild(deleteBtn);
    row.appendChild(palette);
    runsEl.appendChild(row);
  });
}

async function fetchMetrics(runId) {
  try {
    const res = await fetch(`/api/runs/${runId}/metrics`);
    const data = await res.json();
    state.metricsByRun.set(runId, data);
  } catch (err) {
    console.error("Failed to load metrics", err);
  }
}

async function refreshMetricsForSelected() {
  const tasks = Array.from(state.selected).map((runId) => fetchMetrics(runId));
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
  metricListEl.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "run-meta";
    empty.textContent = "No metrics";
    metricListEl.appendChild(empty);
  } else {
    filtered.forEach((metricName) => {
      const pill = document.createElement("div");
      pill.className = "metric-pill";
      pill.textContent = metricName;
      metricListEl.appendChild(pill);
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
  if (state.selected.size === 0 || state.metrics.length === 0) {
    emptyEl.style.display = "flex";
    plotsEl.innerHTML = "";
    return;
  }

  const plotQueue = [];

  const buildTraces = (metricName) => {
    const traces = [];
    for (const runId of state.selected) {
      const run = state.runs.find((item) => item.id === runId) || { id: runId, name: runId };
      const data = state.metricsByRun.get(runId);
      const entries = (data && data.entries) || [];
      if (!entries.length) continue;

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

      if (!xValues.length) continue;
      const color = colorForRun(run.id || run.name || runId);
      traces.push({
        x: xValues,
        y: yValues,
        mode: "lines+markers",
        type: "scatter",
        name: run.name || run.id,
        line: { color },
        marker: { color },
      });
    }
    return traces;
  };

  state.metrics.forEach((metricName) => {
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
    Plotly.react(
      inner,
      traces,
      {
        title: metricName,
        xaxis: { title: state.xKey, automargin: true },
        yaxis: { title: metricName, automargin: true },
        margin: { t: 40, r: 20, l: 40, b: 40 },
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
document.addEventListener("click", closeAllPalettes);

createForest();
let forestResizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(forestResizeTimer);
  forestResizeTimer = setTimeout(createForest, 200);
});

loadRuns();
