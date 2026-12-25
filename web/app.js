/*
 * CPU Scheduler Simulator — Precision Studio Frontend
 * Pure vanilla JS talking directly to the C11 WebAssembly core.
 */

(function () {
  "use strict";

  /* Muted, editorial data-viz palette (no neon/rainbow slop) */
  const PALETTE = [
    "#3d6089", "#4f806a", "#b06a4f", "#a6823c",
    "#5b7382", "#7c5e74", "#6b7280", "#995c48",
    "#4c7273", "#5d6b8a", "#857a4a", "#6e617c"
  ];

  const ALG_META = {
    FCFS:        { label: "FCFS",          ds: "Queue (FIFO)" },
    SJF:         { label: "SJF (NP)",      ds: "Min-Heap (Burst)" },
    SRTF:        { label: "SRTF (P)",      ds: "Min-Heap (Remaining)" },
    PRIORITY_NP: { label: "Priority (NP)", ds: "Min-Heap (Priority)" },
    PRIORITY_P:  { label: "Priority (P)",  ds: "Min-Heap (Preemptive)" },
    RR:          { label: "Round Robin",   ds: "Queue (Quantum)" }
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
    avg_waiting:      { title: "Average Waiting Time (lower is better)",    decimals: 2 },
    avg_turnaround:   { title: "Average Turnaround Time (lower is better)", decimals: 2 },
    avg_response:     { title: "Average Response Time (lower is better)",   decimals: 2 },
    context_switches: { title: "Total Context Switches (lower is better)",  decimals: 0 }
  };

  /* ---------------- State ---------------- */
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

  /* ---------------- DOM ---------------- */
  const backendStatus = document.getElementById("backendStatus");
  const engineLabel = backendStatus.querySelector(".engine-label");
  const themeToggle = document.getElementById("themeToggle");
  const themeIconSun = document.getElementById("themeIconSun");
  const themeIconMoon = document.getElementById("themeIconMoon");

  const viewTabs = document.getElementById("viewTabs");
  const validationBox = document.getElementById("validationBox");

  const processRows = document.getElementById("processRows");
  const workloadSummary = document.getElementById("workloadSummary");
  const addRowBtn = document.getElementById("addRowBtn");
  const loadSampleBtn = document.getElementById("loadSampleBtn");
  const presetIdleBtn = document.getElementById("presetIdleBtn");
  const presetConvoyBtn = document.getElementById("presetConvoyBtn");
  const presetTieBtn = document.getElementById("presetTieBtn");
  const clearRowsBtn = document.getElementById("clearRowsBtn");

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

  const resultHeading = document.getElementById("resultHeading");
  const resultSubheading = document.getElementById("resultSubheading");
  const copyJsonBtn = document.getElementById("copyJsonBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const kpiGrid = document.getElementById("kpiGrid");
  const ganttLegend = document.getElementById("ganttLegend");
  const ganttTrack = document.getElementById("ganttTrack");
  const ganttPlayhead = document.getElementById("ganttPlayhead");
  const ganttAxis = document.getElementById("ganttAxis");
  const ganttTooltip = document.getElementById("ganttTooltip");
  const nowRunningBar = document.getElementById("nowRunningBar");
  const nowRunningText = document.getElementById("nowRunningText");
  const nowProgressFill = document.getElementById("nowProgressFill");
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

  const bestVerdictTitle = document.getElementById("bestVerdictTitle");
  const bestVerdictReason = document.getElementById("bestVerdictReason");
  const rerunCompareBtn = document.getElementById("rerunCompareBtn");
  const compareTableBody = document.getElementById("compareTableBody");
  const compareCanvas = document.getElementById("compareCanvas");
  const chartTitle = document.getElementById("chartTitle");
  const chartTabs = document.getElementById("chartTabs");
  const toastEl = document.getElementById("toast");

  /* ---------------- Helpers ---------------- */
  const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2000);
  }

  function showError(msg) {
    validationBox.textContent = msg;
    validationBox.classList.remove("hidden");
  }
  function hideError() {
    validationBox.textContent = "";
    validationBox.classList.add("hidden");
  }

  /* ---------------- View Switcher ---------------- */
  function switchView(name) {
    viewTabs.querySelectorAll(".view-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.view === name);
    });
    document.querySelectorAll(".view-pane").forEach((pane) => {
      const active = pane.id === `view-${name}`;
      pane.classList.toggle("hidden", !active);
      pane.classList.toggle("active", active);
    });
    if (name === "compare") {
      if (backendMode !== "none") runComparison();
      else if (lastCompareResult) drawCompareChart(lastCompareResult);
    }
  }

  viewTabs.querySelectorAll(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });

  /* ---------------- Theme ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeIconSun.classList.toggle("hidden", theme === "light");
    themeIconMoon.classList.toggle("hidden", theme === "dark");
    localStorage.setItem("cpu_sim_theme", theme);
    if (lastCompareResult) drawCompareChart(lastCompareResult);
  }

  themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(cur === "dark" ? "light" : "dark");
  });
  applyTheme(localStorage.getItem("cpu_sim_theme") || "dark");

  /* ---------------- Backend ---------------- */
  async function initBackend() {
    if (typeof window.createSchedulerModule === "function") {
      try {
        wasmModule = await window.createSchedulerModule();
        wasmRun = wasmModule.cwrap("run_simulation", "number", ["string"]);
        wasmFree = wasmModule.cwrap("free_result", null, ["number"]);
        backendMode = "wasm";
        engineLabel.textContent = "C Engine Ready";
        backendStatus.className = "engine-badge status-ok";
        executeSimulation();
        return;
      } catch (err) {
        console.warn("WASM init failed:", err);
      }
    }
    if (window.location.protocol.startsWith("http")) {
      backendMode = "server";
      engineLabel.textContent = "API Fallback";
      backendStatus.className = "engine-badge";
      return;
    }
    backendMode = "none";
    engineLabel.textContent = "No WASM";
    backendStatus.className = "engine-badge status-err";
  }

  async function callSimulator(payload) {
    const str = JSON.stringify(payload);
    if (backendMode === "wasm" && wasmModule && wasmRun) {
      const ptr = wasmRun(str);
      const out = wasmModule.UTF8ToString(ptr);
      wasmFree(ptr);
      return JSON.parse(out);
    }
    if (backendMode === "server") {
      const resp = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: str
      });
      return await resp.json();
    }
    return { ok: false, error: "C/WebAssembly engine not loaded." };
  }

  /* ---------------- Workload Table ---------------- */
  function updateWorkloadSummary() {
    const rows = Array.from(processRows.querySelectorAll("tr"));
    let totalBurst = 0;
    rows.forEach((tr) => {
      const bt = parseInt(tr.querySelector(".inp-bt").value, 10);
      if (bt > 0) totalBurst += bt;
    });
    workloadSummary.textContent = `${rows.length} ${rows.length === 1 ? "process" : "processes"} · ${totalBurst}u total burst`;
  }

  function refreshRowDots() {
    processRows.querySelectorAll("tr").forEach((tr, i) => {
      const dot = tr.querySelector(".pid-dot");
      if (dot) dot.style.background = PALETTE[i % PALETTE.length];
    });
  }

  function createRow(pid = "", arrival = 0, burst = 1, priority = 1) {
    const tr = document.createElement("tr");
    const color = PALETTE[processRows.querySelectorAll("tr").length % PALETTE.length];
    tr.innerHTML = `
      <td>
        <div class="pid-wrap">
          <span class="pid-dot" style="background:${color}"></span>
          <input type="text" class="inp-pid" value="${escAttr(pid)}" placeholder="P1" />
        </div>
      </td>
      <td><input type="number" class="inp-at" value="${arrival}" min="0" step="1" /></td>
      <td><input type="number" class="inp-bt" value="${burst}" min="1" step="1" /></td>
      <td><input type="number" class="inp-pr" value="${priority}" min="0" step="1" /></td>
      <td>
        <button type="button" class="btn-remove" title="Remove" aria-label="Remove process">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </td>
    `;
    tr.querySelector(".btn-remove").addEventListener("click", () => {
      tr.remove();
      refreshRowDots();
      updateWorkloadSummary();
    });
    tr.querySelector(".inp-bt").addEventListener("input", updateWorkloadSummary);
    processRows.appendChild(tr);
    updateWorkloadSummary();
  }

  function loadPreset(key, btn) {
    processRows.innerHTML = "";
    (PRESETS[key] || []).forEach((p) => createRow(p.pid, p.arrival, p.burst, p.priority));
    document.querySelectorAll(".preset-chip").forEach((c) => c.classList.remove("active"));
    if (btn) btn.classList.add("active");
    hideError();
  }

  loadSampleBtn.addEventListener("click", () => { loadPreset("sample", loadSampleBtn); if (backendMode !== "none") executeSimulation(); });
  presetIdleBtn.addEventListener("click", () => { loadPreset("idle", presetIdleBtn); if (backendMode !== "none") executeSimulation(); });
  presetConvoyBtn.addEventListener("click", () => { loadPreset("convoy", presetConvoyBtn); if (backendMode !== "none") executeSimulation(); });
  presetTieBtn.addEventListener("click", () => { loadPreset("tie", presetTieBtn); if (backendMode !== "none") executeSimulation(); });
  clearRowsBtn.addEventListener("click", () => {
    processRows.innerHTML = "";
    document.querySelectorAll(".preset-chip").forEach((c) => c.classList.remove("active"));
    createRow("P1", 0, 4, 1);
  });
  addRowBtn.addEventListener("click", () => {
    const n = processRows.querySelectorAll("tr").length + 1;
    createRow(`P${n}`, n - 1, 4, 1);
  });

  /* ---------------- Algorithm Picker ---------------- */
  function selectAlgorithm(alg) {
    algorithmSelect.value = alg;
    algGrid.querySelectorAll(".alg-option").forEach((o) => {
      o.classList.toggle("selected", o.dataset.alg === alg);
    });
    algHint.textContent = (ALG_META[alg] && ALG_META[alg].ds) || "";
    quantumGroup.classList.toggle("hidden", alg !== "RR");
  }

  algGrid.querySelectorAll(".alg-option").forEach((opt) => {
    opt.addEventListener("click", () => {
      selectAlgorithm(opt.dataset.alg);
      if (backendMode !== "none") executeSimulation();
    });
  });

  sortBySelect.addEventListener("change", () => {
    if (backendMode !== "none" && lastSingleResult) executeSimulation();
  });

  qMinusBtn.addEventListener("click", () => {
    quantumInput.value = String(Math.max(1, (parseInt(quantumInput.value, 10) || 1) - 1));
    if (backendMode !== "none" && algorithmSelect.value === "RR") executeSimulation();
  });
  qPlusBtn.addEventListener("click", () => {
    quantumInput.value = String((parseInt(quantumInput.value, 10) || 1) + 1);
    if (backendMode !== "none" && algorithmSelect.value === "RR") executeSimulation();
  });

  /* ---------------- Validation ---------------- */
  function collectProcesses() {
    const rows = Array.from(processRows.querySelectorAll("tr"));
    if (rows.length === 0) throw new Error("Add at least one process.");
    const seen = new Set();
    const list = [];
    for (let i = 0; i < rows.length; i++) {
      const pid = rows[i].querySelector(".inp-pid").value.trim();
      const arrival = Number(rows[i].querySelector(".inp-at").value.trim());
      const burst = Number(rows[i].querySelector(".inp-bt").value.trim());
      const prRaw = rows[i].querySelector(".inp-pr").value.trim();
      const priority = prRaw === "" ? 0 : Number(prRaw);

      if (!pid) throw new Error(`Row ${i + 1}: PID cannot be empty.`);
      if (pid === "IDLE") throw new Error(`Row ${i + 1}: PID "IDLE" is reserved.`);
      if (seen.has(pid)) throw new Error(`Duplicate PID "${pid}" in row ${i + 1}.`);
      seen.add(pid);

      if (!Number.isInteger(arrival) || arrival < 0) throw new Error(`${pid}: Arrival time must be an integer >= 0.`);
      if (!Number.isInteger(burst) || burst <= 0) throw new Error(`${pid}: Burst time must be an integer > 0.`);
      if (!Number.isInteger(priority) || priority < 0) throw new Error(`${pid}: Priority must be an integer >= 0.`);
      list.push({ pid, arrival, burst, priority });
    }
    return list;
  }

  function getQuantum(required) {
    const q = Number(quantumInput.value);
    if (required && (!Number.isInteger(q) || q <= 0)) {
      throw new Error("Round Robin quantum must be an integer > 0.");
    }
    return Number.isInteger(q) && q > 0 ? q : 2;
  }

  function buildColorMap(processes) {
    const map = {};
    processes.forEach((p, i) => { map[p.pid] = PALETTE[i % PALETTE.length]; });
    return map;
  }

  /* ---------------- Execute Simulation ---------------- */
  async function executeSimulation() {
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
  }

  runBtn.addEventListener("click", executeSimulation);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      switchView("simulator");
      executeSimulation();
    }
  });

  function renderSingleResult(data) {
    stopAnimation();
    focusedPid = null;
    lastSingleResult = data;

    const meta = ALG_META[data.algorithm] || { label: data.algorithm };
    resultHeading.textContent = meta.label;
    resultSubheading.textContent =
      data.algorithm === "RR"
        ? `Quantum ${data.quantum} · ${data.metrics.busy_time}u busy · ${data.metrics.idle_time}u idle · ${data.metrics.total_time}u span`
        : `${data.metrics.busy_time}u busy · ${data.metrics.idle_time}u idle · ${data.metrics.total_time}u total span`;

    // KPI Strip
    kpiGrid.innerHTML = `
      <div class="kpi-tile" style="--kpi-color: var(--accent)">
        <div class="kpi-label">Avg Waiting</div>
        <div class="kpi-value">${data.averages.waiting.toFixed(2)}</div>
        <div class="kpi-sub">time units</div>
      </div>
      <div class="kpi-tile">
        <div class="kpi-label">Avg Turnaround</div>
        <div class="kpi-value">${data.averages.turnaround.toFixed(2)}</div>
        <div class="kpi-sub">CT &minus; AT</div>
      </div>
      <div class="kpi-tile">
        <div class="kpi-label">Avg Response</div>
        <div class="kpi-value">${data.averages.response.toFixed(2)}</div>
        <div class="kpi-sub">first run &minus; AT</div>
      </div>
      <div class="kpi-tile" style="--kpi-color: var(--win)">
        <div class="kpi-label">CPU Util.</div>
        <div class="kpi-value">${data.metrics.cpu_utilization.toFixed(1)}%</div>
        <div class="kpi-sub">throughput ${data.metrics.throughput.toFixed(3)}</div>
      </div>
      <div class="kpi-tile">
        <div class="kpi-label">Switches</div>
        <div class="kpi-value">${data.metrics.context_switches}</div>
        <div class="kpi-sub">stack events</div>
      </div>
    `;

    const colorMap = buildColorMap(data.processes);
    renderLegend(data.processes, colorMap, data.metrics.idle_time > 0);
    renderGantt(data.gantt, data.metrics.total_time, colorMap);

    // Process Metrics with Inline Wait-Time Spark Bar
    sortBadge.textContent = data.sort_by === "waiting" ? "BST: Waiting" : "BST: PID";
    const maxWait = Math.max(1, ...data.sorted_report.map((p) => p.waiting));
    resultsTableBody.innerHTML = "";
    data.sorted_report.forEach((p) => {
      const tr = document.createElement("tr");
      const c = colorMap[p.pid] || "#6366f1";
      const pct = (p.waiting / maxWait) * 100;
      tr.innerHTML = `
        <td><span class="legend-swatch" style="display:inline-block;vertical-align:middle;margin-right:7px;background:${c}"></span>${escHtml(p.pid)}</td>
        <td>${p.arrival}</td>
        <td>${p.burst}</td>
        <td>${p.priority}</td>
        <td>${p.completion}</td>
        <td>${p.turnaround}</td>
        <td><strong>${p.waiting}</strong></td>
        <td class="col-bar"><div class="spark-track"><div class="spark-fill" style="width:${pct.toFixed(1)}%;background:${c}"></div></div></td>
        <td>${p.response}</td>
      `;
      resultsTableBody.appendChild(tr);
    });

    // Context Switches
    const swList = data.context_switches || [];
    switchCountLabel.textContent = `${swList.length} ${swList.length === 1 ? "event" : "events"}`;
    contextSwitchList.innerHTML = "";
    if (swList.length === 0) {
      contextSwitchList.innerHTML = `<span class="panel-sub">No context switches occurred.</span>`;
    } else {
      swList.forEach((sw) => {
        const el = document.createElement("span");
        el.className = "sw-node";
        el.innerHTML = `<span class="sw-t">t=${sw.time}</span> ${escHtml(sw.from)} <span class="sw-arrow">&rarr;</span> ${escHtml(sw.to)}`;
        contextSwitchList.appendChild(el);
      });
    }

    animStep = -1;
    updateAnimHighlight();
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
      const el = document.createElement("span");
      el.className = "legend-item";
      el.dataset.pid = p.pid;
      el.innerHTML = `<span class="legend-swatch" style="background:${colorMap[p.pid]}"></span>${escHtml(p.pid)}`;
      el.addEventListener("click", () => toggleFocusPid(p.pid));
      ganttLegend.appendChild(el);
    });
    if (hasIdle) {
      const el = document.createElement("span");
      el.className = "legend-item";
      el.dataset.pid = "IDLE";
      el.innerHTML = `<span class="legend-swatch" style="background:var(--idle-b)"></span>IDLE`;
      el.addEventListener("click", () => toggleFocusPid("IDLE"));
      ganttLegend.appendChild(el);
    }
  }

  function renderGantt(segments, totalTime, colorMap) {
    ganttTrack.innerHTML = "";
    ganttAxis.innerHTML = "";
    if (!segments || !segments.length || totalTime <= 0) return;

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
      if (!isIdle) block.style.backgroundColor = colorMap[seg.pid] || "#6366f1";
      block.innerHTML = `<span>${escHtml(seg.pid)}</span><span class="dur">${dur}u</span>`;

      block.addEventListener("click", () => toggleFocusPid(seg.pid));
      block.addEventListener("mousemove", (e) => {
        ganttTooltip.innerHTML = `<strong>${escHtml(seg.pid)}</strong><br/>[${seg.start}, ${seg.end}) · ${dur} unit${dur === 1 ? "" : "s"}`;
        ganttTooltip.style.left = `${e.clientX + 12}px`;
        ganttTooltip.style.top = `${e.clientY - 54}px`;
        ganttTooltip.classList.remove("hidden");
      });
      block.addEventListener("mouseleave", () => ganttTooltip.classList.add("hidden"));

      ganttTrack.appendChild(block);
      tickSet.add(seg.end);
    });

    const ticks = Array.from(tickSet).sort((a, b) => a - b);
    ticks.forEach((t, i) => {
      const el = document.createElement("span");
      el.className = "axis-tick" + (i === 0 ? " tick-start" : i === ticks.length - 1 ? " tick-end" : "");
      el.style.left = `${(t / totalTime) * 100}%`;
      el.textContent = String(t);
      ganttAxis.appendChild(el);
    });
  }

  /* ---------------- Animation Controls ---------------- */
  function updateAnimHighlight() {
    if (!lastSingleResult) return;
    const total = lastSingleResult.metrics.total_time || 1;
    ganttTrack.querySelectorAll(".gantt-block").forEach((b, idx) => {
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
      nowRunningText.textContent = `Step ${animStep + 1}/${lastSingleResult.gantt.length} · ${seg.pid} [${seg.start} → ${seg.end}]`;
      nowProgressFill.style.width = `${pct}%`;
    } else {
      animClock.textContent = `t = ${lastSingleResult.metrics.total_time}`;
      ganttPlayhead.classList.add("hidden");
      nowRunningBar.classList.add("hidden");
    }
  }

  function stopAnimation() {
    if (animTimer) { clearInterval(animTimer); animTimer = null; }
    isPlaying = false;
    playPauseBtn.textContent = "Play";
  }

  playPauseBtn.addEventListener("click", () => {
    if (!lastSingleResult || !lastSingleResult.gantt.length) return;
    if (isPlaying) { stopAnimation(); return; }
    if (animStep < 0 || animStep >= lastSingleResult.gantt.length - 1) animStep = 0;
    isPlaying = true;
    playPauseBtn.textContent = "Pause";
    updateAnimHighlight();

    const intervalMs = 1350 - Number(speedSlider.value);
    animTimer = setInterval(() => {
      if (animStep >= lastSingleResult.gantt.length - 1) { stopAnimation(); return; }
      animStep++;
      updateAnimHighlight();
    }, intervalMs);
  });

  stepBackBtn.addEventListener("click", () => {
    if (!lastSingleResult || !lastSingleResult.gantt.length) return;
    stopAnimation();
    animStep = animStep < 0 ? lastSingleResult.gantt.length - 1 : Math.max(0, animStep - 1);
    updateAnimHighlight();
  });
  stepFwdBtn.addEventListener("click", () => {
    if (!lastSingleResult || !lastSingleResult.gantt.length) return;
    stopAnimation();
    animStep = animStep < 0 ? 0 : Math.min(lastSingleResult.gantt.length - 1, animStep + 1);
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

  /* ---------------- Export ---------------- */
  copyJsonBtn.addEventListener("click", async () => {
    if (!lastSingleResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(lastSingleResult, null, 2));
      showToast("Copied JSON to clipboard");
    } catch {
      showToast("Clipboard permission denied");
    }
  });

  exportCsvBtn.addEventListener("click", () => {
    if (!lastSingleResult) return;
    const head = "PID,Arrival,Burst,Priority,Completion,Turnaround,Waiting,Response\n";
    const body = lastSingleResult.sorted_report
      .map((p) => `${p.pid},${p.arrival},${p.burst},${p.priority},${p.completion},${p.turnaround},${p.waiting},${p.response}`)
      .join("\n");
    const url = URL.createObjectURL(new Blob([head + body], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `schedule-${lastSingleResult.algorithm.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("CSV report downloaded");
  });

  /* ---------------- Compare All View ---------------- */
  async function runComparison() {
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
  }

  compareBtn.addEventListener("click", () => {
    switchView("compare");
  });
  rerunCompareBtn.addEventListener("click", runComparison);

  chartTabs.querySelectorAll(".seg-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeChartMetric = tab.dataset.metric;
      chartTabs.querySelectorAll(".seg-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      if (lastCompareResult) drawCompareChart(lastCompareResult);
    });
  });

  function renderComparison(data) {
    lastCompareResult = data;
    const bestLabel = (ALG_META[data.best_algorithm] && ALG_META[data.best_algorithm].label) || data.best_algorithm;
    bestVerdictTitle.textContent = `${bestLabel} wins this workload`;
    bestVerdictReason.textContent = data.best_reason || "Lowest average waiting time.";

    compareTableBody.innerHTML = "";
    data.results.forEach((r) => {
      const tr = document.createElement("tr");
      const isBest = r.algorithm === data.best_algorithm;
      if (isBest) tr.classList.add("best-row");
      const label = (ALG_META[r.algorithm] && ALG_META[r.algorithm].label) || r.algorithm;
      tr.innerHTML = `
        <td>${escHtml(label)}${isBest ? " ★" : ""}</td>
        <td>${r.avg_waiting.toFixed(2)}</td>
        <td>${r.avg_turnaround.toFixed(2)}</td>
        <td>${r.avg_response.toFixed(2)}</td>
        <td>${r.cpu_utilization.toFixed(1)}%</td>
        <td>${r.throughput.toFixed(3)}</td>
        <td>${r.context_switches}</td>
      `;
      compareTableBody.appendChild(tr);
    });

    drawCompareChart(data);
  }

  function drawCompareChart(data) {
    const meta = METRIC_META[activeChartMetric] || METRIC_META.avg_waiting;
    chartTitle.textContent = meta.title;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = compareCanvas.parentElement.clientWidth || 620;
    const cssH = 300;
    if (cssW <= 0) return;

    compareCanvas.width = Math.round(cssW * dpr);
    compareCanvas.height = Math.round(cssH * dpr);
    compareCanvas.style.height = `${cssH}px`;

    const ctx = compareCanvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const cs = getComputedStyle(document.documentElement);
    const textColor = cs.getPropertyValue("--text").trim() || "#eef1f8";
    const mutedColor = cs.getPropertyValue("--muted").trim() || "#7f8ba8";
    const borderColor = cs.getPropertyValue("--border").trim() || "#1e2840";
    const barColor = cs.getPropertyValue("--bar-default").trim() || "#525252";
    const winColor = cs.getPropertyValue("--win").trim() || "#4ade80";

    ctx.clearRect(0, 0, cssW, cssH);
    const padL = 44, padR = 14, padT = 28, padB = 48;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;

    const values = data.results.map((r) => Number(r[activeChartMetric] || 0));
    const minVal = Math.min(...values);
    const maxVal = Math.max(1, ...values) * 1.18;

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = mutedColor;
    ctx.font = "500 11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= 4; i++) {
      const val = (maxVal / 4) * i;
      const y = padT + plotH - (val / maxVal) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(meta.decimals === 0 ? val.toFixed(0) : val.toFixed(1), padL - 8, y);
    }

    const n = data.results.length;
    const slotW = plotW / n;
    const barW = Math.min(54, slotW * 0.6);

    data.results.forEach((r, i) => {
      const val = values[i];
      const barH = Math.max(4, (val / maxVal) * plotH);
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = padT + plotH - barH;
      const isWin = activeChartMetric === "avg_waiting"
        ? r.algorithm === data.best_algorithm
        : Math.abs(val - minVal) < 1e-9;

      ctx.fillStyle = isWin ? winColor : barColor;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, barW, barH, [7, 7, 2, 2]);
      else ctx.rect(x, y, barW, barH);
      ctx.fill();

      ctx.fillStyle = isWin ? winColor : textColor;
      ctx.font = "700 11px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(val.toFixed(meta.decimals), x + barW / 2, y - 5);

      ctx.fillStyle = mutedColor;
      ctx.font = "600 10.5px Inter, sans-serif";
      ctx.textBaseline = "top";
      const label = (ALG_META[r.algorithm] && ALG_META[r.algorithm].label) || r.algorithm;
      ctx.fillText(label, x + barW / 2, padT + plotH + 10);
    });
  }

  window.addEventListener("resize", () => {
    if (lastCompareResult && !document.getElementById("view-compare").classList.contains("hidden")) {
      drawCompareChart(lastCompareResult);
    }
  });

  /* ---------------- Boot ---------------- */
  loadPreset("sample", loadSampleBtn);
  selectAlgorithm("FCFS");
  initBackend();
})();
