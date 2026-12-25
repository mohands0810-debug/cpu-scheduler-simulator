<div align="center">

# CPU Scheduler Simulator

**A pure C11 CPU scheduling engine with custom data structures, compiled to WebAssembly with an interactive vanilla HTML/CSS/JS frontend.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-cpu--scheduler--simulator--beryl.vercel.app-111111?logo=vercel&logoColor=white)](https://cpu-scheduler-simulator-beryl.vercel.app/)
[![Build, Test & Compile WASM](https://github.com/mohands0810-debug/cpu-scheduler-simulator/actions/workflows/build.yml/badge.svg)](https://github.com/mohands0810-debug/cpu-scheduler-simulator/actions/workflows/build.yml)
![C11](https://img.shields.io/badge/Core-Pure%20C11-blue?logo=c&logoColor=white)
![WebAssembly](https://img.shields.io/badge/Runtime-WebAssembly-654FF0?logo=webassembly&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/Containers-From%20Scratch-10b981)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**[Open Live App](https://cpu-scheduler-simulator-beryl.vercel.app/)** &middot; [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/mohands0810-debug/cpu-scheduler-simulator)

</div>

---

## Preview

![CPU Scheduler Simulator — Dark Theme](docs/screenshots/simulator-dark.png)

---

## Architecture

```mermaid
flowchart LR
  UI["web/ (HTML + CSS + Vanilla JS)"] -->|"JSON string via cwrap"| WASM["WebAssembly (scheduler.wasm)"]
  CLI["src/main_cli.c (Native C CLI)"] --> API
  WASM --> API["src/api.c · run_simulation()"]
  API --> JSON["src/json.c · Hand-written Parser"]
  API --> SCHED["src/scheduler.c · 6 Algorithms"]
  SCHED --> DS1["Singly Linked List (PCB + Gantt)"]
  SCHED --> DS2["Circular Queue (FCFS / RR)"]
  SCHED --> DS3["Binary Min-Heap (SJF / SRTF / PR)"]
  JSON --> DS4["Hash Table (Duplicate PID Check)"]
  SCHED --> DS5["Linked Stack (Context Switches)"]
  SCHED --> DS6["BST (Sorted Report)"]
```

---

## Highlights

- **6 Scheduling Algorithms:** FCFS, SJF (non-preemptive), SRTF (preemptive), Priority (non-preemptive & preemptive), and Round Robin (custom quantum).
- **Zero External Libraries in C:** Pure C11 with `malloc`/`free` checked everywhere, hand-written recursive-descent JSON parser, and growable string builder.
- **Verified Memory Safety:** Every push to `main` compiles with `-std=c11 -Wall -Wextra -Wpedantic -Werror` and runs under **AddressSanitizer + LeakSanitizer + UBSan**.
- **Studio-Grade Web UI:**
  - One-click workload presets (*Sample*, *Idle Gaps*, *Convoy Effect*, *Tie-Break*)
  - Visual algorithm picker cards showing the backing data structure
  - Interactive Gantt chart with hover tooltips, click-to-highlight, gray hatched **IDLE** gaps, animated playhead, step controls, and speed slider
  - Per-process metrics table sorted by **BST** (PID or Waiting Time)
  - Context-switch timeline powered by a **Stack**
  - **Compare All Algorithms** dashboard with HiDPI `<canvas>` bar chart and metric tabs (*Avg WT*, *Avg TAT*, *Avg RT*, *Switches*)
  - Copy JSON / Export CSV + Light/Dark theme toggle

---

## Data Structures Used (VTU 3rd-Sem DS)

| Data Structure | Source Files | Where Used | Time Complexity |
|---|---|---|---|
| **Singly Linked List** | `src/linkedlist.h / .c` | PCB list & merged Gantt chart segments | Append `O(1)`, Free `O(n)` |
| **Circular Array Queue** | `src/queue.h / .c` | FIFO ready queue for **FCFS** & **Round Robin** | Enqueue/Dequeue `O(1)` amortized |
| **Binary Min-Heap** | `src/heap.h / .c` | Generic priority queue for **SJF**, **SRTF**, **Priority** | Push/Pop `O(log n)`, Peek `O(1)` |
| **Hash Table (Chaining)** | `src/hashtable.h / .c` | `PID → PCB` lookup (`djb2`) & duplicate PID rejection | Insert/Lookup `O(1)` avg |
| **Linked Stack (LIFO)** | `src/stack.h / .c` | Context-switch history (`time`, `from`, `to`) | Push/Pop `O(1)` |
| **Binary Search Tree** | `src/bst.h / .c` | Sorts final report by **PID** or **Waiting Time** | Insert `O(log n)` avg, Inorder `O(n)` |

See **[docs/VIVA_NOTES.md](docs/VIVA_NOTES.md)** for concise viva Q&A notes.

---

## Project Structure

```text
cpu-scheduler-simulator/
├── .github/workflows/build.yml   # CI: GCC strict build, ASan/LSan, Emscripten WASM build
├── .gitattributes                # Consistent LF line endings
├── .gitignore
├── LICENSE                       # MIT License
├── Makefile                      # cli, wasm, test, serve, clean targets
├── vercel.json                   # Static WASM deployment config (outputDirectory: web)
├── README.md
├── docs/
│   └── VIVA_NOTES.md             # Viva Q&A & complexity reference
├── src/
│   ├── linkedlist.h / .c         # Singly linked list (PCB + Gantt)
│   ├── queue.h / .c              # Circular array queue
│   ├── heap.h / .c               # Generic binary min-heap
│   ├── hashtable.h / .c          # Separate-chaining hash table
│   ├── stack.h / .c              # Linked stack
│   ├── bst.h / .c                # Binary Search Tree
│   ├── json.h / .c               # Hand-written JSON parser & string builder
│   ├── scheduler.h / .c          # All 6 algorithms + metrics + COMPARE mode
│   ├── api.c                     # Single WASM entry point: run_simulation() / free_result()
│   └── main_cli.c                # Plain-C CLI runner
├── web/
│   ├── index.html                # Semantic HTML frontend
│   ├── style.css                 # Modern Light/Dark design system
│   ├── app.js                    # Vanilla JS + Gantt playhead + HiDPI canvas chart
│   ├── scheduler.js              # Generated by Emscripten (auto-committed by CI)
│   └── scheduler.wasm            # Generated by Emscripten (auto-committed by CI)
├── server/
│   └── server.js                 # Optional Express fallback server
└── tests/
    ├── sample_input.json
    ├── expected_output.json
    └── idle_gap_input.json
```

---

## Quick Start

### Run the Web App Locally (WASM already built by CI)
```bash
python -m http.server 8000 --directory web
```
Open **http://localhost:8000** in your browser.

### Compile & Test Native C CLI
```bash
gcc -std=c11 -Wall -Wextra -Wpedantic -O2 \
  src/linkedlist.c src/queue.c src/heap.c src/hashtable.c \
  src/stack.c src/bst.c src/json.c src/scheduler.c \
  src/api.c src/main_cli.c -o scheduler_cli

./scheduler_cli tests/sample_input.json
```

### Compile to WebAssembly (Emscripten)
```bash
emcc src/linkedlist.c src/queue.c src/heap.c src/hashtable.c \
     src/stack.c src/bst.c src/json.c src/scheduler.c src/api.c \
     -std=c11 -O2 -o web/scheduler.js \
     -s EXPORTED_FUNCTIONS='["_run_simulation","_free_result","_malloc","_free"]' \
     -s EXPORTED_RUNTIME_METHODS='["cwrap","UTF8ToString","stringToUTF8"]' \
     -s MODULARIZE=1 -s EXPORT_NAME="createSchedulerModule"
```

### Optional Node.js (Express) Fallback
```bash
cd server && npm init -y && npm install express && node server.js
```

---

## Hand-Verified Sample Workload

Sample input (`tests/sample_input.json`): `P1(AT=0, BT=5, PR=2)`, `P2(AT=1, BT=3, PR=1)`, `P3(AT=2, BT=8, PR=4)`, `P4(AT=3, BT=6, PR=3)`

| Algorithm | Gantt Chart | Avg WT | Avg TAT | Avg RT | Switches |
|---|---|---:|---:|---:|---:|
| **FCFS** | `P1[0-5] P2[5-8] P3[8-16] P4[16-22]` | 5.75 | 11.25 | 5.75 | 3 |
| **SJF (NP)** | `P1[0-5] P2[5-8] P4[8-14] P3[14-22]` | 5.25 | 10.75 | 5.25 | 3 |
| **SRTF (P)** | `P1[0-1] P2[1-4] P1[4-8] P4[8-14] P3[14-22]` | **5.00** | **10.50** | 4.25 | 4 |
| **Priority (NP)** | `P1[0-5] P2[5-8] P4[8-14] P3[14-22]` | 5.25 | 10.75 | 5.25 | 3 |
| **Priority (P)** | `P1[0-1] P2[1-4] P1[4-8] P4[8-14] P3[14-22]` | **5.00** | **10.50** | 4.25 | 4 |
| **Round Robin (q=2)** | `P1[0-2] P2[2-4] P3[4-6] P1[6-8] P4[8-10] P2[10-11] P3[11-13] P1[13-14] P4[14-16] P3[16-18] P4[18-20] P3[20-22]` | 9.75 | 15.25 | **2.00** | 11 |

---

## License

Released under the [MIT License](LICENSE).
