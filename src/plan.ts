import { z } from 'zod';

const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/)
  .refine((s) => !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s));
const txt = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^\x00-\x1f<>]+$/u);
const lines = z.tuple([txt(12), txt(12)]);
const mediaPath = z
  .string()
  .min(1)
  .refine(
    (p) => !/(^|[\\/])\.\.([\\/]|$)|^[\\/]|[:*?"<>|\x00-\x1f]/.test(p),
    '素材须在产品目录内，以相对路径引用',
  );
const effect = z.enum(['showcase', 'scroll', 'steps', 'extract', 'float']);
const pos = z.number().int().positive();
const axis = z.number().int().nonnegative();
const scene = z
  .strictObject({
    id,
    title: txt(16),
    headline: lines,
    hero: lines.optional(),
    cover: lines.optional(),
    detail: txt(56),
    source: mediaPath,
    effect: effect.default('showcase'),
    layers: z.array(mediaPath).max(6).default([]),
    viewport: pos.optional(),
    result: mediaPath.optional(),
    region: z.tuple([axis, axis, pos, pos]).optional(),
    caption: txt(30).optional(),
    social: txt(160).optional(),
    start: z.number().nonnegative().optional(),
    end: z.number().positive().optional(),
    posterAt: z.number().nonnegative().optional(),
  })
  .superRefine((s, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (s.effect === 'steps' && !s.layers.length) problem('分步展示缺少图层');
    if (s.effect === 'float' && s.layers.length !== 1) problem('悬浮展示需要一个独立结果图层');
    if (s.effect === 'extract' && (!s.result || !s.region)) problem('提取展示需要结果文本和原图位置');
    if (s.effect === 'scroll' && !s.viewport) problem('滚动展示需要指定视口高度');
    if (s.end !== undefined && s.end <= (s.start ?? 0)) problem('素材结束时间必须晚于起点');
  });
export const productSchema = z
  .strictObject({
    id,
    name: txt(24),
    tagline: txt(32),
    version: txt(32).optional(),
    logo: mediaPath.optional(),
    focus: id.optional(),
    note: txt(240).optional(),
    accent: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .default('#84F4E2'),
    style: z.enum(['subtle-depth', 'flat']).default('subtle-depth'),
    scenes: z.array(scene).min(1).max(4),
    evidence: mediaPath.optional(),
    publish: z.literal(false).default(false),
  })
  .superRefine((p, ctx) => {
    const ids = new Set(p.scenes.map((s) => s.id));
    if (ids.size !== p.scenes.length) ctx.addIssue({ code: 'custom', message: '场景编号重复' });
    if (p.focus && !ids.has(p.focus)) ctx.addIssue({ code: 'custom', message: '主打场景不存在' });
  });
export type Product = z.infer<typeof productSchema>;
export type Scene = Product['scenes'][number];
export type Layout = 'wide' | 'tall';
export type Cut = {
  id: string;
  start: number;
  duration: number;
  role: 'intro' | 'action' | 'outro';
  caption: string;
};
export type Asset = { src: string; width: number; height: number; frames: number; still: string };
export type Prepared = Scene & { media: Asset; overlays: Asset[]; value?: string };
export type ScreenProduct = Omit<Product, 'scenes'> & { scenes: Prepared[] };
export type Film = { product: ScreenProduct; cuts: Cut[]; layout: Layout; cover: boolean };

export function ordered(p: Product, focus = p.focus ?? p.scenes[0].id): Product {
  const first = p.scenes.find((s) => s.id === focus);
  if (!first) throw Error('主打场景不存在 ' + focus);
  return { ...p, focus, scenes: [first, ...p.scenes.filter((s) => s.id !== focus)] };
}

export function timeline(p: Product, layout: Layout, tallIntro = 2, pilot = false): Cut[] {
  const first = p.scenes[0],
    hero = (first.hero ?? first.headline).join('，');
  const cuts: Cut[] = [];
  let at = 0;
  function push(s: Scene, role: Cut['role'], seconds: number, caption: string) {
    const duration = Math.round(seconds * 30);
    if (duration < 1) throw Error('镜头时长无效');
    cuts.push({ id: s.id, start: at, duration, role, caption });
    at += duration;
  }
  if (layout === 'tall') {
    if (!Number.isInteger(tallIntro) || tallIntro < 2 || tallIntro > 4) throw Error('竖版开场支持 2–4 秒');
    push(first, 'intro', tallIntro, hero);
    push(first, 'action', 11 - tallIntro, first.caption ?? first.headline.join('，'));
    push(first, 'outro', 4, p.name + ' · ' + first.title);
  } else {
    const scenes = pilot ? p.scenes.slice(0, 2) : p.scenes;
    const lengths = pilot
      ? scenes.length === 1
        ? [8]
        : [5, 3]
      : [[8], [7, 6], [7, 6, 6], [7, 6, 6, 5]][scenes.length - 1];
    push(first, 'intro', pilot ? 2 : 3, hero);
    scenes.forEach((s, i) => push(s, 'action', lengths[i], s.caption ?? s.headline.join('，')));
    push(
      first,
      'outro',
      pilot ? 2 : 3,
      p.name + ' · ' + (pilot ? scenes.map((s) => s.title).join('、') : p.tagline),
    );
  }
  return cuts;
}
export const frameCount = (cuts: Cut[]) => cuts.reduce((n, c) => n + c.duration, 0);
function stamp(frame: number) {
  const time = new Date(Math.round((frame * 1000) / 30));
  return time.toISOString().slice(11, 23).replace('.', ',');
}
export function subtitles(cuts: Cut[]) {
  let cursor = 0;
  return cuts
    .map((c, i) => {
      if (c.start !== cursor || c.duration < 1 || !c.caption.trim()) throw Error('字幕与时间线错位');
      cursor += c.duration;
      return [i + 1, stamp(c.start) + ' --> ' + stamp(cursor), c.caption, ''].join('\n');
    })
    .join('\n');
}
export const containsPrivateText = (text: string) =>
  /([a-z]:[\\/]|\\\\[^\\\s]+\\|\/(?:users|home)\/|[@＠][\p{L}\p{N}_.-]+|(?:https?|file):\/\/|(?:^|\D)1[3-9]\d{9}(?:$|\D))/iu.test(
    text,
  );
export function copyFor(p: Product) {
  const first = p.scenes[0],
    headline = (first.hero ?? first.headline).join('，');
  return {
    release:
      [
        '# ' + p.name + (p.version ? ' ' + p.version : ''),
        '',
        headline + '。',
        '',
        ...p.scenes.map((s) => '- **' + s.title + '**　' + s.detail),
      ].join('\n') + '\n',
    social: (first.social ?? p.name + ' · ' + headline + '。' + first.detail) + '\n',
  };
}
