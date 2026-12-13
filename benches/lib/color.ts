/**
 * ANSI styling for the bench reports, over fuz_util's `StyleText`, and the runtime colors
 * for bar charts. It reaches no runtime API, so gro's binary loads it with the bench tasks,
 * which decide coloring by gro's `stdout.colors`.
 */

import { style_text_ansi, type StyleName, type StyleText } from '@fuzdev/fuz_util/print.ts';

/** Leaves text plain. */
export const style_none: StyleText = (_format, text) => text;

/**
 * The styler for output that's colored or not, as the caller decided,
 * like gro's `stdout.colors`.
 */
export const create_styler = (colors: boolean): StyleText =>
	colors ? style_text_ansi : style_none;

/** Fixed runtime → style mapping for bar charts. */
const RUNTIME_FORMATS: Record<string, StyleName> = {
	Bun: 'yellow',
	Deno: 'cyan',
	'Node.js': 'green',
	Wasmtime: 'magenta'
};

const FALLBACK: Array<StyleName> = ['cyan', 'green', 'yellow', 'magenta'];

/** Get the style for a runtime by name (or index fallback). */
export const runtime_format = (name: string, index = 0): StyleName =>
	RUNTIME_FORMATS[name] ?? FALLBACK[index % FALLBACK.length]!;
