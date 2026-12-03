import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CellType,
  DEFAULT_MINO_FALL_INTERVAL,
  DEFAULT_TUNING_PARAMS,
  Direction,
  PLAYABLE_HEIGHT,
  StageConfig,
  StageWorld,
} from '../core/types';
import rawStagesPack from './stages.json';

/**
 * 1ステージ分のJSON定義フォーマット（オリジナル『テトリスプラス』準拠）
 */
export interface StageJson {
  id: number;
  world?: StageWorld;
  name?: string;
  description?: string;
  ceiling: {
    initialY: number;
    totalLimitSeconds?: number;
    penaltySecondsPerBlock?: number;
  };
  professor: {
    x: number;
    y: number;
    dir: Direction;
  };
  minoFallIntervalFrames?: number;
  /** 15行 × 各10文字（'.'=空, I/O/S/Z/J/L/T=7色, G=灰色） */
  grid: string[];
}

/**
 * 全ステージを1つのJSONファイルにまとめるパック形式
 */
export interface StagePackJson {
  version: number;
  stages: StageJson[];
}

/**
 * ワールド定義・表示ラベル（オリジナル『テトリスプラス』の5大遺跡）
 */
export const WORLD_ORDER: StageWorld[] = [
  'egypt',
  'angkor_wat',
  'maya',
  'knossos',
  'atlantis',
];

export const WORLD_LABELS: Record<StageWorld, string> = {
  egypt: 'エジプト',
  angkor_wat: 'アンコールワット',
  maya: 'マヤ',
  knossos: 'クノッソス',
  atlantis: 'アトランティス',
};

const VALID_WORLDS: ReadonlySet<string> = new Set<StageWorld>(WORLD_ORDER);

const CHAR_TO_CELL: Record<string, CellType> = {
  '.': CellType.EMPTY,
  ' ': CellType.EMPTY,
  '0': CellType.EMPTY,
  I: CellType.COLOR_I,
  O: CellType.COLOR_O,
  S: CellType.COLOR_S,
  Z: CellType.COLOR_Z,
  J: CellType.COLOR_J,
  L: CellType.COLOR_L,
  T: CellType.COLOR_T,
  G: CellType.COLOR_GRAY,
};

const CELL_TO_CHAR: Record<CellType, string> = {
  [CellType.EMPTY]: '.',
  [CellType.COLOR_I]: 'I',
  [CellType.COLOR_O]: 'O',
  [CellType.COLOR_S]: 'S',
  [CellType.COLOR_Z]: 'Z',
  [CellType.COLOR_J]: 'J',
  [CellType.COLOR_L]: 'L',
  [CellType.COLOR_T]: 'T',
  [CellType.COLOR_GRAY]: 'G',
};

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function parseDirection(val: unknown): Direction {
  return val === 'LEFT' ? 'LEFT' : 'RIGHT';
}

function parseWorld(val: unknown): StageWorld | undefined {
  if (typeof val === 'string' && VALID_WORLDS.has(val)) {
    return val as StageWorld;
  }
  return undefined;
}

/**
 * 15行 × 10文字の文字列配列を内部グリッド (number[][]) に変換する
 */
export function parseGridStrings(grid: string[]): number[][] {
  if (grid.length !== BOARD_HEIGHT) {
    throw new Error(
      `grid の行数が不正です (期待: ${BOARD_HEIGHT}, 実際: ${grid.length})`
    );
  }

  return grid.map((row, y) => {
    if (typeof row !== 'string' || row.length !== BOARD_WIDTH) {
      throw new Error(
        `grid[${y}] の列数が不正です (期待: ${BOARD_WIDTH}, 実際: ${
          typeof row === 'string' ? row.length : '非文字列'
        })`
      );
    }

    const cells: number[] = [];
    for (let x = 0; x < BOARD_WIDTH; x++) {
      const ch = row[x].toUpperCase();
      const cell = CHAR_TO_CELL[ch];
      if (cell === undefined) {
        throw new Error(
          `grid[${y}][${x}] に不正な文字 "${row[x]}" が含まれています（使用可能: ., I, O, S, Z, J, L, T, G）`
        );
      }
      cells.push(cell);
    }
    return cells;
  });
}

/**
 * 内部グリッド (number[][]) を 15行 × 10文字の文字列配列に変換する
 */
export function serializeGridToStrings(grid: number[][]): string[] {
  return Array.from({ length: BOARD_HEIGHT }, (_, y) => {
    let line = '';
    for (let x = 0; x < BOARD_WIDTH; x++) {
      const rawVal = grid[y]?.[x] ?? CellType.EMPTY;
      const cell =
        rawVal >= CellType.COLOR_I && rawVal <= CellType.COLOR_GRAY
          ? (rawVal as CellType)
          : CellType.EMPTY;
      line += CELL_TO_CHAR[cell];
    }
    return line;
  });
}

/**
 * 単一ステージのJSON（新フォーマット StageJson、または旧フォーマット StageConfig）を StageConfig に変換する
 */
export function parseStageEntry(raw: unknown): StageConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('ステージデータがオブジェクトではありません');
  }
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'number' && Number.isFinite(obj.id) ? obj.id : 1;
  const world = parseWorld(obj.world);
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim()
      : `Stage ${id}`;
  const description = typeof obj.description === 'string' ? obj.description : '';

  // 新フォーマット (grid: string[], professor, ceiling)
  if (Array.isArray(obj.grid) && obj.professor && typeof obj.professor === 'object') {
    const prof = obj.professor as Record<string, unknown>;
    const ceil =
      obj.ceiling && typeof obj.ceiling === 'object'
        ? (obj.ceiling as Record<string, unknown>)
        : {};

    const initialCeilingY = clampInt(
      typeof ceil.initialY === 'number' ? ceil.initialY : 1,
      1,
      BOARD_HEIGHT - 4
    );
    const totalLimitSeconds =
      typeof ceil.totalLimitSeconds === 'number' && ceil.totalLimitSeconds > 0
        ? ceil.totalLimitSeconds
        : DEFAULT_TUNING_PARAMS.ceilingTotalSeconds;
    const penaltySecondsPerBlock =
      typeof ceil.penaltySecondsPerBlock === 'number' && ceil.penaltySecondsPerBlock >= 0
        ? ceil.penaltySecondsPerBlock
        : DEFAULT_TUNING_PARAMS.ceilingPenaltySeconds;
    const minoFallIntervalFrames =
      typeof obj.minoFallIntervalFrames === 'number' && obj.minoFallIntervalFrames >= 1
        ? Math.round(obj.minoFallIntervalFrames)
        : DEFAULT_MINO_FALL_INTERVAL;

    const profX = clampInt(
      typeof prof.x === 'number' ? prof.x : 0,
      0,
      BOARD_WIDTH - 2
    );
    const profY = clampInt(
      typeof prof.y === 'number' ? prof.y : initialCeilingY + 1,
      0,
      BOARD_HEIGHT - 2
    );

    return {
      id,
      world,
      name,
      description,
      boardWidth: BOARD_WIDTH,
      boardHeight: BOARD_HEIGHT,
      playableHeight: PLAYABLE_HEIGHT,
      initialCeilingY,
      totalLimitSeconds,
      penaltySecondsPerBlock,
      minoFallIntervalFrames,
      professorStart: {
        x: profX,
        y: profY,
        dir: parseDirection(prof.dir),
      },
      initialGrid: parseGridStrings(obj.grid as string[]),
    };
  }

  // 旧フォーマット互換 (initialGrid: number[][], professorStart)
  if (
    Array.isArray(obj.initialGrid) &&
    obj.professorStart &&
    typeof obj.professorStart === 'object'
  ) {
    const prof = obj.professorStart as Record<string, unknown>;
    const initialCeilingY = clampInt(
      typeof obj.initialCeilingY === 'number' ? obj.initialCeilingY : 1,
      1,
      BOARD_HEIGHT - 4
    );
    const totalLimitSeconds =
      typeof obj.totalLimitSeconds === 'number' && obj.totalLimitSeconds > 0
        ? obj.totalLimitSeconds
        : DEFAULT_TUNING_PARAMS.ceilingTotalSeconds;
    const penaltySecondsPerBlock =
      typeof obj.penaltySecondsPerBlock === 'number' && obj.penaltySecondsPerBlock >= 0
        ? obj.penaltySecondsPerBlock
        : DEFAULT_TUNING_PARAMS.ceilingPenaltySeconds;
    const minoFallIntervalFrames =
      typeof obj.minoFallIntervalFrames === 'number' && obj.minoFallIntervalFrames >= 1
        ? Math.round(obj.minoFallIntervalFrames)
        : DEFAULT_MINO_FALL_INTERVAL;

    const normalizedGrid = Array.from({ length: BOARD_HEIGHT }, (_, y) =>
      Array.from({ length: BOARD_WIDTH }, (_, x) => {
        const row = (obj.initialGrid as unknown[])[y];
        const val = Array.isArray(row) ? Number(row[x]) : 0;
        return val >= CellType.COLOR_I && val <= CellType.COLOR_GRAY ? val : 0;
      })
    );

    return {
      id,
      world,
      name,
      description,
      boardWidth: BOARD_WIDTH,
      boardHeight: BOARD_HEIGHT,
      playableHeight: PLAYABLE_HEIGHT,
      initialCeilingY,
      totalLimitSeconds,
      penaltySecondsPerBlock,
      minoFallIntervalFrames,
      professorStart: {
        x: clampInt(typeof prof.x === 'number' ? prof.x : 0, 0, BOARD_WIDTH - 2),
        y: clampInt(
          typeof prof.y === 'number' ? prof.y : initialCeilingY + 1,
          0,
          BOARD_HEIGHT - 2
        ),
        dir: parseDirection(prof.dir),
      },
      initialGrid: normalizedGrid,
    };
  }

  throw new Error('対応していないステージJSON形式です');
}

/**
 * ステージパックJSON（{ version, stages: [...] }）または単体ステージJSONを読み込み、StageConfig[] を返す
 */
export function parseStagesFromJson(raw: unknown): StageConfig[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('JSONのルートがオブジェクトではありません');
  }
  const obj = raw as Record<string, unknown>;

  if (Array.isArray(obj.stages)) {
    if (obj.stages.length === 0) {
      throw new Error('stages 配列が空です');
    }
    return obj.stages.map((entry, idx) => {
      try {
        return parseStageEntry(entry);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`stages[${idx}] の読み込みエラー: ${msg}`);
      }
    });
  }

  return [parseStageEntry(raw)];
}

/**
 * StageConfig を単体ステージの StageJson に変換する
 */
export function serializeStageToJson(stage: StageConfig): StageJson {
  const result: StageJson = {
    id: stage.id,
    ...(stage.world ? { world: stage.world } : {}),
    name: stage.name,
    ...(stage.description ? { description: stage.description } : {}),
    ceiling: {
      initialY: stage.initialCeilingY,
      totalLimitSeconds: stage.totalLimitSeconds,
      penaltySecondsPerBlock: stage.penaltySecondsPerBlock,
    },
    professor: {
      x: stage.professorStart.x,
      y: stage.professorStart.y,
      dir: stage.professorStart.dir,
    },
    minoFallIntervalFrames: stage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL,
    grid: serializeGridToStrings(stage.initialGrid),
  };
  return result;
}

/**
 * 複数ステージを1つの StagePackJson にシリアライズする
 */
export function serializeStagePackToJson(stages: StageConfig[]): StagePackJson {
  return {
    version: 1,
    stages: stages.map(serializeStageToJson),
  };
}

/**
 * src/stages/stages.json および src/stages/data 配下の全JSONを自動読み込みして統合する。
 * - 単体ステージJSON（StageJson）と複数ステージパックJSON（{ version, stages: [...] }）の両方に対応
 * - 同じ id のステージが data/ 配下にある場合は data/ 側を優先
 * - 最終的に id 昇順でソートして返す
 */
function loadAllBundledStages(): StageConfig[] {
  const stageMap = new Map<number, StageConfig>();

  // 1. ベースの stages.json を読み込み
  const baseStages = parseStagesFromJson(rawStagesPack);
  for (const st of baseStages) {
    stageMap.set(st.id, st);
  }

  // 2. src/stages/data/**/*.json を自動読み込み（ファイルパス順）
  const dataModules = import.meta.glob('./data/**/*.json', {
    eager: true,
    import: 'default',
  }) as Record<string, unknown>;

  const sortedPaths = Object.keys(dataModules).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  for (const filePath of sortedPaths) {
    const raw = dataModules[filePath];
    try {
      const parsed = parseStagesFromJson(raw);
      for (const st of parsed) {
        stageMap.set(st.id, st);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[stageLoader] ${filePath} の読み込みに失敗しました: ${msg}`);
    }
  }

  return Array.from(stageMap.values()).sort((a, b) => a.id - b.id);
}

/**
 * バンドルされた全公式ステージ（id 昇順）
 */
export const STAGES: StageConfig[] = loadAllBundledStages();
