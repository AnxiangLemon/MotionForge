import { deepEqual, equal, notEqual, ok } from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { test } from 'node:test';
import { createDemo } from '../src/demo';
import { probe } from '../src/media';
import { containsPrivateText, productSchema } from '../src/plan';

test('离线示例在独立目录生成可复用的两组分步画面', (t) => {
  const work = resolve('.work');
  mkdirSync(work, { recursive: true });
  const root = mkdtempSync(join(work, 'demo-test-'));
  const sample = createDemo(root);
  const original = readFileSync(sample, 'utf8');
  const next = createDemo(root);
  notEqual(dirname(sample), dirname(next));
  for (const file of [sample, next]) {
    ok(isAbsolute(file));
    equal(dirname(dirname(file)), join(root, '.work'));
  }
  t.after(() => {
    for (const dir of [dirname(sample), dirname(next)]) {
      for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
      rmdirSync(dir);
    }
    rmdirSync(join(root, '.work'));
    rmdirSync(root);
  });
  equal(readFileSync(sample, 'utf8'), original);
  equal(readFileSync(next, 'utf8'), original);
  equal(containsPrivateText(original), false);
  const product = productSchema.parse(JSON.parse(original));
  equal(product.publish, false);
  deepEqual(
    product.scenes.map((s) => s.id),
    ['today', 'week'],
  );
  const asset = (name: string) => join(dirname(sample), name);
  equal(probe(asset(product.logo!)).codec, 'png');
  for (const scene of product.scenes) {
    equal(scene.effect, 'steps');
    const frames = [scene.source, ...scene.layers].map(asset);
    equal(new Set(frames.map((file) => readFileSync(file).toString('base64'))).size, 4);
    for (const file of frames) {
      const { width, height, codec, frames } = probe(file);
      deepEqual({ width, height, codec, frames }, { width: 1200, height: 880, codec: 'png', frames: 1 });
    }
  }
});
