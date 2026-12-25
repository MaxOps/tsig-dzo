import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const mode = process.argv[2] === 'remote' ? 'remote' : 'local';
const dbName = process.argv[3] || 'tsig-dzod-db';
const schemaFile = path.join(ROOT_DIR, 'cloudflare', 'schema.sql');
const seedDir = path.join(ROOT_DIR, 'cloudflare', 'seed');

if (!fs.existsSync(seedDir)) {
  console.error('Missing cloudflare/seed/. Run "npm run cf:prepare" first.');
  process.exit(1);
}

const seedFiles = fs
  .readdirSync(seedDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => path.join(seedDir, f));

const allFiles = [schemaFile, ...seedFiles];

for (let i = 0; i < allFiles.length; i++) {
  const file = allFiles[i];
  const rel = path.relative(ROOT_DIR, file);
  console.log(`[${i + 1}/${allFiles.length}] Executing ${rel} (${mode})...`);
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', dbName, `--${mode}`, '--yes', `--file=${rel}`],
    {cwd: ROOT_DIR, stdio: 'inherit'}
  );
}

console.log(`Done! Seeded ${dbName} (${mode}) with ${seedFiles.length} SQL chunk(s).`);
