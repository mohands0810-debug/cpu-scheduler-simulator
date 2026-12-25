#ifndef HEAP_H
#define HEAP_H

/*
 * =============================================================================
 * Binary Min-Heap / Priority Queue (for SJF, SRTF, and Priority Scheduling)
 * =============================================================================
 * Operations & Time Complexity:
 *   - heap_init()     : O(1) - allocates backing array and stores comparator
 *   - heap_push()     : O(log n) - appends at end and bubbles up (sift-up)
 *   - heap_pop()      : O(log n) - removes root, moves last to root, sifts down
 *   - heap_peek()     : O(1) - returns minimum-priority element without popping
 *   - heap_is_empty() : O(1) - returns 1 if empty
 *   - heap_free()     : O(1) - frees internal array
 *
 * A single heap serves SJF, SRTF, and Priority scheduling by passing a
 * comparator function pointer: returns < 0 if `a` should run before `b`.
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"

typedef int (*PCBCompareFn)(const PCB *a, const PCB *b);

typedef struct {
    PCB        **data;
    size_t       capacity;
    size_t       size;
    PCBCompareFn cmp;
} MinHeap;

int  heap_init(MinHeap *h, size_t initial_capacity, PCBCompareFn cmp);
int  heap_push(MinHeap *h, PCB *proc);
PCB *heap_pop(MinHeap *h);
PCB *heap_peek(const MinHeap *h);
int  heap_is_empty(const MinHeap *h);
void heap_free(MinHeap *h);

#endif /* HEAP_H */
