import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { defineConfig, type Plugin } from 'vite';

const VALID_WORLDS = new Set(['egypt', 'angkor_wat', 'maya', 'knossos', 'atlantis']);

const TUNING_PARAM_KEYS = [
  'stageIntroSeconds',
  'lookAroundFrames',
  'ceilingTotalSeconds',
  'ceilingPenaltySeconds',
  'minoLockDelayFrames',
  'minoMaxGroundedRotations',
  'walkFramesNormal',
  'walkFramesPanic',
  'turnFramesNormal',
  'turnFramesPanic',
  'climb1Frames',
  'climb2Frames',
  'climbEasingStrength',
  'cliffFallOverlapAllowance',
  'lineClearFallOverlapAllowance',
  'turnsBeforeSleep',
  'wakeUpFrames',
  'fallFramesPerCell',
  'fallStartleFrames',
  'fallOuchFrames',
] as const;

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function findStageFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findStageFilesRecursively(full));
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      results.push(full);
    }
  }
  return results;
}

/**
 * ローカル開発サーバー (npm run dev) 専用プラグイン。
 * 本番ビルド (npm run build / GitHub Pages) には一切含まれない。
 */
function devStudioApiPlugin(): Plugin {
  return {
    name: 'tetris-plus-dev-studio-api',
    apply: 'serve',
    configureServer(server) {
      const rootDir = server.config.root;
      const stageDataRoot = path.resolve(rootDir, 'src/stages/data');
      const typesFilePath = path.resolve(rootDir, 'src/core/types.ts');

      // 1. ステージJSONを src/stages/data/ に直接追加・上書き保存する API
      server.middlewares.use('/__dev_api/save-stage', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const id = Number(body?.id);
          if (!Number.isInteger(id) || id < 1 || id > 9999) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: 'id は 1〜9999 の整数で指定してください' }));
            return;
          }

          if (!Array.isArray(body.grid) || body.grid.length !== 15) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: 'grid は 15 行の配列である必要があります' }));
            return;
          }

          const world =
            typeof body.world === 'string' && VALID_WORLDS.has(body.world)
              ? body.world
              : undefined;

          const fileName = `stage_${String(id).padStart(3, '0')}.json`;
          const targetDir = world ? path.join(stageDataRoot, world) : stageDataRoot;
          const targetPath = path.join(targetDir, fileName);

          // 同じ id の単体ファイルが別ワールドフォルダに残っていれば重複防止のため削除
          for (const existingPath of findStageFilesRecursively(stageDataRoot)) {
            if (path.basename(existingPath) === fileName && existingPath !== targetPath) {
              try {
                const parsed = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
                if (!Array.isArray(parsed.stages) && parsed.id === id) {
                  fs.unlinkSync(existingPath);
                }
              } catch {
                // ignore
              }
            }
          }

          fs.mkdirSync(targetDir, { recursive: true });
          fs.writeFileSync(targetPath, `${JSON.stringify(body, null, 2)}\n`, 'utf8');

          const relPath = path.relative(rootDir, targetPath).replace(/\\/g, '/');
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, path: relPath }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: msg }));
        }
      });

      // 2. DEFAULT_TUNING_PARAMS を src/core/types.ts に直接保存する API
      server.middlewares.use('/__dev_api/save-tuning-params', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const lines: string[] = [
            'export const DEFAULT_TUNING_PARAMS: GameTuningParams = {',
          ];
          for (const key of TUNING_PARAM_KEYS) {
            const val = Number(body?.[key]);
            if (!Number.isFinite(val)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: `不正なパラメータ値: ${key}` }));
              return;
            }
            lines.push(`  ${key}: ${val},`);
          }
          lines.push('};');
          const replacementBlock = lines.join('\n');

          const currentSource = fs.readFileSync(typesFilePath, 'utf8');
          const regex =
            /export const DEFAULT_TUNING_PARAMS:\s*GameTuningParams\s*=\s*\{[\s\S]*?\};/;
          if (!regex.test(currentSource)) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                ok: false,
                error: 'src/core/types.ts 内の DEFAULT_TUNING_PARAMS が見つかりません',
              })
            );
            return;
          }

          const updatedSource = currentSource.replace(regex, replacementBlock);
          fs.writeFileSync(typesFilePath, updatedSource, 'utf8');

          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, path: 'src/core/types.ts' }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: msg }));
        }
      });
    },
  };
}

export default defineConfig({
  // GitHub Pages のサブパスURL (https://<user>.github.io/<repo>/) でも
  // 相対パスでJS/CSSが正しく読み込まれるようにする
  base: './',
  plugins: [devStudioApiPlugin()],
  build: {
    // 本番ビルドにはプレイヤー用 index.html のみを含め、dev.html は除外する
    rollupOptions: {
      input: path.resolve(__dirname, 'index.html'),
    },
  },
});
