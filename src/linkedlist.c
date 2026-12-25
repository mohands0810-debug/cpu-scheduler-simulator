#include "linkedlist.h"

#include <stdlib.h>
#include <string.h>

/* Initialize an empty PCB singly linked list. */
void pcb_list_init(PCBList *list) {
    if (!list) return;
    list->head = NULL;
    list->tail = NULL;
    list->count = 0;
}

/* Allocate a PCB node and append it at the tail in O(1) time.
 * Returns pointer to the created PCB, or NULL on allocation failure. */
PCB *pcb_list_append(PCBList *list, const char *pid, int arrival, int burst, int priority) {
    if (!list || !pid) return NULL;

    PCB *node = (PCB *)malloc(sizeof(PCB));
    if (!node) return NULL;

    strncpy(node->pid, pid, MAX_PID_LEN - 1);
    node->pid[MAX_PID_LEN - 1] = '\0';

    node->arrival    = arrival;
    node->burst      = burst;
    node->priority   = priority;
    node->remaining  = burst;
    node->started    = 0;
    node->in_queue   = 0;
    node->completed  = 0;
    node->first_run  = -1;
    node->completion = 0;
    node->turnaround = 0;
    node->waiting    = 0;
    node->response   = 0;
    node->next       = NULL;

    if (!list->head) {
        list->head = node;
        list->tail = node;
    } else {
        list->tail->next = node;
        list->tail = node;
    }
    list->count++;
    return node;
}

/* Reset all runtime/metric fields so the same PCB list can be reused
 * (for example, in "Compare All Algorithms" mode). */
void pcb_list_reset(PCBList *list) {
    if (!list) return;
    for (PCB *cur = list->head; cur != NULL; cur = cur->next) {
        cur->remaining  = cur->burst;
        cur->started    = 0;
        cur->in_queue   = 0;
        cur->completed  = 0;
        cur->first_run  = -1;
        cur->completion = 0;
        cur->turnaround = 0;
        cur->waiting    = 0;
        cur->response   = 0;
    }
}

/* Free every node in the PCB list. */
void pcb_list_free(PCBList *list) {
    if (!list) return;
    PCB *cur = list->head;
    while (cur) {
        PCB *next = cur->next;
        free(cur);
        cur = next;
    }
    list->head = NULL;
    list->tail = NULL;
    list->count = 0;
}

/* Initialize an empty Gantt chart list. */
void gantt_list_init(GanttList *list) {
    if (!list) return;
    list->head = NULL;
    list->tail = NULL;
    list->count = 0;
}

/* Append a [start, end) Gantt segment for `pid`.
 * If the tail segment has the same `pid` and ends where this one starts,
 * the two segments are merged in-place to keep the chart compact.
 * Returns 1 on success, 0 on allocation failure. */
int gantt_list_append(GanttList *list, const char *pid, int start, int end) {
    if (!list || !pid || end <= start) return 1;

    if (list->tail &&
        strcmp(list->tail->pid, pid) == 0 &&
        list->tail->end == start) {
        list->tail->end = end;
        return 1;
    }

    GanttNode *node = (GanttNode *)malloc(sizeof(GanttNode));
    if (!node) return 0;

    strncpy(node->pid, pid, MAX_PID_LEN - 1);
    node->pid[MAX_PID_LEN - 1] = '\0';
    node->start = start;
    node->end   = end;
    node->next  = NULL;

    if (!list->head) {
        list->head = node;
        list->tail = node;
    } else {
        list->tail->next = node;
        list->tail = node;
    }
    list->count++;
    return 1;
}

/* Free every segment node in the Gantt chart list. */
void gantt_list_free(GanttList *list) {
    if (!list) return;
    GanttNode *cur = list->head;
    while (cur) {
        GanttNode *next = cur->next;
        free(cur);
        cur = next;
    }
    list->head = NULL;
    list->tail = NULL;
    list->count = 0;
}
