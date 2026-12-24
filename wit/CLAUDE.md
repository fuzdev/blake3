# wit/blake3.wit

WIT (WebAssembly Interface Type) definition for the `fuzdev:blake3` component. An interface change
starts here.

- **Implementation:** `crates/blake3_component/src/lib.rs` via `wit-bindgen`
- **Rust bindings:** `wasmtime::component::bindgen!` in `crates/blake3_bench_wasmtime/`
- **Correctness:** `npm run compare:component` builds the component and checks it via Wasmtime
  against the test vectors, every operation but `reset`

The world `blake3` exports `hashing` and imports nothing (pure computation).

## Kebab-case Is Required

WIT identifiers **must** use kebab-case (`keyed-hash`, `derive-key`).
This is enforced by the WIT parser — snake_case or camelCase will fail to parse.

**Why:** Kebab-case unambiguously separates words and acronyms, enabling language
binding generators to convert to the idiomatic casing of any target language
(`keyed_hash` in Rust, `keyedHash` in JS, etc.).

## Spec Reference

The [component model](https://github.com/WebAssembly/component-model) spec, cloned beside this repo
as `component-model`:

- `design/mvp/WIT.md` § WIT Identifiers: the identifier rules
- `design/mvp/Explainer.md` § Import and Export Definitions: the rationale for kebab-case
