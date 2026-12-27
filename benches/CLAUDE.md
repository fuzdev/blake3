# Benchmarks

Cross-runtime BLAKE3 benchmark suite covering Deno, Node.js, Bun, and Wasmtime. The JS runtimes
share `lib/bench_core.ts`, and Wasmtime benchmarks live in `crates/blake3_bench_wasmtime/` (Rust
binary). The runners and the pipeline: `docs/architecture.md` § Benchmark Architecture.

- Quick iterations: `BENCH_DURATION=1000 npm run bench:deno`, in milliseconds for each function,
  runner and size. `bench:deno`, `bench:node`, `bench:bun` and `bench:wasmtime:run` measure the WASM
  already built, so run `npm run bench:build` first after a change. The entry files' headers list
  the variables. Wasmtime reads only `BENCH_DURATION` and `BENCH_WARMUP`, so its results always go
  to `benches/results/wasmtime.json`.
- `npm run bench:clean` and `npm run clean` delete the gitignored results and keep the committed
  `results/report.md`, which `npm run check` reads.
- The result shape is written twice, in `lib/bench_result.ts` and as Rust structs in
  `crates/blake3_bench_wasmtime/src/main.rs`. Change both, and the checks in
  `scripts/lib/bench_result_validate.ts`, then run `npm run validate:bench` on new results.
- The data sizes and group names are written twice too, in `lib/bench_core.ts` and that `main.rs`.
  The report joins runtimes by group name, so change both, and `BAR_CHART_GROUPS` in `lib/report.ts`
  for a group its bar chart shows. No check catches a mismatch.

The npm scripts run `report.task.ts` and `diff.task.ts` on the Node gro. To run them on gro's
binary, put the grants right after `gro task`:

```bash
gro task --allow-write=benches/results --allow-run=git '--allow-run-env=GIT_*,XDG_CONFIG_HOME,SUDO_UID' benches/report.task.ts
gro task benches/diff.task.ts                        # the latest two timestamped runs
gro task --allow-env=HOME benches/diff.task.ts a.json b.json   # two paths; --allow-read= for one outside the project
```

## Comparison Caveats

- **npm:blake3-wasm keyed_hash/derive_key** use the streaming API internally (3 wasm boundary
  crossings) vs our one-shot exports (1 call). Explains the large gap at small sizes — real-world
  API design difference, not an algorithm difference.
- **npm:blake3-wasm** loads its CJS Node build on Node.js and Bun (`blake3-wasm`) and its browser
  build on Deno (`blake3-wasm/browser-async.js`), which are separate WASM binaries. Our builds are
  the same bytes and glue on all three.
- **Deno** has much higher per-call WASM overhead at small inputs than Node.js. The WASM
  and its glue are identical — this is a Deno runtime characteristic. The gap narrows at large sizes.
- **Bun** has a WASM SIMD regression: blake3_wasm (SIMD) is slower than blake3_wasm_small (no SIMD)
  at every size in `results/report.md`, worst at 1 KB for the one-shot functions and the manual
  hasher, while on Deno and Node.js it's about twice as fast or more from 64 KB up. No upstream
  issue filed yet.

## Choices to keep

- **Stream chunk batching** (`stream.ts`): accumulates chunks up to 16 KB before calling `update()`,
  reducing boundary crossings for small-chunk streams. A 64 KB batch measured slower: allocating
  the buffer costs more than the fewer `update()` calls save.
- **`reader.read()` loop** (`stream.ts`): uses direct `reader.read()` instead of `for await`,
  avoiding async iterator protocol overhead.
- **Stream fn pre-warmup** (`lib/bench_core.ts`): one full-duration throwaway benchmark before the
  measured stream functions. Bun's JIT threshold is tens of thousands of iterations, unreachable
  with a fixed iteration count, and without the warmup the first group there runs ~2x slower. It
  runs unconditionally: correctness over speed.

## Evaluated and rejected

- **Combined `finalize_and_free` Rust export**: would save 1 WASM call (the destructor) per
  streaming operation. Not worth the API surface increase.
- **Custom JS glue** with pre-allocated static buffers and direct WASM memory writes: no measurable
  improvement — V8 TurboFan already JIT-fuses wasm-bindgen's multi-call pattern.
- **A `Blake3StreamHasher` with an owned buffer**, to avoid allocating the batch buffer on each stream call:
  unsafe for concurrent usage, dominated by I/O in real streams, and the manual `Blake3Hasher` +
  `finalize_and_reset` already covers the tight-loop case without it.

How many WASM calls the JS glue makes, a static count and not a runtime cost: `docs/architecture.md`
§ WASM calls per operation. Not ours to improve: the input copy into WASM memory, Deno's per-call
overhead, Bun's SIMD, and the component's copies in and out, which WIT's `list<u8>` requires.
