# Crates

- `blake3_wasm_core`: the JS API. `src/lib.rs` has the wasm-bindgen exports, and `types.ts` and
  `stream.ts` the shared TypeScript.
- `blake3_wasm` and `blake3_wasm_small`: re-export the core via `pub use blake3_wasm_core::*;`, with
  and without its `simd` feature. API changes go in the core, never in these.
- `blake3_component`: WASI component implementing the `fuzdev:blake3` WIT interface. It wraps the
  `blake3` crate itself, not the core, so an operation is written there a second time. Built with
  `cargo-component`, not wasm-pack.
- `blake3_bench_wasmtime`: the component's benchmarks, and with `--compare` its correctness test,
  which covers every operation but `reset`, and the errors for a wrong key length.
- `blake3_debug`: native hashing and the test vector generator.

How they fit together: `docs/architecture.md` § Crate Structure. The build flags of each WASM build:
§ Build Pipeline there.

## Changing the API

1. Write a function or hasher method in `blake3_wasm_core/src/lib.rs`, and a hasher method in
   `types.ts` too. A stream function goes in `stream.ts`, where TypeScript syntax the file doesn't
   already use needs a transform in `strip_stream_types` (`scripts/lib/npm_package.ts`).
2. The entries name each export by hand: both crates' `mod.ts`, and in `scripts/lib/npm_package.ts`
   `render_index_js`, `render_browser_js` (guarded by `_check()`), `render_gro_js` and
   `render_index_dts`. A hasher method needs only `render_gro_js`, whose hasher is its own class; a
   static factory needs `render_browser_js` as well.
3. Cover it in `scripts/test_wasm.ts` and `scripts/test_npm.js`. A new one-shot function also goes
   in the stub of wasm-pack's output in `scripts/test_tooling.ts` (`load_entries`), or `check` fails.
   Document it in the README and in `docs/architecture.md` § API Surface.
4. To give it to the component, start from `wit/blake3.wit`, then `blake3_component/src/lib.rs` and
   the bench crate's `--compare`.
