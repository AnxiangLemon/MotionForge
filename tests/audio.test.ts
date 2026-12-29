import assert from 'node:assert/strict';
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
import { verifyMedia } from '../src/media';

const root = resolve('.work/audio-test');
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, 'run-'));
const source = join(dir, 'source.mp4');
const video = { kind: 'video', width: 160, height: 90, duration: 1 } as const;
const sound = { ...video, audio: true };
const options = { encoding: 'utf8', windowsHide: true } as const;
const ffmpeg = (...args: string[]) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-n', ...args], options);

before(() => {
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=160x90:r=30:d=1',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=d=1:r=48000:a=0.01:seed=42',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-ac',
    '2',
    '-c:a',
    'aac',
    source,
  );
});

after(() => {
  for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
  rmdirSync(dir);
});

function variant(name: string, ...args: string[]) {
  const file = join(dir, name + '.mp4');
  ffmpeg('-i', source, '-c:v', 'copy', ...args, file);
  return file;
}

test('有声验收只对明确指定的 MP4 生效，静音批次和图片仍拒绝音轨', () => {
  assert.equal(verifyMedia(source, sound).audio, true);
  assert.throws(() => verifyMedia(source, video), /静音/);
  for (const kind of ['gif', 'cover'] as const)
    assert.throws(() => verifyMedia(source, { ...sound, kind }), /静音/);
  const silent = variant('silent', '-an');
  assert.equal(verifyMedia(silent, video).audio, false);
  assert.throws(() => verifyMedia(silent, sound), /一条音轨/);
});

test('有声验收检查轨道数、编码、声道、采样率、时长及起点', () => {
  const duplicate = variant('duplicate', '-map', '0:v', '-map', '0:a', '-map', '0:a', '-c:a', 'copy');
  assert.throws(() => verifyMedia(duplicate, sound), /一条音轨/);
  assert.throws(() => verifyMedia(variant('mp3', '-c:a', 'libmp3lame'), sound), /AAC/);
  assert.throws(() => verifyMedia(variant('mono', '-ac', '1'), sound), /立体声/);
  assert.throws(() => verifyMedia(variant('rate', '-ar', '44100'), sound), /48000/);
  assert.throws(() => verifyMedia(variant('short', '-af', 'atrim=end=0.6'), sound), /时长/);
  assert.throws(() => verifyMedia(variant('delay', '-af', 'asetpts=PTS+0.22/TB'), sound), /起止/);
});

test('有声验收解码整条音轨，拒绝中途损坏的 AAC 数据包', () => {
  const { packets } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_packets',
        '-show_entries',
        'packet=pos,size',
        '-of',
        'json',
        source,
      ],
      options,
    ),
  );
  const packet = packets[Math.floor(packets.length / 2)];
  const start = Number(packet.pos);
  const damaged = join(dir, 'damaged.mp4');
  writeFileSync(damaged, readFileSync(source).fill(0, start, start + Number(packet.size)));
  assert.throws(() => verifyMedia(damaged, sound), /ffmpeg/);
});
