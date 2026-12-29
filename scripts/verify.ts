import { resolve } from 'node:path';
import { verify } from '../src/verify';

if (!process.argv[2]) throw Error('请指定 runs/<任务编号>');
await verify(resolve(process.argv[2]));
