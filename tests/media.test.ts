import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { gifFromVideo, normalize, probe, verifyMedia } from '../src/media';

const root = resolve('.work/media-test');
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, 'run-'));
const file = (name: string) => join(dir, name);
const source = file('带声音 & 标记.mp4');
const video = { kind: 'video', width: 320, height: 180 } as const;
const ffmpeg = (...args: string[]) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', windowsHide: true });

before(() => {
  // 音频比视频长，裁剪上界须依据画面判断。
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=320x180:r=30:d=5',
    '-f',
    'lavfi',
    '-i',
    'sine=d=6',
    '-metadata',
    'comment=PRIVATE_TEST_COMMENT',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-c:a',
    'aac',
    source,
  );
});

after(() => {
  for (const name of readdirSync(dir)) unlinkSync(file(name));
  rmdirSync(dir);
});

test('按画面时长读取，旋转后裁剪，删除音轨及来源信息', () => {
  assert.deepEqual(probe(source), {
    width: 320,
    height: 180,
    duration: 5,
    fps: 30,
    frames: 150,
    codec: 'h264',
    audio: true,
  });
  assert.throws(() => verifyMedia(source, video), /音轨/);
  const mov = file('portrait.mov');
  const clean = file('clean.mp4');
  ffmpeg('-display_rotation', '90', '-i', source, '-c', 'copy', mov);
  assert.equal(probe(mov).width, 180);
  normalize(mov, clean, { start: 2.25, end: 4.25 });
  const spec = { ...video, width: 180, height: 320, duration: 2 };
  assert.equal(verifyMedia(clean, spec).frames, 60);
  const bytes = readFileSync(clean);
  assert.equal(bytes.includes('PRIVATE_TEST_COMMENT'), false);
  assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'));
  assert.throws(() => verifyMedia(clean, { ...spec, duration: 2.05 }), /时长/);
  assert.throws(() => verifyMedia(clean, video), /尺寸/);
  const truncated = file('truncated.mp4');
  writeFileSync(truncated, bytes.subarray(0, Math.floor(bytes.length * 0.85)));
  assert.throws(() => verifyMedia(truncated, spec));
});

test('单张 JPG、WebP、PNG 可转为封面，奇数像素静帧视频补齐偶数边', () => {
  for (const ext of ['jpg', 'webp', 'png']) {
    const input = file('single.' + ext);
    const output = file('converted.png');
    ffmpeg('-i', source, '-vf', 'format=rgb24,crop=317:177', '-frames:v', '1', input);
    assert.equal(probe(input).frames, 1);
    normalize(input, output);
    verifyMedia(output, { kind: 'cover', width: 317, height: 177 });
  }
  const output = file('still.mp4');
  normalize(file('converted.png'), output, { end: 0.7 });
  assert.equal(verifyMedia(output, { ...video, width: 318, height: 178, duration: 0.7 }).frames, 21);
});

test('按 JPEG 的 EXIF 方向换算显示尺寸，并在输出中去掉帧级 EXIF', () => {
  const input = file('rotated.jpg');
  const output = file('rotated.png');
  ffmpeg('-i', source, '-frames:v', '1', input);
  const jpg = readFileSync(input);
  // APP1 Exif，Orientation = 6（顺时针 90 度）。
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  writeFileSync(input, Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]));
  assert.equal(probe(input).width, 180);
  normalize(input, output);
  verifyMedia(output, { kind: 'cover', width: 180, height: 320 });
  assert.equal(readFileSync(output).includes('eXIf'), false);
});

test('小数时长 GIF 可补尾，首尾一致，仅接受无限循环，支持回转视频与尾帧提取', () => {
  const gif = file('loop.gif');
  const spec = { kind: 'gif', width: 800, height: 450, duration: 5.13 } as const;
  gifFromVideo(source, gif, 0.25, spec.duration);
  const info = verifyMedia(gif, spec);
  assert.equal(info.frames, 77);
  assert.equal(info.duration, spec.duration);
  const hashes = ffmpeg(
    '-i',
    gif,
    '-vf',
    "select='eq(n,0)+eq(n,76)'",
    '-fps_mode',
    'passthrough',
    '-f',
    'framemd5',
    '-',
  )
    .split(/\r?\n/)
    .filter((line) => line.startsWith('0,'))
    .map((line) => line.split(',').at(-1));
  assert.equal(hashes.length, 2);
  assert.equal(hashes[0], hashes[1]);
  const clip = file('excerpt.mp4');
  normalize(gif, clip, { start: 1.13, end: 2.13 });
  assert.equal(verifyMedia(clip, { ...video, width: 800, height: 450, duration: 1 }).frames, 30);
  const last = file('last.png');
  normalize(gif, last, { start: 5.12 });
  verifyMedia(last, { kind: 'cover', width: 800, height: 450 });
  const finite = file('finite.gif');
  ffmpeg('-i', gif, '-c', 'copy', '-loop', '1', finite);
  assert.throws(() => verifyMedia(finite, spec), /无限循环/);
});

test('拒绝网络、错误输入、越界及原地覆盖，并保留已有文件', () => {
  const invalid = file('damaged.png');
  writeFileSync(invalid, 'invalid');
  const before = readFileSync(source);
  assert.throws(() => probe('https://example.invalid/file.mp4'), /本地/);
  assert.throws(() => probe('//server/file.mp4'), /本地/);
  assert.throws(() => normalize(invalid, source));
  assert.throws(() => normalize(source, source), /覆盖/);
  for (const options of [{ start: -1 }, { start: 1, end: 1 }, { end: 5.1 }, { start: NaN }]) {
    assert.throws(() => normalize(source, source, options), /裁剪/);
  }
  assert.throws(() => gifFromVideo(source, file('bad.gif'), 0, 8.1), /时长/);
  assert.throws(() => gifFromVideo(source, file('bad.gif'), 1.5, 5), /超过一秒/);
  assert.deepEqual(readFileSync(source), before);
});
