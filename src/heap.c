#include "heap.h"

#include <stdlib.h>

static void swap_pcb(PCB **a, PCB **b) {
    PCB *tmp = *a;
    *a = *b;
    *b = tmp;
}

/* Allocate the backing array for the binary min-heap. */
int heap_init(MinHeap *h, size_t initial_capacity, PCBCompareFn cmp) {
    if (!h || !cmp) return 0;
    if (initial_capacity < 4) initial_capacity = 4;

    h->data = (PCB **)malloc(initial_capacity * sizeof(PCB *));
    if (!h->data) return 0;

    h->capacity = initial_capacity;
    h->size = 0;
    h->cmp = cmp;
    return 1;
}

/* Restore min-heap property moving upwards from index `idx`. */
static void sift_up(MinHeap *h, size_t idx) {
    while (idx > 0) {
        size_t parent = (idx - 1) / 2;
        if (h->cmp(h->data[idx], h->data[parent]) < 0) {
            swap_pcb(&h->data[idx], &h->data[parent]);
            idx = parent;
        } else {
            break;
        }
    }
}

/* Restore min-heap property moving downwards from index `idx`. */
static void sift_down(MinHeap *h, size_t idx) {
    for (;;) {
        size_t left = 2 * idx + 1;
        size_t right = 2 * idx + 2;
        size_t smallest = idx;

        if (left < h->size && h->cmp(h->data[left], h->data[smallest]) < 0) {
            smallest = left;
        }
        if (right < h->size && h->cmp(h->data[right], h->data[smallest]) < 0) {
            smallest = right;
        }
        if (smallest != idx) {
            swap_pcb(&h->data[idx], &h->data[smallest]);
            idx = smallest;
        } else {
            break;
        }
    }
}

/* Insert a PCB pointer into the min-heap in O(log n) time. */
int heap_push(MinHeap *h, PCB *proc) {
    if (!h || !proc) return 0;
    if (h->size == h->capacity) {
        size_t new_cap = h->capacity * 2;
        PCB **new_data = (PCB **)realloc(h->data, new_cap * sizeof(PCB *));
        if (!new_data) return 0;
        h->data = new_data;
        h->capacity = new_cap;
    }

    h->data[h->size] = proc;
    sift_up(h, h->size);
    h->size++;
    return 1;
}

/* Remove and return the highest-priority (minimum) PCB in O(log n) time. */
PCB *heap_pop(MinHeap *h) {
    if (!h || h->size == 0) return NULL;

    PCB *min_proc = h->data[0];
    h->size--;
    if (h->size > 0) {
        h->data[0] = h->data[h->size];
        sift_down(h, 0);
    }
    return min_proc;
}

PCB *heap_peek(const MinHeap *h) {
    if (!h || h->size == 0) return NULL;
    return h->data[0];
}

int heap_is_empty(const MinHeap *h) {
    return (!h || h->size == 0);
}

/* Free the internal heap array. Does NOT free PCB nodes. */
void heap_free(MinHeap *h) {
    if (!h) return;
    free(h->data);
    h->data = NULL;
    h->capacity = 0;
    h->size = 0;
    h->cmp = NULL;
}
