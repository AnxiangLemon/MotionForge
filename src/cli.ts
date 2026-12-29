import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { productSchema } from './plan';
import { forge, plan } from './forge';
import { initProduct } from './init';
import { verify } from './verify';

const help = [
  'npm start                                     生成虚构示例并复验',
  'npm start -- <素材文件或目录> --name <产品名>    导入、生成、复验',
  'npm start -- <product.json>                   按配置生成并复验',
  'npm run doctor                                检查本机依赖',
  'npm run forge -- <命令> [参数] [--json]',
  '  init <素材目录或文件> --name <产品名>        仅创建产品配置',
  '  schema                                     输出产品配置 JSON Schema',
  '  plan <product.json>                        预览时间线',
  '  render <product.json>                      导出指定素材',
  '  resume runs/<旧任务>                       根据快照重做',
  '  demo | make [文件或目录]                    生成并复验',
  '选项  --focus <场景> --style subtle-depth|flat --only wide,tall,gif,cover,subtitle,copy',
  '      --tall-intro 2|3|4 --reuse runs/<旧任务> --pilot',
].join('\n');

const json = (data: unknown) => console.log(JSON.stringify(data, null, 2));
const machine = process.argv.slice(2).includes('--json');
async function main() {
  const {
    values,
    positionals: [cmd, input, ...rest],
  } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      focus: { type: 'string' },
      style: { type: 'string' },
      only: { type: 'string' },
      'tall-intro': { type: 'string' },
      reuse: { type: 'string' },
      pilot: { type: 'boolean' },
      help: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  if (!cmd || cmd === 'help' || values.help) return machine ? json({ help }) : console.log(help);
  if (rest.length) throw Error(help);
  if (cmd === 'schema' && !input) return json(z.toJSONSchema(productSchema, { io: 'input' }));
  const quick = cmd === 'make' || cmd === 'demo';
  if ((!input && !quick) || (cmd === 'demo' && input !== undefined)) throw Error(help);
  if (cmd === 'init') {
    const config = initProduct(input, values.name ?? '');
    return machine ? json({ status: 'ready', config }) : console.log(config);
  }
  let opts = { ...values, tallIntro: values['tall-intro'] ? Number(values['tall-intro']) : undefined };
  if (cmd === 'plan') {
    const { p, wanted, cuts } = plan(input, opts);
    return json({
      name: p.name,
      focus: p.focus,
      targets: [...wanted],
      cuts: opts.pilot ? { wide: cuts.wide } : cuts,
    });
  }

  let config: string;
  if (quick && input === undefined) {
    if (values.name) throw Error('请在 --name 前提供素材文件或目录');
    const { createDemo } = await import('./demo');
    config = createDemo();
  } else if (cmd === 'make' && !/\.json$/i.test(input)) {
    config = initProduct(input, values.name ?? '我的产品');
  } else if (cmd === 'resume') {
    const job = JSON.parse(readFileSync(resolve(input, 'job.json'), 'utf8'));
    if (!Array.isArray(job.targets)) throw Error('该任务来自专用模板，请使用对应适配器重新导出');
    config = resolve(input, 'takes', 'original', '.motionforge.json');
    opts = {
      ...opts,
      reuse: input,
      only: opts.only ?? job.targets.join(','),
      pilot: job.profile === 'pilot',
      tallIntro: opts.tallIntro ?? job.tallIntro,
    };
  } else if (cmd === 'render' || cmd === 'make') {
    if (values.name) throw Error('已有配置请在 JSON 的 name 字段中修改产品名');
    config = resolve(input);
  } else throw Error(help);

  if (!machine && quick) console.error('配置 ' + config);
  const { dir, status, files } = await forge(config, opts);
  const preview = resolve(dir, 'review', 'index.html'),
    release = resolve(dir, 'release');
  const complete = status === 'complete';
  const result = { config, runDir: dir, preview, release, files: files.map((f) => f.path) };
  if (!complete) process.exitCode = 2;
  if (quick && complete) {
    try {
      await verify(dir);
    } catch (err) {
      // The render is still usable for a separate verification attempt.
      const error = err instanceof Error ? err.message : '预览检查失败';
      process.exitCode = 1;
      if (machine) return json({ ...result, status: 'error', verified: false, error });
      console.error(error);
      return console.error('已保留这批文件。修复问题后可单独复验：npm run verify -- "' + dir + '"');
    }
  }
  if (machine) json({ ...result, status, verified: quick && complete });
  else if (complete) console.log('打开预览 ' + preview + '\n交付目录 ' + release);
}
main().catch((err) => {
  const error = err instanceof Error ? err.message : '任务失败';
  if (machine) json({ status: 'error', error });
  else console.error(error);
  process.exitCode = 1;
});
