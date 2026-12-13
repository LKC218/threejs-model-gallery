import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

/**
 * 写入离线单文件 HTML 内的自解压启动壳。
 * 供 capture 脚本内联，保持各展台在 file:// 断网环境下零依赖运行。
 */
export async function startOffline(encodedScript) {
  const status = document.getElementById('status');
  if (typeof DecompressionStream !== 'function') {
    if (status) status.textContent = '请使用支持本地解压的新版 Chrome 或 Edge 打开展台。';
    return;
  }
  try {
    const bytes = Uint8Array.from(atob(encodedScript), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const script = document.createElement('script');
    script.textContent = await new Response(stream).text();
    document.body.append(script);
  } catch (error) {
    if (status) status.textContent = '展台数据解压失败，请重新获取完整的 HTML 文件。';
    console.error(error);
  }
}

/**
 * 将 HTML 模板与 esbuild 单文件输出（CSS + gzip JS + 许可证声明）组装为可离线双击打开的 HTML 字符串。
 */
export async function assemblePortableHtml({
  templatePath,
  bundleName,
  inlineCss,
  scriptBytes,
  licensePaths = ['node_modules/three/LICENSE'],
}) {
  const [template, ...licenses] = await Promise.all([
    readFile(templatePath, 'utf8'),
    ...licensePaths.map(p => readFile(p, 'utf8')),
  ]);
  const compressedScript = gzipSync(scriptBytes, { level: 9 }).toString('base64');

  return template
    .replace(`<link rel="stylesheet" href="./${bundleName}.css">`, () => '<style>' + inlineCss + '</style>')
    .replace(
      `<script type="module" src="./${bundleName}.js"></script>`,
      () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`,
    )
    .replace('</html>', () => '<!--\n' + licenses.join('\n') + '\n-->\n</html>');
}
