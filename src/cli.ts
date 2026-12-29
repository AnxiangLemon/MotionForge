import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { forge, plan } from './forge';
import { initProduct } from './init';

const help = [
  'node --import tsx src/cli.ts init <素材目录或文件> --name <产品名>',
  'node --import tsx src/cli.ts plan <product.json>',
  'node --import tsx src/cli.ts render <product.json> [--focus <场景>] [--style subtle-depth|flat]',
  '  [--only wide,tall,gif,cover,subtitle,copy] [--tall-intro 2|3|4] [--reuse runs/<旧任务>] [--pilot]',
  'node --import tsx src/cli.ts resume runs/<旧任务> [--tall-intro 3]',
].join('\n');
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
    },
  });
  if (!cmd || cmd === 'help' || values.help) return console.log(help);
  if (!input || rest.length) throw Error(help);
  if (cmd === 'init') return console.log(initProduct(input, values.name ?? ''));
  const opts = { ...values, tallIntro: values['tall-intro'] ? Number(values['tall-intro']) : undefined };
  if (cmd === 'resume') {
    const job = JSON.parse(readFileSync(resolve(input, 'job.json'), 'utf8'));
    const result = await forge(resolve(input, 'takes', 'original', '.motionforge.json'), {
      ...opts,
      reuse: input,
      only: opts.only ?? job.targets.join(','),
      pilot: job.profile === 'pilot',
      tallIntro: opts.tallIntro ?? job.tallIntro,
    });
    if (result.status !== 'complete') process.exitCode = 2;
    return;
  }
  if (cmd === 'plan') {
    const { p, wanted, cuts } = plan(input, opts);
    return console.log(
      JSON.stringify(
        { name: p.name, focus: p.focus, targets: [...wanted], cuts: opts.pilot ? { wide: cuts.wide } : cuts },
        null,
        2,
      ),
    );
  }
  if (cmd !== 'render') throw Error(help);
  const result = await forge(input, opts);
  if (result.status !== 'complete') process.exitCode = 2;
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
