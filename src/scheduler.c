#include "scheduler.h"
#include "queue.h"
#include "heap.h"
#include "bst.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ---------------- Result Lifecycle ---------------- */

void sim_result_init(SimulationResult *res, AlgorithmType alg, int quantum) {
    if (!res) return;
    res->algorithm = alg;
    res->quantum = (alg == ALG_RR) ? quantum : 0;
    gantt_list_init(&res->gantt);
    stack_init(&res->switches);
    res->avg_turnaround = 0.0;
    res->avg_waiting = 0.0;
    res->avg_response = 0.0;
    res->total_time = 0;
    res->busy_time = 0;
    res->idle_time = 0;
    res->cpu_utilization = 0.0;
    res->throughput = 0.0;
    res->context_switches = 0;
}

void sim_result_free(SimulationResult *res) {
    if (!res) return;
    gantt_list_free(&res->gantt);
    stack_free(&res->switches);
}

/* ---------------- Sorting & Comparator Helpers ---------------- */

/* Sort array of PCB pointers by (arrival, pid) for deterministic arrival order. */
static int cmp_arrival_pid_ptr(const void *va, const void *vb) {
    const PCB *a = *(const PCB *const *)va;
    const PCB *b = *(const PCB *const *)vb;
    if (a->arrival != b->arrival) return (a->arrival < b->arrival) ? -1 : 1;
    return strcmp(a->pid, b->pid);
}

/* Min-heap comparator for SJF (non-preemptive): burst -> arrival -> PID */
static int cmp_sjf(const PCB *a, const PCB *b) {
    if (a->burst != b->burst) return (a->burst < b->burst) ? -1 : 1;
    if (a->arrival != b->arrival) return (a->arrival < b->arrival) ? -1 : 1;
    return strcmp(a->pid, b->pid);
}

/* Min-heap comparator for SRTF (preemptive): remaining -> arrival -> PID */
static int cmp_srtf(const PCB *a, const PCB *b) {
    if (a->remaining != b->remaining) return (a->remaining < b->remaining) ? -1 : 1;
    if (a->arrival != b->arrival) return (a->arrival < b->arrival) ? -1 : 1;
    return strcmp(a->pid, b->pid);
}

/* Min-heap comparator for Priority (lower number = higher priority):
 * priority -> arrival -> PID */
static int cmp_priority(const PCB *a, const PCB *b) {
    if (a->priority != b->priority) return (a->priority < b->priority) ? -1 : 1;
    if (a->arrival != b->arrival) return (a->arrival < b->arrival) ? -1 : 1;
    return strcmp(a->pid, b->pid);
}

/* Build an array of PCB pointers sorted by arrival time (tie-break PID). */
static PCB **build_arrival_sorted(PCBList *list) {
    size_t n = list->count;
    PCB **arr = (PCB **)malloc(n * sizeof(PCB *));
    if (!arr) return NULL;
    size_t i = 0;
    for (PCB *cur = list->head; cur != NULL; cur = cur->next) {
        arr[i++] = cur;
    }
    qsort(arr, n, sizeof(PCB *), cmp_arrival_pid_ptr);
    return arr;
}

/* Record a context switch onto the ContextStack whenever the running process
 * changes from one non-IDLE process to a different non-IDLE process. */
static int record_switch_if_needed(SimulationResult *res, int time,
                                   const char *prev_pid, const char *new_pid) {
    if (prev_pid && prev_pid[0] != '\0' && strcmp(prev_pid, new_pid) != 0) {
        if (!stack_push(&res->switches, time, prev_pid, new_pid)) {
            return 0;
        }
        res->context_switches++;
    }
    return 1;
}

/* Compute per-process turnaround/waiting/response and aggregate metrics. */
static void compute_metrics(PCBList *list, SimulationResult *res) {
    size_t n = list->count;
    double sum_tat = 0.0, sum_wt = 0.0, sum_rt = 0.0;
    int busy = 0;

    for (PCB *cur = list->head; cur != NULL; cur = cur->next) {
        cur->turnaround = cur->completion - cur->arrival;
        cur->waiting    = cur->turnaround - cur->burst;
        cur->response   = cur->first_run - cur->arrival;

        sum_tat += cur->turnaround;
        sum_wt  += cur->waiting;
        sum_rt  += cur->response;
        busy    += cur->burst;
    }

    int start_time = res->gantt.head ? res->gantt.head->start : 0;
    int end_time   = res->gantt.tail ? res->gantt.tail->end   : 0;
    int total_span = (end_time > start_time) ? (end_time - start_time) : 0;
    int total_idle = 0;
    for (GanttNode *g = res->gantt.head; g != NULL; g = g->next) {
        if (strcmp(g->pid, "IDLE") == 0) {
            total_idle += (g->end - g->start);
        }
    }

    res->total_time = end_time;
    res->busy_time  = busy;
    res->idle_time  = total_idle;

    if (n > 0) {
        res->avg_turnaround = sum_tat / (double)n;
        res->avg_waiting    = sum_wt  / (double)n;
        res->avg_response   = sum_rt  / (double)n;
    }
    /* Compute utilization across [0, end_time] if CPU started after t=0, else span */
    int denom = (end_time > 0) ? end_time : total_span;
    if (denom > 0) {
        res->cpu_utilization = ((double)busy / (double)denom) * 100.0;
        res->throughput      = (double)n / (double)denom;
    }
}

/* ---------------- 1. FCFS (uses ReadyQueue) ---------------- */

static int run_fcfs(PCB **sorted, size_t n, SimulationResult *res) {
    ReadyQueue q;
    if (!queue_init(&q, n)) return 0;

    int time = 0;
    size_t next_idx = 0;
    size_t completed = 0;
    char prev_pid[MAX_PID_LEN] = "";

    while (completed < n) {
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!queue_enqueue(&q, sorted[next_idx])) { queue_free(&q); return 0; }
            next_idx++;
        }

        if (queue_is_empty(&q)) {
            int next_at = sorted[next_idx]->arrival;
            if (!gantt_list_append(&res->gantt, "IDLE", time, next_at)) {
                queue_free(&q);
                return 0;
            }
            time = next_at;
            continue;
        }

        PCB *proc = queue_dequeue(&q);
        if (!record_switch_if_needed(res, time, prev_pid, proc->pid)) {
            queue_free(&q);
            return 0;
        }

        if (!proc->started) {
            proc->started = 1;
            proc->first_run = time;
        }

        if (!gantt_list_append(&res->gantt, proc->pid, time, time + proc->burst)) {
            queue_free(&q);
            return 0;
        }

        time += proc->burst;
        proc->remaining = 0;
        proc->completion = time;
        proc->completed = 1;
        completed++;

        strncpy(prev_pid, proc->pid, MAX_PID_LEN - 1);
        prev_pid[MAX_PID_LEN - 1] = '\0';
    }

    queue_free(&q);
    return 1;
}

/* ---------------- 2 & 4. Non-Preemptive Heap (SJF / Priority NP) ---------------- */

static int run_heap_np(PCB **sorted, size_t n, PCBCompareFn cmp, SimulationResult *res) {
    MinHeap h;
    if (!heap_init(&h, n, cmp)) return 0;

    int time = 0;
    size_t next_idx = 0;
    size_t completed = 0;
    char prev_pid[MAX_PID_LEN] = "";

    while (completed < n) {
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!heap_push(&h, sorted[next_idx])) { heap_free(&h); return 0; }
            next_idx++;
        }

        if (heap_is_empty(&h)) {
            int next_at = sorted[next_idx]->arrival;
            if (!gantt_list_append(&res->gantt, "IDLE", time, next_at)) {
                heap_free(&h);
                return 0;
            }
            time = next_at;
            continue;
        }

        PCB *proc = heap_pop(&h);
        if (!record_switch_if_needed(res, time, prev_pid, proc->pid)) {
            heap_free(&h);
            return 0;
        }

        if (!proc->started) {
            proc->started = 1;
            proc->first_run = time;
        }

        if (!gantt_list_append(&res->gantt, proc->pid, time, time + proc->burst)) {
            heap_free(&h);
            return 0;
        }

        time += proc->burst;
        proc->remaining = 0;
        proc->completion = time;
        proc->completed = 1;
        completed++;

        strncpy(prev_pid, proc->pid, MAX_PID_LEN - 1);
        prev_pid[MAX_PID_LEN - 1] = '\0';
    }

    heap_free(&h);
    return 1;
}

/* ---------------- 3 & 5. Preemptive Heap (SRTF / Priority P) ---------------- */

static int run_heap_preemptive(PCB **sorted, size_t n, PCBCompareFn cmp, SimulationResult *res) {
    MinHeap h;
    if (!heap_init(&h, n, cmp)) return 0;

    int time = 0;
    size_t next_idx = 0;
    size_t completed = 0;
    char prev_pid[MAX_PID_LEN] = "";

    while (completed < n) {
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!heap_push(&h, sorted[next_idx])) { heap_free(&h); return 0; }
            next_idx++;
        }

        if (heap_is_empty(&h)) {
            int next_at = sorted[next_idx]->arrival;
            if (!gantt_list_append(&res->gantt, "IDLE", time, next_at)) {
                heap_free(&h);
                return 0;
            }
            time = next_at;
            continue;
        }

        PCB *proc = heap_pop(&h);
        if (!record_switch_if_needed(res, time, prev_pid, proc->pid)) {
            heap_free(&h);
            return 0;
        }

        if (!proc->started) {
            proc->started = 1;
            proc->first_run = time;
        }

        /* Execute for 1 time unit (re-check preemptions at every tick) */
        if (!gantt_list_append(&res->gantt, proc->pid, time, time + 1)) {
            heap_free(&h);
            return 0;
        }

        time += 1;
        proc->remaining -= 1;

        strncpy(prev_pid, proc->pid, MAX_PID_LEN - 1);
        prev_pid[MAX_PID_LEN - 1] = '\0';

        /* Enqueue any processes arriving at this new tick before re-pushing proc */
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!heap_push(&h, sorted[next_idx])) { heap_free(&h); return 0; }
            next_idx++;
        }

        if (proc->remaining == 0) {
            proc->completion = time;
            proc->completed = 1;
            completed++;
        } else {
            if (!heap_push(&h, proc)) { heap_free(&h); return 0; }
        }
    }

    heap_free(&h);
    return 1;
}

/* ---------------- 6. Round Robin (uses ReadyQueue) ---------------- */

static int run_round_robin(PCB **sorted, size_t n, int quantum, SimulationResult *res) {
    ReadyQueue q;
    if (!queue_init(&q, n)) return 0;

    int time = 0;
    size_t next_idx = 0;
    size_t completed = 0;
    char prev_pid[MAX_PID_LEN] = "";

    while (completed < n) {
        /* Enqueue all processes that have arrived by `time` */
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!queue_enqueue(&q, sorted[next_idx])) { queue_free(&q); return 0; }
            sorted[next_idx]->in_queue = 1;
            next_idx++;
        }

        if (queue_is_empty(&q)) {
            int next_at = sorted[next_idx]->arrival;
            if (!gantt_list_append(&res->gantt, "IDLE", time, next_at)) {
                queue_free(&q);
                return 0;
            }
            time = next_at;
            continue;
        }

        PCB *proc = queue_dequeue(&q);
        proc->in_queue = 0;

        if (!record_switch_if_needed(res, time, prev_pid, proc->pid)) {
            queue_free(&q);
            return 0;
        }

        if (!proc->started) {
            proc->started = 1;
            proc->first_run = time;
        }

        int slice = (proc->remaining < quantum) ? proc->remaining : quantum;
        if (!gantt_list_append(&res->gantt, proc->pid, time, time + slice)) {
            queue_free(&q);
            return 0;
        }

        time += slice;
        proc->remaining -= slice;

        strncpy(prev_pid, proc->pid, MAX_PID_LEN - 1);
        prev_pid[MAX_PID_LEN - 1] = '\0';

        /* Crucial RR rule: enqueue newly arrived processes BEFORE re-queuing proc */
        while (next_idx < n && sorted[next_idx]->arrival <= time) {
            if (!queue_enqueue(&q, sorted[next_idx])) { queue_free(&q); return 0; }
            sorted[next_idx]->in_queue = 1;
            next_idx++;
        }

        if (proc->remaining == 0) {
            proc->completion = time;
            proc->completed = 1;
            completed++;
        } else {
            if (!queue_enqueue(&q, proc)) { queue_free(&q); return 0; }
            proc->in_queue = 1;
        }
    }

    queue_free(&q);
    return 1;
}

/* ---------------- Dispatcher ---------------- */

int run_algorithm(PCBList *list, AlgorithmType alg, int quantum,
                  SimulationResult *res) {
    if (!list || list->count == 0 || !res) return 0;

    pcb_list_reset(list);
    sim_result_init(res, alg, quantum);

    PCB **sorted = build_arrival_sorted(list);
    if (!sorted) return 0;

    int ok = 0;
    switch (alg) {
        case ALG_FCFS:
            ok = run_fcfs(sorted, list->count, res);
            break;
        case ALG_SJF:
            ok = run_heap_np(sorted, list->count, cmp_sjf, res);
            break;
        case ALG_SRTF:
            ok = run_heap_preemptive(sorted, list->count, cmp_srtf, res);
            break;
        case ALG_PRIORITY_NP:
            ok = run_heap_np(sorted, list->count, cmp_priority, res);
            break;
        case ALG_PRIORITY_P:
            ok = run_heap_preemptive(sorted, list->count, cmp_priority, res);
            break;
        case ALG_RR:
            ok = run_round_robin(sorted, list->count, quantum, res);
            break;
        default:
            ok = 0;
            break;
    }

    free(sorted);
    if (!ok) {
        sim_result_free(res);
        return 0;
    }

    compute_metrics(list, res);
    return 1;
}

/* ---------------- JSON Formatting ---------------- */

static void append_pcb_json(StrBuf *sb, const PCB *p) {
    strbuf_append(sb, "{\"pid\":");
    strbuf_append_json_str(sb, p->pid);
    strbuf_append_fmt(sb,
        ",\"arrival\":%d,\"burst\":%d,\"priority\":%d,"
        "\"completion\":%d,\"turnaround\":%d,\"waiting\":%d,\"response\":%d}",
        p->arrival, p->burst, p->priority,
        p->completion, p->turnaround, p->waiting, p->response);
}

char *format_single_result_json(const PCBList *list, const SimulationResult *res,
                                BSTSortKey sort_by) {
    StrBuf sb;
    if (!strbuf_init(&sb, 1024)) return NULL;

    strbuf_append(&sb, "{\"ok\":true,\"algorithm\":");
    strbuf_append_json_str(&sb, algorithm_to_string(res->algorithm));
    strbuf_append_fmt(&sb, ",\"quantum\":%d", res->quantum);

    /* Gantt chart segments */
    strbuf_append(&sb, ",\"gantt\":[");
    int first = 1;
    for (GanttNode *g = res->gantt.head; g != NULL; g = g->next) {
        if (!first) strbuf_append(&sb, ",");
        first = 0;
        strbuf_append(&sb, "{\"pid\":");
        strbuf_append_json_str(&sb, g->pid);
        strbuf_append_fmt(&sb, ",\"start\":%d,\"end\":%d}", g->start, g->end);
    }
    strbuf_append(&sb, "]");

    /* Original-order processes table */
    strbuf_append(&sb, ",\"processes\":[");
    first = 1;
    for (const PCB *p = list->head; p != NULL; p = p->next) {
        if (!first) strbuf_append(&sb, ",");
        first = 0;
        append_pcb_json(&sb, p);
    }
    strbuf_append(&sb, "]");

    /* BST-sorted report */
    BSTNode *root = NULL;
    int bst_ok = 1;
    for (const PCB *p = list->head; p != NULL; p = p->next) {
        root = bst_insert(root, p, sort_by, &bst_ok);
    }
    const PCB **sorted_arr = (const PCB **)malloc(list->count * sizeof(const PCB *));
    strbuf_append(&sb, ",\"sorted_report\":[");
    if (bst_ok && sorted_arr) {
        size_t idx = 0;
        bst_inorder(root, sorted_arr, &idx);
        for (size_t i = 0; i < idx; i++) {
            if (i > 0) strbuf_append(&sb, ",");
            append_pcb_json(&sb, sorted_arr[i]);
        }
    }
    free(sorted_arr);
    bst_free(root);
    strbuf_append(&sb, "]");

    strbuf_append(&sb, ",\"sort_by\":");
    strbuf_append_json_str(&sb, (sort_by == BST_SORT_BY_WAITING) ? "waiting" : "pid");

    /* Averages */
    strbuf_append_fmt(&sb,
        ",\"averages\":{\"turnaround\":%.2f,\"waiting\":%.2f,\"response\":%.2f}",
        res->avg_turnaround, res->avg_waiting, res->avg_response);

    /* Metrics */
    strbuf_append_fmt(&sb,
        ",\"metrics\":{\"total_time\":%d,\"busy_time\":%d,\"idle_time\":%d,"
        "\"cpu_utilization\":%.2f,\"throughput\":%.4f,\"context_switches\":%d}",
        res->total_time, res->busy_time, res->idle_time,
        res->cpu_utilization, res->throughput, res->context_switches);

    /* Context switch history (stack is LIFO; copy to array to emit chronologically) */
    size_t sw_count = res->switches.size;
    strbuf_append(&sb, ",\"context_switches\":[");
    if (sw_count > 0) {
        const ContextSwitchNode **sw_arr =
            (const ContextSwitchNode **)malloc(sw_count * sizeof(const ContextSwitchNode *));
        if (sw_arr) {
            size_t i = 0;
            for (const ContextSwitchNode *cur = res->switches.top; cur != NULL; cur = cur->next) {
                sw_arr[i++] = cur;
            }
            for (size_t k = 0; k < i; k++) {
                const ContextSwitchNode *ev = sw_arr[i - 1 - k];
                if (k > 0) strbuf_append(&sb, ",");
                strbuf_append_fmt(&sb, "{\"time\":%d,\"from\":", ev->time);
                strbuf_append_json_str(&sb, ev->from_pid);
                strbuf_append(&sb, ",\"to\":");
                strbuf_append_json_str(&sb, ev->to_pid);
                strbuf_append(&sb, "}");
            }
            free(sw_arr);
        }
    }
    strbuf_append(&sb, "]}");

    char *out = strbuf_detach(&sb);
    strbuf_free(&sb);
    return out;
}

char *format_compare_json(PCBList *list, int quantum) {
    static const AlgorithmType algs[] = {
        ALG_FCFS, ALG_SJF, ALG_SRTF, ALG_PRIORITY_NP, ALG_PRIORITY_P, ALG_RR
    };
    const size_t num_algs = sizeof(algs) / sizeof(algs[0]);

    StrBuf sb;
    if (!strbuf_init(&sb, 1024)) return NULL;

    strbuf_append(&sb, "{\"ok\":true,\"algorithm\":\"COMPARE\"");
    strbuf_append_fmt(&sb, ",\"quantum\":%d,\"results\":[", quantum);

    size_t best_idx = 0;
    double best_wt = 1e30;
    double best_tat = 1e30;
    double best_rt = 1e30;

    for (size_t i = 0; i < num_algs; i++) {
        SimulationResult res;
        if (!run_algorithm(list, algs[i], quantum, &res)) {
            strbuf_free(&sb);
            return json_error_response("Out of memory while comparing algorithms.");
        }

        if (i > 0) strbuf_append(&sb, ",");
        strbuf_append(&sb, "{\"algorithm\":");
        strbuf_append_json_str(&sb, algorithm_to_string(algs[i]));
        strbuf_append_fmt(&sb,
            ",\"avg_turnaround\":%.2f,\"avg_waiting\":%.2f,\"avg_response\":%.2f,"
            "\"cpu_utilization\":%.2f,\"throughput\":%.4f,\"context_switches\":%d}",
            res.avg_turnaround, res.avg_waiting, res.avg_response,
            res.cpu_utilization, res.throughput, res.context_switches);

        /* Best algorithm verdict: lowest avg waiting time, tie-break TAT then RT */
        int is_better = 0;
        if (res.avg_waiting < best_wt - 1e-9) {
            is_better = 1;
        } else if (res.avg_waiting <= best_wt + 1e-9) {
            if (res.avg_turnaround < best_tat - 1e-9) {
                is_better = 1;
            } else if (res.avg_turnaround <= best_tat + 1e-9 &&
                       res.avg_response < best_rt - 1e-9) {
                is_better = 1;
            }
        }
        if (is_better) {
            best_idx = i;
            best_wt  = res.avg_waiting;
            best_tat = res.avg_turnaround;
            best_rt  = res.avg_response;
        }

        sim_result_free(&res);
    }

    strbuf_append(&sb, "],\"best_algorithm\":");
    strbuf_append_json_str(&sb, algorithm_to_string(algs[best_idx]));
    strbuf_append(&sb, ",\"best_reason\":\"Lowest average waiting time (tie-broken by turnaround, then response).\"}");

    char *out = strbuf_detach(&sb);
    strbuf_free(&sb);
    return out;
}
