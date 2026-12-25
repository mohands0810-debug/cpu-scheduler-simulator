#include "queue.h"

#include <stdlib.h>

/* Allocate the circular array buffer. Returns 1 on success, 0 on OOM. */
int queue_init(ReadyQueue *q, size_t initial_capacity) {
    if (!q) return 0;
    if (initial_capacity < 4) initial_capacity = 4;

    q->data = (PCB **)malloc(initial_capacity * sizeof(PCB *));
    if (!q->data) return 0;

    q->capacity = initial_capacity;
    q->head = 0;
    q->tail = 0;
    q->size = 0;
    return 1;
}

/* Double the buffer capacity when full, preserving FIFO order. */
static int queue_grow(ReadyQueue *q) {
    size_t new_cap = q->capacity * 2;
    PCB **new_data = (PCB **)malloc(new_cap * sizeof(PCB *));
    if (!new_data) return 0;

    for (size_t i = 0; i < q->size; i++) {
        new_data[i] = q->data[(q->head + i) % q->capacity];
    }

    free(q->data);
    q->data = new_data;
    q->capacity = new_cap;
    q->head = 0;
    q->tail = q->size;
    return 1;
}

/* Add a PCB pointer to the rear of the queue in O(1) amortized time. */
int queue_enqueue(ReadyQueue *q, PCB *proc) {
    if (!q || !proc) return 0;
    if (q->size == q->capacity) {
        if (!queue_grow(q)) return 0;
    }

    q->data[q->tail] = proc;
    q->tail = (q->tail + 1) % q->capacity;
    q->size++;
    return 1;
}

/* Remove and return the front PCB pointer in O(1) time. NULL if empty. */
PCB *queue_dequeue(ReadyQueue *q) {
    if (!q || q->size == 0) return NULL;

    PCB *proc = q->data[q->head];
    q->head = (q->head + 1) % q->capacity;
    q->size--;
    return proc;
}

/* Return the front PCB pointer without removing it. */
PCB *queue_peek(const ReadyQueue *q) {
    if (!q || q->size == 0) return NULL;
    return q->data[q->head];
}

int queue_is_empty(const ReadyQueue *q) {
    return (!q || q->size == 0);
}

/* Free the internal array. Does NOT free the PCB nodes themselves. */
void queue_free(ReadyQueue *q) {
    if (!q) return;
    free(q->data);
    q->data = NULL;
    q->capacity = 0;
    q->head = 0;
    q->tail = 0;
    q->size = 0;
}
