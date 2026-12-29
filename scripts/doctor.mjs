// Works before npm ci. Never launches a browser, downloads a binary or reads user config.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

let ok = true;
function check(pass, name, hint) {
  console.log((pass ? '✓ ' : '× ') + name + (pass ? '' : '  ' + hint));
  if (!pass) ok = false;
}
function output(tool, ...args) {
  const r = spawnSync(tool, ['-hide_banner', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 12000,
  });
  return r.status === 0 ? r.stdout + r.stderr : '';
}
check(
  Number(process.versions.node.split('.')[0]) >= 22,
  'Node.js ' + process.versions.node,
  '请安装 Node.js 22 或更新版本',
);
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const ready = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).every(([name, version]) => {
  const file = join('node_modules', name, 'package.json');
  return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).version === version;
});
check(ready, '项目依赖', '请在项目根目录运行 npm ci');
check(
  output('ffprobe', '-version').includes('ffprobe version'),
  'ffprobe',
  '请安装 FFmpeg 完整版并加入 PATH',
);
const encoders = output('ffmpeg', '-encoders');
check(/\blibx264\b/.test(encoders), 'FFmpeg H.264 编码', '请安装包含 libx264 的 FFmpeg');
check(
  output('ffmpeg', '-h', 'filter=scale').includes('reset_sar'),
  'GIF 缩放支持',
  '请更新 FFmpeg，scale 滤镜需要 reset_sar',
);
for (const key of ['MOTIONFORGE_BROWSER', 'MOTIONFORGE_PREVIEW_BROWSER']) {
  const path = process.env[key];
  if (path)
    check(
      statSync(path, { throwIfNoEntry: false })?.isFile() === true,
      key,
      '请指定有效的浏览器可执行文件，或移除该变量',
    );
}
if (!process.env.MOTIONFORGE_BROWSER)
  console.log('首次渲染可能需要下载 Remotion 浏览器。离线可设置 MOTIONFORGE_BROWSER。');
console.log('中文排版建议安装 Noto Sans SC、微软雅黑或苹方。');
if (!ok) process.exitCode = 1;
