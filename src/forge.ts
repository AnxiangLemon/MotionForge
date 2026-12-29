import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { containsPrivateText, copyFor, frameCount, ordered, productSchema, subtitles, timeline } from './plan';
import type { Cut, Film, Layout, ScreenProduct } from './plan';
import { digest, hashFile, ingest, PrivacyBlock, requirePublic } from './source';
import { gifFromVideo, verifyMedia, type MediaInfo } from './media';
import { reviewPage, type ReviewData } from './review';
import { openRenderer } from './render';

export const targets = ['wide', 'tall', 'gif', 'cover', 'subtitle', 'copy'] as const;
type Target = (typeof targets)[number];
type FileRecord = ReviewData['files'][number] & {
  sources: string[];
  sha256: string;
  key: string;
  reused: boolean;
  checked?: MediaInfo;
};
type RenderOptions = {
  focus?: string;
  style?: string;
  only?: string;
  pilot?: boolean;
  tallIntro?: number;
  reuse?: string;
};
const write = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const identity = (value: unknown) => digest(JSON.stringify(value));
const template = () =>
  identity(
    [
      'templates/art.tsx',
      'templates/film.tsx',
      'src/plan.ts',
      'src/render.ts',
      'src/media.ts',
      'src/source.ts',
      'src/forge.ts',
      'package-lock.json',
    ].map(hashFile),
  );
function selections(opts: RenderOptions) {
  const defaults = opts.pilot ? ['wide', 'gif'] : targets;
  const keys = opts.only?.split(',') ?? defaults;
  if (keys.some((key) => !targets.includes(key as Target) || (opts.pilot && !defaults.includes(key as Target))))
    throw Error('输出选项无效，详见 node --import tsx src/cli.ts help');
  return new Set(keys as Target[]);
}
export function plan(input: string, opts: RenderOptions) {
  const source = read(input);
  const p = ordered(
    productSchema.parse({ ...source, ...(opts.style ? { style: opts.style } : {}) }),
    opts.focus,
  );
  if (opts.pilot) {
    p.scenes = p.scenes.slice(0, 2);
    p.tagline = p.scenes
      .map((s) => s.title)
      .join('、')
      .slice(0, 32);
  }
  const wanted = selections(opts);
  const cuts = { wide: timeline(p, 'wide', 2, opts.pilot), tall: timeline(p, 'tall', opts.tallIntro) };
  return { p, wanted, cuts };
}

export async function forge(input: string, opts: RenderOptions = {}) {
  const { p, wanted, cuts } = plan(input, opts);
  const runId =
    p.id + '-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + randomUUID().slice(0, 6);
  const dir = resolve('runs', runId),
    review = join(dir, 'review'),
    work = resolve('.work', runId);
  const release = join(dir, 'release'),
    edit = join(dir, 'edit');
  for (const path of [review, edit, work, release]) mkdirSync(path, { recursive: true });
  console.error('任务目录 ' + dir);
  const data: ReviewData = {
    name: p.name,
    version: p.version,
    runId,
    accent: p.accent,
    note: p.note ?? '由本地素材制作，请在发布前核对画面与文案。',
    files: [],
    issues: [],
    status: 'partial',
  };
  const records: FileRecord[] = [],
    stamp = template();
  const previous: FileRecord[] = opts.reuse ? read(resolve(opts.reuse, 'review', 'manifest.json')).files : [];
  const job = {
    runId,
    template: stamp,
    product: p,
    mode: p.evidence ? 'engine-results' : 'import',
    publish: false,
    targets: [...wanted],
    profile: opts.pilot ? 'pilot' : 'release-zh',
    fps: 30,
    reuse: opts.reuse ? true : false,
    tallIntro: opts.tallIntro ?? 2,
  };
  const persist = () => {
    data.files = records;
    write(join(review, 'manifest.json'), { ...data, template: stamp });
    write(join(review, 'qc.json'), {
      runId,
      status: data.status,
      issues: data.issues,
      scope: '文件完整解码、尺寸、时长、循环、字幕时间和文案检查。画面隐私及美感仍需审看。',
      files: records.map(({ path, checked, sha256, reused, sources }) => ({
        path,
        sha256,
        passed: true,
        reused,
        sources,
        checked,
      })),
    });
    writeFileSync(join(review, 'index.html'), reviewPage(data));
  };
  let renderer: Awaited<ReturnType<typeof openRenderer>> | undefined;
  let fingerprint = '';
  const record = async (
    desc: Omit<FileRecord, 'bytes' | 'sha256' | 'key' | 'reused' | 'checked'>,
    parameters: unknown,
    produce: (out: string) => Promise<void> | void,
  ) => {
    const key = identity([stamp, fingerprint, desc, parameters]);
    const file = join(release, desc.path);
    const stage = join(work, desc.path);
    mkdirSync(dirname(stage), { recursive: true });
    const old = previous.find((f) => f.path === desc.path && f.key === key);
    let reused = false;
    if (old && opts.reuse) {
      const candidate = resolve(opts.reuse, 'release', desc.path);
      if (existsSync(candidate) && old.sha256 === hashFile(candidate)) {
        copyFileSync(candidate, stage);
        reused = true;
      }
    }
    if (!reused) await produce(stage);
    let checked: MediaInfo | undefined;
    if (desc.kind === 'video' || desc.kind === 'cover' || desc.kind === 'gif') {
      checked = verifyMedia(stage, {
        kind: desc.kind,
        width: desc.width!,
        height: desc.height!,
        duration: desc.duration,
      });
    } else {
      const text = readFileSync(stage, 'utf8');
      if (!text.trim() || text !== desc.text || containsPrivateText(text)) throw Error('文字交付物校验失败');
    }
    const sha256 = hashFile(stage),
      bytes = statSync(stage).size;
    mkdirSync(dirname(file), { recursive: true });
    renameSync(stage, file);
    records.push({ ...desc, key, bytes, sha256, reused, checked });
    persist();
    console.error((reused ? '复用 ' : '通过 ') + desc.path);
    return file;
  };
  const render = async (film: Film, path: string, media: string) => {
    for (let attempt = 0; ; attempt++) {
      try {
        renderer ??= await openRenderer(media, work);
        await renderer.render(film, path);
        return;
      } catch (e) {
        if (attempt >= 2 || !(e instanceof Error) || !/timed? ?out|timeout/i.test(e.message)) throw e;
        await renderer?.close().catch(() => undefined);
        renderer = undefined;
      }
    }
  };
  try {
    requirePublic(
      [
        p.name,
        p.version,
        p.note,
        p.tagline,
        ...p.scenes.flatMap((s) => [
          s.title,
          s.detail,
          s.caption,
          s.social,
          ...s.headline,
          ...(s.hero ?? []),
          ...(s.cover ?? []),
        ]),
      ].join('\n'),
    );
    write(join(dir, 'job.json'), job);
    const { product, issues, fingerprints, clean } = ingest(p, input, dir);
    const snapshot = join(dir, 'takes', 'original', '.motionforge.json');
    if (!issues.length && !existsSync(snapshot)) write(snapshot, p);
    write(join(dir, 'job.json'), { ...job, fingerprints });
    fingerprint = identity([p, fingerprints]);
    data.issues.push(...issues);
    const all = product.scenes.length === p.scenes.length;
    if (!all) data.note = '部分素材缺失或未通过验证。已保留能够独立交付的场景。';
    // A cancelled first render must already have a readable recovery manifest.
    persist();
    const focus = product.scenes.find((s) => s.id === p.focus);
    if (!all) data.issues.push('已撤下依赖缺失场景的内容。');
    const ids = p.scenes.map((s) => s.id);
    const forLayout = (layout: Layout): ScreenProduct =>
      layout === 'wide' ? product : { ...product, scenes: [focus!] };
    let wide: string | undefined;
    for (const layout of ['wide', 'tall'] as const) {
      const isWide = layout === 'wide';
      if (opts.pilot && !isWide) continue;
      const line = cuts[layout],
        width = isWide ? 1920 : 1080,
        height = isWide ? 1080 : 1920;
      const duration = frameCount(line) / 30;
      const title = isWide ? '横版' : '竖版';
      const sources = isWide ? ids : [p.focus!];
      const visual = { width, height, layout };
      write(join(edit, layout + '.json'), { ...visual, fps: 30, duration, cuts: line });
      if (!focus || (isWide && !all)) continue;
      const film: Film = { product: forLayout(layout), cuts: line, layout, cover: false };
      if (wanted.has('cover'))
        await record(
          {
            kind: 'cover',
            path: 'cover/' + layout + '.png',
            ...visual,
            title: title + '封面',
            sources: [p.focus!],
          },
          [layout, p.focus],
          (file) => render({ ...film, cover: true }, file, clean),
        );
      if (wanted.has('subtitle')) {
        const text = subtitles(line);
        await record(
          {
            kind: 'subtitle',
            path: 'subtitle/' + layout + '.srt',
            layout,
            title: title + '字幕',
            text,
            sources,
          },
          line,
          (file) => writeFileSync(file, text),
        );
      }
      if (wanted.has(layout)) {
        const path = await record(
          {
            kind: 'video',
            path: 'video/' + layout + '.mp4',
            ...visual,
            duration,
            title: title + (isWide ? '主片' : '短片'),
            sources,
          },
          line,
          (file) => render(film, file, clean),
        );
        if (isWide) wide = path;
      }
    }
    if (wanted.has('gif')) {
      const actions = cuts.wide.filter((c) => c.role === 'action');
      for (const c of opts.pilot ? actions.slice(0, 1) : actions) {
        const s = product.scenes.find((s) => s.id === c.id);
        if (!s) continue;
        const duration = c.duration / 30;
        await record(
          {
            kind: 'gif',
            path: 'gif/' + s.id + '.gif',
            width: 800,
            height: 450,
            duration,
            title: s.title,
            scene: s.id,
            sources: [s.id],
          },
          [c, !!wide],
          async (file) => {
            if (wide) gifFromVideo(wide, file, c.start / 30, duration);
            else {
              const tmp = join(work, s.id + '.mp4');
              const cut: Cut = { ...c, start: 0 };
              await render(
                { product: { ...product, scenes: [s] }, cuts: [cut], layout: 'wide', cover: false },
                tmp,
                clean,
              );
              gifFromVideo(tmp, file, 0, duration);
            }
          },
        );
      }
    }
    if (wanted.has('copy') && focus) {
      const copy = copyFor(p);
      if (all)
        await record(
          { kind: 'copy', path: 'copy/release.md', title: '发布说明', text: copy.release, sources: ids },
          null,
          (f) => writeFileSync(f, copy.release),
        );
      await record(
        { kind: 'copy', path: 'copy/social.txt', title: '社交短文', text: copy.social, sources: [focus.id] },
        null,
        (f) => writeFileSync(f, copy.social),
      );
    }
    if (!records.length) data.issues.push('没有符合条件的导出物。');
    if (!data.issues.length) data.status = 'complete';
  } catch (e) {
    if (e instanceof PrivacyBlock) {
      data.status = 'blocked';
      data.name = '已阻止导出';
      data.version = undefined;
      data.note = '请核对已授权的内容。';
      data.issues.push(e.message);
    } else {
      data.issues.push('本次任务中断，只有已通过检查的文件进入交付目录。');
      console.error(e);
    }
  } finally {
    persist();
    await renderer?.close().catch(() => undefined);
  }
  console.error(data.status + ' · ' + records.length + ' 个文件\n' + join(review, 'index.html'));
  for (const issue of data.issues) console.error(issue);
  return { dir, status: data.status, files: records };
}
