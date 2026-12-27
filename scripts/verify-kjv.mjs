import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.verify-kjv');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const compiled = spawnSync(
  'npx',
  [
    'tsc',
    'src/services/bibleService.ts',
    '--outDir',
    outDir,
    '--module',
    'esnext',
    '--target',
    'es2022',
    '--moduleResolution',
    'bundler',
    '--skipLibCheck',
    '--ignoreConfig',
    '--strict',
  ],
  { cwd: root, encoding: 'utf8' },
);

if (compiled.status !== 0) {
  process.stderr.write(compiled.stdout || '');
  process.stderr.write(compiled.stderr || '');
  process.exit(compiled.status ?? 1);
}

const { parseKjv, getChapter } = await import(pathToFileURL(join(outDir, 'services/bibleService.js')).href);
const raw = JSON.parse(readFileSync(join(root, 'public/data/kjv.json'), 'utf8'));
const bible = parseKjv(raw);

const genesis = getChapter(bible, 1, 1)?.verses.find((verse) => verse.verse === 1);
const revelationBook = bible.books.find((book) => book.bookNumber === 66);
const revelation = getChapter(bible, 66, 22)?.verses.find((verse) => verse.verse === 21);
const genesisSource = raw.verses.find((verse) => verse.book === 1 && verse.chapter === 1 && verse.verse === 1);
const revelationSource = raw.verses.find((verse) => verse.book === 66 && verse.chapter === 22 && verse.verse === 21);

const checks = [
  ['book count', bible.books.length === 66, String(bible.books.length)],
  ['verse count', bible.verseCount === raw.verses.length, String(bible.verseCount)],
  ['Genesis 1:1 matches source', genesis?.text === genesisSource?.text, genesis?.text ?? ''],
  ['Revelation 22:21 matches source', revelation?.text === revelationSource?.text, revelation?.text ?? ''],
  ['last book is Revelation', revelationBook?.name === 'Revelation', revelationBook?.name ?? ''],
];

let failed = false;
for (const [label, ok, detail] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${detail}`);
  if (!ok) failed = true;
}

rmSync(outDir, { recursive: true, force: true });
if (failed) process.exit(1);
