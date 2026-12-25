#ifndef JSON_H
#define JSON_H

/*
 * =============================================================================
 * Hand-Written Tiny JSON Parser & Dynamic String Builder (no external library)
 * =============================================================================
 * Tailored for the CPU Scheduler Simulator's fixed input/output schema:
 *   Input: { "algorithm": "...", "quantum": N, "sort_by": "...",
 *            "processes": [ { "pid": "...", "arrival": N, "burst": N, "priority": N } ] }
 *   Output: dynamic growable buffer built with StrBuf helpers.
 * =============================================================================
 */

#include <stddef.h>
#include "linkedlist.h"
#include "hashtable.h"
#include "bst.h"

typedef enum {
    ALG_FCFS = 0,
    ALG_SJF = 1,
    ALG_SRTF = 2,
    ALG_PRIORITY_NP = 3,
    ALG_PRIORITY_P = 4,
    ALG_RR = 5,
    ALG_COMPARE = 6,
    ALG_INVALID = -1
} AlgorithmType;

typedef struct {
    AlgorithmType algorithm;
    int           quantum;
    BSTSortKey    sort_by;
    PCBList       processes;
    HashTable     pid_map;    /* Used to reject duplicate PIDs & O(1) lookup */
} SimulationInput;

/* Growable string buffer for printing JSON safely without fixed buffer overflow */
typedef struct {
    char  *data;
    size_t len;
    size_t cap;
    int    oom;
} StrBuf;

/* Input parsing & cleanup */
void sim_input_init(SimulationInput *in);
void sim_input_free(SimulationInput *in);
/* Parses input_json into `in`. Returns 1 on success, 0 on error (writes `err_msg`). */
int  parse_simulation_input(const char *input_json, SimulationInput *in,
                            char *err_msg, size_t err_cap);

/* Algorithm name conversion */
const char   *algorithm_to_string(AlgorithmType alg);
AlgorithmType string_to_algorithm(const char *name);

/* String buffer helpers */
int  strbuf_init(StrBuf *sb, size_t initial_cap);
void strbuf_append(StrBuf *sb, const char *s);
void strbuf_append_fmt(StrBuf *sb, const char *fmt, ...);
void strbuf_append_json_str(StrBuf *sb, const char *s);
char *strbuf_detach(StrBuf *sb);
void strbuf_free(StrBuf *sb);

/* Helper to produce a standard JSON error response (caller frees). */
char *json_error_response(const char *message);

#endif /* JSON_H */
