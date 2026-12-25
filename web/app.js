/*
 * CPU Scheduler Simulator — Vanilla JavaScript Frontend
 * Talks directly to the pure-C11 WebAssembly core (scheduler.js/.wasm).
 * Falls back to /api/simulate if running via the optional Express server.
 */

(function () {
  "use strict";

  const PALETTE = [
    "#6366f1", "#10b981", "#f59e0b", "#ec4899",
    "#06b6d4", "#8b5cf6", "#f97316", "#ef4444",
    "#14b8a6", "#3b82f6", "#84cc16", "#e879f9"
  ];

  const ALG_META = {
    FCFS:        { label: "FCFS",          hint: "Uses Circular Array Queue (FIFO) · Non-preemptive" },
    SJF:         { label: "SJF (NP)",      hint: "Uses Binary Min-Heap keyed by Burst Time · Non-preemptive" },
    SRTF:        { label: "SRTF (P)",      hint: "Uses Binary Min-Heap keyed by Remaining Time · Preemptive" },
    PRIORITY_NP: { label: "Priority (NP)", hint: "Uses Binary Min-Heap keyed by Priority (lower = higher)" },
    PRIORITY_P:  { label: "Priority (P)",  hint: "Uses Binary Min-Heap keyed by Priority · Preemptive" },
    RR:          { label: "Round Robin",   hint: "Uses Circular Array Queue with configurable Time Quantum" }
  };

  const PRESETS = {
    sample: [
      { pid: "P1", arrival: 0, burst: 5, priority: 2 },
      { pid: "P2", arrival: 1, burst: 3, priority: 1 },
      { pid: "P3", arrival: 2, burst: 8, priority: 4 },
      { pid: "P4", arrival: 3, burst: 6, priority: 3 }
    ],
    idle: [
      { pid: "P1", arrival: 2, burst: 4, priority: 2 },
      { pid: "P2", arrival: 9, burst: 3, priority: 1 },
      { pid: "P3", arrival: 10, burst: 2, priority: 3 }
    ],
    convoy: [
      { pid: "P1", arrival: 0, burst: 16, priority: 3 },
      { pid: "P2", arrival: 1, burst: 2,  priority: 1 },
      { pid: "P3", arrival: 2, burst: 2,  priority: 2 },
      { pid: "P4", arrival: 3, burst: 1,  priority: 1 }
    ],
    tie: [
      { pid: "P1", arrival: 0, burst: 4, priority: 2 },
      { pid: "P2", arrival: 0, burst: 4, priority: 2 },
      { pid: "P3", arrival: 2, burst: 4, priority: 1 },
      { pid: "P4", arrival: 2, burst: 2, priority: 1 }
    ]
  };

  const METRIC_META = {
    avg_waiting:      { title: "Average Waiting Time (lower is better)",     decimals: 2, suffix: "" },
    avg_turnaround:   { title: "Average Turnaround Time (lower is better)",  decimals: 2, suffix: "" },
    avg_response:     { title: "Average Response Time (lower is better)",    decimals: 2, suffix: "" },
    context_switches: { title: "Total Context Switches (lower is better)",   decimals: 0, suffix: "" }
  };

  /* ---------------- Backend & App State ---------------- */
  let wasmModule = null;
  let wasmRun = null;
  let wasmFree = null;
  let backendMode = "none";

  let lastSingleResult = null;
  let lastCompareResult = null;
  let activeChartMetric = "avg_waiting";
  let focusedPid = null;
  let animTimer = null;
  let animStep = -1;
  let isPlaying = false;
  let toastTimer = null;

  /* ---------------- DOM References ---------------- */
  const backendStatus = document.getElementById("backendStatus");
  const statusText = backendStatus.querySelector(".status-text");
  const themeToggle = document.getElementById("themeToggle");
  const themeIconSun = document.getElementById("themeIconSun");
  const themeIconMoon = document.getElementById("themeIconMoon");

  const processRows = document.getElementById("processRows");
  const processCountBadge = document.getElementById("processCountBadge");
  const addRowBtn = document.getElementById("addRowBtn");
  const loadSampleBtn = document.getElementById("loadSampleBtn");
  const presetIdleBtn = document.getElementById("presetIdleBtn");
  const presetConvoyBtn = document.getElementById("presetConvoyBtn");
  const presetTieBtn = document.getElementById("presetTieBtn");
  const clearRowsBtn = document.getElementById("clearRowsBtn");
  const validationBox = document.getElementById("validationBox");

  const algGrid = document.getElementById("algGrid");
  const algHint = document.getElementById("algHint");
  const algorithmSelect = document.getElementById("algorithmSelect");
  const quantumGroup = document.getElementById("quantumGroup");
  const quantumInput = document.getElementById("quantumInput");
  const qMinusBtn = document.getElementById("qMinusBtn");
  const qPlusBtn = document.getElementById("qPlusBtn");
  const sortBySelect = document.getElementById("sortBySelect");
  const runBtn = document.getElementById("runBtn");
  const compareBtn = document.getElementById("compareBtn");

  const resultsSection = document.getElementById("resultsSection");
  const resultHeading = document.getElementById("resultHeading");
  const resultSubheading = document.getElementById("resultSubheading");
  const copyJsonBtn = document.getElementById("copyJsonBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const ganttLegend = document.getElementById("ganttLegend");
  const ganttTrack = document.getElementById("ganttTrack");
  const ganttPlayhead = document.getElementById("ganttPlayhead");
  const ganttAxis = document.getElementById("ganttAxis");
  const ganttTooltip = document.getElementById("ganttTooltip");
  const nowRunningBar = document.getElementById("nowRunningBar");
  const nowRunningText = document.getElementById("nowRunningText");
  const nowProgressFill = document.getElementById("nowProgressFill");

  const kpiGrid = document.getElementById("kpiGrid");
  const sortBadge = document.getElementById("sortBadge");
  const resultsTableBody = document.getElementById("resultsTableBody");
  const contextSwitchList = document.getElementById("contextSwitchList");
  const switchCountLabel = document.getElementById("switchCountLabel");

  const stepBackBtn = document.getElementById("stepBackBtn");
  const playPauseBtn = document.getElementById("playPauseBtn");
  const stepFwdBtn = document.getElementById("stepFwdBtn");
  const resetAnimBtn = document.getElementById("resetAnimBtn");
  const speedSlider = document.getElementById("speedSlider");
  const animClock = document.getElementById("animClock");

  const compareSection = document.getElementById("compareSection");
  const bestVerdictBadge = document.getElementById("bestVerdictBadge");
  const compareTableBody = document.getElementById("compareTableBody");
  const compareCanvas = document.getElementById("compareCanvas");
  const chartTitle = document.getElementById("chartTitle");
  const chartTabs = document.getElementById("chartTabs");

  const toggleDsBtn = document.getElementById("toggleDsBtn");
  const dsPanel = document.getElementById("dsPanel");
  const toastEl = document.getElementById("toast");

  /* ---------------- Utilities ---------------- */
  function escapeAttr(str) {
    return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2200);
  }

  function showError(msg) {
    validationBox.textContent = msg;
    validationBox.classList.remove("hidden");
    validationBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideError() {
    validationBox.textContent = "";
    validationBox.classList.add("hidden");
  }

  /* ---------------- Theme ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeIconSun.classList.toggle("hidden", theme === "light");
    themeIconMoon.classList.toggle("hidden", theme === "dark");
    localStorage.setItem("cpu_sim_theme", theme);
    if (lastCompareResult) {
      drawCompareChart(lastCompareResult);
    }
  }

  themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  applyTheme(localStorage.getItem("cpu_sim_theme") || "dark");

  /* ---------------- Toggle DS Architecture Panel ---------------- */
  toggleDsBtn.addEventListener("click", () => {
    const hidden = dsPanel.classList.toggle("hidden");
    toggleDsBtn.textContent = hidden ? "Expand" : "Collapse";
  });

  /* ---------------- Backend Init ---------------- */
  async function initBackend() {
    if (typeof window.createSchedulerModule === "function") {
      try {
        wasmModule = await window.createSchedulerModule();
        wasmRun = wasmModule.cwrap("run_simulation", "number", ["string"]);
        wasmFree = wasmModule.cwrap("free_result", null, ["number"]);
        backendMode = "wasm";
        statusText.textContent = "C Core Ready (WASM)";
        backendStatus.className = "status-pill status-ok";
        // Auto-run initial sample simulation for instant dashboard view
        executeSimulation(false);
        return;
      } catch (err) {
        console.warn("WASM init failed, trying fallback server:", err);
      }
    }

    if (window.location.protocol.startsWith("http")) {
      backendMode = "server";
      statusText.textContent = "Fallback API mode";
      backendStatus.className = "status-pill";
      return;
    }

    backendMode = "none";
    statusText.textContent = "WASM module not found";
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
      error: "C backend not loaded. Build scheduler.wasm with 'make wasm' or run the Express fallback."
    };
  }

  /* ---------------- Process Rows & Presets ---------------- */
  function updateProcessCount() {
    const count = processRows.querySelectorAll("tr").length;
    processCountBadge.textContent = `${count} ${count === 1 ? "process" : "processes"} configured`;
  }

  function refreshRowDots() {
    const rows = processRows.querySelectorAll("tr");
    rows.forEach((tr, idx) => {
      const dot = tr.querySelector(".pid-color-dot");
      if (dot) dot.style.background = PALETTE[idx % PALETTE.length];
    });
  }

  function createRow(pid = "", arrival = 0, burst = 1, priority = 1) {
    const tr = document.createElement("tr");
    const idx = processRows.querySelectorAll("tr").length;
    const color = PALETTE[idx % PALETTE.length];
    tr.innerHTML = `
      <td>
        <div class="pid-input-wrap">
          <span class="pid-color-dot" style="background:${color}"></span>
          <input type="text" class="inp-pid" value="${escapeAttr(pid)}" placeholder="P1" />
        </div>
      </td>
      <td><input type="number" class="inp-at" value="${arrival}" min="0" step="1" /></td>
      <td><input type="number" class="inp-bt" value="${burst}" min="1" step="1" /></td>
      <td><input type="number" class="inp-pr" value="${priority}" min="0" step="1" /></td>
      <td class="col-action">
        <button type="button" class="btn-remove" title="Remove process" aria-label="Remove process">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </td>
    `;
    tr.querySelector(".btn-remove").addEventListener("click", () => {
      tr.remove();
      refreshRowDots();
      updateProcessCount();
    });
    processRows.appendChild(tr);
    updateProcessCount();
  }

  function loadPreset(key, btnEl) {
    processRows.innerHTML = "";
    (PRESETS[key] || []).forEach((p) => createRow(p.pid, p.arrival, p.burst, p.priority));
    document.querySelectorAll(".preset-bar .chip-btn").forEach((b) => b.classList.remove("active-preset"));
    if (btnEl) btnEl.classList.add("active-preset");
    hideError();
  }

  loadSampleBtn.addEventListener("click", () => { loadPreset("sample", loadSampleBtn); if (backendMode !== "none") executeSimulation(false); });
  presetIdleBtn.addEventListener("click", () => { loadPreset("idle", presetIdleBtn); if (backendMode !== "none") executeSimulation(false); });
  presetConvoyBtn.addEventListener("click", () => { loadPreset("convoy", presetConvoyBtn); if (backendMode !== "none") executeSimulation(false); });
  presetTieBtn.addEventListener("click", () => { loadPreset("tie", presetTieBtn); if (backendMode !== "none") executeSimulation(false); });

  clearRowsBtn.addEventListener("click", () => {
    processRows.innerHTML = "";
    document.querySelectorAll(".preset-bar .chip-btn").forEach((b) => b.classList.remove("active-preset"));
    updateProcessCount();
    createRow("P1", 0, 4, 1);
  });

  addRowBtn.addEventListener("click", () => {
    const nextNum = processRows.querySelectorAll("tr").length + 1;
    createRow(`P${nextNum}`, nextNum - 1, 4, 1);
  });

  /* ---------------- Algorithm Picker ---------------- */
  function selectAlgorithm(alg) {
    algorithmSelect.value = alg;
    algGrid.querySelectorAll(".alg-card").forEach((card) => {
      card.classList.toggle("selected", card.dataset.alg === alg);
    });
    algHint.textContent = (ALG_META[alg] && ALG_META[alg].hint) || "";
    quantumGroup.classList.toggle("hidden", alg !== "RR");
  }

  algGrid.querySelectorAll(".alg-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectAlgorithm(card.dataset.alg);
      if (backendMode !== "none" && lastSingleResult) {
        executeSimulation(false);
      }
    });
  });

  sortBySelect.addEventListener("change", () => {
    if (backendMode !== "none" && lastSingleResult) {
      executeSimulation(false);
    }
  });

  qMinusBtn.addEventListener("click", () => {
    const v = Math.max(1, (parseInt(quantumInput.value, 10) || 1) - 1);
    quantumInput.value = String(v);
  });

  qPlusBtn.addEventListener("click", () => {
    const v = (parseInt(quantumInput.value, 10) || 1) + 1;
    quantumInput.value = String(v);
  });

  /* ---------------- Validation ---------------- */
  function collectProcesses() {
    const rows = Array.from(processRows.querySelectorAll("tr"));
    if (rows.length === 0) throw new Error("Add at least one process before running.");

    const seen = new Set();
    const processes = [];
    for (let i = 0; i < rows.length; i++) {
      const pid = rows[i].querySelector(".inp-pid").value.trim();
      const atRaw = rows[i].querySelector(".inp-at").value.trim();
      const btRaw = rows[i].querySelector(".inp-bt").value.trim();
      const prRaw = rows[i].querySelector(".inp-pr").value.trim();

      if (!pid) throw new Error(`Row ${i + 1}: PID cannot be empty.`);
      if (pid === "IDLE") throw new Error(`Row ${i + 1}: PID "IDLE" is reserved.`);
      if (seen.has(pid)) throw new Error(`Duplicate PID "${pid}" in row ${i + 1}.`);
      seen.add(pid);

      const arrival = Number(atRaw);
      const burst = Number(btRaw);
      const priority = prRaw === "" ? 0 : Number(prRaw);

      if (!Number.isInteger(arrival) || arrival < 0) throw new Error(`Process ${pid}: Arrival time must be an integer >= 0.`);
      if (!Number.isInteger(burst) || burst <= 0) throw new Error(`Process ${pid}: Burst time must be an integer > 0.`);
      if (!Number.isInteger(priority) || priority < 0) throw new Error(`Process ${pid}: Priority must be an integer >= 0.`);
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

  function buildColorMap(processes) {
    const map = {};
    processes.forEach((p, idx) => { map[p.pid] = PALETTE[idx % PALETTE.length]; });
    return map;
  }

  /* ---------------- Run Single Simulation ---------------- */
  async function executeSimulation(shouldScroll = true) {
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
      renderSingleResult(res, shouldScroll);
    } catch (err) {
      showError(err.message || "Invalid input.");
    }
  }

  runBtn.addEventListener("click", () => executeSimulation(true));

  /* Keyboard shortcut: Ctrl/Cmd + Enter runs simulation */
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      executeSimulation(true);
    }
  });

  /* ---------------- Render Single Simulation ---------------- */
  function renderSingleResult(data, shouldScroll) {
    stopAnimation();
    focusedPid = null;
    lastSingleResult = data;
    resultsSection.classList.remove("hidden");

    const meta = ALG_META[data.algorithm] || { label: data.algorithm };
    resultHeading.textContent = `${meta.label} Results`;
    resultSubheading.textContent =
      data.algorithm === "RR"
        ? `Quantum = ${data.quantum} · Total Span = ${data.metrics.total_time}u · Busy = ${data.metrics.busy_time}u · Idle = ${data.metrics.idle_time}u`
        : `Total Span = ${data.metrics.total_time}u · Busy = ${data.metrics.busy_time}u · Idle = ${data.metrics.idle_time}u`;

    // KPI Cards
    kpiGrid.innerHTML = `
      <div class="kpi-card" style="--kpi-accent:#6366f1">
        <div class="kpi-label">Avg Waiting</div>
        <div class="kpi-value">${data.averages.waiting.toFixed(2)}</div>
        <div class="kpi-sub">time units</div>
      </div>
      <div class="kpi-card" style="--kpi-accent:#06b6d4">
        <div class="kpi-label">Avg Turnaround</div>
        <div class="kpi-value">${data.averages.turnaround.toFixed(2)}</div>
        <div class="kpi-sub">CT &minus; AT</div>
      </div>
      <div class="kpi-card" style="--kpi-accent:#8b5cf6">
        <div class="kpi-label">Avg Response</div>
        <div class="kpi-value">${data.averages.response.toFixed(2)}</div>
        <div class="kpi-sub">First run &minus; AT</div>
      </div>
      <div class="kpi-card" style="--kpi-accent:#10b981">
        <div class="kpi-label">CPU Utilization</div>
        <div class="kpi-value">${data.metrics.cpu_utilization.toFixed(1)}%</div>
        <div class="kpi-sub">${data.metrics.busy_time}/${data.metrics.total_time} busy</div>
      </div>
      <div class="kpi-card" style="--kpi-accent:#f59e0b">
        <div class="kpi-label">Throughput</div>
        <div class="kpi-value">${data.metrics.throughput.toFixed(4)}</div>
        <div class="kpi-sub">proc / unit time</div>
      </div>
      <div class="kpi-card" style="--kpi-accent:#ec4899">
        <div class="kpi-label">Context Switches</div>
        <div class="kpi-value">${data.metrics.context_switches}</div>
        <div class="kpi-sub">Stack entries</div>
      </div>
    `;

    const colorMap = buildColorMap(data.processes);
    renderLegend(data.processes, colorMap, data.metrics.idle_time > 0);
    renderGantt(data.gantt, data.metrics.total_time, colorMap);

    // BST-Sorted Report Table
    sortBadge.textContent = data.sort_by === "waiting" ? "BST: Waiting Time" : "BST: PID";
    resultsTableBody.innerHTML = "";
    data.sorted_report.forEach((p) => {
      const tr = document.createElement("tr");
      const dotColor = colorMap[p.pid] || "#6366f1";
      tr.innerHTML = `
        <td><span class="legend-swatch" style="display:inline-block;vertical-align:middle;margin-right:8px;background:${dotColor}"></span><strong>${escapeHtml(p.pid)}</strong></td>
        <td>${p.arrival}</td>
        <td>${p.burst}</td>
        <td>${p.priority}</td>
        <td>${p.completion}</td>
        <td>${p.turnaround}</td>
        <td><strong>${p.waiting}</strong></td>
        <td>${p.response}</td>
      `;
      resultsTableBody.appendChild(tr);
    });

    // Context-Switch Timeline (Stack)
    const swCount = (data.context_switches && data.context_switches.length) || 0;
    switchCountLabel.textContent = `${swCount} ${swCount === 1 ? "switch" : "switches"} recorded`;
    contextSwitchList.innerHTML = "";
    if (swCount === 0) {
      contextSwitchList.innerHTML = `<span class="muted small">No context switches occurred.</span>`;
    } else {
      data.context_switches.forEach((sw) => {
        const chip = document.createElement("span");
        chip.className = "switch-chip";
        chip.innerHTML = `<span class="sw-time">t=${sw.time}</span> ${escapeHtml(sw.from)} <span class="sw-arrow">&rarr;</span> ${escapeHtml(sw.to)}`;
        contextSwitchList.appendChild(chip);
      });
    }

    animStep = -1;
    updateAnimHighlight();
    if (shouldScroll) {
      resultsSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function toggleFocusPid(pid) {
    focusedPid = focusedPid === pid ? null : pid;
    ganttLegend.querySelectorAll(".legend-item").forEach((el) => {
      el.classList.toggle("focused", el.dataset.pid === focusedPid);
    });
    updateAnimHighlight();
  }

  function renderLegend(processes, colorMap, hasIdle) {
    ganttLegend.innerHTML = "";
    processes.forEach((p) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.dataset.pid = p.pid;
      item.innerHTML = `<span class="legend-swatch" style="background:${colorMap[p.pid]}"></span>${escapeHtml(p.pid)}`;
      item.addEventListener("click", () => toggleFocusPid(p.pid));
      ganttLegend.appendChild(item);
    });
    if (hasIdle) {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.dataset.pid = "IDLE";
      item.innerHTML = `<span class="legend-swatch" style="background:var(--idle-stripe)"></span>IDLE`;
      item.addEventListener("click", () => toggleFocusPid("IDLE"));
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
      block.dataset.pid = seg.pid;
      block.style.flex = `${dur} 0 0%`;
      block.style.minWidth = `${Math.max(pct * 0.4, 28)}px`;
      if (!isIdle) {
        block.style.backgroundColor = colorMap[seg.pid] || "#6366f1";
      }
      block.innerHTML = `<span>${escapeHtml(seg.pid)}</span><span class="dur">${dur}u</span>`;

      block.addEventListener("click", () => toggleFocusPid(seg.pid));
      block.addEventListener("mousemove", (e) => {
        ganttTooltip.innerHTML = `<strong>${escapeHtml(seg.pid)}</strong><br/>Window: [${seg.start}, ${seg.end})<br/>Duration: ${dur} unit${dur === 1 ? "" : "s"}`;
        ganttTooltip.style.left = `${e.clientX + 14}px`;
        ganttTooltip.style.top = `${e.clientY - 58}px`;
        ganttTooltip.classList.remove("hidden");
      });
      block.addEventListener("mouseleave", () => {
        ganttTooltip.classList.add("hidden");
      });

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

  /* ---------------- Gantt Animation ---------------- */
  function updateAnimHighlight() {
    if (!lastSingleResult) return;
    const total = lastSingleResult.metrics.total_time || 1;
    const blocks = ganttTrack.querySelectorAll(".gantt-block");

    blocks.forEach((b, idx) => {
      b.classList.remove("dimmed", "active-step");
      const stepDim = animStep >= 0 && idx > animStep;
      const focusDim = focusedPid && b.dataset.pid !== focusedPid;
      if (stepDim || focusDim) b.classList.add("dimmed");
      if (animStep >= 0 && idx === animStep) b.classList.add("active-step");
    });

    if (animStep >= 0 && lastSingleResult.gantt[animStep]) {
      const seg = lastSingleResult.gantt[animStep];
      const pct = Math.min(100, (seg.end / total) * 100);
      animClock.textContent = `t = ${seg.end}`;
      ganttPlayhead.classList.remove("hidden");
      ganttPlayhead.style.left = `${pct}%`;
      nowRunningBar.classList.remove("hidden");
      nowRunningText.textContent = `Step ${animStep + 1}/${lastSingleResult.gantt.length}: ${seg.pid} [${seg.start} → ${seg.end}]`;
      nowProgressFill.style.width = `${pct}%`;
    } else {
      animClock.textContent = `t = ${lastSingleResult.metrics.total_time}`;
      ganttPlayhead.classList.add("hidden");
      nowRunningBar.classList.add("hidden");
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
    if (isPlaying) { stopAnimation(); return; }

    if (animStep < 0 || animStep >= lastSingleResult.gantt.length - 1) animStep = 0;
    isPlaying = true;
    playPauseBtn.textContent = "Pause";
    updateAnimHighlight();

    const intervalMs = 1350 - Number(speedSlider.value);
    animTimer = setInterval(() => {
      if (animStep >= lastSingleResult.gantt.length - 1) {
        stopAnimation();
        return;
      }
      animStep++;
      updateAnimHighlight();
    }, intervalMs);
  });

  stepBackBtn.addEventListener("click", () => {
    if (!lastSingleResult || !lastSingleResult.gantt.length) return;
    stopAnimation();
    if (animStep < 0) animStep = lastSingleResult.gantt.length - 1;
    else animStep = Math.max(0, animStep - 1);
    updateAnimHighlight();
  });

  stepFwdBtn.addEventListener("click", () => {
    if (!lastSingleResult || !lastSingleResult.gantt.length) return;
    stopAnimation();
    if (animStep < 0) animStep = 0;
    else animStep = Math.min(lastSingleResult.gantt.length - 1, animStep + 1);
    updateAnimHighlight();
  });

  speedSlider.addEventListener("input", () => {
    if (isPlaying) { stopAnimation(); playPauseBtn.click(); }
  });

  resetAnimBtn.addEventListener("click", () => {
    stopAnimation();
    focusedPid = null;
    ganttLegend.querySelectorAll(".legend-item").forEach((el) => el.classList.remove("focused"));
    animStep = -1;
    updateAnimHighlight();
  });

  /* ---------------- Export JSON / CSV ---------------- */
  copyJsonBtn.addEventListener("click", async () => {
    if (!lastSingleResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(lastSingleResult, null, 2));
      showToast("Copied C simulation JSON to clipboard");
    } catch {
      showToast("Could not access clipboard");
    }
  });

  exportCsvBtn.addEventListener("click", () => {
    if (!lastSingleResult) return;
    const header = "PID,Arrival,Burst,Priority,Completion,Turnaround,Waiting,Response\n";
    const rows = lastSingleResult.sorted_report
      .map((p) => `${p.pid},${p.arrival},${p.burst},${p.priority},${p.completion},${p.turnaround},${p.waiting},${p.response}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cpu-schedule-${lastSingleResult.algorithm.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported CSV report");
  });

  /* ---------------- Compare All Algorithms ---------------- */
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

  chartTabs.querySelectorAll(".chart-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeChartMetric = tab.dataset.metric;
      chartTabs.querySelectorAll(".chart-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      if (lastCompareResult) drawCompareChart(lastCompareResult);
    });
  });

  function renderComparison(data) {
    lastCompareResult = data;
    compareSection.classList.remove("hidden");

    const bestLabel = (ALG_META[data.best_algorithm] && ALG_META[data.best_algorithm].label) || data.best_algorithm;
    bestVerdictBadge.textContent = `★ Best: ${bestLabel}`;
    bestVerdictBadge.title = data.best_reason || "";

    compareTableBody.innerHTML = "";
    data.results.forEach((r) => {
      const tr = document.createElement("tr");
      const isBest = r.algorithm === data.best_algorithm;
      if (isBest) tr.classList.add("best-row");
      const label = (ALG_META[r.algorithm] && ALG_META[r.algorithm].label) || r.algorithm;
      tr.innerHTML = `
        <td>${escapeHtml(label)}${isBest ? " ★" : ""}</td>
        <td>${r.avg_waiting.toFixed(2)}</td>
        <td>${r.avg_turnaround.toFixed(2)}</td>
        <td>${r.avg_response.toFixed(2)}</td>
        <td>${r.cpu_utilization.toFixed(1)}%</td>
        <td>${r.throughput.toFixed(4)}</td>
        <td>${r.context_switches}</td>
      `;
      compareTableBody.appendChild(tr);
    });

    drawCompareChart(data);
    compareSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function drawCompareChart(data) {
    const meta = METRIC_META[activeChartMetric] || METRIC_META.avg_waiting;
    chartTitle.textContent = meta.title;

    // HiDPI scaling for razor-sharp bars & text
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = compareCanvas.parentElement.clientWidth || 600;
    const cssH = 290;
    compareCanvas.width = Math.round(cssW * dpr);
    compareCanvas.height = Math.round(cssH * dpr);
    compareCanvas.style.height = `${cssH}px`;

    const ctx = compareCanvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const styles = getComputedStyle(document.documentElement);
    const textColor = styles.getPropertyValue("--text").trim() || "#0f172a";
    const mutedColor = styles.getPropertyValue("--muted").trim() || "#64748b";
    const borderColor = styles.getPropertyValue("--border").trim() || "#e2e8f0";
    const barColor = styles.getPropertyValue("--primary").trim() || "#6366f1";
    const bestColor = "#10b981";

    ctx.clearRect(0, 0, cssW, cssH);

    const padLeft = 46;
    const padRight = 16;
    const padTop = 30;
    const padBottom = 52;
    const plotW = cssW - padLeft - padRight;
    const plotH = cssH - padTop - padBottom;

    const values = data.results.map((r) => Number(r[activeChartMetric] || 0));
    const minVal = Math.min(...values);
    const maxVal = Math.max(1, ...values) * 1.18;

    // Horizontal grid lines
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = mutedColor;
    ctx.font = "500 11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= 4; i++) {
      const val = (maxVal / 4) * i;
      const y = padTop + plotH - (val / maxVal) * plotH;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(meta.decimals === 0 ? val.toFixed(0) : val.toFixed(1), padLeft - 8, y);
    }

    // Bars
    const n = data.results.length;
    const slotW = plotW / n;
    const barW = Math.min(54, slotW * 0.62);

    data.results.forEach((r, i) => {
      const val = values[i];
      const barH = Math.max(3, (val / maxVal) * plotH);
      const x = padLeft + i * slotW + (slotW - barW) / 2;
      const y = padTop + plotH - barH;
      const isWinner =
        activeChartMetric === "avg_waiting"
          ? r.algorithm === data.best_algorithm
          : Math.abs(val - minVal) < 1e-9;

      ctx.fillStyle = isWinner ? bestColor : barColor;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barW, barH, [7, 7, 2, 2]);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();

      // Value label
      ctx.fillStyle = isWinner ? bestColor : textColor;
      ctx.font = "700 11px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(val.toFixed(meta.decimals), x + barW / 2, y - 5);

      // X-axis label
      ctx.fillStyle = mutedColor;
      ctx.font = "600 10.5px Inter, sans-serif";
      ctx.textBaseline = "top";
      const label = (ALG_META[r.algorithm] && ALG_META[r.algorithm].label) || r.algorithm;
      ctx.fillText(label, x + barW / 2, padTop + plotH + 10);
    });
  }

  window.addEventListener("resize", () => {
    if (lastCompareResult) drawCompareChart(lastCompareResult);
  });

  /* ---------------- Boot ---------------- */
  loadPreset("sample", loadSampleBtn);
  selectAlgorithm("FCFS");
  initBackend();
})();
