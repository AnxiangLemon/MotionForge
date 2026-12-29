import { resolve } from 'node:path';
import { availableParallelism } from 'node:os';
import { bundle } from '@remotion/bundler';
import { ensureBrowser, openBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { Film } from './plan';

export async function openRenderer(media: string, work: string) {
  const browserExecutable = process.env.MOTIONFORGE_BROWSER ?? null;
  await ensureBrowser({ browserExecutable, logLevel: 'error' });
  const serveUrl = await bundle({
    entryPoint: resolve('templates/film.tsx'),
    outDir: resolve(work, 'bundle'),
    publicDir: media,
  });
  const browser = await openBrowser('chrome', { browserExecutable, chromiumOptions: { headless: true } });
  const options = { serveUrl, browserExecutable, puppeteerInstance: browser };
  const concurrency = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2)));
  return {
    close: () => browser.close({ silent: true }),
    async render(inputProps: Film, output: string, frame?: number) {
      const composition = await selectComposition({ ...options, id: 'Product', inputProps });
      const common = { ...options, composition, inputProps };
      if (inputProps.cover || frame !== undefined) {
        await renderStill({ ...common, output, frame: frame ?? 0, imageFormat: 'png' });
      } else {
        let last = 0;
        await renderMedia({
          ...common,
          outputLocation: output,
          codec: 'h264',
          crf: 16,
          muted: true,
          pixelFormat: 'yuv420p',
          jpegQuality: 96,
          concurrency,
          x264Preset: 'veryfast',
          colorSpace: 'bt709',
          onProgress: ({ progress }) => {
            const n = Math.floor(progress * 10);
            if (n > last) {
              last = n;
              console.error(inputProps.layout + ' ' + n * 10 + '%');
            }
          },
        });
      }
    },
  };
}
