/*
 * CPU Scheduler Simulator - Vanilla JavaScript Frontend
 * Connects to the pure-C core compiled to WebAssembly (scheduler.js/.wasm).
 * Automatically falls back to the Express API (/api/simulate) if WASM is absent.
 */

(function () {
  "use strict";

  const PALETTE = [
    "#2563eb", "#16a34a", "#ea580c", "#9333ea",
    "#0891b2", "#db2777", "#ca8a04", "#dc2626",
    "#4f46e5", "#0d9488", "#65a30d", "#c026d3"
  ];

  const ALG_LABELS = {
    FCFS: "FCFS",
    SJF: "SJF (NP)",
    SRTF: "SRTF (P)",
    PRIORITY_NP: "Priority (NP)",
    PRIORITY_P: "Priority (P)",
    RR: "Round Robin"
  };

  /* ---------------- Backend State (WASM or Express fallback) ---------------- */
  let wasmModule = null;
  let wasmRun = null;
  let wasmFree = null;
  let backendMode = "none"; // "wasm" | "server" | "none"

  /* ---------------- Animation State ---------------- */
  let lastSingleResult = null;
  let lastCompareResult = null;
  let animTimer = null;
  let animStep = -1; // -1 = show all segments
  let isPlaying = false;

  /* ---------------- DOM References ---------------- */
  const backendStatus = document.getElementById("backendStatus");
  const themeToggle = document.getElementById("themeToggle");
  const themeIcon = document.getElementById("themeIcon");
  const processRows = document.getElementById("processRows");
  const addRowBtn = document.getElementById("addRowBtn");
  const loadSampleBtn = document.getElementById("loadSampleBtn");
  const validationBox = document.getElementById("validationBox");
  const algorithmSelect = document.getElementById("algorithmSelect");
  const quantumGroup = document.getElementById("quantumGroup");
  const quantumInput = document.getElementById("quantumInput");
  const sortBySelect = document.getElementById("sortBySelect");
  const runBtn = document.getElementById("runBtn");
  const compareBtn = document.getElementById("compareBtn");

  const resultsSection = document.getElementById("resultsSection");
  const resultHeading = document.getElementById("resultHeading");
  const resultSubheading = document.getElementById("resultSubheading");
  const ganttLegend = document.getElementById("ganttLegend");
  const ganttTrack = document.getElementById("ganttTrack");
  const ganttAxis = document.getElementById("ganttAxis");
  const kpiGrid = document.getElementById("kpiGrid");
  const sortBadge = document.getElementById("sortBadge");
  const resultsTableBody = document.getElementById("resultsTableBody");
  const contextSwitchList = document.getElementById("contextSwitchList");

  const playPauseBtn = document.getElementById("playPauseBtn");
  const resetAnimBtn = document.getElementById("resetAnimBtn");
  const speedSlider = document.getElementById("speedSlider");
  const animClock = document.getElementById("animClock");

  const compareSection = document.getElementById("compareSection");
  const bestVerdictBadge = document.getElementById("bestVerdictBadge");
  const compareTableBody = document.getElementById("compareTableBody");
  const compareCanvas = document.getElementById("compareCanvas");

  const toggleDsBtn = document.getElementById("toggleDsBtn");
  const dsPanel = document.getElementById("dsPanel");

  /* ---------------- Theme Handling ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeIcon.textContent = theme === "dark" ? "Light" : "Dark";
    localStorage.setItem("cpu_sim_theme", theme);
    if (lastCompareResult) {
      drawCompareChart(lastCompareResult);
    }
  }

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  applyTheme(localStorage.getItem("cpu_sim_theme") || "light");

  /* ---------------- Toggle Data Structures Panel ---------------- */
  toggleDsBtn.addEventListener("click", () => {
    const hidden = dsPanel.classList.toggle("hidden");
    toggleDsBtn.textContent = hidden ? "Show" : "Hide";
  });

  /* ---------------- Backend Initialization ---------------- */
  async function initBackend() {
    if (typeof window.createSchedulerModule === "function") {
      try {
        wasmModule = await window.createSchedulerModule();
        wasmRun = wasmModule.cwrap("run_simulation", "number", ["string"]);
        wasmFree = wasmModule.cwrap("free_result", null, ["number"]);
        backendMode = "wasm";
        backendStatus.textContent = "C Core Ready (WebAssembly)";
        backendStatus.className = "status-pill status-ok";
        return;
      } catch (err) {
        console.warn("WASM init failed, trying server fallback:", err);
      }
    }

    // Check if Express fallback server is serving us
    if (window.location.protocol.startsWith("http")) {
      backendMode = "server";
      backendStatus.textContent = "Using /api/simulate fallback";
      backendStatus.className = "status-pill";
      return;
    }

    backendMode = "none";
    backendStatus.textContent = "Build scheduler.wasm first";
    backendStatus.className = "status-pill status-err";
  }

  async function callSimulator(payload) {
    const jsonStr = JSON.stringify(payload);

    if (backendMode === "wasm" && wasmModule && wasmRun) {
      const ptr = wasmRun(jsonStr);
      const outStr = wasmModule.UTF8ToString(ptr);
      wasmFree(ptr);
      return JSON.parse(outStr);
    }

    if (backendMode === "server") {
      const resp = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonStr
      });
      return await resp.json();
    }

    return {
      ok: false,
      error: "C backend not loaded. Compile WebAssembly with 'make wasm' (or run the Express fallback server)."
    };
  }

  /* ---------------- Process Input Table ---------------- */
  function createRow(pid = "", arrival = 0, burst = 1, priority = 1) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input type="text" class="inp-pid" value="${escapeAttr(pid)}" placeholder="e.g. P1" /></td>
      <td><input type="number" class="inp-at" value="${arrival}" min="0" step="1" /></td>
      <td><input type="number" class="inp-bt" value="${burst}" min="1" step="1" /></td>
      <td><input type="number" class="inp-pr" value="${priority}" min="0" step="1" /></td>
      <td class="col-action"><button type="button" class="btn-danger-sm btn-remove">Remove</button></td>
    `;
    tr.querySelector(".btn-remove").addEventListener("click", () => {
      tr.remove();
    });
    processRows.appendChild(tr);
  }

  function loadSampleData() {
    processRows.innerHTML = "";
    createRow("P1", 0, 5, 2);
    createRow("P2", 1, 3, 1);
    createRow("P3", 2, 8, 4);
    createRow("P4", 3, 6, 3);
    hideError();
  }

  addRowBtn.addEventListener("click", () => {
    const nextNum = processRows.querySelectorAll("tr").length + 1;
    createRow(`P${nextNum}`, nextNum - 1, 4, 1);
  });

  loadSampleBtn.addEventListener("click", loadSampleData);

  algorithmSelect.addEventListener("change", () => {
    const isRR = algorithmSelect.value === "RR";
    quantumGroup.classList.toggle("hidden", !isRR);
  });

  function showError(msg) {
    validationBox.textContent = msg;
    validationBox.classList.remove("hidden");
  }

  function hideError() {
    validationBox.textContent = "";
    validationBox.classList.add("hidden");
  }

  function escapeAttr(str) {
    return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function collectProcesses() {
    const rows = Array.from(processRows.querySelectorAll("tr"));
    if (rows.length === 0) {
      throw new Error("Please add at least one process.");
    }

    const seen = new Set();
    const processes = [];

    for (let i = 0; i < rows.length; i++) {
      const pid = rows[i].querySelector(".inp-pid").value.trim();
      const atRaw = rows[i].querySelector(".inp-at").value.trim();
      const btRaw = rows[i].querySelector(".inp-bt").value.trim();
      const prRaw = rows[i].querySelector(".inp-pr").value.trim();

      if (!pid) {
        throw new Error(`Row ${i + 1}: PID cannot be empty.`);
      }
      if (pid === "IDLE") {
        throw new Error(`Row ${i + 1}: PID "IDLE" is reserved for CPU idle time.`);
      }
      if (seen.has(pid)) {
        throw new Error(`Duplicate PID "${pid}" found in row ${i + 1}.`);
      }
      seen.add(pid);

      const arrival = Number(atRaw);
      const burst = Number(btRaw);
      const priority = prRaw === "" ? 0 : Number(prRaw);

      if (!Number.isInteger(arrival) || arrival < 0) {
        throw new Error(`Process ${pid}: Arrival time must be an integer >= 0.`);
      }
      if (!Number.isInteger(burst) || burst <= 0) {
        throw new Error(`Process ${pid}: Burst time must be an integer > 0.`);
      }
      if (!Number.isInteger(priority) || priority < 0) {
        throw new Error(`Process ${pid}: Priority must be an integer >= 0.`);
      }

      processes.push({ pid, arrival, burst, priority });
    }

    return processes;
  }

  function getQuantum(required) {
    const q = Number(quantumInput.value);
    if (required && (!Number.isInteger(q) || q <= 0)) {
      throw new Error("Round Robin time quantum must be an integer > 0.");
    }
    return Number.isInteger(q) && q > 0 ? q : 2;
  }

  /* ---------------- Color Mapping ---------------- */
  function buildColorMap(processes) {
    const map = {};
    processes.forEach((p, idx) => {
      map[p.pid] = PALETTE[idx % PALETTE.length];
    });
    return map;
  }

  /* ---------------- Single Simulation Rendering ---------------- */
  function renderSingleResult(data) {
    stopAnimation();
    lastSingleResult = data;

    resultsSection.classList.remove("hidden");
    const label = ALG_LABELS[data.algorithm] || data.algorithm;
    resultHeading.textContent = `2. Simulation Results — ${label}`;
    resultSubheading.textContent =
      data.algorithm === "RR"
        ? `Time Quantum = ${data.quantum} · Total Time = ${data.metrics.total_time}`
        : `Total Time = ${data.metrics.total_time} · Busy = ${data.metrics.busy_time} · Idle = ${data.metrics.idle_time}`;

    const colorMap = buildColorMap(data.processes);
    renderLegend(data.processes, colorMap, data.metrics.idle_time > 0);
    renderGantt(data.gantt, data.metrics.total_time, colorMap);

    // KPI Cards
    kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Avg Turnaround</div>
        <div class="kpi-value">${data.averages.turnaround.toFixed(2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Avg Waiting</div>
        <div class="kpi-value">${data.averages.waiting.toFixed(2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Avg Response</div>
        <div class="kpi-value">${data.averages.response.toFixed(2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">CPU Utilization</div>
        <div class="kpi-value">${data.metrics.cpu_utilization.toFixed(2)}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Throughput</div>
        <div class="kpi-value">${data.metrics.throughput.toFixed(4)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Context Switches</div>
        <div class="kpi-value">${data.metrics.context_switches}</div>
      </div>
    `;

    // BST-sorted report table
    sortBadge.textContent =
      data.sort_by === "waiting" ? "BST sorted: Waiting Time" : "BST sorted: PID";

    resultsTableBody.innerHTML = "";
    data.sorted_report.forEach((p) => {
      const tr = document.createElement("tr");
      const dotColor = colorMap[p.pid] || "#2563eb";
      tr.innerHTML = `
        <td><span class="legend-swatch" style="display:inline-block;vertical-align:middle;margin-right:6px;background:${dotColor}"></span><strong>${escapeHtml(p.pid)}</strong></td>
        <td>${p.arrival}</td>
        <td>${p.burst}</td>
        <td>${p.priority}</td>
        <td>${p.completion}</td>
        <td>${p.turnaround}</td>
        <td>${p.waiting}</td>
        <td>${p.response}</td>
      `;
      resultsTableBody.appendChild(tr);
    });

    // Context-switch history chips
    contextSwitchList.innerHTML = "";
    if (!data.context_switches || data.context_switches.length === 0) {
      contextSwitchList.innerHTML = `<span class="muted small">No context switches occurred.</span>`;
    } else {
      data.context_switches.forEach((sw) => {
        const chip = document.createElement("span");
        chip.className = "switch-chip";
        chip.textContent = `t=${sw.time}: ${sw.from} -> ${sw.to}`;
        contextSwitchList.appendChild(chip);
      });
    }

    animStep = -1;
    animClock.textContent = `t = ${data.metrics.total_time}`;
    resultsSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function renderLegend(processes, colorMap, hasIdle) {
    ganttLegend.innerHTML = "";
    processes.forEach((p) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.innerHTML = `<span class="legend-swatch" style="background:${colorMap[p.pid]}"></span>${escapeHtml(p.pid)}`;
      ganttLegend.appendChild(item);
    });
    if (hasIdle) {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.innerHTML = `<span class="legend-swatch" style="background:var(--idle-stripe)"></span>IDLE`;
      ganttLegend.appendChild(item);
    }
  }

  function renderGantt(segments, totalTime, colorMap) {
    ganttTrack.innerHTML = "";
    ganttAxis.innerHTML = "";
    if (!segments || segments.length === 0 || totalTime <= 0) return;

    const tickSet = new Set([0]);
    segments.forEach((seg, idx) => {
      const dur = seg.end - seg.start;
      const pct = (dur / totalTime) * 100;
      const isIdle = seg.pid === "IDLE";

      const block = document.createElement("div");
      block.className = "gantt-block" + (isIdle ? " idle" : "");
      block.dataset.index = String(idx);
      block.style.flex = `${dur} 0 0%`;
      block.style.minWidth = `${Math.max(pct * 0.4, 24)}px`;
      if (!isIdle) {
        block.style.background = colorMap[seg.pid] || "#2563eb";
      }
      block.title = `${seg.pid}: ${seg.start} to ${seg.end} (duration ${dur})`;
      block.innerHTML = `<span>${escapeHtml(seg.pid)}</span><span class="dur">${dur}u</span>`;
      ganttTrack.appendChild(block);
      tickSet.add(seg.end);
    });

    const ticks = Array.from(tickSet).sort((a, b) => a - b);
    ticks.forEach((t, i) => {
      const el = document.createElement("span");
      const leftPct = (t / totalTime) * 100;
      el.className = "axis-tick";
      if (i === 0) el.classList.add("tick-start");
      else if (i === ticks.length - 1) el.classList.add("tick-end");
      el.style.left = `${leftPct}%`;
      el.textContent = String(t);
      ganttAxis.appendChild(el);
    });
  }

  /* ---------------- Gantt Step-by-Step Animation ---------------- */
  function updateAnimHighlight() {
    if (!lastSingleResult) return;
    const blocks = ganttTrack.querySelectorAll(".gantt-block");
    blocks.forEach((b, idx) => {
      b.classList.remove("dimmed", "active-step");
      if (animStep >= 0) {
        if (idx > animStep) b.classList.add("dimmed");
        if (idx === animStep) b.classList.add("active-step");
      }
    });

    if (animStep >= 0 && lastSingleResult.gantt[animStep]) {
      animClock.textContent = `t = ${lastSingleResult.gantt[animStep].end}`;
    } else {
      animClock.textContent = `t = ${lastSingleResult.metrics.total_time}`;
    }
  }

  function stopAnimation() {
    if (animTimer) {
      clearInterval(animTimer);
      animTimer = null;
    }
    isPlaying = false;
    playPauseBtn.textContent = "Play";
  }

  playPauseBtn.addEventListener("click", () => {
    if (!lastSingleResult || lastSingleResult.gantt.length === 0) return;

    if (isPlaying) {
      stopAnimation();
      return;
    }

    if (animStep < 0 || animStep >= lastSingleResult.gantt.length - 1) {
      animStep = 0;
    }
    isPlaying = true;
    playPauseBtn.textContent = "Pause";
    updateAnimHighlight();

    const intervalMs = 1350 - Number(speedSlider.value); // slider right = faster
    animTimer = setInterval(() => {
      if (animStep >= lastSingleResult.gantt.length - 1) {
        stopAnimation();
        return;
      }
      animStep++;
      updateAnimHighlight();
    }, intervalMs);
  });

  speedSlider.addEventListener("input", () => {
    if (isPlaying) {
      stopAnimation();
      playPauseBtn.click();
    }
  });

  resetAnimBtn.addEventListener("click", () => {
    stopAnimation();
    animStep = -1;
    updateAnimHighlight();
  });

  /* ---------------- Compare All Algorithms ---------------- */
  function renderComparison(data) {
    lastCompareResult = data;
    compareSection.classList.remove("hidden");

    const bestLabel = ALG_LABELS[data.best_algorithm] || data.best_algorithm;
    bestVerdictBadge.textContent = `Best: ${bestLabel} (Lowest Avg WT)`;
    bestVerdictBadge.title = data.best_reason || "";

    compareTableBody.innerHTML = "";
    data.results.forEach((r) => {
      const tr = document.createElement("tr");
      const isBest = r.algorithm === data.best_algorithm;
      if (isBest) tr.classList.add("best-row");
      const label = ALG_LABELS[r.algorithm] || r.algorithm;
      tr.innerHTML = `
        <td>${escapeHtml(label)}${isBest ? " ★" : ""}</td>
        <td>${r.avg_waiting.toFixed(2)}</td>
        <td>${r.avg_turnaround.toFixed(2)}</td>
        <td>${r.avg_response.toFixed(2)}</td>
        <td>${r.cpu_utilization.toFixed(2)}%</td>
        <td>${r.throughput.toFixed(4)}</td>
        <td>${r.context_switches}</td>
      `;
      compareTableBody.appendChild(tr);
    });

    drawCompareChart(data);
    compareSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function drawCompareChart(data) {
    const ctx = compareCanvas.getContext("2d");
    const w = compareCanvas.width;
    const h = compareCanvas.height;
    const styles = getComputedStyle(document.documentElement);
    const textColor = styles.getPropertyValue("--text").trim() || "#172033";
    const mutedColor = styles.getPropertyValue("--muted").trim() || "#64748b";
    const borderColor = styles.getPropertyValue("--border").trim() || "#dfe5f0";
    const barColor = styles.getPropertyValue("--primary").trim() || "#2563eb";
    const bestColor = "#10b981";

    ctx.clearRect(0, 0, w, h);

    const padLeft = 48;
    const padRight = 18;
    const padTop = 26;
    const padBottom = 56;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    const maxVal = Math.max(1, ...data.results.map((r) => r.avg_waiting)) * 1.15;

    // Grid lines
    ctx.strokeStyle = borderColor;
    ctx.fillStyle = mutedColor;
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const val = (maxVal / steps) * i;
      const y = padTop + plotH - (val / maxVal) * plotH;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), padLeft - 8, y);
    }

    // Bars
    const n = data.results.length;
    const slotW = plotW / n;
    const barW = Math.min(54, slotW * 0.62);

    data.results.forEach((r, i) => {
      const barH = (r.avg_waiting / maxVal) * plotH;
      const x = padLeft + i * slotW + (slotW - barW) / 2;
      const y = padTop + plotH - barH;
      const isBest = r.algorithm === data.best_algorithm;

      ctx.fillStyle = isBest ? bestColor : barColor;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barW, Math.max(barH, 2), [6, 6, 0, 0]);
      } else {
        ctx.rect(x, y, barW, Math.max(barH, 2));
      }
      ctx.fill();

      // Value above bar
      ctx.fillStyle = textColor;
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(r.avg_waiting.toFixed(2), x + barW / 2, y - 4);

      // Label below axis
      ctx.fillStyle = mutedColor;
      ctx.font = "11px sans-serif";
      ctx.textBaseline = "top";
      const label = ALG_LABELS[r.algorithm] || r.algorithm;
      ctx.fillText(label, x + barW / 2, padTop + plotH + 10);
    });
  }

  /* ---------------- Button Handlers ---------------- */
  runBtn.addEventListener("click", async () => {
    hideError();
    try {
      const processes = collectProcesses();
      const algorithm = algorithmSelect.value;
      const quantum = getQuantum(algorithm === "RR");
      const sort_by = sortBySelect.value;

      const res = await callSimulator({ algorithm, quantum, sort_by, processes });
      if (!res || !res.ok) {
        showError((res && res.error) || "Simulation failed.");
        return;
      }
      renderSingleResult(res);
    } catch (err) {
      showError(err.message || "Invalid input.");
    }
  });

  compareBtn.addEventListener("click", async () => {
    hideError();
    try {
      const processes = collectProcesses();
      const quantum = getQuantum(false);

      const res = await callSimulator({ algorithm: "COMPARE", quantum, processes });
      if (!res || !res.ok) {
        showError((res && res.error) || "Comparison failed.");
        return;
      }
      renderComparison(res);
    } catch (err) {
      showError(err.message || "Invalid input.");
    }
  });

  /* ---------------- Boot ---------------- */
  loadSampleData();
  initBackend();
})();
