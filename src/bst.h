#ifndef BST_H
#define BST_H

/*
 * =============================================================================
 * Binary Search Tree (Sort Final Report by Waiting Time or by PID)
 * =============================================================================
 * Operations & Time Complexity:
 *   - bst_insert()  : O(log n) average, O(n) worst case (skewed input)
 *   - bst_inorder() : O(n) - visits every PCB in ascending sorted order
 *   - bst_free()    : O(n) - post-order traversal freeing all tree nodes
 *
 * Sort keys supported:
 *   - BST_SORT_BY_PID     : ascending lexicographical PID
 *   - BST_SORT_BY_WAITING : ascending waiting time (tie-break by PID)
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"

typedef enum {
    BST_SORT_BY_PID = 0,
    BST_SORT_BY_WAITING = 1
} BSTSortKey;

typedef struct BSTNode {
    const PCB      *pcb;
    struct BSTNode *left;
    struct BSTNode *right;
} BSTNode;

/* Insert a PCB pointer into the BST according to `key`.
 * Returns updated root pointer (or NULL on OOM when inserting into empty tree). */
BSTNode *bst_insert(BSTNode *root, const PCB *pcb, BSTSortKey key, int *ok);

/* Collect PCB pointers in sorted order using inorder traversal.
 * `out_array` must have capacity for at least `count` elements. */
void bst_inorder(const BSTNode *root, const PCB **out_array, size_t *index);

/* Free all BST nodes (does NOT free the PCB structs). */
void bst_free(BSTNode *root);

#endif /* BST_H */
