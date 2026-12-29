import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('Agent 可按结构化结果导入和规划，错误也能解析', (t) => {
  const work = resolve('.work');
  mkdirSync(work, { recursive: true });
  const cwd = mkdtempSync(join(work, 'cli-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const opts = { cwd, windowsHide: true, encoding: 'utf8' as const };
  const run = (cmd: string[], code = 0) => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', resolve('src/cli.ts'), ...cmd, '--json'], opts);
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(r.stdout);
  };
  const schema = run(['schema']);
  assert.ok(schema.required.includes('scenes'));
  assert.ok(schema.properties.scenes.maxItems === 4);
  const file = '第一张 画面.png';
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=teal:s=64x64', '-frames:v', '1', file],
    opts,
  );
  const draft = run(['init', file, '--name', '演示']);
  assert.equal(draft.status, 'ready');
  assert.equal(JSON.parse(readFileSync(draft.config, 'utf8')).name, '演示');
  const plan = run(['plan', draft.config, '--only', 'tall,cover']);
  assert.deepEqual(plan.targets, ['tall', 'cover']);
  assert.equal(plan.focus, 'scene-1');
  const fail = run(['make', '--name', '缺少输入'], 1);
  assert.equal(fail.status, 'error');
  assert.ok(fail.error);
});
