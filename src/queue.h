#ifndef QUEUE_H
#define QUEUE_H

/*
 * =============================================================================
 * Circular Array Queue (Ready Queue for FCFS and Round Robin)
 * =============================================================================
 * Operations & Time Complexity:
 *   - queue_init()     : O(1) - allocates circular buffer of given capacity
 *   - queue_enqueue()  : O(1) amortized - adds PCB pointer to rear (resizes if full)
 *   - queue_dequeue()  : O(1) - removes & returns PCB pointer from front
 *   - queue_peek()     : O(1) - views front PCB pointer without removing
 *   - queue_is_empty() : O(1) - returns 1 if no elements are in the queue
 *   - queue_free()     : O(1) - frees internal buffer
 *
 * Uses a circular buffer so dequeuing does NOT shift remaining elements.
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"

typedef struct {
    PCB  **data;
    size_t capacity;
    size_t head;
    size_t tail;
    size_t size;
} ReadyQueue;

int  queue_init(ReadyQueue *q, size_t initial_capacity);
int  queue_enqueue(ReadyQueue *q, PCB *proc);
PCB *queue_dequeue(ReadyQueue *q);
PCB *queue_peek(const ReadyQueue *q);
int  queue_is_empty(const ReadyQueue *q);
void queue_free(ReadyQueue *q);

#endif /* QUEUE_H */
