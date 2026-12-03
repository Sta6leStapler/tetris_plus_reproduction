import { CellType } from './types';

export class Board {
  public readonly width: number;
  public readonly height: number;
  private grid: CellType[][];

  constructor(width: number, height: number, initialGrid?: number[][]) {
    this.width = width;
    this.height = height;
    this.grid = [];
    this.reset(initialGrid);
  }

  public reset(initialGrid?: number[][]): void {
    this.grid = Array.from({ length: this.height }, (_, y) =>
      Array.from({ length: this.width }, (_, x) => {
        if (initialGrid && initialGrid[y] && initialGrid[y][x] !== undefined) {
          const val = initialGrid[y][x];
          if (val >= CellType.COLOR_I && val <= CellType.COLOR_GRAY) {
            return val as CellType;
          }
        }
        return CellType.EMPTY;
      })
    );
  }

  public getCell(x: number, y: number): CellType {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) {
      return CellType.COLOR_GRAY; // 盤面外は壁として扱う
    }
    return this.grid[y][x];
  }

  public setCell(x: number, y: number, type: CellType): void {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) {
      this.grid[y][x] = type;
    }
  }

  public isEmpty(x: number, y: number): boolean {
    if (x < 0 || x >= this.width || y >= this.height) {
      return false; // 左右の壁・底面は空ではない
    }
    if (y < 0) {
      return true; // 盤面より上は空として扱う
    }
    return this.grid[y][x] === CellType.EMPTY;
  }

  public getGridCopy(): number[][] {
    return this.grid.map((row) => row.map((c) => Number(c)));
  }

  /**
   * 釣り天井の高さ（ceilingY）以上（Yインデックスとしては ceilingY 以下）にあるブロックをすべて破壊し、
   * 破壊されたブロックの個数を返す。
   */
  public destroyBlocksAtOrAboveCeiling(ceilingY: number): number {
    let destroyedCount = 0;
    const limitY = Math.min(ceilingY, this.height - 1);
    for (let y = 0; y <= limitY; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.grid[y][x] !== CellType.EMPTY) {
          this.grid[y][x] = CellType.EMPTY;
          destroyedCount++;
        }
      }
    }
    return destroyedCount;
  }

  /**
   * 横一列（10マス）が埋まっているラインを消去し、上のブロックを段数分下に落とす。
   * @returns 消去されたライン数 (0〜4)
   */
  public clearCompletedLines(): number {
    let clearedCount = 0;
    const newGrid: CellType[][] = [];

    for (let y = 0; y < this.height; y++) {
      const row = this.grid[y];
      const isFull = row.every((cell) => cell !== CellType.EMPTY);

      if (isFull) {
        clearedCount++;
      } else {
        newGrid.push([...row]);
      }
    }

    while (newGrid.length < this.height) {
      newGrid.unshift(Array.from({ length: this.width }, () => CellType.EMPTY));
    }

    this.grid = newGrid;
    return clearedCount;
  }
}
