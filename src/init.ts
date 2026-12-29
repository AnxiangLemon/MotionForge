import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, parse, resolve, sep } from 'node:path';
import { probe } from './media';
import { containsPrivateText } from './plan';

const supported = /\.(?:png|jpe?g|webp|gif|mov|mp4)$/i;

// 在读取目录或探测媒体之前逐级排除软链接和 Windows 目录联接。
function localPath(path: string) {
  if (!path.trim() || /^[\\/]{2}/.test(path) || /[:\0]/.test(path.replace(/^[a-z]:[\\/]/i, ''))) {
    throw new Error('请指定本地文件或文件夹，不能使用网址或网络共享路径');
  }
  const full = resolve(path);
  let current = parse(full).root;
  for (const part of full.slice(current.length).split(sep)) {
    current = join(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('请直接指定原件，不能使用符号链接或目录联接');
    }
  }
  return full;
}

function select(input: string) {
  const path = localPath(input);
  const info = lstatSync(path);
  if (info.isFile() && supported.test(path)) return [path];
  if (!info.isDirectory()) throw new Error('仅支持本地 PNG、JPEG、WebP、GIF、MOV 或 MP4 素材');
  const files = readdirSync(path, { withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && supported.test(entry.name))
    .map((entry) => {
      if (!entry.isFile()) throw new Error('素材必须是普通文件，不能使用符号链接');
      return entry.name;
    })
    .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  if (!files.length) throw new Error('指定目录中没有可导入的素材，请直接放入 1–4 个媒体文件');
  if (files.length > 4) throw new Error('素材超过 4 个，请选出 1–4 个重点镜头放入单独的目录');
  return files.map((file) => join(path, file));
}

/** 创建独立素材副本，只按媒体类型起草文案。卖点由 Agent 审看画面后补充。 */
export function initProduct(input: string, name: string, root = process.cwd()): string {
  name = name.trim();
  if (!name || name.length > 24 || /[<>\\/\x00-\x1f]/.test(name) || containsPrivateText(name)) {
    throw new Error('请输入 1–24 字的产品名称，避免路径、账号、换行及尖括号');
  }
  const files = select(input);
  const scenes = files.map((file, index) => {
    const motion = probe(file).duration > 0;
    const number = String(index + 1).padStart(2, '0');
    const title = motion ? '动态演示' : '界面展示';
    return {
      id: 'scene-' + (index + 1),
      title: files.length === 1 ? title : title + ' ' + number,
      headline: [index ? '镜头 ' + number : name.length <= 12 ? name : '产品速览', title],
      detail: motion ? '看看画面中的变化。' : '从整体布局看到界面细节。',
      source: 'assets/' + number + extname(file).toLowerCase(),
    };
  });

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+/, '')
      .slice(0, 26)
      .replace(/-+$/, '') || 'product';
  const id = slug + '-' + randomUUID().slice(0, 12);
  const projects = localPath(join(localPath(root), 'products'));
  const project = join(projects, id);
  mkdirSync(projects, { recursive: true });
  mkdirSync(project);
  mkdirSync(join(project, 'assets'));
  files.forEach((file, i) => copyFileSync(file, join(project, scenes[i].source), constants.COPYFILE_EXCL));
  const config = join(project, 'product.json');
  const product = {
    id,
    name,
    tagline: '产品速览',
    focus: scenes[0].id,
    note: '由本地素材生成。镜头按文件名自然排序，文案按素材类型起草，请核对画面和卖点。',
    scenes,
  };
  writeFileSync(config, JSON.stringify(product, null, 2) + '\n', { flag: 'wx' });
  return config;
}
