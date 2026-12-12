import { meta } from '@fuzdev/fuz_schema/meta.ts';
import * as s from '@fuzdev/fuz_schema/schema.ts';
import { posix_resolve } from '@fuzdev/fuz_util/path.ts';
import { fs } from '@fuzdev/gro/fs.ts';
import { is_fs_error } from '@fuzdev/gro/fs_error.ts';
import { cwd } from '@fuzdev/gro/cwd.ts';
import type { Task } from '@fuzdev/gro/task.ts';
import { TaskError } from '@fuzdev/gro/task_error.ts';

import { patch_npm_package } from './lib/npm_package.ts';

/** @nodocs */
export const Args = s.object({
	_: s.with_default_fn(
		meta(s.array(s.string), {
			description: 'the wasm-pack web target output to patch, like crates/blake3_wasm/pkg'
		}),
		() => []
	)
});
export type Args = s.Infer<typeof Args>;

/** @nodocs */
export const task: Task<Args> = {
	summary: "turn wasm-pack's web target output into the npm package, in place",
	Args,
	run: async ({ task_args, log }) => {
		const [pkg_path, ...rest] = task_args._;
		if (pkg_path === undefined || rest.length > 0) {
			throw new TaskError(
				'pass exactly one package directory: gro task scripts/patch_npm_package.task.ts <pkg-dir>'
			);
		}
		// opened by its own path, so a write grant on the package directory alone reaches it
		const pkg_dir = await fs.open_dir(posix_resolve(cwd(), pkg_path)).catch((error: unknown) => {
			if (is_fs_error(error, 'not_found') || is_fs_error(error, 'not_a_directory')) return null;
			throw error;
		});
		if (pkg_dir === null) {
			throw new TaskError(`no package directory at ${pkg_path}: build it with wasm-pack first`);
		}
		await patch_npm_package({
			pkg_dir,
			project: fs.project.readonly(),
			log: (message) => log.info(`${pkg_path}: ${message}`)
		});
	}
};
