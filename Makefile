CC       := gcc
EMCC     := emcc
CFLAGS   := -std=c11 -Wall -Wextra -Wpedantic -O2

CORE_SRC := src/linkedlist.c \
            src/queue.c \
            src/heap.c \
            src/hashtable.c \
            src/stack.c \
            src/bst.c \
            src/json.c \
            src/scheduler.c \
            src/api.c

CLI_SRC  := $(CORE_SRC) src/main_cli.c

.PHONY: all cli wasm test serve clean

all: cli wasm

# Native C command-line binary (no browser required)
cli:
	$(CC) $(CFLAGS) $(CLI_SRC) -o scheduler_cli

# WebAssembly build for the browser (no server required)
wasm:
	$(EMCC) $(CORE_SRC) -std=c11 -O2 -o web/scheduler.js \
	  -s EXPORTED_FUNCTIONS='["_run_simulation","_free_result","_malloc","_free"]' \
	  -s EXPORTED_RUNTIME_METHODS='["cwrap","UTF8ToString","stringToUTF8"]' \
	  -s MODULARIZE=1 -s EXPORT_NAME="createSchedulerModule"

# Quick CLI test on sample workload
test: cli
	./scheduler_cli tests/sample_input.json

# Serve the web/ directory locally (required for browsers to load .wasm)
serve:
	python -m http.server 8000 --directory web

clean:
	rm -f scheduler_cli scheduler_cli.exe web/scheduler.js web/scheduler.wasm
