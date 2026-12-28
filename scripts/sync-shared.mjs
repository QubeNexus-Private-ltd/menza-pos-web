import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const possibleSrcDirs = [
  path.resolve(__dirname, '../../Menza/src'),
  path.resolve('D:/Menza/src'),
  path.resolve(__dirname, '../../src'),
];
const monorepoSrcDir = possibleSrcDirs.find((d) => fs.existsSync(d)) || possibleSrcDirs[0];
const localSharedDir = path.resolve(__dirname, '../shared');

// Platform-specific files that must NOT overwrite web/shared state
const EXCLUDED_SHARED_FILES = new Set([
  'presentation/state/usePrinterStore.ts',
  'core/printer/hindiReceiptPrinter.ts',
]);

function copyFolderSync(src, dest, baseSrc = src) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    const relPosix = path.relative(baseSrc, srcPath).replace(/\\/g, '/');

    if (EXCLUDED_SHARED_FILES.has(relPosix)) {
      continue;
    }

    if (entry.isDirectory()) {
      copyFolderSync(srcPath, destPath, baseSrc);
    } else {
      // Only copy if source is newer than destination or destination is missing
      let shouldCopy = true;
      if (fs.existsSync(destPath)) {
        const srcStat = fs.statSync(srcPath);
        const destStat = fs.statSync(destPath);
        if (srcStat.mtimeMs <= destStat.mtimeMs) {
          shouldCopy = false;
        }
      }
      if (shouldCopy) {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }
}

const possiblePaymentsDirs = [
  path.resolve(__dirname, '../../Menza/payments'),
  path.resolve('D:/Menza/payments'),
  path.resolve(__dirname, '../../payments'),
];
const monorepoPaymentsDir = possiblePaymentsDirs.find((d) => fs.existsSync(d)) || possiblePaymentsDirs[0];
const localPaymentsDir = path.resolve(__dirname, '../payments');

// Auto-clear stale production build artifacts when launching development mode
// This prevents Next.js 15 'SegmentViewNode not found in React Client Manifest' crash
const nextDir = path.resolve(__dirname, '../.next');
const buildIdFile = path.join(nextDir, 'BUILD_ID');
if (process.argv.includes('--dev') && fs.existsSync(buildIdFile)) {
  console.log('[sync-shared] Clearing stale production .next cache before dev launch...');
  try {
    fs.rmSync(nextDir, { recursive: true, force: true });
  } catch (err) {
    console.warn('[sync-shared] Warning: Could not clear .next directory:', err.message);
  }
}

if (fs.existsSync(monorepoSrcDir)) {
  console.log('[sync-shared] Syncing core business logic from ../src to ./shared...');
  copyFolderSync(monorepoSrcDir, localSharedDir);
  if (fs.existsSync(monorepoPaymentsDir)) {
    copyFolderSync(monorepoPaymentsDir, localPaymentsDir);
  }
  const possibleAppJsonFiles = [
    path.resolve(__dirname, '../../Menza/app.json'),
    path.resolve('F:/Menza/app.json'),
    path.resolve(__dirname, '../../app.json'),
  ];
  const monorepoAppJson = possibleAppJsonFiles.find((p) => fs.existsSync(p));
  if (monorepoAppJson) {
    fs.copyFileSync(monorepoAppJson, path.resolve(__dirname, '../app.json'));
  }
  console.log('[sync-shared] Sync completed successfully.');
} else {
  console.log('[sync-shared] Standalone environment detected (e.g. Vercel deployment), using bundled ./shared and ./payments.');
}
