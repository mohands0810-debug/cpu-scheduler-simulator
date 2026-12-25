#ifndef LINKEDLIST_H
#define LINKEDLIST_H

/*
 * =============================================================================
 * Singly Linked List (Process Control Block list + Gantt chart segments)
 * =============================================================================
 * Operations & Time Complexity:
 *   - pcb_list_init()       : O(1) - initializes an empty PCB list
 *   - pcb_list_append()     : O(1) - inserts a new PCB at the tail (tail pointer)
 *   - pcb_list_find_by_id() : O(n) - linear scan by integer index (rarely used)
 *   - pcb_list_reset()      : O(n) - resets runtime fields for re-simulation
 *   - pcb_list_free()       : O(n) - frees every PCB node
 *
 *   - gantt_list_init()     : O(1) - initializes an empty Gantt list
 *   - gantt_list_append()   : O(1) - appends a segment; merges with tail if same PID
 *   - gantt_list_free()     : O(n) - frees every Gantt segment node
 *
 * Note: For PID -> PCB lookup in O(1) average time, see hashtable.h.
 * =============================================================================
 */

#include <stddef.h>

#define MAX_PID_LEN 32

/* Process Control Block (PCB) stored as a node in a singly linked list */
typedef struct PCB {
    /* Input fields */
    char pid[MAX_PID_LEN];
    int  arrival;
    int  burst;
    int  priority;       /* Lower number = higher priority */

    /* Runtime simulation state */
    int  remaining;
    int  started;        /* 0 until first run, 1 after */
    int  in_queue;       /* 1 if currently in ready queue / heap */
    int  completed;      /* 1 when remaining reaches 0 */

    /* Computed output metrics */
    int  first_run;
    int  completion;
    int  turnaround;
    int  waiting;
    int  response;

    struct PCB *next;    /* Next PCB in the singly linked list */
} PCB;

typedef struct {
    PCB   *head;
    PCB   *tail;
    size_t count;
} PCBList;

/* Gantt chart segment stored in a singly linked list */
typedef struct GanttNode {
    char pid[MAX_PID_LEN];
    int  start;
    int  end;
    struct GanttNode *next;
} GanttNode;

typedef struct {
    GanttNode *head;
    GanttNode *tail;
    size_t     count;
} GanttList;

/* PCB List operations */
void pcb_list_init(PCBList *list);
PCB *pcb_list_append(PCBList *list, const char *pid, int arrival, int burst, int priority);
void pcb_list_reset(PCBList *list);
void pcb_list_free(PCBList *list);

/* Gantt List operations */
void gantt_list_init(GanttList *list);
int  gantt_list_append(GanttList *list, const char *pid, int start, int end);
void gantt_list_free(GanttList *list);

#endif /* LINKEDLIST_H */
