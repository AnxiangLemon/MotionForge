import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';

// Read the index and its blobs, including files unchanged since the last commit.
// A force-added file or a clean working copy must not bypass the check.
const fixed = new Set([
  '.gitignore',
  '.gitattributes',
  'AGENTS.md',
  'README.md',
  '使用指南.md',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  '.agents/skills/motionforge/SKILL.md',
  '.agents/skills/motionforge/agents/openai.yaml',
]);
const source =
  /^(?:src\/[\w.-]+\.ts|templates\/[\w.-]+\.tsx|scripts\/[\w.-]+\.(?:ts|mjs)|tests\/[\w.-]+\.test\.ts)$/;
const showcase = /^showcase\/[\p{L}\p{N}][\p{L}\p{N}._-]*\.(png|gif|mp4)$/u;
const privateName =
  /(?:^|[\/._-])(?:env|local|private|credentials?|secrets?|tokens?|passwords?|auth|sessions?|requests?)(?=[._-])/i;
const signals = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:sk-(?:proj-)?[\w-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|npm_[\w]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/,
  /(?:api[_-]?key|secret|password|passwd|token|authorization|cookie|access[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["'`][^"'`\r\n]+["'`]/i,
  /(?:_authToken|access_token|api_key|password|passwd|token|secret|sig|x-amz-signature)\s*=\s*[\w+./-]{6,}|Bearer\s+[\w.-]{8,}|https?:\/\/[^/\s]+:[^/\s]+@/i,
  /sediment:\/\/|data:[\w+.-]+\/[\w+.-]+;base64,[a-z0-9+/]{60}|runs[\\/]+[\w-]+-\d{14}-[a-f0-9]{6}/i,
];

function inspectText(path, bytes) {
  if (bytes.includes(0)) return '源码中含二进制数据';
  let text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (signals.some((re) => re.test(text))) return '疑似凭据或私有数据';
  // Only the exact platform default and negative-test examples may carry absolute paths.
  if (['src/verify.ts', 'scripts/verify.ts'].includes(path))
    text = text.replace(/[C]:\/Program Files \(x86\)\/Microsoft\/Edge\/Application\/msedge\.exe/g, '');
  if (path === 'tests/plan.test.ts')
    text = text.replace(
      /[C]:\\{2}temp\\{2}demo\.png|[D]:\\{2}例子\\{2}图|\/(?:Users|home)\/test(?=['"])|\\{4}nas\\{2}demo\.png/g,
      '',
    );
  if (/(?:^|[^\w])(?:[a-z]:[\\/]|\/(?:Users|home)\/[^/\s]+|\\{2,4}[\w.-]+\\+[\w.-])/im.test(text))
    return '包含绝对路径';
}

// Stream approved showcase files without buffering a whole movie in memory.
async function inspectMedia(oid, ext) {
  const p = spawn('git', ['cat-file', 'blob', oid], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const header = Buffer.alloc(12);
  let n = 0;
  p.stdout.on('data', (chunk) => {
    if (n < 12) n += chunk.copy(header, n);
  });
  const [code] = await once(p, 'close');
  if (code !== 0) throw Error();
  const signature = {
    png: header.readBigUInt64BE() === 0x89504e470d0a1a0an,
    gif: /^GIF8[79]a/.test(header.toString('latin1')),
    mp4: header.toString('latin1', 4, 8) === 'ftyp',
  };
  if (n < 12 || !signature[ext]) return '展示素材格式与扩展名不符';
}

async function check() {
  const options = { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4 * 1024 * 1024 };
  const index = execFileSync('git', ['ls-files', '--stage', '--full-name', '-z', '--', ':/'], options);
  const entries = new TextDecoder('utf-8', { fatal: true }).decode(index).split('\0').filter(Boolean);
  let failures = 0;
  for (const [i, entry] of entries.entries()) {
    const [mode, oid, stage] = entry.slice(0, entry.indexOf('\t')).split(' ');
    const path = entry.slice(entry.indexOf('\t') + 1);
    const media = showcase.exec(path);
    const allowed =
      fixed.has(path) ||
      ((source.test(path) || media) &&
        !privateName.test(path) &&
        !path.includes('/.') &&
        !path.includes('..') &&
        !signals.some((re) => re.test(path)));
    let problem;
    if (!allowed) problem = '不在公开清单内';
    else if (stage !== '0' || !['100644', '100755'].includes(mode)) problem = '仅允许无冲突的普通文件';
    else if (media) problem = await inspectMedia(oid, media[1]);
    else problem = inspectText(path, execFileSync('git', ['cat-file', 'blob', oid], options));
    if (problem) {
      // Unknown filenames may themselves contain personal identifiers or tokens.
      console.error((allowed ? path : '索引项 ' + (i + 1)) + ' · ' + problem);
      failures++;
    }
  }
  if (failures) process.exitCode = 1;
  else console.log('Git 索引检查通过 · ' + entries.length + ' 个文件。展示素材的画面与声音需另行审查。');
}

check().catch(() => {
  console.error('无法检查 Git 索引，请确认仓库可用且源码为 UTF-8 文本。');
  process.exitCode = 1;
});
