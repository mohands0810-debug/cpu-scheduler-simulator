/*
 * =============================================================================
 * Single Public C API (exported to WebAssembly via Emscripten)
 * =============================================================================
 * Exposed functions:
 *   - char *run_simulation(const char *input_json);
 *       Takes input JSON string, runs the requested algorithm(s), returns a
 *       heap-allocated JSON string. Caller MUST free it with free_result().
 *   - void free_result(char *ptr);
 *       Frees the JSON string returned by run_simulation().
 * =============================================================================
 */

#include "json.h"
#include "scheduler.h"

#include <stdlib.h>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define EXPORT
#endif

EXPORT char *run_simulation(const char *input_json) {
    SimulationInput in;
    char err_msg[256] = "";

    if (!parse_simulation_input(input_json, &in, err_msg, sizeof(err_msg))) {
        sim_input_free(&in);
        return json_error_response(err_msg);
    }

    char *output = NULL;
    if (in.algorithm == ALG_COMPARE) {
        output = format_compare_json(&in.processes, in.quantum);
    } else {
        SimulationResult res;
        if (!run_algorithm(&in.processes, in.algorithm, in.quantum, &res)) {
            sim_input_free(&in);
            return json_error_response("Simulation failed due to out-of-memory error.");
        }
        output = format_single_result_json(&in.processes, &res, in.sort_by);
        sim_result_free(&res);
    }

    sim_input_free(&in);
    if (!output) {
        return json_error_response("Out of memory while formatting JSON output.");
    }
    return output;
}

EXPORT void free_result(char *ptr) {
    free(ptr);
}
