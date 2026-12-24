# Scripts

Build, validation, and publishing tooling for the blake3 WASM packages. Each task file is a thin
composition root over the logic in `lib/`, except `build_wasm.task.ts`, which holds its own. What a
script does: its task's `summary`, or the module doc of the test or `lib/` file.

- **The npm package's generated files and `package.json`**: edit `lib/npm_package.ts`, never `pkg/`,
  which every build deletes.
- **The release pipeline**: read the module doc of `lib/release.ts`. Its errors say how to recover.
- **An intended size change**: move the ranges in `lib/wasm_size.ts`, and the sizes stated in
  `README.md` § Install and `docs/architecture.md` § Purpose.
- **A new task**: gro's binary runs only the tasks `gro.policy.json` lists, and hands any other to
  the Node gro.

## Conventions

- A task's flags are its exported `Args` schema (fuz_schema), which refuses unknown flags, so a
  misspelled `--wetrun` fails instead of running a dry run
- The test files aren't named `*.test.ts`, which gro would read as a vitest suite; they run with
  `node --test`, and `test_wasm.ts` and `test_npm.js` take the crate or package to test from an
  env var (`CRATE_DIR`, `PKG_DIR`) since `node --test` passes no arguments to a test file
- The validators exit 1 when there's nothing to validate (an unbuilt package, no bench results),
  as on a failure, so a gate never passes by skipping
