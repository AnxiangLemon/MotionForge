export type ReviewData = {
  name: string;
  version?: string;
  runId: string;
  accent: string;
  note: string;
  status: 'complete' | 'partial' | 'blocked';
  files: Array<{
    path: string;
    kind: 'video' | 'gif' | 'cover' | 'subtitle' | 'copy';
    title: string;
    layout?: 'wide' | 'tall';
    duration?: number;
    width?: number;
    height?: number;
    text?: string;
    scene?: string;
    bytes: number;
  }>;
  issues: string[];
};

type Asset = ReviewData['files'][number];
const escape = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

function url(path: string) {
  const parts = path.replaceAll('\\', '/').split('/');
  if (parts.some((p) => !p || p === '.' || p === '..' || /[:\x00-\x1f]/.test(p)))
    throw new Error('预览文件必须使用 release 内的相对路径');
  return '../release/' + parts.map(encodeURIComponent).join('/');
}

function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  return bytes < 1024 ** 2 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1024 ** 2).toFixed(1) + ' MB';
}

const downloadIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>';

function download(file: Asset) {
  return `<a class="action" href="${url(file.path)}" download target="_blank" rel="noopener" title="下载原件" aria-label="下载${escape(file.title)}">
    ${downloadIcon} ${size(file.bytes)}</a>`;
}

function visual(file: Asset, covers: Asset[]) {
  const tall = file.layout === 'tall' || (!file.layout && (file.height || 0) > (file.width || 0));
  const poster = file.layout && covers.find((c) => c.layout === file.layout);
  const src = url(file.path);
  const title = escape(file.title);
  const format = file.kind === 'video' ? 'MP4' : file.kind === 'gif' ? 'GIF' : 'PNG';
  const meta = [
    format,
    file.width && file.height && `${file.width} × ${file.height}`,
    file.duration && Number(file.duration.toFixed(2)) + ' 秒',
  ]
    .filter(Boolean)
    .join('　');
  const media =
    file.kind === 'video'
      ? `<video controls playsinline muted preload="metadata" aria-label="${title}" src="${src}"${poster ? ` poster="${url(poster.path)}"` : ''}>
        <a href="${src}">打开${title}</a></video>`
      : `<a href="${src}" target="_blank" rel="noopener" aria-label="查看原图　${title}">
        <img alt="${title}" src="${src}" loading="lazy"></a>`;
  return `<figure class="${tall ? 'tall' : 'wide'}">
    <div class="screen" style="aspect-ratio:${Number(file.width) || (tall ? 9 : 16)}/${Number(file.height) || (tall ? 16 : 9)}">${media}</div>
    <figcaption><div><h3>${title}</h3><small>${escape(meta)}</small></div>${download(file)}</figcaption>
  </figure>`;
}

function documentView(file: Asset) {
  const head = `<h3>${escape(file.title)}</h3>`;
  const body = file.text ? `<pre>${escape(file.text)}</pre>` : '';
  const actions = `<div class="actions">${body ? '<button type="button" data-copy>复制</button>' : ''}${download(file)}</div>`;
  if (file.kind === 'subtitle' && body)
    return `<article><details><summary>${escape(file.title)}</summary>${body}</details>${actions}</article>`;
  return `<article><header>${head}${actions}</header>${body}</article>`;
}

/** A standalone review/index.html with sibling ../release. No fetch or server required. */
export function reviewPage(data: ReviewData): string {
  const accent = /^#[0-9a-f]{6}$/i.test(data.accent) ? data.accent : '#7eead0';
  const files = data.status === 'blocked' ? [] : data.files;
  const ofKind = (kind: Asset['kind']) => files.filter((f) => f.kind === kind);
  const covers = ofKind('cover');
  const videos = ofKind('video');
  const groups = [
    { id: 'films', name: '成片', assets: videos },
    { id: 'loops', name: '动图', assets: ofKind('gif') },
    { id: 'covers', name: '封面', assets: covers },
    { id: 'text', name: '文案与字幕', assets: [...ofKind('copy'), ...ofKind('subtitle')] },
  ].filter((group) => group.assets.length);
  const status = { complete: '检查通过', partial: '部分完成', blocked: '已停止交付' }[data.status];
  const navigation = groups.map((g) => `<a href="#${g.id}">${g.name}</a>`).join('');
  const sections = groups
    .map(({ id, name, assets }) => {
      const sync =
        id === 'films' && assets.length > 1
          ? '<button id="sync" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16l13-8z"/></svg>一起播放</button>'
          : '';
      const items = assets.map((f) => (id === 'text' ? documentView(f) : visual(f, covers))).join('');
      return `<section id="${id}"><header><h2>${name}<span>${assets.length}</span></h2>${sync}</header>
      <div class="group">${items}</div></section>`;
    })
    .join('');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(data.name)} · 宣传素材预览</title>
<style>:root{--accent:${accent}}${styles}</style>
</head>
<body>
<div class="bar"><div class="wrap">
  <a href="#" class="brand" aria-label="MotionForge 首页"><svg viewBox="0 0 36 26" aria-hidden="true"><path d="M1 23 11 3h7L8 23zm11 0L22 3h7L19 23zm11 0 7-14 5 14z"/></svg>MotionForge</a>
  <nav aria-label="预览分区">${navigation}<a href="#review">检查记录</a></nav>
</div></div>
<main class="wrap">
  <header class="intro">
    <h1>${escape(data.name)}${data.version ? `<small>${escape(data.version)}</small>` : ''}</h1>
    <div class="summary"><a href="#review" class="status ${escape(data.status)}">${status}</a>
    <span>${files.length} 个文件　${size(files.reduce((sum, f) => sum + f.bytes, 0))}</span>
    ${files.length ? '<a id="folder" href="../release/" target="_blank" rel="noopener" hidden>素材目录 ↗</a>' : ''}</div>
  </header>
  ${data.note ? `<p class="note">${escape(data.note)}</p>` : ''}
  ${sections}
  <section id="review">
    <header><h2>检查记录</h2><span class="status ${escape(data.status)}">${status}</span></header>
    ${data.issues.length ? `<ul>${data.issues.map((issue) => `<li>${escape(issue)}</li>`).join('')}</ul>` : ''}
    <footer><code>${escape(data.runId)}</code><div class="actions">
      <a class="action" href="qc.json">质检报告 ↗</a><a class="action" href="manifest.json">素材清单 ↗</a>
    </div></footer>
  </section>
</main>
<div class="notice" role="status"></div>
<script>${behavior}</script>
</body></html>`;
}

const styles = `
*{box-sizing:border-box}
:root{color-scheme:dark;--bg:#0c0f16;--text:#f4f6fb;--muted:#a0aaba;--line:#262d39;--light:color-mix(in srgb,var(--accent) 72%,white)}
body,h1,h2,h3,p,figure,pre{margin:0}
body{background:var(--bg);color:var(--text);font:15px/1.55 "Segoe UI","Microsoft YaHei","PingFang SC",sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
a,button{color:inherit;text-decoration:none}
button,summary{cursor:pointer}
button{font:inherit}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--light);outline-offset:3px}
.wrap{width:min(91%,1344px);margin:auto}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line)}
.bar .wrap,header,figcaption,footer,article:has(details){display:flex;justify-content:space-between;align-items:center;gap:14px}
.bar .wrap{min-height:62px}
.brand,.summary,.status,nav,.action,button,.actions{display:flex;align-items:center;gap:8px;white-space:nowrap}
.brand{font:650 18px/1.3 "Segoe UI",sans-serif;letter-spacing:-.6px}
.brand svg{width:29px;height:22px;fill:var(--accent);stroke:none}
nav{gap:clamp(16px,3vw,40px);font-size:14px;color:var(--muted)}
nav a{padding:10px 0}
a:hover,nav a.current,summary:hover{color:var(--light)}
.intro{padding-top:clamp(20px,3.5vh,48px);flex-wrap:wrap}
h1{font-size:clamp(34px,4vw,56px);line-height:1.15;letter-spacing:-.035em;font-weight:650}
small,code,.summary,.note{color:var(--muted);font-size:14px;font-weight:400;letter-spacing:0}
h1 small{margin-left:16px}
.summary{flex-wrap:wrap;gap:12px 22px}
.status{color:var(--light)}
.status:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.partial,li{color:#ffcf8f}.blocked{color:#ff9c98}
.note{margin-top:10px;white-space:pre-wrap}
section{scroll-margin-top:78px;margin-top:44px;border-top:1px solid var(--line);padding-top:30px}
section:first-of-type{border:none;margin-top:22px;padding-top:0}
section>header{margin-bottom:17px}
h2{font-size:21px;font-weight:600}
h2 span{font:500 14px/1.5 "Segoe UI",sans-serif;color:var(--muted);margin-left:12px}
svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.action,button{border:1px solid #343c4b;border-radius:8px;background:transparent;padding:6px 12px;font-size:13px;color:#dce2ec}
.action:hover,button:hover{background:#1b2331;color:var(--light);border-color:#455268}
#sync{color:var(--light)}
#sync svg{fill:currentColor;stroke:none}
.group{display:flex;gap:24px;align-items:flex-start}
figure{min-width:0;flex:16}
.tall{flex:5.0625}
.wide:only-child{max-width:clamp(520px,calc((100svh - 276px)*16/9),1060px)}
.tall:only-child{max-width:clamp(260px,calc((100svh - 276px)*9/16),360px)}
.screen{border-radius:14px;overflow:hidden;background:#151b24;position:relative}
.screen:after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;border:1px solid #ffffff18}
.screen a,video,img{display:block;width:100%;height:100%;object-fit:contain}
figcaption{margin-top:13px;flex-wrap:wrap;gap:6px}
h3,summary{font-size:17px;font-weight:600}
figcaption small{font-size:13px}
#loops .group,#text .group{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));row-gap:28px}
#loops figure:only-child{max-width:none}
article{min-width:0;border-top:1px solid var(--line);padding-top:18px}
article:has(details){align-items:baseline}
details{min-width:0}
pre{font:inherit;color:#c7d0de;white-space:pre-wrap;line-height:1.8;margin-top:14px}
details pre,code{font:13px/1.7 Consolas,monospace}
#review{padding-bottom:52px}
footer{flex-wrap:wrap}
.notice:not(:empty){position:fixed;z-index:3;bottom:24px;left:50%;transform:translateX(-50%);padding:10px 16px;background:var(--text);color:var(--bg);border-radius:8px}
@media(min-width:861px) and (max-height:880px){
  .wrap{width:min(91%,max(910px,calc((100svh - 280px)*2.34 + 24px)))}
  .intro{padding-top:18px}h1{font-size:38px}.bar .wrap{min-height:54px}
  section:first-of-type{margin-top:14px}section>header{margin-bottom:12px}
}
@media(max-width:860px){
  .bar .wrap{display:block;padding-top:14px}nav{justify-content:space-between;gap:12px;font-size:13px;overflow:auto}
  section{scroll-margin-top:100px}.group{gap:16px}
  .intro{gap:10px}.summary,.note{font-size:13px}
  #text .group{grid-template-columns:1fr}
}
@media(max-width:640px){
  .group{display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
  #loops .group{grid-template-columns:minmax(0,1fr)}
  .tall,.tall:only-child{width:min(100%,320px);justify-self:center}
  .action,button{padding:7px 10px}
  .screen{border-radius:10px}
  h2{font-size:19px}h3,summary{font-size:16px}
  footer{align-items:flex-start;flex-direction:column}
}
`;

const behavior = `
// Local file origins may ignore download. Open the original without leaving the review.
if (location.protocol === 'file:') {
  const folder = document.getElementById('folder');
  if (folder) folder.hidden = false;
  for (const link of document.querySelectorAll('a[download]')) {
    link.removeAttribute('download');
    link.title = '打开原件';
    link.setAttribute('aria-label', link.getAttribute('aria-label').replace(/^下载/, '打开'));
    link.querySelector('path').setAttribute('d','M13 4h7v7M20 4 10 14M9 5H4v15h15v-5');
  }
}
const notice = document.querySelector('.notice');
let timeout;
function announce(message) {
  notice.textContent = message;
  clearTimeout(timeout);
  timeout = setTimeout(() => notice.textContent = '', 2600);
}
document.getElementById('sync')?.addEventListener('click', async () => {
  const videos = Array.from(document.querySelectorAll('video'));
  try {
    await Promise.all(videos.map(v => { v.currentTime = 0; return v.play(); }));
  } catch {
    announce('请用播放器单独播放，或下载后查看');
  }
});
document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const pre = button.closest('article').querySelector('pre');
    try {
      await navigator.clipboard.writeText(pre.textContent);
      announce('已复制');
    } catch {
      const details = pre.closest('details');
      if (details) details.open = true;
      window.getSelection().selectAllChildren(pre);
      announce('已选中文字，请手动复制');
    }
  });
});
const items = Array.from(document.querySelectorAll('nav a'));
function activeSection() {
  let selected = items[0];
  for (const item of items) {
    if (document.querySelector(item.hash).getBoundingClientRect().top < 135) selected = item;
  }
  if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.body.scrollHeight - 2) selected = items.at(-1);
  for (const item of items) item.classList.toggle('current', item === selected);
}
window.addEventListener('scroll', activeSection, {passive:true});
activeSection();
`;
