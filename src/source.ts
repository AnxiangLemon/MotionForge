import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, isAbsolute } from 'node:path';
import { probe, normalize } from './media';
import { containsPrivateText, type Asset, type Product, type Prepared } from './plan';

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
export const hashFile = (file: string) => digest(readFileSync(file));
export class PrivacyBlock extends Error {}
export function requirePublic(text: string) {
  if (containsPrivateText(text))
    throw new PrivacyBlock('检测到可能的私人路径、链接或账号，已停止打包。请先脱敏。');
}

export function ingest(p: Product, config: string, dir: string) {
  const root = realpathSync(dirname(config));
  const original = join(dir, 'takes', 'original'),
    clean = join(dir, 'takes', 'media');
  mkdirSync(original, { recursive: true });
  mkdirSync(clean, { recursive: true });
  const source = (name: string) => {
    const f = realpathSync(resolve(root, name)),
      r = relative(root, f);
    if (isAbsolute(r) || r.startsWith('..') || !statSync(f).isFile())
      throw new PrivacyBlock('来源不在当前产品目录，已拒绝。');
    return f;
  };
  const fingerprints: Record<string, string> = {};
  function save(name: string, f: string) {
    const path = join(original, name);
    mkdirSync(dirname(path), { recursive: true });
    if (!statSync(path, { throwIfNoEntry: false })) copyFileSync(f, path);
    return path;
  }
  const checked: Record<string, string> = {};
  if (p.evidence) {
    const file = source(p.evidence);
    const proof = JSON.parse(readFileSync(file, 'utf8'));
    if (!proof.files || !Object.keys(proof.files).length) throw Error('来源记录缺少已检查的素材');
    for (const [name, sha] of Object.entries(proof.files)) {
      if (!/^[a-z0-9_.-]+$/i.test(name) || typeof sha !== 'string') throw Error('来源记录格式错误');
      checked[resolve(dirname(file), name)] = sha;
    }
    save(p.evidence, file);
    fingerprints.evidence = hashFile(file);
  }
  function archive(name: string, label: string, allowed: RegExp) {
    const f = source(name),
      ext = extname(f).toLowerCase();
    if (!allowed.test(ext)) throw Error('素材格式不支持');
    const path = save(name, f);
    const sha = hashFile(path);
    if (p.evidence && checked[f] !== sha) throw Error('素材与产品引擎检查记录不匹配');
    fingerprints[label] = sha;
    return path;
  }
  function asset(name: string, label: string, scene?: Product['scenes'][number]): Asset {
    const f = archive(name, label, /^\.(png|jpe?g|webp|mp4|mov|gif)$/i);
    const input = probe(f);
    if (input.duration && (!scene || scene.effect !== 'showcase')) throw Error('该图层需要静态图片');
    if (!input.duration && (scene?.start || scene?.end || scene?.posterAt))
      throw Error('静态图片不支持时间裁剪');
    const file = label + (input.duration ? '.mp4' : '.png');
    const out = join(clean, file);
    if (extname(f) === '.png' && input.codec === 'png' && input.frames === 1) copyFileSync(f, out);
    else normalize(f, out, { start: scene?.start, end: scene?.end });
    const info = probe(out);
    const still = input.duration ? 'poster-' + label + '.png' : file;
    if (input.duration) {
      const start = scene?.posterAt ?? Math.max(0, (info.frames - 3) / 30);
      if (start >= info.duration) throw Error('封面帧越界');
      normalize(out, join(clean, still), { start });
    }
    return { width: info.width, height: info.height, frames: info.frames, src: file, still };
  }
  let logo: string | undefined;
  if (p.logo) logo = asset(p.logo, 'brand').still;
  const issues: string[] = [];
  const scenes: Prepared[] = [];
  for (const s of p.scenes) {
    try {
      const media = asset(s.source, 'main-' + s.id, s);
      const overlays = s.layers.map((name, i) => asset(name, 'layer-' + s.id + '-' + i));
      let value;
      if (s.result) {
        const f = archive(s.result, 'result-' + s.id, /^\.txt$/);
        value = readFileSync(f, 'utf8').trim();
        requirePublic(value);
        if (!value || value.length > 28 || /[\x00-\x1f]/.test(value)) throw Error('结果短句需要 1–28 个字');
      }
      if (s.viewport && s.viewport >= media.height) throw Error('视口应小于原图高度');
      if (s.region) {
        const [x, y, w, h] = s.region;
        if (x + w > media.width || y + h > media.height) throw Error('聚焦区域越界');
      }
      if (s.effect === 'steps' && overlays.some((a) => a.width !== media.width || a.height !== media.height))
        throw Error('分步图层尺寸不一致');
      scenes.push({ ...s, media, overlays, value });
    } catch (e) {
      if (e instanceof PrivacyBlock) throw e;
      const detail = e instanceof Error && !/[:\\/]/.test(e.message) ? e.message : '文件不可读、丢失或处理失败';
      issues.push(s.title + '未通过素材检查，' + detail);
    }
  }
  return { product: { ...p, scenes, logo }, issues, fingerprints, clean };
}
