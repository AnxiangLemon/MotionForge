import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { productSchema } from './plan';

const ink = '#1e2449';
const mint = '#9bf3d2';
const sun = '#ffe4a5';

// All labels below are fixed demo strings. No user input is interpolated into SVG.
function label(x: number, y: number, size: number, text: string, color = ink, weight = 500) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${text}</text>`;
}

function png(width: number, height: number, artwork: string) {
  const fonts = 'Noto Sans SC, Noto Sans CJK SC, Microsoft YaHei, PingFang SC, DejaVu Sans, sans-serif';
  return new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="${fonts}">
      ${artwork}
    </svg>`,
    { languages: ['zh-CN'] },
  )
    .render()
    .asPng();
}

function tasks(done: number) {
  return ['勘察湖边机位', '拍摄日落延时', '整理照片']
    .map((task, i) => {
      const checked = i < done;
      return `<g transform="translate(64 ${390 + i * 148})">
      <rect width="1072" height="126" rx="24" fill="${checked ? '#dcf7eb' : '#f2f3fb'}"/>
      <circle cx="68" cy="63" r="26" stroke="${checked ? '#138365' : '#b1b6cf'}" stroke-width="4" fill="${checked ? '#138365' : 'none'}"/>
      ${checked ? '<path d="M55 64l9 9 17-20" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' : ''}
      ${label(132, 77, 40, task, checked ? '#1d6756' : ink, 600)}
      ${label(895, 76, 35, ['16:00', '18:30', '20:00'][i], checked ? '#1d6756' : '#575f7e')}
    </g>`;
    })
    .join('');
}

function chart(done: number) {
  const bars = [2, 3, 1, 2, 3, 1, done].map((n, i) => {
    const h = n * 80;
    return `<g transform="translate(${150 + 150 * i} 708)" text-anchor="middle">
      <rect x="-42" y="-245" width="84" height="250" rx="26" fill="#eef0fa"/>
      <rect x="-42" y="${-h}" width="84" height="${h + 5}" rx="26" fill="${i === 6 ? '#138365' : '#7165d9'}"/>
      ${label(0, -h - 26, 36, String(n), ink, 700)}
      ${label(0, 83, 34, '周' + '一二三四五六日'[i], i === 6 ? '#138365' : '#575f7e')}
    </g>`;
  });
  return bars.join('');
}

function screen(week: boolean, done: number) {
  const title = week ? '本周完成' : '周末拍摄计划';
  const detail = week ? `${12 + done} 项任务` : `已完成  ${done} / 3`;
  return png(
    1200,
    880,
    `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="1" y2="0.6">
        <stop stop-color="${ink}"/><stop offset=".48" stop-color="#4c4897"/>
        <stop offset="1" stop-color="${week ? '#83ccdf' : '#ffa989'}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="880" fill="#fff"/>
    <rect width="1200" height="330" fill="url(#sky)"/>
    <circle cx="944" cy="${143 + done * 20}" r="87" fill="${week ? mint : sun}"/>
    <path d="M445 330Q634 124 807 207T1200 155V330Z" fill="#8877cd"/>
    <path d="M522 330Q680 187 829 255T1200 202V330Z" fill="#564db0"/>
    <path d="M650 330C854 336 960 234 1200 260V330Z" fill="#36316e"/>
    <path d="M670 105q15-10 28 4q8-18 30-14M750 75q12-6 20 4q4-12 20-11" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>
    ${label(67, 83, 29, week ? 'WEEK   /   06.01 — 06.07' : 'SUNDAY   /   06.07', '#e0e4ff')}
    ${label(63, 183, 66, title, '#fff', 700)}
    ${label(67, 266, 43, detail, mint, 600)}
    ${week ? chart(done) : tasks(done)}
  `,
  );
}

/** Build a complete sample locally without a recording, account or product-specific adapter. */
export function createDemo(root = process.cwd()): string {
  const work = resolve(root, '.work');
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, 'demo-'));
  const save = (file: string, content: Buffer | string) => {
    writeFileSync(join(dir, file), content, { flag: 'wx' });
    return file;
  };
  const logo = save(
    'logo.png',
    png(
      128,
      128,
      `
    <rect width="128" height="128" rx="34" fill="${mint}"/>
    <circle cx="66" cy="50" r="26" fill="${ink}"/>
    <path d="M15 72Q42 53 68 66T113 62V89Q85 102 64 87T15 90Z" fill="#6255bb" stroke="${mint}" stroke-width="8"/>
  `,
    ),
  );
  function steps(id: string) {
    const [source, ...layers] = [0, 1, 2, 3].map((n) => save(`${id}-${n}.png`, screen(id === 'week', n)));
    return { id, effect: 'steps', source, layers };
  }
  const product = productSchema.parse({
    id: 'demo',
    name: '晴笺',
    tagline: '记下今天，回看这一周',
    accent: mint,
    logo,
    focus: 'today',
    note: '晴笺是虚构的任务清单应用。所有界面与数据均由本地示例脚本生成。',
    scenes: [
      {
        ...steps('today'),
        title: '今日清单',
        hero: ['今天的计划', '一件件完成'],
        headline: ['完成一件', '勾选一件'],
        detail: '从勘察机位到整理照片，拍摄计划逐项打勾。',
      },
      {
        ...steps('week'),
        title: '每周统计',
        headline: ['这一周', '做了多少'],
        detail: '周日完成三项任务，本周累计完成十五项。',
      },
    ],
  });
  return join(dir, save('product.json', JSON.stringify(product, null, 2) + '\n'));
}
