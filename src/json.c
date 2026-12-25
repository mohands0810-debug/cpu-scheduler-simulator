#include "json.h"

#include <ctype.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ---------------- Algorithm enum <-> string ---------------- */

const char *algorithm_to_string(AlgorithmType alg) {
    switch (alg) {
        case ALG_FCFS:        return "FCFS";
        case ALG_SJF:         return "SJF";
        case ALG_SRTF:        return "SRTF";
        case ALG_PRIORITY_NP: return "PRIORITY_NP";
        case ALG_PRIORITY_P:  return "PRIORITY_P";
        case ALG_RR:          return "RR";
        case ALG_COMPARE:     return "COMPARE";
        default:              return "UNKNOWN";
    }
}

AlgorithmType string_to_algorithm(const char *name) {
    if (!name) return ALG_INVALID;
    if (strcmp(name, "FCFS") == 0)        return ALG_FCFS;
    if (strcmp(name, "SJF") == 0)         return ALG_SJF;
    if (strcmp(name, "SRTF") == 0)        return ALG_SRTF;
    if (strcmp(name, "PRIORITY_NP") == 0) return ALG_PRIORITY_NP;
    if (strcmp(name, "PRIORITY_P") == 0)  return ALG_PRIORITY_P;
    if (strcmp(name, "RR") == 0)          return ALG_RR;
    if (strcmp(name, "COMPARE") == 0)     return ALG_COMPARE;
    return ALG_INVALID;
}

/* ---------------- SimulationInput lifecycle ---------------- */

void sim_input_init(SimulationInput *in) {
    if (!in) return;
    in->algorithm = ALG_INVALID;
    in->quantum = 0;
    in->sort_by = BST_SORT_BY_PID;
    pcb_list_init(&in->processes);
    in->pid_map.buckets = NULL;
    in->pid_map.num_buckets = 0;
    in->pid_map.count = 0;
}

void sim_input_free(SimulationInput *in) {
    if (!in) return;
    ht_free(&in->pid_map);
    pcb_list_free(&in->processes);
}

/* ---------------- Growable String Buffer ---------------- */

int strbuf_init(StrBuf *sb, size_t initial_cap) {
    if (!sb) return 0;
    if (initial_cap < 256) initial_cap = 256;
    sb->data = (char *)malloc(initial_cap);
    if (!sb->data) {
        sb->cap = 0;
        sb->len = 0;
        sb->oom = 1;
        return 0;
    }
    sb->data[0] = '\0';
    sb->len = 0;
    sb->cap = initial_cap;
    sb->oom = 0;
    return 1;
}

static int strbuf_reserve(StrBuf *sb, size_t extra) {
    if (!sb || sb->oom) return 0;
    if (sb->len + extra + 1 <= sb->cap) return 1;

    size_t new_cap = sb->cap * 2;
    while (new_cap < sb->len + extra + 1) {
        new_cap *= 2;
    }
    char *new_data = (char *)realloc(sb->data, new_cap);
    if (!new_data) {
        sb->oom = 1;
        return 0;
    }
    sb->data = new_data;
    sb->cap = new_cap;
    return 1;
}

void strbuf_append(StrBuf *sb, const char *s) {
    if (!sb || !s || sb->oom) return;
    size_t n = strlen(s);
    if (!strbuf_reserve(sb, n)) return;
    memcpy(sb->data + sb->len, s, n + 1);
    sb->len += n;
}

void strbuf_append_fmt(StrBuf *sb, const char *fmt, ...) {
    if (!sb || !fmt || sb->oom) return;

    va_list args;
    va_start(args, fmt);
    int needed = vsnprintf(NULL, 0, fmt, args);
    va_end(args);

    if (needed < 0) return;
    if (!strbuf_reserve(sb, (size_t)needed)) return;

    va_start(args, fmt);
    vsnprintf(sb->data + sb->len, sb->cap - sb->len, fmt, args);
    va_end(args);
    sb->len += (size_t)needed;
}

/* Append a JSON-escaped string enclosed in double quotes. */
void strbuf_append_json_str(StrBuf *sb, const char *s) {
    if (!sb || sb->oom) return;
    strbuf_append(sb, "\"");
    if (s) {
        for (const char *p = s; *p != '\0'; p++) {
            switch (*p) {
                case '\"': strbuf_append(sb, "\\\""); break;
                case '\\': strbuf_append(sb, "\\\\"); break;
                case '\b': strbuf_append(sb, "\\b");  break;
                case '\f': strbuf_append(sb, "\\f");  break;
                case '\n': strbuf_append(sb, "\\n");  break;
                case '\r': strbuf_append(sb, "\\r");  break;
                case '\t': strbuf_append(sb, "\\t");  break;
                default: {
                    char tmp[2] = { *p, '\0' };
                    strbuf_append(sb, tmp);
                }
            }
        }
    }
    strbuf_append(sb, "\"");
}

char *strbuf_detach(StrBuf *sb) {
    if (!sb || sb->oom) return NULL;
    char *out = sb->data;
    sb->data = NULL;
    sb->len = 0;
    sb->cap = 0;
    return out;
}

void strbuf_free(StrBuf *sb) {
    if (!sb) return;
    free(sb->data);
    sb->data = NULL;
    sb->len = 0;
    sb->cap = 0;
}

char *json_error_response(const char *message) {
    StrBuf sb;
    if (!strbuf_init(&sb, 128)) return NULL;
    strbuf_append(&sb, "{\"ok\":false,\"error\":");
    strbuf_append_json_str(&sb, message ? message : "Unknown error");
    strbuf_append(&sb, "}");
    char *res = strbuf_detach(&sb);
    strbuf_free(&sb);
    return res;
}

/* ---------------- Hand-Written Recursive Descent JSON Parser ---------------- */

static void set_err(char *err_msg, size_t err_cap, const char *fmt, ...) {
    if (!err_msg || err_cap == 0) return;
    va_list args;
    va_start(args, fmt);
    vsnprintf(err_msg, err_cap, fmt, args);
    va_end(args);
}

static void skip_ws(const char **p) {
    while (**p && isspace((unsigned char)**p)) {
        (*p)++;
    }
}

static int parse_string(const char **p, char *out, size_t out_cap) {
    skip_ws(p);
    if (**p != '\"') return 0;
    (*p)++; /* skip opening quote */

    size_t i = 0;
    while (**p && **p != '\"') {
        char c = **p;
        if (c == '\\') {
            (*p)++;
            if (!**p) return 0;
            switch (**p) {
                case '\"': c = '\"'; break;
                case '\\': c = '\\'; break;
                case '/':  c = '/';  break;
                case 'b':  c = '\b'; break;
                case 'f':  c = '\f'; break;
                case 'n':  c = '\n'; break;
                case 'r':  c = '\r'; break;
                case 't':  c = '\t'; break;
                default:   c = **p;  break;
            }
        }
        if (out && i + 1 < out_cap) {
            out[i++] = c;
        }
        (*p)++;
    }
    if (**p != '\"') return 0;
    (*p)++; /* skip closing quote */
    if (out && out_cap > 0) out[i] = '\0';
    return 1;
}

/* Strictly parses a JSON integer (rejects decimals like 2.5 or non-numbers). */
static int parse_int(const char **p, int *out) {
    skip_ws(p);
    const char *start = *p;
    int neg = 0;
    if (**p == '-') {
        neg = 1;
        (*p)++;
    }
    if (!isdigit((unsigned char)**p)) {
        *p = start;
        return 0;
    }

    long val = 0;
    while (isdigit((unsigned char)**p)) {
        val = val * 10 + (**p - '0');
        if (val > 100000000L) {
            return 0; /* Overflow guard */
        }
        (*p)++;
    }

    /* Reject fractional numbers */
    if (**p == '.' || **p == 'e' || **p == 'E') {
        return 0;
    }

    *out = neg ? -(int)val : (int)val;
    return 1;
}

/* Skip any JSON value we don't need (for forward compatibility). */
static int skip_value(const char **p) {
    skip_ws(p);
    if (**p == '\"') {
        return parse_string(p, NULL, 0);
    } else if (**p == '{') {
        (*p)++;
        skip_ws(p);
        if (**p == '}') { (*p)++; return 1; }
        for (;;) {
            if (!parse_string(p, NULL, 0)) return 0;
            skip_ws(p);
            if (**p != ':') return 0;
            (*p)++;
            if (!skip_value(p)) return 0;
            skip_ws(p);
            if (**p == ',') { (*p)++; continue; }
            if (**p == '}') { (*p)++; return 1; }
            return 0;
        }
    } else if (**p == '[') {
        (*p)++;
        skip_ws(p);
        if (**p == ']') { (*p)++; return 1; }
        for (;;) {
            if (!skip_value(p)) return 0;
            skip_ws(p);
            if (**p == ',') { (*p)++; continue; }
            if (**p == ']') { (*p)++; return 1; }
            return 0;
        }
    } else if (strncmp(*p, "true", 4) == 0) {
        *p += 4; return 1;
    } else if (strncmp(*p, "false", 5) == 0) {
        *p += 5; return 1;
    } else if (strncmp(*p, "null", 4) == 0) {
        *p += 4; return 1;
    } else if (**p == '-' || isdigit((unsigned char)**p)) {
        while (**p && (isdigit((unsigned char)**p) || **p == '-' || **p == '+' ||
                       **p == '.' || **p == 'e' || **p == 'E')) {
            (*p)++;
        }
        return 1;
    }
    return 0;
}

/* Parse a single process object inside the "processes" array. */
static int parse_process_obj(const char **p, SimulationInput *in,
                             char *err_msg, size_t err_cap) {
    skip_ws(p);
    if (**p != '{') {
        set_err(err_msg, err_cap, "Each process must be a JSON object.");
        return 0;
    }
    (*p)++;

    char pid[MAX_PID_LEN] = "";
    int arrival = 0, burst = 0, priority = 0;
    int has_pid = 0, has_arrival = 0, has_burst = 0, has_priority = 0;

    skip_ws(p);
    if (**p == '}') {
        set_err(err_msg, err_cap, "Empty process object is not allowed.");
        return 0;
    }

    for (;;) {
        char key[64];
        if (!parse_string(p, key, sizeof(key))) {
            set_err(err_msg, err_cap, "Invalid key in process object.");
            return 0;
        }
        skip_ws(p);
        if (**p != ':') {
            set_err(err_msg, err_cap, "Expected ':' after key '%s'.", key);
            return 0;
        }
        (*p)++;

        if (strcmp(key, "pid") == 0) {
            if (!parse_string(p, pid, sizeof(pid))) {
                set_err(err_msg, err_cap, "Process 'pid' must be a string.");
                return 0;
            }
            has_pid = 1;
        } else if (strcmp(key, "arrival") == 0) {
            if (!parse_int(p, &arrival)) {
                set_err(err_msg, err_cap, "Process 'arrival' must be an integer.");
                return 0;
            }
            has_arrival = 1;
        } else if (strcmp(key, "burst") == 0) {
            if (!parse_int(p, &burst)) {
                set_err(err_msg, err_cap, "Process 'burst' must be an integer.");
                return 0;
            }
            has_burst = 1;
        } else if (strcmp(key, "priority") == 0) {
            if (!parse_int(p, &priority)) {
                set_err(err_msg, err_cap, "Process 'priority' must be an integer.");
                return 0;
            }
            has_priority = 1;
        } else {
            if (!skip_value(p)) {
                set_err(err_msg, err_cap, "Invalid value for unknown key '%s'.", key);
                return 0;
            }
        }

        skip_ws(p);
        if (**p == ',') {
            (*p)++;
            continue;
        }
        if (**p == '}') {
            (*p)++;
            break;
        }
        set_err(err_msg, err_cap, "Expected ',' or '}' in process object.");
        return 0;
    }

    if (!has_pid || pid[0] == '\0') {
        set_err(err_msg, err_cap, "Every process must have a non-empty 'pid'.");
        return 0;
    }
    if (strcmp(pid, "IDLE") == 0) {
        set_err(err_msg, err_cap, "PID 'IDLE' is reserved for CPU idle segments.");
        return 0;
    }
    if (!has_arrival || !has_burst) {
        set_err(err_msg, err_cap, "Process '%s' must specify 'arrival' and 'burst'.", pid);
        return 0;
    }
    if (arrival < 0) {
        set_err(err_msg, err_cap, "Process '%s' has negative arrival time (%d).", pid, arrival);
        return 0;
    }
    if (burst <= 0) {
        set_err(err_msg, err_cap, "Process '%s' must have burst time > 0 (got %d).", pid, burst);
        return 0;
    }
    if (has_priority && priority < 0) {
        set_err(err_msg, err_cap, "Process '%s' has negative priority (%d).", pid, priority);
        return 0;
    }
    if (!has_priority) {
        priority = 0; /* default if omitted */
    }

    /* Use hash table to reject duplicate PIDs in O(1) average time */
    if (ht_lookup(&in->pid_map, pid) != NULL) {
        set_err(err_msg, err_cap, "Duplicate PID detected: '%s'.", pid);
        return 0;
    }

    PCB *pcb = pcb_list_append(&in->processes, pid, arrival, burst, priority);
    if (!pcb) {
        set_err(err_msg, err_cap, "Memory allocation failed while adding PCB.");
        return 0;
    }
    int inserted = ht_insert(&in->pid_map, pid, pcb);
    if (inserted == 0) {
        set_err(err_msg, err_cap, "Duplicate PID detected: '%s'.", pid);
        return 0;
    } else if (inserted < 0) {
        set_err(err_msg, err_cap, "Memory allocation failed while updating hash table.");
        return 0;
    }
    return 1;
}

/* Main entry point to parse and validate simulation JSON input. */
int parse_simulation_input(const char *input_json, SimulationInput *in,
                           char *err_msg, size_t err_cap) {
    if (!input_json || !in) {
        set_err(err_msg, err_cap, "Null input JSON.");
        return 0;
    }

    sim_input_init(in);
    if (!ht_init(&in->pid_map, 64)) {
        set_err(err_msg, err_cap, "Memory allocation failed for PID hash table.");
        return 0;
    }

    const char *p = input_json;
    skip_ws(&p);
    if (*p != '{') {
        set_err(err_msg, err_cap, "Input JSON must start with '{'.");
        return 0;
    }
    p++;

    char alg_str[32] = "";
    char sort_str[32] = "";
    int has_algorithm = 0;
    int has_quantum = 0;
    int has_processes = 0;

    skip_ws(&p);
    if (*p == '}') {
        set_err(err_msg, err_cap, "Empty input JSON object.");
        return 0;
    }

    for (;;) {
        char key[64];
        if (!parse_string(&p, key, sizeof(key))) {
            set_err(err_msg, err_cap, "Invalid key in root JSON object.");
            return 0;
        }
        skip_ws(&p);
        if (*p != ':') {
            set_err(err_msg, err_cap, "Expected ':' after key '%s'.", key);
            return 0;
        }
        p++;

        if (strcmp(key, "algorithm") == 0) {
            if (!parse_string(&p, alg_str, sizeof(alg_str))) {
                set_err(err_msg, err_cap, "'algorithm' must be a string.");
                return 0;
            }
            has_algorithm = 1;
        } else if (strcmp(key, "quantum") == 0) {
            if (!parse_int(&p, &in->quantum)) {
                set_err(err_msg, err_cap, "'quantum' must be an integer.");
                return 0;
            }
            has_quantum = 1;
        } else if (strcmp(key, "sort_by") == 0) {
            if (!parse_string(&p, sort_str, sizeof(sort_str))) {
                set_err(err_msg, err_cap, "'sort_by' must be a string.");
                return 0;
            }
        } else if (strcmp(key, "processes") == 0) {
            skip_ws(&p);
            if (*p != '[') {
                set_err(err_msg, err_cap, "'processes' must be an array.");
                return 0;
            }
            p++;
            has_processes = 1;
            skip_ws(&p);
            if (*p == ']') {
                p++;
            } else {
                for (;;) {
                    if (!parse_process_obj(&p, in, err_msg, err_cap)) {
                        return 0;
                    }
                    skip_ws(&p);
                    if (*p == ',') {
                        p++;
                        continue;
                    }
                    if (*p == ']') {
                        p++;
                        break;
                    }
                    set_err(err_msg, err_cap, "Expected ',' or ']' in 'processes' array.");
                    return 0;
                }
            }
        } else {
            if (!skip_value(&p)) {
                set_err(err_msg, err_cap, "Invalid value for unknown key '%s'.", key);
                return 0;
            }
        }

        skip_ws(&p);
        if (*p == ',') {
            p++;
            continue;
        }
        if (*p == '}') {
            p++;
            break;
        }
        set_err(err_msg, err_cap, "Expected ',' or '}' in root JSON object.");
        return 0;
    }

    if (!has_algorithm) {
        set_err(err_msg, err_cap, "Missing required field 'algorithm'.");
        return 0;
    }
    in->algorithm = string_to_algorithm(alg_str);
    if (in->algorithm == ALG_INVALID) {
        set_err(err_msg, err_cap, "Unknown algorithm '%s'.", alg_str);
        return 0;
    }

    if (!has_processes || in->processes.count == 0) {
        set_err(err_msg, err_cap, "Process list cannot be empty.");
        return 0;
    }

    if (in->algorithm == ALG_RR || in->algorithm == ALG_COMPARE) {
        if (!has_quantum) {
            if (in->algorithm == ALG_RR) {
                set_err(err_msg, err_cap, "Round Robin requires a positive 'quantum'.");
                return 0;
            }
            in->quantum = 2; /* Sensible default for COMPARE if omitted */
        } else if (in->quantum <= 0) {
            set_err(err_msg, err_cap, "Time quantum must be greater than 0 (got %d).", in->quantum);
            return 0;
        }
    }

    if (sort_str[0] != '\0') {
        if (strcmp(sort_str, "waiting") == 0) {
            in->sort_by = BST_SORT_BY_WAITING;
        } else if (strcmp(sort_str, "pid") == 0) {
            in->sort_by = BST_SORT_BY_PID;
        } else {
            set_err(err_msg, err_cap, "Invalid 'sort_by' value '%s' (use 'pid' or 'waiting').", sort_str);
            return 0;
        }
    }

    return 1;
}
