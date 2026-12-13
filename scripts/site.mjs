import * as esbuild from 'esbuild';
import { watch } from 'node:fs/promises';
import { buildProduction, bundleOptions, copyPage, pages } from './build.mjs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const {
  positionals: [mode = 'dev'],
  values: { port },
} = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string', default: '5173' } },
});
if (mode === 'build') {
  await buildProduction();
} else {
  const outdir = mode === 'dev' ? '.codex-tmp/dev' : 'dist';
  const ctx = await esbuild.context(
    mode === 'preview' ? { stdin: { contents: '', sourcefile: 'preview' }, write: false } : bundleOptions(outdir),
  );
  if (mode === 'dev') {
    await copyPage(outdir);
    await ctx.watch();
    for (const page of pages) {
      (async () => {
        for await (const event of watch('pages/' + page)) await copyPage(outdir);
      })().catch(console.error);
    }
  }
  const addr = await ctx.serve({ servedir: resolve(outdir), host: '127.0.0.1', port: Number(port) });
  console.log('展台已启动 http://127.0.0.1:' + addr.port);
}
