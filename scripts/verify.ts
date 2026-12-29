import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { ensureBrowser } from '@remotion/renderer';
import { hashFile } from '../src/source';
import type { ReviewData } from '../src/review';
import { frameCount, subtitles } from '../src/plan';
import { verifyMedia } from '../src/media';

async function verify(dir: string) {
  const root = join(dir, 'release');
  const review = join(dir, 'review');
  const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  const data: ReviewData & { soundtrack?: boolean } = json(join(review, 'manifest.json'));
  const qc = json(join(review, 'qc.json'));
  assert.equal(data.status, 'complete');
  assert.equal(qc.status, 'complete');
  assert.equal(data.files.length, qc.files.length);
  const actual = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .sort();
  assert.deepEqual(actual, data.files.map((f) => join(root, f.path)).sort());
  for (const f of data.files) {
    const path = join(root, f.path);
    const check = qc.files.find((entry: { path: string }) => entry.path === f.path);
    assert.ok(check.passed);
    assert.equal(check.sha256, hashFile(path));
    if (f.kind === 'copy' || f.kind === 'subtitle') {
      const text = readFileSync(path, 'utf8');
      assert.equal(text, f.text);
      if (f.kind === 'subtitle')
        assert.equal(text, subtitles(json(join(dir, 'edit', f.layout + '.json')).cuts));
    } else {
      const duration =
        f.kind === 'video' ? frameCount(json(join(dir, 'edit', f.layout + '.json')).cuts) / 30 : f.duration;
      verifyMedia(path, {
        kind: f.kind,
        width: f.width!,
        height: f.height!,
        duration,
        audio: f.kind === 'video' && data.soundtrack === true,
      });
    }
  }
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const browser =
    process.env.MOTIONFORGE_PREVIEW_BROWSER ?? (existsSync(edge) ? edge : process.env.MOTIONFORGE_BROWSER);
  const status = await ensureBrowser({ browserExecutable: browser ?? null });
  if (!('path' in status)) throw Error('预览检查需要本地浏览器');
  const b = await chromium.launch({ executablePath: status.path, headless: true });
  try {
    const page = await b.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(pathToFileURL(join(review, 'index.html')).href);
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 860 });
      const result = await page.evaluate(async () => {
        const images = Array.from(document.images);
        await Promise.all(
          images.map((i) => {
            i.loading = 'eager';
            return i.decode();
          }),
        );
        return { images: images.length, overflow: document.documentElement.scrollWidth > window.innerWidth };
      });
      assert.equal(result.overflow, false);
      assert.equal(result.images, data.files.filter((f) => ['gif', 'cover'].includes(f.kind)).length);
    }
    const n = data.files.filter((f) => f.kind === 'video').length;
    assert.equal(await page.locator('video').count(), n);
    if (n) {
      if (n === 2) await page.locator('#sync').click();
      else await page.locator('video').evaluate((v) => (v as HTMLVideoElement).play());
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('video')).every(
            (v) => v.currentTime > 0.1 && !v.error && v.videoWidth > 0,
          ),
        null,
        { timeout: 15000 },
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
  console.log('复验通过 · ' + data.files.length + ' 个文件，含横竖屏预览布局与媒体可用性检查');
}
if (!process.argv[2]) throw Error('请指定 runs/<任务编号>');
await verify(resolve(process.argv[2]));
