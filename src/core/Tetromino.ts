import { Board } from './Board';
import {
  CellType,
  DEFAULT_MINO_FALL_INTERVAL,
  MINO_TO_CELL,
  RotationShapeTable,
  TETROMINO_TYPES,
  TetrominoType,
} from './types';

/**
 * 1996年アーケード準拠の7種テトリミノ回転形状テーブルのデフォルト値（4×4ローカル座標）
 * ユーザーがGUIの回転法則エディタから自由に変更・保存可能。
 */
export const DEFAULT_SHAPES: RotationShapeTable = {
  I: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
  ],
  O: [
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
  ],
  T: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [1, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [1, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
  ],
  L: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [1, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [1, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
  ],
  J: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [1, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [1, 0, 0, 0],
      [1, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 1, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
  ],
  S: [
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [1, 0, 0, 0],
      [1, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 1, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [1, 0, 0, 0],
      [1, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 0],
    ],
  ],
  Z: [
    [
      [0, 0, 0, 0],
      [1, 1, 0, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [1, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 0],
      [1, 1, 0, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [1, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  ],
};

export function cloneShapeTable(table: RotationShapeTable): RotationShapeTable {
  return JSON.parse(JSON.stringify(table)) as RotationShapeTable;
}

export interface ActiveTetromino {
  type: TetrominoType;
  rotation: number; // 0, 1, 2, 3
  x: number;
  y: number;
  fallTimer: number;
  lockTimer: number;
  isGrounded: boolean;
  groundedRotations: number;
}

export class TetrominoManager {
  public current: ActiveTetromino | null = null;
  public next: TetrominoType;
  public shapes: RotationShapeTable;

  /**
   * 出現順序抽選管理
   * 【本家ルール】
   * - リトライするたびに毎回ランダムなツモ順になる。
   * - 最初の2つ（generatedCount === 0 と 1）に関しては連続して同じミノが出現する可能性がある（7種から完全ランダム）。
   * - 3つ目以降（generatedCount >= 2）に関しては、直前のミノ（lastGeneratedType）と必ず異なるミノが出現する（直前を除いた6種から抽選）。
   */
  public generatedCount = 0;
  private lastGeneratedType: TetrominoType | null = null;

  public normalFallInterval = DEFAULT_MINO_FALL_INTERVAL;
  public readonly softDropInterval = 3;
  public lockDelayFrames = 28;
  public maxGroundedRotations = 8;

  constructor(
    lockDelayFrames = 28,
    maxGroundedRotations = 8,
    customShapes?: RotationShapeTable
  ) {
    this.lockDelayFrames = lockDelayFrames;
    this.maxGroundedRotations = maxGroundedRotations;
    this.shapes = customShapes ? cloneShapeTable(customShapes) : cloneShapeTable(DEFAULT_SHAPES);
    this.generatedCount = 0;
    this.lastGeneratedType = null;
    this.next = this.pullNextType();
  }

  /**
   * リトライ・ステージ開始時にツモ抽選状態をリセットし、毎回新しいツモ順を生成する
   */
  public reset(): void {
    this.current = null;
    this.generatedCount = 0;
    this.lastGeneratedType = null;
    this.next = this.pullNextType();
  }

  public setShapes(newShapes: RotationShapeTable): void {
    this.shapes = cloneShapeTable(newShapes);
  }

  private pullNextType(): TetrominoType {
    let selected: TetrominoType;

    if (this.generatedCount < 2 || this.lastGeneratedType === null) {
      // 最初の2つ（1個目・2個目）は連続して同じミノが出現する可能性がある
      const idx = Math.floor(Math.random() * TETROMINO_TYPES.length);
      selected = TETROMINO_TYPES[idx];
    } else {
      // 3つ目以降は直前のミノと必ず異なるミノを抽選する
      const candidates = TETROMINO_TYPES.filter((t) => t !== this.lastGeneratedType);
      const idx = Math.floor(Math.random() * candidates.length);
      selected = candidates[idx];
    }

    this.generatedCount++;
    this.lastGeneratedType = selected;
    return selected;
  }

  /**
   * 次のテトリミノを出現させる。
   * 釣り天井が一番上にある状態（y=0〜1）での釣り天井テクスチャの1ブロック上（spawnY = -1）で常に固定。
   */
  public spawnNext(): void {
    const type = this.next;
    this.next = this.pullNextType();

    const fixedSpawnY = -1;
    this.current = {
      type,
      rotation: 0,
      x: 3,
      y: fixedSpawnY,
      fallTimer: 0,
      lockTimer: 0,
      isGrounded: false,
      groundedRotations: 0,
    };
  }

  public getOccupiedCells(mino: ActiveTetromino = this.current!): { x: number; y: number }[] {
    if (!mino) return [];
    const matrix = this.shapes[mino.type][mino.rotation];
    const cells: { x: number; y: number }[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (matrix[r][c] !== 0) {
          cells.push({ x: mino.x + c, y: mino.y + r });
        }
      }
    }
    return cells;
  }

  public canPlace(
    board: Board,
    x: number,
    y: number,
    type: TetrominoType,
    rotation: number
  ): boolean {
    const matrix = this.shapes[type][rotation];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (matrix[r][c] !== 0) {
          const gx = x + c;
          const gy = y + r;
          if (gx < 0 || gx >= board.width || gy >= board.height) {
            return false;
          }
          if (gy >= 0 && !board.isEmpty(gx, gy)) {
            return false;
          }
        }
      }
    }
    return true;
  }

  public moveHorizontal(board: Board, dx: -1 | 1): boolean {
    if (!this.current) return false;
    if (
      this.canPlace(
        board,
        this.current.x + dx,
        this.current.y,
        this.current.type,
        this.current.rotation
      )
    ) {
      this.current.x += dx;
      this.updateGroundedState(board);
      return true;
    }
    return false;
  }

  public rotate(board: Board, dir: 1 | -1): boolean {
    if (!this.current) return false;

    this.updateGroundedState(board);

    if (
      this.current.isGrounded &&
      this.current.groundedRotations >= this.maxGroundedRotations
    ) {
      return false;
    }

    const nextRot = (this.current.rotation + dir + 4) % 4;
    if (
      this.canPlace(
        board,
        this.current.x,
        this.current.y,
        this.current.type,
        nextRot
      )
    ) {
      this.current.rotation = nextRot;
      if (this.current.isGrounded) {
        this.current.groundedRotations++;
        this.current.lockTimer = 0;
      }
      this.updateGroundedState(board);
      return true;
    }
    return false;
  }

  public updateGroundedState(board: Board): void {
    if (!this.current) return;
    const canMoveDown = this.canPlace(
      board,
      this.current.x,
      this.current.y + 1,
      this.current.type,
      this.current.rotation
    );
    this.current.isGrounded = !canMoveDown;
  }

  public update(board: Board, isSoftDropping: boolean): { x: number; y: number }[] | null {
    if (!this.current) return null;

    this.updateGroundedState(board);

    if (this.current.isGrounded) {
      this.current.lockTimer += isSoftDropping ? 2 : 1;
      if (this.current.lockTimer >= Math.max(1, this.lockDelayFrames)) {
        return this.lockToBoard(board);
      }
    } else {
      this.current.lockTimer = 0;
      this.current.fallTimer++;
      const interval = isSoftDropping ? this.softDropInterval : this.normalFallInterval;
      if (this.current.fallTimer >= interval) {
        this.current.fallTimer = 0;
        this.current.y += 1;
        this.current.groundedRotations = 0;
        this.updateGroundedState(board);
      }
    }

    return null;
  }

  private lockToBoard(board: Board): { x: number; y: number }[] {
    if (!this.current) return [];
    const cells = this.getOccupiedCells(this.current);
    const cellType: CellType = MINO_TO_CELL[this.current.type];

    for (const cell of cells) {
      if (cell.y >= 0 && cell.y < board.height && cell.x >= 0 && cell.x < board.width) {
        board.setCell(cell.x, cell.y, cellType);
      }
    }

    this.current = null;
    return cells;
  }

  public forceSetNextType(type: TetrominoType): void {
    this.next = type;
    this.lastGeneratedType = type;
  }
}
