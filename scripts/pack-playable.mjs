import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const zipPath = path.join(releaseDir, 'youtube-playable.zip');

const MAX_INDIVIDUAL_BYTES = 30 * 1024 * 1024;
const RECOMMENDED_INDIVIDUAL_BYTES = 512 * 1024;
const RECOMMENDED_INITIAL_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ directory does not exist. Run "npm run build" first.');
}

const indexPath = path.join(distDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  throw new Error('dist/index.html missing at root of bundle.');
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const scriptMatches = [...indexHtml.matchAll(/<script\b([^>]*)>/gi)];
if (scriptMatches.length === 0) {
  throw new Error('No <script> tags found in dist/index.html');
}

const firstScriptAttrs = scriptMatches[0][1];
if (!/src=["']https:\/\/www\.youtube\.com\/game_api\/v1["']/i.test(firstScriptAttrs)) {
  throw new Error(
    `First <script> in dist/index.html MUST load https://www.youtube.com/game_api/v1. Found: ${firstScriptAttrs}`
  );
}
if (/\b(async|defer)\b/i.test(firstScriptAttrs)) {
  throw new Error('YouTube Playables SDK script MUST NOT use async or defer.');
}

// Ensure relative asset paths (never root-absolute /assets/)
if (/(src|href)=["']\/assets\//i.test(indexHtml)) {
  throw new Error('Found root-absolute /assets/ reference in index.html; Playables requires relative ./assets/ paths.');
}

const files = walkFiles(distDir);
let totalBytes = 0;
const oversizedWarnings = [];

// Allowed URLs in bundled code (YouTube SDK + standard XML/SVG namespaces)
const URL_REGEX = /https?:\/\/[^\s"'`)<>\\]+/gi;
const ALLOWED_URL_PREFIXES = [
  'https://www.youtube.com/game_api/',
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/1999/xlink',
];

for (const file of files) {
  const rel = path.relative(distDir, file).replace(/\\/g, '/');
  const size = fs.statSync(file).size;
  totalBytes += size;

  if (size >= MAX_INDIVIDUAL_BYTES) {
    throw new Error(`File ${rel} (${size} bytes) exceeds 30 MiB YouTube Playables hard limit.`);
  }
  if (size > RECOMMENDED_INDIVIDUAL_BYTES) {
    oversizedWarnings.push(`${rel} (${(size / 1024).toFixed(1)} KiB > 512 KiB recommended)`);
  }

  if (/\.(html|js|css)$/i.test(rel)) {
    const content = fs.readFileSync(file, 'utf8');
    const urls = content.match(URL_REGEX) ?? [];
    for (const url of urls) {
      if (!ALLOWED_URL_PREFIXES.some((prefix) => url.startsWith(prefix))) {
        throw new Error(`Forbidden external URL detected in ${rel}: ${url}`);
      }
    }
  }
}

// Also verify our own TypeScript sources do not use eval() or new Function()
const srcFiles = walkFiles(path.join(rootDir, 'src'));
for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (/\beval\s*\(|new\s+Function\s*\(/.test(content)) {
    throw new Error(`Unsafe dynamic code evaluation found in ${path.relative(rootDir, file)}`);
  }
}

if (totalBytes >= RECOMMENDED_INITIAL_BYTES) {
  throw new Error(`Total bundle (${totalBytes} bytes) exceeds 15 MiB recommended initial download budget.`);
}
if (totalBytes >= MAX_TOTAL_BYTES) {
  throw new Error(`Total bundle (${totalBytes} bytes) exceeds 250 MiB Playables limit.`);
}

fs.mkdirSync(releaseDir, { recursive: true });
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

// Create clean zip with index.html directly at root using Python's standard zipfile module
const pyScript = `
import os, zipfile
dist_dir = r'''${distDir}'''
zip_path = r'''${zipPath}'''
with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, _, filenames in os.walk(dist_dir):
        for fn in filenames:
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, dist_dir).replace('\\\\', '/')
            zf.write(full, rel)
with zipfile.ZipFile(zip_path, 'r') as zf:
    names = zf.namelist()
    assert 'index.html' in names, 'index.html missing from zip root'
    print('ZIP_ENTRIES:', len(names))
`;
const pyOut = execFileSync('python', ['-c', pyScript], { encoding: 'utf8' }).trim();
const zipSize = fs.statSync(zipPath).size;

console.log('YouTube Playables Compliance Check: PASS');
console.log(`- Files in bundle: ${files.length}`);
console.log(`- Uncompressed total: ${(totalBytes / 1024).toFixed(1)} KiB`);
console.log(`- Packaged zip (${pyOut}): ${(zipSize / 1024).toFixed(1)} KiB -> release/youtube-playable.zip`);
if (oversizedWarnings.length > 0) {
  console.log(`- Advisory chunk notes: ${oversizedWarnings.join(', ')}`);
}
