# Architecture

## Purpose

Own BLAKE3 WASM build from the `blake3` Rust crate, published as `@fuzdev/blake3-wasm` (SIMD, `-Os`, ~45 KB) for maximum throughput on Deno/Node.js and `@fuzdev/blake3-wasm-small` (no SIMD, `-Os`, ~32 KB) for Bun and bundle-size-sensitive contexts. Benchmark tooling compares against `npm:blake3-wasm`.

## Crate Structure

```
blake3 (Rust crate, upstream)
    ↓
blake3_wasm_core (rlib — shared wasm-bindgen API + shared TS)
    ↓ (simd feature)          ↓ (no simd)
blake3_wasm (cdylib)       blake3_wasm_small (cdylib)

blake3 (upstream, directly)
    ↓
blake3_component (WASI component via WIT, wasm32_simd)

blake3_bench_wasmtime (loads blake3_component, Wasmtime host)
blake3_debug (native binary: reference hashing, test vectors)
```

Six Rust crates. `blake3_wasm_core` is an rlib with a `simd` feature that enables `blake3/wasm32_simd`. Both `blake3_wasm` and `blake3_wasm_small` depend on `blake3_wasm_core` and re-export via `pub use blake3_wasm_core::*;`. blake3_wasm enables the `simd` feature; blake3_wasm_small does not. blake3_component depends on `blake3` directly (not via blake3_wasm_core), with its `wasm32_simd` feature, and is built at `opt-level=3` with `+simd128` via RUSTFLAGS.

## API Surface

**One-shot:** `hash`, `keyed_hash` (throws on invalid key), `derive_key`

**Streaming:** `Blake3Hasher` with `new`, `new_keyed` (throws on invalid key), `new_derive_key`, `update`, `finalize`, `finalize_and_reset`, `reset`, `free`, `[Symbol.dispose]`

**Async streams:** `hash_stream`, `keyed_hash_stream`, `derive_key_stream` — convenience functions that hash a `ReadableStream<Uint8Array>` via the streaming hasher. Defined in `stream.ts`, re-exported from all entry points.

## Build Pipeline

```
Rust (blake3_wasm_core with simd feature)
    → blake3_wasm (pub use core::*)
    → wasm-pack build --target web
    → crates/blake3_wasm/pkg/ (+ npm package files from scripts/patch_npm_package.task.ts)
    → mod.ts (internal entry, pkg/ + initSync)

Rust (blake3_wasm_core without simd)
    → blake3_wasm_small (pub use core::*)
    → wasm-pack build --target web
    → crates/blake3_wasm_small/pkg/ (+ npm package files)
    → mod.ts (internal entry, pkg/ + initSync)

    → cargo component build -p blake3_component
    → pkg/component/blake3_component.wasm (WASI component)
```

blake3_wasm: `RUSTFLAGS='-C opt-level=s -C target-feature=+simd128'` and wasm-opt `-Os --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-mutable-globals --enable-sign-ext --strip-producers`.
blake3_component: `RUSTFLAGS='-C opt-level=3 -C target-feature=+simd128'`, with no wasm-opt step.
blake3_wasm_small: `RUSTFLAGS='-C opt-level=s'` (no SIMD flags) and wasm-opt `-Os --enable-bulk-memory --enable-nontrapping-float-to-int --enable-mutable-globals --enable-sign-ext --strip-producers`.

RUSTFLAGS in each build script override the release profile's optimization level; wasm-pack's `--profile` isn't used. They also replace the `+simd128` that `.cargo/config.toml` sets for both WASM targets, so the small build needs its `RUSTFLAGS` to stay free of SIMD, even though the value matches the release profile.

## Package Entry Points

wasm-pack's web target is the one JS target. Each crate's `mod.ts`, the repo's internal entry for its tests and benchmarks, uses `node:fs` + wasm-bindgen's `initSync` to load the WASM synchronously from `pkg/` — under Node.js, Bun, and Deno alike, which all support `node:fs`, so no separate node or deno target is needed. wasm-bindgen's JS glue includes `Symbol.dispose` on `Blake3Hasher`. Stream convenience functions are built by `make_stream_functions` in `blake3_wasm_core/stream.ts` and exported from each entry point. The published packages' own entries (`index.js`, `browser.js`, `gro.js`) are generated; see below.

**Naming convention:** wasm-bindgen generates `initSync` (camelCase) in its JS output (`blake3_wasm.js`). This is a wasm-bindgen convention and cannot be changed without post-processing the generated file. The wrapper files (`index.js`, `browser.js`) re-export as `init_sync` for snake_case consistency with the rest of the API (`hash`, `keyed_hash`, etc.). `mod.ts` imports `initSync` internally but does not re-export it — its consumers never see the camelCase name.

For npm packages, `scripts/patch_npm_package.task.ts` generates `stream.js` from `stream.ts` via targeted type stripping (single source of truth — no hand-maintained JS copy). The `browser.js` entry guards all public API including `Blake3Hasher` constructor and static methods with an init check. The `gro.js` entry, the `gro` export condition's, is for Gro's runtime: it builds the package's API on the runtime's native BLAKE3 (`@fuzdev/gro/blake3.ts`, which the runtime serves itself), loading no WASM. An npm-specific README is generated with user-facing content only.

```
crates/blake3_wasm_core/
├── types.ts          # Source of truth (Blake3HasherInstance, Blake3HasherConstructor)
└── stream.ts         # Source of truth (make_stream_functions)

crates/blake3_wasm/
├── mod.ts            # internal entry → pkg/ (node:fs + initSync)
└── pkg/              # @fuzdev/blake3-wasm (index.js, browser.js, gro.js, wasm-pack output)

crates/blake3_wasm_small/
├── mod.ts            # internal entry → pkg/ (node:fs + initSync)
└── pkg/              # @fuzdev/blake3-wasm-small
```

## Test Vectors

Shared `test/test_vectors.json`, generated by `blake3_debug`:

```
cargo run -p blake3_debug -- test-vectors > test/test_vectors.json
```

Loaded by `scripts/test_wasm.ts` (wasm-bindgen correctness), `scripts/test_npm.js` (the built packages' `index.js` and `gro.js`), `scripts/test_tooling.ts` (the gro entry), and `blake3_bench_wasmtime --compare` (component model correctness).

Digests come from the native `blake3` crate. The patterned entries (`pattern_<len>`) use the
official BLAKE3 test-vector input (byte `i` is `i % 251`), key, and context, at lengths around the
block and chunk boundaries, so they match the official vectors' first 32 bytes where the
official set has that length.

## Benchmark Architecture

See `benches/CLAUDE.md` for comparison caveats, the choices to keep, and what was tried and rejected.

```
benches/
├── report.task.ts       # Cross-runtime comparison (auto-discovers results)
├── diff.task.ts         # Regression detection (Welch's t-test, Cohen's d)
├── lib/
│   ├── bench_core.ts    # Shared engine: make_runners, make_hasher, run_benchmarks
│   ├── bench_result.ts  # Result types + formatting shared by the harness, report, and diff
│   ├── report.ts        # Report rendering (pure)
│   ├── diff.ts          # Diff rendering (pure)
│   ├── markdown_table.ts # Markdown table alignment for the saved report
│   └── color.ts         # ANSI styling over fuz_util's styler, colored by gro's stdout.colors
├── deno/
│   └── bench.ts         # Deno entry → benches/results/deno.json
└── node/
    └── bench.ts         # Node/Bun entry → benches/results/{node,bun}.json

crates/blake3_bench_wasmtime/
└── src/main.rs          # Wasmtime entry → benches/results/wasmtime.json
```

### Runners

JS runtimes benchmark 3 implementations across one-shot functions (hash, keyed_hash, derive_key at 4 sizes), streaming (3 sizes), and stream convenience functions (hash_stream, keyed_hash_stream, derive_key_stream at 3 sizes):

1. `blake3_wasm` — our SIMD build (category: `blake3`)
2. `blake3_wasm_small` — our size-optimized build (category: `blake3`)
3. `npm:blake3-wasm` — reference package (category: `reference`)

The stream convenience functions run on our two builds only, since the npm package has none.

Wasmtime benchmarks the component via the WASI component model (hash, keyed_hash, derive_key, streaming).

### Pipeline

`npm run bench` chains: `bench:build` → `bench:deno` → `bench:node` → `bench:bun` → `bench:wasmtime:run` → `bench:report` → `validate:bench`

Each entry point writes structured JSON to `benches/results/{runtime}.json` plus timestamped history files (`{timestamp}_{runtime}_{commit}.{json,md}`). The report auto-discovers the latest JSON files and produces a cross-runtime comparison with throughput, SIMD speedup table, and WASM binary sizes.

### WASM calls per operation

Each wasm-bindgen function involves multiple WASM calls due to the generated JS glue:

| Operation            | WASM calls | What they do                                                     |
| -------------------- | ---------: | ---------------------------------------------------------------- |
| `hash(data)`         |          5 | stack_ptr_push, malloc(input), hash, free(output), stack_ptr_pop |
| `update(data)`       |          2 | malloc(input), update                                            |
| `finalize()`         |          4 | stack_ptr_push, finalize, free(output), stack_ptr_pop            |
| `new Blake3Hasher()` |          1 | constructor                                                      |
| `free()`             |          1 | destructor                                                       |
| Streaming (N chunks) |       2N+6 | new(1) + update×N(2N) + finalize(4) + free(1)                    |

An input is copied into WASM linear memory with `TypedArray.set()`, and the Rust side frees it, so
the glue has no `free` for it. An output is copied out with `.slice()`, and then the glue frees it.

The "5 WASM calls" are a static count, not a runtime cost: V8 TurboFan already JIT-fuses
wasm-bindgen's multi-call pattern.

A `hash_stream` row of the report less the `streaming` row of the same size shows what a
`ReadableStream` adds: building the stream, which the benchmark does inside each timed call, the
async `reader.read()` calls, and a 16 KB batch buffer, allocated once per call on the first chunk
smaller than that, less the `update()` calls that batching saves. The buffer is only significant when
hashing many small fully-buffered streams in a tight loop, which the benchmark amplifies.

### Result Validation

`npm run validate:bench` validates all non-timestamped `benches/results/*.json` files against the `BenchSuiteResult` schema. This catches drift between the Rust structs (`blake3_bench_wasmtime`) and the TS interfaces (`benches/lib/bench_result.ts`). It fails when there are no results to validate.

## Tooling

The scripts are gro tasks (`*.task.ts`) on gro's host modules, with their logic in `scripts/lib/` and `benches/lib/` taking handles and programs as parameters; `npm run typecheck` checks them with `tsc` (`tsconfig.json`), and `npm run test` adds, once built, the crates' `mod.ts` and the bench entries, which import wasm-pack's output (`tsconfig.built.json`).

- **`scripts/test_wasm.ts`** — Correctness: `node:test` suite verifying wasm-bindgen output, through a crate's `mod.ts`, against native blake3 test vectors, including stream batch boundary tests and error path tests for invalid key length. The `CRATE_DIR` env var selects blake3_wasm or blake3_wasm_small. Run via `npm run test:wasm` / `test:wasm:small`.
- **`scripts/build_wasm.task.ts`** — Parallel WASM build orchestrator: runs the blake3_wasm and blake3_wasm_small builds concurrently.
- **`scripts/test_npm.js`** — Node.js tests for npm packages (index.js, browser.js init-guard tests, and gro.js over a stand-in for the runtime's module). `PKG_DIR` env var selects the package to test.
- **`scripts/test_tooling.ts`** — Unit tests for the tooling modules, the release pipeline against fakes, and the release task's flags; needs no build.
- **`scripts/validate_bench_results.task.ts`** — Schema validation: checks bench result JSON against `BenchSuiteResult` structure to catch Rust/TS drift.
- **`benches/deno/bench.ts`** — Performance: benchmarks in Deno, loading the same entries as Node.js and Bun
- **`benches/node/bench.ts`** — Performance: benchmarks in Node.js and Bun (runtime configurable via env vars)
- **`crates/blake3_bench_wasmtime/`** — Performance: benchmarks WASI component via Wasmtime. Uses MAD-based outlier removal matching the JS `Benchmark` class. Also provides `--compare` mode for component model correctness verification.
- **`benches/report.task.ts`** — Cross-runtime comparison with ratio annotations and visual bars, printed as text and saved as markdown
- **`benches/diff.task.ts`** — Regression detection between two result files using Welch's t-test and Cohen's d
- **`blake3_debug`** — Rust binary for native reference hashing and test vectors
- **Reference:** `npm:blake3-wasm` package in `node_modules/` for comparison
