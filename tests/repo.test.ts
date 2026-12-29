import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';

function fixture(t: TestContext) {
  const work = resolve('.work');
  mkdirSync(work, { recursive: true });
  const cwd = mkdtempSync(join(work, 'repo-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Never inherit the outer repository, even when invoked inside a Git hook.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = join(cwd, 'unused-config');
  const opts = { cwd, env, windowsHide: true, encoding: 'utf8' as const };
  const git = (...args: string[]) => execFileSync('git', args, opts).trim();
  git('init', '-q');
  function put(name: string, contents: string | Buffer, stage = true) {
    mkdirSync(dirname(join(cwd, name)), { recursive: true });
    writeFileSync(join(cwd, name), contents);
    if (stage) git('add', '-f', '--', name);
  }
  function check(code: number) {
    const result = spawnSync(process.execPath, [resolve('scripts/check-repo.mjs')], opts);
    assert.equal(result.status, code, result.stderr);
    return result.stderr;
  }
  return { git, put, check };
}

test('仓库检查以暂存内容为准，包括未修改的已跟踪文件，忽略已暂存的删除', (t) => {
  const { git, put, check } = fixture(t);
  const fake = ['sk', 'x'.repeat(28)].join('-');
  put('README.md', fake);
  put('README.md', 'safe', false);
  const blocked = check(1);
  assert.match(blocked, /凭据/);
  assert.ok(!blocked.includes(fake));
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
  check(1);
  git('add', 'README.md');
  put('README.md', fake, false);
  put('src/cli.ts', 'export {};');
  check(0);
  git('rm', '--cached', '-f', 'README.md');
  check(0);
});

test('禁止强加私有目录、个人路径、链接、子模块或伪装成展示文件的文本', (t) => {
  const { git, put, check } = fixture(t);
  put('.gitignore', 'runs/\n');
  put('runs/private-identifier/request.json', '{}');
  put('src/credentials.ts', 'export {};');
  put('src/path.ts', ['C:', 'Users', 'private-identifier', 'file'].join('\\'));
  put('src/example.ts', ['API_KEY', 'private-identifier'].join('='));
  put('showcase/item.png', 'private-identifier');
  put('showcase/nested/item.gif', 'no');
  const oid = git('rev-parse', ':.gitignore');
  git('update-index', '--add', '--cacheinfo', '120000,' + oid + ',src/link.ts');
  git('update-index', '--add', '--cacheinfo', '160000,' + oid + ',src/module.ts');
  const errors = check(1);
  assert.equal(errors.trim().split('\n').length, 8);
  assert.match(errors, /绝对路径/);
  assert.match(errors, /展示素材格式/);
  assert.equal((errors.match(/普通文件/g) ?? []).length, 2);
  assert.ok(!errors.includes('private-identifier'));
});

test('显式选择的单层展示路径可以放置匹配格式的成品', (t) => {
  const { put, check } = fixture(t);
  put('scripts/check-repo.mjs', readFileSync('scripts/check-repo.mjs'));
  put('使用指南.md', '可选展示素材');
  put('showcase/预览.png', Buffer.from('89504e470d0a1a0a0000000d', 'hex'));
  put('showcase/demo.mp4', Buffer.from('000000206674797069736f6d', 'hex'));
  put('showcase/demo-1.gif', 'GIF89a012345');
  check(0);
});
