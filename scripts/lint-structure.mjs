import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { exhibits, extraPages, pages } from '../exhibits.config.mjs';

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

// 1. 仓库根目录允许项白名单检查
const ALLOWED_ROOT_ENTRIES = new Set([
  '.agents',
  '.codex-tmp',
  '.git',
  '.gitignore',
  'AGENTS.md',
  'README.md',
  'dist',
  'docs',
  'exhibits.config.mjs',
  'node_modules',
  'package-lock.json',
  'package.json',
  'pages',
  'playwright-report',
  'playwright.config.js',
  'scripts',
  'src',
  'test-results',
  'tests',
  '交付',
]);

for (const entry of readdirSync('.')) {
  if (!ALLOWED_ROOT_ENTRIES.has(entry)) {
    fail(`根目录存在未登记的文件或目录: ${entry}（请归入 pages/、src/exhibits/、scripts/、docs/ 或 .codex-tmp/）`);
  }
}

// 2. exhibits.config.mjs 与 pages/、src/exhibits/ 一致性检查
const registeredSlugs = new Set(exhibits.map(e => e.slug));
const registeredPages = new Set(pages);

if (!existsSync('pages')) {
  fail('缺少 pages/ 目录');
} else {
  for (const page of pages) {
    const p = join('pages', page);
    if (!existsSync(p)) fail(`exhibits.config.mjs 登记的页面不存在: ${p}`);
  }
  for (const file of readdirSync('pages')) {
    if (!file.endsWith('.html')) {
      fail(`pages/ 目录仅允许放置 .html 文件，发现: pages/${file}`);
    } else if (!registeredPages.has(file)) {
      fail(`pages/${file} 未在 exhibits.config.mjs 中登记`);
    }
  }
}

for (const exhibit of exhibits) {
  if (!existsSync(exhibit.srcDir)) {
    fail(`展台 ${exhibit.slug} 缺少源码目录: ${exhibit.srcDir}`);
  }
  if (!existsSync(exhibit.entryJs)) {
    fail(`展台 ${exhibit.slug} 缺少入口脚本: ${exhibit.entryJs}`);
  }
  const htmlText = existsSync(join('pages', exhibit.html))
    ? readFileSync(join('pages', exhibit.html), 'utf8')
    : '';
  const expectedJsRef = `./${exhibit.bundleName}.js`;
  if (htmlText && !htmlText.includes(expectedJsRef)) {
    fail(`pages/${exhibit.html} 未引用预期的打包入口 ${expectedJsRef}`);
  }
  for (const dir of exhibit.deliverables || []) {
    if (!existsSync(dir)) {
      fail(`展台 ${exhibit.slug} 登记的交付目录不存在: ${dir}`);
    }
  }
  for (const doc of exhibit.docs || []) {
    if (!existsSync(doc)) {
      fail(`展台 ${exhibit.slug} 登记的说明文档不存在: ${doc}`);
    }
  }
}

// 3. src/ 层级约束与跨展台耦合检查
const ALLOWED_SRC_DIRS = new Set(['exhibits', 'shared']);
for (const entry of readdirSync('src')) {
  const full = join('src', entry);
  if (!statSync(full).isDirectory() || !ALLOWED_SRC_DIRS.has(entry)) {
    fail(`src/ 根目录仅允许 exhibits/ 与 shared/，发现: src/${entry}`);
  }
}

if (existsSync('src/exhibits')) {
  for (const dir of readdirSync('src/exhibits')) {
    const full = join('src/exhibits', dir);
    if (!statSync(full).isDirectory()) {
      fail(`src/exhibits/ 仅允许展台目录，发现文件: src/exhibits/${dir}`);
      continue;
    }
    if (!registeredSlugs.has(dir)) {
      fail(`src/exhibits/${dir} 未在 exhibits.config.mjs 中登记`);
    }
  }
}

function collectJsFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectJsFiles(full, out);
    else if (/\.(js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
for (const slug of registeredSlugs) {
  const dir = join('src/exhibits', slug);
  for (const file of collectJsFiles(dir)) {
    const code = readFileSync(file, 'utf8');
    const filePosix = file.replace(/\\/g, '/');
    const fileDir = posix.dirname(filePosix);
    for (const match of code.matchAll(importRe)) {
      const spec = match[1] || match[2];
      if (!spec || !spec.startsWith('.')) continue;
      const resolved = posix.normalize(posix.join(fileDir, spec));
      const m = resolved.match(/^src\/exhibits\/([^/]+)\//);
      if (m && m[1] !== slug) {
        fail(`禁止跨展台直接引用: ${filePosix} 引用了 ${resolved}`);
      }
    }
  }
}

for (const file of collectJsFiles('src/shared')) {
  const code = readFileSync(file, 'utf8');
  const filePosix = file.replace(/\\/g, '/');
  const fileDir = posix.dirname(filePosix);
  for (const match of code.matchAll(importRe)) {
    const spec = match[1] || match[2];
    if (!spec || !spec.startsWith('.')) continue;
    const resolved = posix.normalize(posix.join(fileDir, spec));
    if (resolved.startsWith('src/exhibits/')) {
      fail(`禁止公共层反向依赖展台: ${filePosix} 引用了 ${resolved}`);
    }
  }
}

// 4. scripts/ 分类约束检查
const ALLOWED_SCRIPT_ROOT_FILES = new Set(['build.mjs', 'check.mjs', 'lint-structure.mjs', 'site.mjs']);
const ALLOWED_SCRIPT_SUBDIRS = new Set(['capture', 'verify', 'export', 'lib']);
for (const entry of readdirSync('scripts')) {
  const full = join('scripts', entry);
  if (statSync(full).isDirectory()) {
    if (!ALLOWED_SCRIPT_SUBDIRS.has(entry)) {
      fail(`scripts/ 存在未规范的子目录: scripts/${entry}`);
    }
  } else if (!ALLOWED_SCRIPT_ROOT_FILES.has(entry)) {
    fail(`scripts/ 根目录存在未分类脚本: scripts/${entry}（请放入 capture/、verify/、export/ 或 lib/）`);
  }
}

// 5. docs/ 分类约束检查
const ALLOWED_DOCS_ROOT_FILES = new Set(['apps-code-map.md', '建模依据与验收记录.md']);
const ALLOWED_DOCS_SUBDIRS = new Set(['standards', 'plans', '参考图', '模块说明', '项目开发经验', '验收截图']);
for (const entry of readdirSync('docs')) {
  const full = join('docs', entry);
  if (statSync(full).isDirectory()) {
    if (!ALLOWED_DOCS_SUBDIRS.has(entry)) {
      fail(`docs/ 存在未规范的子目录: docs/${entry}`);
    }
  } else if (!ALLOWED_DOCS_ROOT_FILES.has(entry)) {
    fail(`docs/ 根目录存在未分类文档: docs/${entry}（计划请放入 docs/plans/，规范请放入 docs/standards/）`);
  }
}

if (existsSync('docs/验收截图')) {
  for (const entry of readdirSync('docs/验收截图')) {
    const full = join('docs/验收截图', entry);
    if (!statSync(full).isDirectory()) {
      fail(`docs/验收截图/ 根目录禁止散放图片，请归入展台子目录: docs/验收截图/${entry}`);
    }
  }
}

// 6. 检查 gallery.html 是否包含全部非 extraPages 的展台入口
const galleryPath = join('pages', extraPages[0]);
if (existsSync(galleryPath)) {
  const galleryHtml = readFileSync(galleryPath, 'utf8');
  for (const exhibit of exhibits) {
    if (!galleryHtml.includes(`./${exhibit.html}`)) {
      warn(`pages/gallery.html 尚未包含展台入口 ./${exhibit.html}`);
    }
  }
}

if (warnings.length) {
  console.warn('结构提醒:');
  for (const w of warnings) console.warn('  - ' + w);
}

if (errors.length) {
  console.error('\n项目结构检查未通过:');
  for (const e of errors) console.error('  ✗ ' + e);
  process.exit(1);
}

console.log(`项目结构检查通过：共登记 ${exhibits.length} 个展台、${pages.length} 个页面入口，零违规项。`);
