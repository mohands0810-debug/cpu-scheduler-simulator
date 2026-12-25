#ifndef SCHEDULER_H
#define SCHEDULER_H

/*
 * =============================================================================
 * CPU Scheduling Algorithms & Metrics Engine
 * =============================================================================
 * Implements:
 *   1. FCFS        (First-Come, First-Served)     - uses ReadyQueue
 *   2. SJF         (Shortest Job First, NP)       - uses MinHeap (burst key)
 *   3. SRTF        (Shortest Remaining Time, P)   - uses MinHeap (remaining key)
 *   4. PRIORITY_NP (Priority Non-Preemptive)      - uses MinHeap (priority key)
 *   5. PRIORITY_P  (Priority Preemptive)          - uses MinHeap (priority key)
 *   6. RR          (Round Robin)                  - uses ReadyQueue
 *
 * Tie-breaking rule (all algorithms):
 *   Primary key -> Arrival time (ascending) -> PID (lexicographical ascending).
 *
 * Also uses:
 *   - GanttList    : stores merged [start, end) execution segments
 *   - ContextStack : tracks context-switch history (time, from_pid, to_pid)
 *   - BST          : sorts the final report by PID or waiting time
 * =============================================================================
 */

#include "json.h"
#include "stack.h"

typedef struct {
    AlgorithmType algorithm;
    int           quantum;
    GanttList     gantt;
    ContextStack  switches;

    double avg_turnaround;
    double avg_waiting;
    double avg_response;

    int    total_time;
    int    busy_time;
    int    idle_time;
    double cpu_utilization;
    double throughput;
    int    context_switches;
} SimulationResult;

void sim_result_init(SimulationResult *res, AlgorithmType alg, int quantum);
void sim_result_free(SimulationResult *res);

/* Run a single scheduling algorithm on `list`. Returns 1 on success, 0 on OOM. */
int run_algorithm(PCBList *list, AlgorithmType alg, int quantum,
                  SimulationResult *res);

/* Serialize a single SimulationResult + PCBList + BST-sorted report to JSON. */
char *format_single_result_json(const PCBList *list, const SimulationResult *res,
                                BSTSortKey sort_by);

/* Run all 6 algorithms on `list` and return comparison JSON with best verdict. */
char *format_compare_json(PCBList *list, int quantum);

#endif /* SCHEDULER_H */
