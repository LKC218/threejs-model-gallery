import { spawnSync } from 'node:child_process';

const checks = [
  ['项目结构与规范体检', ['scripts/lint-structure.mjs']],
  ['几何与动画检查', ['--test', 'tests/unit/*.test.js']],
  ['生产构建', ['scripts/site.mjs', 'build']],
  ['桌面与手机浏览器检查', ['node_modules/@playwright/test/cli.js', 'test']],
];
for (const [name, args] of checks) {
  console.log('\n' + name);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
