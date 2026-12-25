#ifndef HASHTABLE_H
#define HASHTABLE_H

/*
 * =============================================================================
 * Hash Table with Separate Chaining (PID -> PCB Lookup & Duplicate Detection)
 * =============================================================================
 * Operations & Time Complexity:
 *   - ht_init()   : O(b) where b = number of buckets (allocates bucket array)
 *   - ht_insert() : O(1) average, O(n) worst case (rejects duplicate PIDs)
 *   - ht_lookup() : O(1) average, O(n) worst case
 *   - ht_free()   : O(b + n) - frees all chain nodes and bucket array
 *
 * Uses the djb2 string hash function. Every bucket points to a linked list
 * of HashEntry nodes to handle hash collisions via separate chaining.
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"

typedef struct HashEntry {
    char pid[MAX_PID_LEN];
    PCB *pcb;
    struct HashEntry *next;
} HashEntry;

typedef struct {
    HashEntry **buckets;
    size_t      num_buckets;
    size_t      count;
} HashTable;

int  ht_init(HashTable *ht, size_t num_buckets);
/* Returns: 1 = inserted, 0 = duplicate PID, -1 = memory error */
int  ht_insert(HashTable *ht, const char *pid, PCB *pcb);
PCB *ht_lookup(const HashTable *ht, const char *pid);
void ht_free(HashTable *ht);

#endif /* HASHTABLE_H */
