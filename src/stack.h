#ifndef STACK_H
#define STACK_H

/*
 * =============================================================================
 * Linked Stack (Context-Switch History - LIFO)
 * =============================================================================
 * Operations & Time Complexity:
 *   - stack_init()     : O(1) - initializes an empty stack
 *   - stack_push()     : O(1) - pushes a context-switch event onto the top
 *   - stack_pop()      : O(1) - pops the most recent context-switch event
 *   - stack_peek()     : O(1) - views the top event without popping
 *   - stack_is_empty() : O(1) - returns 1 if empty
 *   - stack_free()     : O(n) - frees every node in the stack
 *
 * The simulator pushes every CPU switch (time, from_pid, to_pid).
 * Because a stack is LIFO, popping all elements gives reverse chronological
 * order; we can also reverse into chronological order for the JSON report.
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"

typedef struct ContextSwitchNode {
    int  time;
    char from_pid[MAX_PID_LEN];
    char to_pid[MAX_PID_LEN];
    struct ContextSwitchNode *next;
} ContextSwitchNode;

typedef struct {
    ContextSwitchNode *top;
    size_t             size;
} ContextStack;

void stack_init(ContextStack *s);
int  stack_push(ContextStack *s, int time, const char *from_pid, const char *to_pid);
int  stack_pop(ContextStack *s, int *time_out, char *from_out, char *to_out);
const ContextSwitchNode *stack_peek(const ContextStack *s);
int  stack_is_empty(const ContextStack *s);
void stack_free(ContextStack *s);

#endif /* STACK_H */
