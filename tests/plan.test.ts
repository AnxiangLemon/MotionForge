import assert from 'node:assert/strict';
import test from 'node:test';
import { containsPrivateText, frameCount, ordered, productSchema, subtitles, timeline } from '../src/plan';
const p = productSchema.parse({
  id: 'sample',
  name: '示例应用',
  tagline: '重点一目了然',
  scenes: ['scroll', 'capture', 'ocr', 'pin'].map((id, i) => ({
    id,
    title: '场景 ' + (i + 1),
    headline: ['示例界面', '选择重点'],
    detail: '查看选中的内容。',
    caption: i === 1 ? '把重点标出来' : undefined,
    source: 'assets/' + id + '.png',
  })),
});
test('一到四个场景调整长度，主打镜头优先且不改变原始配置', () => {
  for (let count = 1; count <= 4; count++) {
    const product = { ...p, scenes: p.scenes.slice(0, count) };
    for (const target of product.scenes) {
      const result = ordered(product, target.id);
      const wide = timeline(result, 'wide');
      assert.equal(frameCount(wide), [14, 19, 25, 30][count - 1] * 30);
      assert.equal(wide[1].id, target.id);
      assert.equal(frameCount(timeline(result, 'wide', 2, true)), 360);
      for (const hold of [2, 3, 4]) {
        const tall = timeline(result, 'tall', hold);
        assert.equal(frameCount(tall), 450);
        assert.ok(tall.every((c) => c.id === target.id));
        assert.equal(tall[0].duration, hold * 30);
        assert.equal(tall.at(-1)?.start, 330);
      }
    }
  }
  assert.equal(p.scenes[0].id, 'scroll');
  assert.throws(() => ordered(p, 'unknown'));
});
test('字幕无重叠，支持不同于标题的断句', () => {
  const cuts = timeline(p, 'wide');
  const srt = subtitles(cuts);
  assert.match(srt, /00:00:10,000 --> 00:00:16,000\n把重点标出来/);
  assert.match(srt, /00:00:27,000 --> 00:00:30,000/);
  cuts[1].start = 0;
  assert.throws(() => subtitles(cuts));
});
test('拒绝越界来源、网络路径、发布和重复场景，接受从左上角框选', () => {
  const sample = p.scenes[2];
  const form = (scene: object) =>
    productSchema.safeParse({ ...p, focus: 'ocr', scenes: [{ ...sample, ...scene }] }).success;
  for (const source of ['../src.png', '\\\\nas\\demo.png', 'https://site.xyz/demo.png', 'C:\\temp\\demo.png']) {
    assert.equal(form({ source }), false);
  }
  assert.equal(form({ region: [0, 0, 42, 20] }), true);
  assert.equal(form({ region: [0, -1, 42, 20] }), false);
  assert.equal(form({ region: [0, 0, 0, 20] }), false);
  assert.equal(productSchema.safeParse({ ...p, publish: true }).success, false);
  assert.equal(productSchema.safeParse({ ...p, scenes: [p.scenes[0], p.scenes[0]] }).success, false);
});
test('中文标点后的账号、地址与常见私有路径不可直接打包', () => {
  for (const t of [
    '联系：@ReleaseTeam',
    '联系＠示例',
    '示例：name@example.test',
    'D:\\例子\\图',
    '/Users/test',
    '/home/test',
    '见 https://example.test',
  ]) {
    assert.equal(containsPrivateText(t), true);
  }
  assert.equal(containsPrivateText('把重点标出来'), false);
});
