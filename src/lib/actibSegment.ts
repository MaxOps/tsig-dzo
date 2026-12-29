/**
 * Optional ACTib/Botok segmentation bridge for Express (local/dev server).
 *
 * Calls scripts/actib_segment.py via Python. Requires:
 *   pip install botok pyewts
 *
 * Not available on Cloudflare Workers (no Python runtime).
 */

import {spawn} from 'child_process';
import path from 'path';
import {fileURLToPath} from 'url';

export interface ActibToken {
  text: string;
  wylie: string;
  pos: string;
  is_punct: boolean;
}

export interface ActibSegmentResult {
  ok: boolean;
  tokens?: ActibToken[];
  engine?: string;
  error?: string;
  detail?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// src/lib -> repo root
const REPO_ROOT = path.resolve(__dirname, '../..');
const SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'actib_segment.py');

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Run ACTib-style Botok segmentation on Tibetan Unicode or Wylie text.
 * Returns null if Python/botok is unavailable.
 */
export function segmentWithActib(
  text: string,
  opts?: {splitAffixes?: boolean; timeoutMs?: number; pythonPath?: string}
): Promise<ActibSegmentResult> {
  const splitAffixes = opts?.splitAffixes !== false;
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const python = opts?.pythonPath || process.env.ACTIB_PYTHON || process.env.PYTHON || 'python3';

  return new Promise((resolve) => {
    const args = [SCRIPT_PATH, '--text', text];
    if (splitAffixes) {
      args.push('--split-affixes');
    } else {
      args.push('--no-split-affixes');
    }

    const child = spawn(python, args, {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ok: false, error: `actib_segment timed out after ${timeoutMs}ms`});
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        ok: false,
        error: `Failed to start Python (${python}): ${err.message}`,
        detail: 'Install botok: pip install botok pyewts',
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const raw = stdout.trim() || stderr.trim();
      if (!raw) {
        resolve({
          ok: false,
          error: `actib_segment exited ${code} with empty output`,
          detail: stderr.slice(0, 500) || undefined,
        });
        return;
      }
      try {
        const parsed = JSON.parse(raw) as ActibSegmentResult;
        resolve(parsed);
      } catch {
        resolve({
          ok: false,
          error: 'Invalid JSON from actib_segment.py',
          detail: raw.slice(0, 500),
        });
      }
    });
  });
}

/** True when ACTIB_SEGMENTER=1 or segmenter query requests actib. */
export function isActibSegmenterEnabled(queryValue?: string): boolean {
  if (queryValue && /^(actib|botok)$/i.test(queryValue.trim())) return true;
  if (process.env.ACTIB_SEGMENTER === '1' || process.env.ACTIB_SEGMENTER === 'true') {
    return true;
  }
  return false;
}
