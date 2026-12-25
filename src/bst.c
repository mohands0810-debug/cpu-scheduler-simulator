#include "bst.h"

#include <stdlib.h>
#include <string.h>

/* Compare two PCBs based on the chosen BST sort key. */
static int bst_compare(const PCB *a, const PCB *b, BSTSortKey key) {
    if (key == BST_SORT_BY_WAITING) {
        if (a->waiting != b->waiting) {
            return (a->waiting < b->waiting) ? -1 : 1;
        }
    }
    /* Primary key for BST_SORT_BY_PID, tie-breaker for BST_SORT_BY_WAITING */
    return strcmp(a->pid, b->pid);
}

/* Recursively insert a PCB pointer into the BST. */
BSTNode *bst_insert(BSTNode *root, const PCB *pcb, BSTSortKey key, int *ok) {
    if (!pcb) return root;

    if (!root) {
        BSTNode *node = (BSTNode *)malloc(sizeof(BSTNode));
        if (!node) {
            if (ok) *ok = 0;
            return NULL;
        }
        node->pcb = pcb;
        node->left = NULL;
        node->right = NULL;
        return node;
    }

    if (bst_compare(pcb, root->pcb, key) < 0) {
        root->left = bst_insert(root->left, pcb, key, ok);
    } else {
        root->right = bst_insert(root->right, pcb, key, ok);
    }
    return root;
}

/* Inorder traversal (Left -> Root -> Right) yields sorted order. */
void bst_inorder(const BSTNode *root, const PCB **out_array, size_t *index) {
    if (!root || !out_array || !index) return;
    bst_inorder(root->left, out_array, index);
    out_array[*index] = root->pcb;
    (*index)++;
    bst_inorder(root->right, out_array, index);
}

/* Post-order traversal to free children before freeing parent. */
void bst_free(BSTNode *root) {
    if (!root) return;
    bst_free(root->left);
    bst_free(root->right);
    free(root);
}
