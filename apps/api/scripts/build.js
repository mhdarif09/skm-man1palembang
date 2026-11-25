/**
 * API "build" step.
 * The API runs as plain ESM on Node — there is no transpilation. The build
 * therefore verifies that every source file parses (syntax gate before deploy)
 * and that the Prisma client is generated.
 *
 * Usage: npm run build  (from apps/api)
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK_DIRS = ['src', 'prisma', 'scripts', 'tests'];
const EXTENSIONS = new Set(['.js', '.mjs']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (EXTENSIONS.has(path.extname(entry))) {
      out.push(full);
    }
  }
  return out;
}

const files = [];
for (const dir of CHECK_DIRS) {
  const full = path.join(API_ROOT, dir);
  try {
    if (statSync(full).isDirectory()) walk(full, files);
  } catch {
    // optional directory (e.g. scripts) may not exist
  }
}

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed += 1;
    console.error(`Syntax error in ${path.relative(API_ROOT, file)}:`);
    console.error(String(err.stderr || err.message));
  }
}

// Prisma client must be generated before the API can start.
try {
  execFileSync('npx', ['prisma', 'generate'], { cwd: API_ROOT, stdio: 'pipe' });
} catch (err) {
  failed += 1;
  console.error('prisma generate failed:');
  console.error(String(err.stderr || err.message));
}

if (failed > 0) {
  console.error(`Build failed: ${failed} problem(s).`);
  process.exit(1);
}
console.log(`Build OK — ${files.length} files syntax-checked, Prisma client generated.`);
