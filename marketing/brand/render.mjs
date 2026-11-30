// Saves every variant of brand.html as PNG in out/ (Chrome headless through ../trailer's puppeteer-core).
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launch } from '../trailer/chrome.mjs';
const here = path => new URL(path, import.meta.url);
await mkdir(fileURLToPath(here('out/')), { recursive: true });
const browser = await launch({ args: ['--allow-file-access-from-files', '--force-color-profile=srgb'] });
const page = await browser.newPage();
await page.goto(`${here('brand.html').href}?v=avatar-dark`);
await page.waitForSelector('body[data-ready="1"]');
const names = await page.evaluate(() => window.variants);
for (const name of names) {
  await page.goto(`${here('brand.html').href}?v=${name}`);
  await page.waitForSelector('body[data-ready="1"]');
  const box = await page.$('.canvas');
  await box.screenshot({ path: fileURLToPath(here(`out/dotop-${name}.png`)), omitBackground: true });
  console.log('png', name);
}
await browser.close();
