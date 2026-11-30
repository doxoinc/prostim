// The Chrome already installed on this Mac, driven headless by puppeteer-core (no browser download).
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const candidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean);

export const chromePath = candidates.find(path => existsSync(path));

export function launch(options = {}) {
  if (!chromePath) throw new Error('Chrome not found: set CHROME_PATH');
  return puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none'], ...options });
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const here = path => new URL(path, import.meta.url);
export const herePath = path => fileURLToPath(new URL(path, import.meta.url));
