/*
 * =============================================================================
 * Plain-C Command Line Runner (test the C core without a browser)
 * =============================================================================
 * Usage:
 *   ./scheduler_cli tests/sample_input.json
 *   ./scheduler_cli -            (reads JSON from stdin)
 *
 * Calls the exact same run_simulation() function used by WebAssembly.
 * =============================================================================
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char *run_simulation(const char *input_json);
void  free_result(char *ptr);

static char *read_all_stream(FILE *fp) {
    size_t cap = 4096;
    size_t len = 0;
    char *buf = (char *)malloc(cap);
    if (!buf) return NULL;

    size_t n;
    while ((n = fread(buf + len, 1, cap - len - 1, fp)) > 0) {
        len += n;
        if (cap - len - 1 < 1024) {
            cap *= 2;
            char *tmp = (char *)realloc(buf, cap);
            if (!tmp) {
                free(buf);
                return NULL;
            }
            buf = tmp;
        }
    }
    buf[len] = '\0';
    return buf;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "Usage: %s <input.json | ->\n", argv[0]);
        return 1;
    }

    char *input = NULL;
    if (strcmp(argv[1], "-") == 0) {
        input = read_all_stream(stdin);
    } else {
        FILE *fp = fopen(argv[1], "rb");
        if (!fp) {
            fprintf(stderr, "Error: could not open file '%s'\n", argv[1]);
            return 1;
        }
        input = read_all_stream(fp);
        fclose(fp);
    }

    if (!input) {
        fprintf(stderr, "Error: failed to read input JSON.\n");
        return 1;
    }

    char *output = run_simulation(input);
    free(input);

    if (!output) {
        fprintf(stderr, "Error: run_simulation returned NULL.\n");
        return 1;
    }

    printf("%s\n", output);
    free_result(output);
    return 0;
}
