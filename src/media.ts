import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export type MediaInfo = {
  width: number;
  height: number;
  duration: number;
  fps: number;
  codec: string;
  frames: number;
  audio: boolean;
};

type Spec = {
  kind: 'video' | 'gif' | 'cover';
  width: number;
  height: number;
  duration?: number;
  audio?: boolean;
};
type Stream = {
  codec_name: string;
  codec_type: string;
  width: number;
  height: number;
  pix_fmt?: string;
  start_time?: string;
  sample_rate?: string;
  channels?: number;
  channel_layout?: string;
  duration?: string;
  nb_frames?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  disposition?: { attached_pic?: number };
  side_data_list?: { rotation?: number }[];
};
type Report = {
  streams: Stream[];
  frames?: Pick<Stream, 'side_data_list'>[];
  format: { duration?: string; format_name: string };
};

function run(command: 'ffmpeg' | 'ffprobe', args: string[]): string {
  const common = command === 'ffmpeg' ? ['-nostdin', '-xerror', '-y'] : [];
  const result = spawnSync(command, ['-v', 'error', ...common, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 600_000,
    maxBuffer: 2 ** 20,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 || result.stderr.trim()) {
    throw new Error(
      command + ' 处理失败 ' + (result.stderr.trim().slice(-500) || result.signal || result.status),
    );
  }
  return result.stdout;
}

function localPath(file: string) {
  const drive = process.platform === 'win32' && /^[a-z]:[\\/]/i.test(file);
  if (!file || /^[\\/]{2}/.test(file) || (!drive && /^[a-z][a-z\d+.-]*:/i.test(file))) {
    throw new Error('仅支持本地媒体文件');
  }
  return resolve(file);
}

// 显式限制解复用器，拒绝播放列表、拼接脚本和网络协议。JPEG 按单文件读取。
function source(file: string) {
  const path = localPath(file);
  if (!statSync(path).isFile()) throw new Error('输入必须是媒体文件');
  return [
    '-protocol_whitelist',
    'file',
    '-format_whitelist',
    'mov,mp4,m4a,3gp,3g2,mj2,gif,png_pipe,jpeg_pipe,webp_pipe,webp_anim,apng',
    ...(/\.jpe?g$/i.test(path) ? ['-f', 'jpeg_pipe'] : []),
    '-i',
    path,
  ];
}

function rate(value?: string) {
  const [n, d] = (value ?? '0/1').split('/').map(Number);
  return d > 0 ? n / d : 0;
}

function inspect(file: string) {
  const input = source(file);
  const {
    streams,
    format,
    frames: sample,
  }: Report = JSON.parse(
    run('ffprobe', [
      '-read_intervals',
      '%+#1',
      '-show_entries',
      'stream=width,height,codec_name,codec_type,pix_fmt,duration,nb_frames,r_frame_rate,avg_frame_rate' +
        ',start_time,sample_rate,channels,channel_layout' +
        ':stream_side_data=rotation:frame_side_data=rotation:stream_disposition=attached_pic:format=duration,format_name',
      '-of',
      'json',
      ...input,
    ]),
  );
  const stream = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!stream?.width || !stream.height) throw new Error('未找到有效画面');
  // 手机视频通常在流上声明方向，JPEG 的 EXIF 方向由解码器放在图像帧上。
  const rotation =
    stream.side_data_list?.find((s) => s.rotation != null)?.rotation ??
    sample?.[0]?.side_data_list?.find((s) => s.rotation != null)?.rotation ??
    0;
  const swap = Math.abs(rotation) % 180 === 90;
  const still = format.format_name.endsWith('_pipe');
  let duration = still ? 0 : Number(stream.duration) || Number(format.duration) || 0;
  let fps = still ? 0 : rate(stream.avg_frame_rate) || rate(stream.r_frame_rate);
  let frames = still ? 1 : Number(stream.nb_frames) || Math.round(duration * fps);
  if (!still && !duration && fps > 0) {
    // 动态 WebP、APNG 可能没有容器时长。只取总数，不展开整段逐帧 JSON。
    frames = Number(
      run('ffprobe', [
        '-count_packets',
        '-select_streams',
        'V:0',
        '-show_entries',
        'stream=nb_read_packets',
        '-of',
        'csv=p=0',
        ...input,
      ]),
    );
    duration = frames / fps;
  }
  // GIF 延迟单位为 1/100 秒，ffprobe 的 avg_frame_rate 可能取单帧间隔的倒数。
  if (stream.codec_name === 'gif' && duration) fps = frames / duration;
  if (!still && !(frames > 0 && duration > 0 && fps > 0)) throw new Error('无法确定素材时长或帧率');
  const tracks = streams.filter((s) => s.codec_type === 'audio');
  const info: MediaInfo = {
    width: swap ? stream.height : stream.width,
    height: swap ? stream.width : stream.height,
    duration,
    fps,
    codec: stream.codec_name,
    frames,
    audio: tracks.length > 0,
  };
  return { info, stream, format, tracks };
}

export function probe(file: string): MediaInfo {
  return inspect(file).info;
}

function infiniteLoop(file: string) {
  const fd = openSync(file, 'r');
  try {
    const header = Buffer.alloc(4096);
    readSync(fd, header, 0, header.length, 0);
    const trailer = Buffer.alloc(1);
    readSync(fd, trailer, 0, 1, statSync(file).size - 1);
    return (
      trailer[0] === 0x3b &&
      ['NETSCAPE2.0', 'ANIMEXTS1.0'].some((id) =>
        header.includes(Buffer.from('\x21\xff\x0b' + id + '\x03\x01\x00\x00\x00', 'latin1')),
      )
    );
  } finally {
    closeSync(fd);
  }
}

function verifySoundtrack(tracks: Stream[], video: Stream, duration: number) {
  if (tracks.length !== 1) throw new Error('有声视频必须且只能包含一条音轨');
  const track = tracks[0];
  if (
    track.codec_name !== 'aac' ||
    Number(track.sample_rate) !== 48000 ||
    track.channels !== 2 ||
    track.channel_layout !== 'stereo'
  ) {
    throw new Error('音轨须为 AAC，48000 Hz，立体声');
  }
  // AAC 封装可能有少量编码延迟，音画起点、时长及终点均以一帧为限。
  const offset = Number(track.start_time) - Number(video.start_time);
  const delta = Number(track.duration) - duration;
  if (![offset, delta, offset + delta].every((v) => Math.abs(v) <= 1 / 30 + 1e-6))
    throw new Error('音轨与画面的起止时间或时长相差超过一帧');
}

export function verifyMedia(file: string, spec: Spec): MediaInfo {
  const { info, stream, format, tracks } = inspect(file);
  const { width, height, duration, fps, frames, codec } = info;
  if (width !== spec.width || height !== spec.height) throw new Error('画面尺寸不符');
  const soundtrack = spec.kind === 'video' && spec.audio === true;
  if (soundtrack) verifySoundtrack(tracks, stream, duration);
  else if (info.audio) throw new Error('交付媒体必须静音且不含音轨');
  if (spec.kind === 'video') {
    if (
      !format.format_name.includes('mp4') ||
      codec !== 'h264' ||
      stream.pix_fmt !== 'yuv420p' ||
      Math.abs(fps - 30) > 0.001 ||
      Math.abs(rate(stream.r_frame_rate) - 30) > 0.001
    ) {
      throw new Error('视频须为 H.264 MP4，30 fps，yuv420p');
    }
  } else if (spec.kind === 'gif') {
    if (codec !== 'gif' || fps < 12 || fps > 16 || !infiniteLoop(file))
      throw new Error('动图须为无限循环的 12–16 fps GIF');
  } else if (codec !== 'png' || frames !== 1) {
    throw new Error('封面须为单帧 PNG');
  }
  if (spec.duration !== undefined && !(Math.abs(duration - spec.duration) <= 1 / (fps || 30) + 1e-6)) {
    throw new Error('媒体时长与时间线相差超过一帧');
  }
  const progress = run('ffmpeg', [
    '-err_detect',
    'explode',
    ...source(file),
    '-map',
    '0:V:0',
    ...(soundtrack ? ['-map', '0:a:0', '-abort_on', 'empty_output_stream'] : []),
    '-fps_mode:v',
    'passthrough',
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    'null',
    '-',
  ]);
  const decoded = Number([...progress.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1]);
  if (decoded !== frames) throw new Error('完整解码帧数与文件索引不符');
  return info;
}

// 先生成到同目录临时文件，避免失败时破坏已有素材或留下半成品。
function encode(input: string, output: string, args: string[]) {
  const dest = localPath(output);
  if (existsSync(dest) && realpathSync(dest) === realpathSync(input)) throw new Error('输出不能覆盖输入文件');
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = join(dirname(dest), randomUUID() + extname(dest));
  try {
    run('ffmpeg', [
      ...args,
      '-an',
      '-sn',
      '-dn',
      '-map_metadata',
      '-1',
      '-map_metadata:s',
      '-1',
      '-map_chapters',
      '-1',
      '-abort_on',
      'empty_output',
      tmp,
    ]);
    renameSync(tmp, dest);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** 原图可直接转 PNG，或以 end 指定静帧视频长度。动态素材取 [start,end)，单位为秒。 */
export function normalize(input: string, output: string, options: { start?: number; end?: number } = {}): void {
  const ext = extname(output).toLowerCase();
  if (!['.mp4', '.png'].includes(ext)) throw new Error('标准化仅支持 .mp4 或 .png 输出');
  const { duration, codec } = probe(input);
  const start = options.start ?? 0;
  const end = options.end ?? (duration || 6);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    (duration ? end > duration + 1e-6 : start !== 0)
  )
    throw new Error('裁剪区间无效或超出素材时长');
  // 先从最近一秒开始解码，再按输出帧率裁剪，保留跨越起点的 GIF 帧和视频尾帧。
  const seek = ['gif', 'webp_anim', 'apng'].includes(codec) ? 0 : Math.max(0, Math.floor(start) - 1);
  const read = [
    '-err_detect',
    'explode',
    ...(seek ? ['-ss', String(seek)] : []),
    ...source(input),
    '-map',
    '0:V:0',
  ];
  const frames = Math.max(1, Math.round((end - start) * 30));
  const filters = [
    'fps=30:start_time=0',
    'tpad=stop_mode=clone:stop=' + (duration ? 2 : frames),
    'trim=start_frame=' + Math.floor((start - seek) * 30 + 1e-6),
    'setpts=PTS-STARTPTS',
  ];
  // -map_metadata 只覆盖容器及流标签。转完方向后还须清除帧里的 EXIF 等信息。
  const clean = 'metadata=mode=delete,sidedata=mode=delete';
  if (ext === '.png') {
    const clip = duration ? [...filters, clean].join(',') : clean;
    encode(input, output, [...read, '-vf', clip, '-frames:v', '1', '-c:v', 'png', '-update', '1']);
    return;
  }
  filters.push('pad=ceil(iw/2)*2:ceil(ih/2)*2', clean);
  encode(input, output, [
    ...read,
    '-vf',
    filters.join(','),
    '-frames:v',
    String(frames),
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
  ]);
}

/** 从横片截取功能演示，按 15 fps 采样，最后四帧渐变回首帧。 */
export function gifFromVideo(input: string, output: string, start: number, duration: number): void {
  if (extname(output).toLowerCase() !== '.gif') throw new Error('动图输出须为 .gif');
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(duration) || duration < 5 || duration > 8) {
    throw new Error('请指定有效起点和 5–8 秒时长');
  }
  const sourceDuration = probe(input).duration;
  if (start + duration > sourceDuration + 1 + 1e-6) throw new Error('动图缺少超过一秒的素材');
  const count = Math.round(duration * 15);
  const delay = Math.round(duration * 100) - Math.round(((count - 1) * 100) / 15);
  // 缩小并限帧后再分流到调色板，最多缓存 120 张 800×450 画面。
  const graph = [
    '[0:V:0]setpts=PTS-STARTPTS,fps=15:start_time=0',
    'scale=800:450:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos:reset_sar=1',
    'pad=800:450:(ow-iw)/2:(oh-ih)/2:color=0x121326,setsar=1,format=gbrp',
    'tpad=stop_mode=clone:stop=18,trim=end_frame=' +
      count +
      ',split[main][first];[first]trim=end_frame=1[still];' +
      "[main][still]blend=all_expr='B+(A-B)*(" +
      count +
      "-N)/4':enable='gte(n," +
      (count - 4) +
      ")'",
    'format=rgb24,split[raw][pal];[pal]palettegen=stats_mode=full[p];' +
      '[raw][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle[out]',
  ].join(',');
  encode(input, output, [
    '-ss',
    String(start),
    '-t',
    String(duration),
    ...source(input),
    '-filter_complex',
    graph,
    '-map',
    '[out]',
    '-loop',
    '0',
    '-final_delay',
    String(delay),
  ]);
}
