import * as esbuild from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { entryPoints, pages } from '../exhibits.config.mjs';

export { entryPoints, pages };

export function bundleOptions(outdir, minify = false) {
  return {
    entryPoints,
    outdir,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    loader: { '.woff2': 'file', '.fbx': 'binary', '.hdr': 'binary' },
    assetNames: 'assets/[name]-[hash]',
    minify,
    logLevel: 'info',
  };
}

export async function copyPage(outdir) {
  await mkdir(outdir, { recursive: true });
  await Promise.all(pages.map(page => copyFile(join('pages', page), join(outdir, page))));
}

export async function buildProduction() {
  await copyPage('dist');
  await mkdir('dist/licenses', { recursive: true });
  for (const [name, directory] of [
    ['three', 'three'],
    ['barlow-condensed', '@fontsource/barlow-condensed'],
    ['instrument-serif', '@fontsource/instrument-serif'],
  ]) {
    await copyFile('node_modules/' + directory + '/LICENSE', 'dist/licenses/' + name + '.txt');
  }
  await esbuild.build(bundleOptions('dist', true));
}
