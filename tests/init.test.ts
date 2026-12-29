import { deepEqual, equal, match, notEqual, ok, throws } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { initProduct } from '../src/init';
import { productSchema } from '../src/plan';

const scratch = resolve('.work/init-test');
mkdirSync(scratch, { recursive: true });

function fixture(t: TestContext) {
  const root = mkdtempSync(join(scratch, 'project-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, '素材');
  mkdirSync(source);
  return { root, source };
}

function media(path: string) {
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=orange:s=160x96:d=0.25',
      ...(/\.(mp4|mov|gif)$/i.test(path) ? [] : ['-frames:v', '1']),
      path,
    ],
    { windowsHide: true },
  );
}

test('按自然顺序导入一级目录，保留源文件，配置不含文件名或原路径', (t) => {
  const { root, source } = fixture(t);
  const image = join(source, '私密10.PNG'),
    video = join(source, '私密2.mp4');
  media(image);
  media(video);
  const originals = [readFileSync(video), readFileSync(image)];
  mkdirSync(join(source, 'nested'));
  writeFileSync(join(source, 'nested', 'bad.png'), 'not a PNG');
  writeFileSync(join(source, 'script.exe'), 'not a media file');
  const config = initProduct(source, '小影集', root);
  ok(isAbsolute(config));
  const raw = readFileSync(config, 'utf8');
  ok(!raw.includes('私密') && !raw.includes('素材/') && !raw.includes(root));
  const data = productSchema.parse(JSON.parse(raw));
  match(data.id, /^[a-z][a-z0-9-]{0,39}$/);
  equal(data.focus, 'scene-1');
  equal(data.scenes.length, 2);
  equal(data.scenes[0].source, 'assets/01.mp4');
  equal(data.scenes[1].source, 'assets/02.png');
  for (const i of [0, 1]) {
    deepEqual(readFileSync(join(dirname(config), data.scenes[i].source)), originals[i]);
    deepEqual(readFileSync([video, image][i]), originals[i]);
  }
});

test('指定单文件只取该文件，重做会分开存放', (t) => {
  const { root, source } = fixture(t);
  const file = join(source, 'input.jpg');
  media(file);
  writeFileSync(join(source, 'broken.png'), 'broken');
  const first = initProduct(file, 'Studio 12', root);
  const second = initProduct(file, 'Studio 12', root);
  notEqual(first, second);
  for (const config of [first, second]) {
    deepEqual(readdirSync(join(dirname(config), 'assets')), ['01.jpg']);
    match(JSON.parse(readFileSync(config, 'utf8')).id, /^studio-12-/);
  }
});

test('四个镜头可混用 WebP、GIF、MOV 和 JPEG', (t) => {
  const { root, source } = fixture(t);
  const files = ['01.webp', '02.gif', '03.mov', '04.jpeg'];
  for (const file of files) media(join(source, file));
  const config = initProduct(source, 'A'.repeat(24), root);
  const data = productSchema.parse(JSON.parse(readFileSync(config, 'utf8')));
  deepEqual(
    data.scenes.map((scene) => scene.source),
    files.map((file) => 'assets/' + file),
  );
  deepEqual(
    data.scenes.map((scene) => scene.headline[1]),
    ['界面展示', '动态演示', '动态演示', '界面展示'],
  );
});

test('坏媒体、可执行文件、外部路径和过多镜头不会创建项目', (t) => {
  const { root, source } = fixture(t);
  const exe = join(source, 'demo.exe');
  writeFileSync(exe, 'disabled');
  const create = (file: string) => initProduct(file, '样例', root);
  throws(() => create(exe), /仅支持/);
  throws(() => create(source), /没有可导入/);
  throws(() => create('//server/share/abc.jpg'), /本地文件/);
  throws(() => create('https://example.invalid/demo.png'), /本地文件/);
  throws(() => initProduct(exe, 'a'.repeat(25), root), /产品名称/);
  throws(() => initProduct(exe, 'demo@example.invalid', root), /产品名称/);
  writeFileSync(join(source, 'bad.mp4'), 'broken');
  throws(() => create(source), /ffprobe|画面/);
  for (let i = 0; i < 4; i++) writeFileSync(join(source, i + '.png'), 'broken');
  throws(() => create(source), /超过 4/);
  equal(existsSync(join(root, 'products')), false);
});

test('在读取媒体或写入项目目录前拒绝目录联接', (t) => {
  const { root, source } = fixture(t);
  media(join(source, 'ok.png'));
  const link = join(root, 'products');
  symlinkSync(source, link, 'junction');
  throws(() => initProduct(link, '样例', root), /目录联接/);
  throws(() => initProduct(join(link, 'ok.png'), '样例', root), /目录联接/);
  throws(() => initProduct(source, '样例', root), /目录联接/);
  deepEqual(readdirSync(source), ['ok.png']);
});
