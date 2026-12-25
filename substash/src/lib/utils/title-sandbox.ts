import vm from "node:vm";
import { PARAM_NAMES, type TitleFn } from "./media-title";

const TIMEOUT_MS = 100;

let cached: { code: string; fn: TitleFn | null } | null = null;

/** Server-side counterpart of buildFn: the script can't reach process, require or timers */
export function buildSandboxedFn(code: string): TitleFn | null {
  if (cached?.code !== code) cached = { code, fn: compile(code) };
  return cached.fn;
}

function compile(code: string): TitleFn | null {
  // import() rejects with an error from outside the sandbox, which leads back to process
  if (/\bimport\b/.test(code)) return null;

  for (const body of [`return (${code})`, code]) {
    const context = vm.createContext(vm.constants.DONT_CONTEXTIFY, {
      codeGeneration: { strings: false, wasm: false },
      microtaskMode: "afterEvaluate",
    });
    // Only strings cross the boundary; a shared object would expose its constructor
    const run = (source: string): unknown =>
      vm.runInContext(source, context, { timeout: TIMEOUT_MS });
    try {
      run(
        `globalThis.run = (args) => JSON.stringify((function (${PARAM_NAMES.join()}) {${body}\n})(...JSON.parse(args)));0`,
      );
    } catch {
      continue;
    }
    return (...args) => {
      const start = performance.now();
      try {
        const out = run(`run(${JSON.stringify(JSON.stringify(args))})`);
        return typeof out === "string" ? JSON.parse(out) : null;
      } finally {
        // Stop after one timeout, or a feed page would block for 100 ms per item
        if (performance.now() - start >= TIMEOUT_MS)
          cached = { code, fn: null };
      }
    };
  }
  return null;
}
