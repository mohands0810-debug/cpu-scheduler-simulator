#include "stack.h"

#include <stdlib.h>
#include <string.h>

void stack_init(ContextStack *s) {
    if (!s) return;
    s->top = NULL;
    s->size = 0;
}

/* Push a context-switch record onto the top of the stack in O(1) time. */
int stack_push(ContextStack *s, int time, const char *from_pid, const char *to_pid) {
    if (!s || !from_pid || !to_pid) return 0;

    ContextSwitchNode *node = (ContextSwitchNode *)malloc(sizeof(ContextSwitchNode));
    if (!node) return 0;

    node->time = time;
    strncpy(node->from_pid, from_pid, MAX_PID_LEN - 1);
    node->from_pid[MAX_PID_LEN - 1] = '\0';
    strncpy(node->to_pid, to_pid, MAX_PID_LEN - 1);
    node->to_pid[MAX_PID_LEN - 1] = '\0';

    node->next = s->top;
    s->top = node;
    s->size++;
    return 1;
}

/* Pop the top context-switch record in O(1) time.
 * Output pointers may be NULL if the caller only wants to discard the node.
 * Returns 1 if an element was popped, 0 if stack was empty. */
int stack_pop(ContextStack *s, int *time_out, char *from_out, char *to_out) {
    if (!s || !s->top) return 0;

    ContextSwitchNode *node = s->top;
    if (time_out) *time_out = node->time;
    if (from_out) {
        strncpy(from_out, node->from_pid, MAX_PID_LEN - 1);
        from_out[MAX_PID_LEN - 1] = '\0';
    }
    if (to_out) {
        strncpy(to_out, node->to_pid, MAX_PID_LEN - 1);
        to_out[MAX_PID_LEN - 1] = '\0';
    }

    s->top = node->next;
    free(node);
    s->size--;
    return 1;
}

const ContextSwitchNode *stack_peek(const ContextStack *s) {
    if (!s) return NULL;
    return s->top;
}

int stack_is_empty(const ContextStack *s) {
    return (!s || s->top == NULL);
}

void stack_free(ContextStack *s) {
    if (!s) return;
    ContextSwitchNode *cur = s->top;
    while (cur) {
        ContextSwitchNode *next = cur->next;
        free(cur);
        cur = next;
    }
    s->top = NULL;
    s->size = 0;
}
