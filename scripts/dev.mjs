import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const ctx = await esbuild.context({
  entryPoints: [path.join(root, 'src/renderer/js/main.jsx')],
  outfile: path.join(root, 'src/renderer/dist/app.js'),
  bundle: true,
  format: 'iife',
  target: ['chrome124'],
  jsx: 'automatic',
  minify: false,
  sourcemap: 'inline',
  loader: { '.js': 'jsx' },
  define: { 'process.env.NODE_ENV': '"development"' },
  logLevel: 'info',
});
await ctx.rebuild();
await ctx.watch();

const electron = path.join(root, 'node_modules/electron/dist/electron.exe');
const env = { ...process.env, PINESQL_DEVTOOLS: '1' };
// 某些 IDE 终端会注入 ELECTRON_RUN_AS_NODE，导致 Electron 以纯 Node 模式启动
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
const child = spawn(electron, ['.', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env,
});
child.on('exit', async () => {
  await ctx.dispose();
  process.exit(0);
});
