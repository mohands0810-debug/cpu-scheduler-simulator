#include "hashtable.h"

#include <stdlib.h>
#include <string.h>

/* djb2 string hash function by Dan Bernstein. */
static unsigned long hash_pid(const char *str) {
    unsigned long hash = 5381UL;
    unsigned char c;
    while ((c = (unsigned char)*str++) != '\0') {
        hash = ((hash << 5) + hash) + c; /* hash * 33 + c */
    }
    return hash;
}

/* Allocate and zero-initialize the hash table buckets. */
int ht_init(HashTable *ht, size_t num_buckets) {
    if (!ht) return 0;
    if (num_buckets < 8) num_buckets = 16;

    ht->buckets = (HashEntry **)calloc(num_buckets, sizeof(HashEntry *));
    if (!ht->buckets) return 0;

    ht->num_buckets = num_buckets;
    ht->count = 0;
    return 1;
}

/* Insert (pid -> pcb). Rejects duplicate PIDs by returning 0.
 * Returns 1 on success, 0 on duplicate PID, -1 on allocation error. */
int ht_insert(HashTable *ht, const char *pid, PCB *pcb) {
    if (!ht || !pid || !pcb) return -1;

    size_t idx = (size_t)(hash_pid(pid) % ht->num_buckets);

    /* Walk the chain to detect duplicate PIDs */
    for (HashEntry *cur = ht->buckets[idx]; cur != NULL; cur = cur->next) {
        if (strcmp(cur->pid, pid) == 0) {
            return 0; /* Duplicate found */
        }
    }

    HashEntry *entry = (HashEntry *)malloc(sizeof(HashEntry));
    if (!entry) return -1;

    strncpy(entry->pid, pid, MAX_PID_LEN - 1);
    entry->pid[MAX_PID_LEN - 1] = '\0';
    entry->pcb = pcb;
    entry->next = ht->buckets[idx];
    ht->buckets[idx] = entry;
    ht->count++;
    return 1;
}

/* Look up a PCB pointer by PID string in O(1) average time. */
PCB *ht_lookup(const HashTable *ht, const char *pid) {
    if (!ht || !pid) return NULL;

    size_t idx = (size_t)(hash_pid(pid) % ht->num_buckets);
    for (HashEntry *cur = ht->buckets[idx]; cur != NULL; cur = cur->next) {
        if (strcmp(cur->pid, pid) == 0) {
            return cur->pcb;
        }
    }
    return NULL;
}

/* Free all chaining nodes and the bucket array. Does NOT free PCB nodes. */
void ht_free(HashTable *ht) {
    if (!ht || !ht->buckets) return;
    for (size_t i = 0; i < ht->num_buckets; i++) {
        HashEntry *cur = ht->buckets[i];
        while (cur) {
            HashEntry *next = cur->next;
            free(cur);
            cur = next;
        }
    }
    free(ht->buckets);
    ht->buckets = NULL;
    ht->num_buckets = 0;
    ht->count = 0;
}
