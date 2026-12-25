# Viva Notes — CPU Scheduler Simulator (VTU 3rd-Sem Data Structures)

A quick reference sheet to explain the design, data structures, and trade-offs during a lab viva or project review.

---

## 1. Why write all 6 data structures from scratch in C?
- C has no standard container library (unlike C++ STL).
- Each structure maps naturally to a real OS scheduling concern and gives optimal time complexity for that operation.
- All dynamic memory is explicitly managed with `malloc`, `calloc`, `realloc`, and `free`, verified with **AddressSanitizer + LeakSanitizer** in GitHub Actions.

## 2. Which data structure does what?

| Question | Answer |
|---|---|
| Where are processes stored? | **Singly Linked List** (`src/linkedlist.c`) of `PCB` structs with a tail pointer for `O(1)` append. |
| How are duplicate PIDs rejected? | **Hash Table with Separate Chaining** (`src/hashtable.c`) using the `djb2` hash function (`O(1)` average lookup). |
| How do FCFS and Round Robin track ready processes? | **Circular Array Queue** (`src/queue.c`) — dequeuing moves `head` modulo `capacity`, avoiding `O(n)` array shifts. |
| How do SJF, SRTF, and Priority pick the next process? | **One Generic Binary Min-Heap** (`src/heap.c`) parameterized by a `PCBCompareFn` comparator function pointer (`O(log n)` push/pop). |
| How is context-switch history recorded? | **Linked Stack** (`src/stack.c`) pushing `(time, from_pid, to_pid)` in `O(1)`. Popping reverses chronologically; we emit chronologically in JSON. |
| How is the final report sorted? | **Binary Search Tree (BST)** (`src/bst.c`) keyed by either `PID` or `Waiting Time`, traversed inorder for ascending output. |
| How are Gantt segments stored? | **Singly Linked List** (`GanttList` in `src/linkedlist.c`). Consecutive segments of the same PID are merged in `O(1)`. |

## 3. Common Edge Cases Handled
- **CPU Idle gaps:** When no process has arrived by `time`, the simulator emits an `IDLE` segment from `time` to the next process's arrival time.
- **Tie-breaking:** Equal burst/priority ties break by **arrival time**, then **PID** (`strcmp`).
- **Round Robin arrival ordering:** Newly arrived processes during a time slice are enqueued **before** re-queuing the preempted process.
- **Invalid inputs:** Empty process list, negative arrival/priority, burst `<= 0`, quantum `<= 0`, duplicate PID, and reserved PID `"IDLE"` are all rejected cleanly with JSON error messages.

## 4. How does C connect to the website?
1. `src/api.c` exposes a single entry point: `char *run_simulation(const char *input_json)` and `void free_result(char *ptr)`.
2. Emscripten compiles all `.c` files into `web/scheduler.js` + `web/scheduler.wasm`.
3. `web/app.js` calls `run_simulation()` via `cwrap`, parses the returned JSON, frees the C string with `free_result()`, and renders the Gantt chart, metrics table, and comparison chart.
