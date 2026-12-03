import { GameEngine } from '../core/GameEngine';
import {
  CLASSIC_PALETTE,
  CellType,
  ColorPaletteMap,
  FPS,
  MINO_TO_CELL,
  TetrominoType,
  VisualDebugOptions,
} from '../core/types';

/**
 * 16進カラーコード (#rrggbb) の明暗を計算してハイライト色とシャドウ色を生成するヘルパー
 */
function adjustHexBrightness(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 0xff) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * HTML5 Canvas 2D レンダラー
 * - 背景グリッド（showGrid）および教授の当たり判定枠（showHitbox）はデフォルトで非表示（false）とし、
 *   ユーザー設定に応じていつでもON/OFF切り替え可能。
 */
export class CanvasRenderer {
  private mainCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nextCanvas: HTMLCanvasElement;
  private nextCtx: CanvasRenderingContext2D;

  public readonly cellSize = 36;
  public palette: ColorPaletteMap = { ...CLASSIC_PALETTE };
  public visualOptions: VisualDebugOptions = {
    showGrid: false,
    showHitbox: false,
  };

  constructor(mainCanvas: HTMLCanvasElement, nextCanvas: HTMLCanvasElement) {
    this.mainCanvas = mainCanvas;
    this.ctx = mainCanvas.getContext('2d')!;
    this.nextCanvas = nextCanvas;
    this.nextCtx = nextCanvas.getContext('2d')!;
  }

  public setPalette(newPalette: ColorPaletteMap): void {
    this.palette = { ...newPalette };
  }

  public setSingleColor(cellType: Exclude<CellType, CellType.EMPTY>, hex: string): void {
    this.palette[cellType] = hex;
  }

  public setVisualOptions(options: Partial<VisualDebugOptions>): void {
    this.visualOptions = { ...this.visualOptions, ...options };
  }

  public render(engine: GameEngine): void {
    const { board, tetromino, stage } = engine;
    const snap = engine.getSnapshot();
    const w = board.width * this.cellSize;
    const h = board.height * this.cellSize;

    if (this.mainCanvas.width !== w || this.mainCanvas.height !== h) {
      this.mainCanvas.width = w;
      this.mainCanvas.height = h;
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // 1. 背景（グリッド線は showGrid が true またはステージエディット中のみ描画）
    this.drawBackgroundAndGrid(
      ctx,
      board.width,
      board.height,
      stage.playableHeight,
      snap.status === 'EDITING'
    );

    // 2. 最下段どこでもゴール（CLEAR FLOOR）の描画
    this.drawBottomClearZone(ctx, board.width, board.height, snap.frameCount);

    // 3. 盤面内の固定ブロック描画（8色対応）
    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const cell = board.getCell(x, y);
        if (cell !== CellType.EMPTY) {
          this.drawBlockCell(ctx, x, y, cell);
        }
      }
    }

    // 4. トゲ付き「釣り天井」（2ライン分の高さのテクスチャ）を描画
    this.drawSpikedCeiling(ctx, board.width, snap);

    // 5. 現在落下中のテトリミノ描画（常に初期天井位置の1ブロック上から出現）
    if (tetromino.current) {
      const cellType = MINO_TO_CELL[tetromino.current.type];
      const cells = tetromino.getOccupiedCells(tetromino.current);
      for (const c of cells) {
        if (c.y >= 0 && c.y < board.height) {
          this.drawBlockCell(ctx, c.x, c.y, cellType, tetromino.current.isGrounded);
        }
      }
    }

    // 6. 教授（2×2サイズ：当たり判定枠は showHitbox が true のときのみ描画）
    this.drawProfessor(ctx, snap);

    // 7. ステージ開始前のフィールド見渡し（STAGE_INTRO）またはクリア / ゲームオーバー / エディット表示
    if (snap.status === 'STAGE_INTRO') {
      this.drawIntroBanner(ctx, w, h, snap);
    } else if (snap.status === 'EDITING') {
      this.drawEditingBanner(ctx, w);
    } else if (snap.status !== 'PLAYING') {
      this.drawStatusOverlay(ctx, w, h, snap.status);
    }

    // 8. NEXTテトリミノ（次の1個のみ）の描画
    this.renderNextMino(engine, tetromino.next);
  }

  private drawBackgroundAndGrid(
    ctx: CanvasRenderingContext2D,
    cols: number,
    rows: number,
    playableHeight: number,
    isEditing: boolean
  ): void {
    const cs = this.cellSize;
    const topBufferRows = rows - playableHeight;

    ctx.fillStyle = '#141824';
    ctx.fillRect(0, 0, cols * cs, rows * cs);

    if (topBufferRows > 0) {
      ctx.fillStyle = '#1b1622';
      ctx.fillRect(0, 0, cols * cs, topBufferRows * cs);
    }

    // デフォルトでは非表示。ユーザーが「背景グリッドを表示」をONにした場合、またはステージエディット中のみ表示
    if (this.visualOptions.showGrid || isEditing) {
      ctx.strokeStyle = isEditing
        ? 'rgba(120, 200, 255, 0.25)'
        : 'rgba(255, 255, 255, 0.11)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= cols; x++) {
        ctx.beginPath();
        ctx.moveTo(x * cs, 0);
        ctx.lineTo(x * cs, rows * cs);
        ctx.stroke();
      }
      for (let y = 0; y <= rows; y++) {
        ctx.beginPath();
        ctx.moveTo(0, y * cs);
        ctx.lineTo(cols * cs, y * cs);
        ctx.stroke();
      }

      if (topBufferRows > 0) {
        ctx.strokeStyle = 'rgba(255, 196, 0, 0.35)';
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(0, topBufferRows * cs);
        ctx.lineTo(cols * cs, topBufferRows * cs);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.font = '10px monospace';
      for (let x = 0; x < cols; x++) {
        ctx.fillText(`${x}`, x * cs + 4, (rows - 1) * cs + cs - 3);
      }
      for (let y = 0; y < rows; y++) {
        ctx.fillText(`Y${y}`, 3, y * cs + 11);
      }
    }
  }

  private drawBottomClearZone(
    ctx: CanvasRenderingContext2D,
    cols: number,
    rows: number,
    frameCount: number
  ): void {
    const cs = this.cellSize;
    const w = cols * cs;
    const bottomY = rows * cs;
    const pulse = 0.65 + 0.35 * Math.sin(frameCount * 0.08);

    ctx.save();
    ctx.strokeStyle = `rgba(235, 195, 60, ${0.8 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, bottomY - 2);
    ctx.lineTo(w, bottomY - 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawBlockCell(
    ctx: CanvasRenderingContext2D,
    gridX: number,
    gridY: number,
    type: CellType,
    isLocking = false
  ): void {
    if (type === CellType.EMPTY) return;
    const cs = this.cellSize;
    const px = gridX * cs;
    const py = gridY * cs;
    const baseHex = this.palette[type] || '#7d8794';
    const lightHex = adjustHexBrightness(baseHex, 45);
    const darkHex = adjustHexBrightness(baseHex, -48);
    const bevel = 4;

    ctx.save();
    ctx.fillStyle = baseHex;
    ctx.fillRect(px, py, cs, cs);

    ctx.fillStyle = lightHex;
    ctx.fillRect(px, py, cs, bevel);
    ctx.fillRect(px, py, bevel, cs);

    ctx.fillStyle = darkHex;
    ctx.fillRect(px, py + cs - bevel, cs, bevel);
    ctx.fillRect(px + cs - bevel, py, bevel, cs);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 5, py + 5, cs - 10, cs - 10);

    if (isLocking) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(px, py, cs, cs);
    }

    ctx.restore();
  }

  private drawProfessor(
    ctx: CanvasRenderingContext2D,
    snap: ReturnType<GameEngine['getSnapshot']>
  ): void {
    const cs = this.cellSize;
    const prof = snap.professor;

    const renderX = prof.posX * cs;
    const renderY = prof.posY * cs;
    const w = cs * 2;
    const h = cs * 2;

    ctx.save();

    // 当たり判定枠とよじ登りターゲット枠は showHitbox が true のときのみ描画（デフォルトは非表示）
    if (this.visualOptions.showHitbox) {
      ctx.strokeStyle = prof.isPanic
        ? '#ff4757'
        : prof.state === 'LOOK_AROUND'
        ? '#70a1ff'
        : prof.state === 'CLIMB_1' || prof.state === 'CLIMB_2'
        ? '#00ffcc'
        : prof.state === 'SLEEP'
        ? '#a4b0be'
        : prof.state === 'WAKE_UP' || prof.state === 'FALL_STARTLE'
        ? '#ffe066'
        : 'rgba(120, 255, 160, 0.85)';
      ctx.lineWidth = prof.isPanic ? 2.5 : 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(renderX + 1, renderY + 1, w - 2, h - 2);
      ctx.setLineDash([]);

      // 教授の中央横座標ラインも可視化（3マスまたがり落下時の中心確認用）
      ctx.strokeStyle = 'rgba(255, 230, 100, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(renderX + w / 2, renderY);
      ctx.lineTo(renderX + w / 2, renderY + h);
      ctx.stroke();

      if (prof.climbTargetY !== null) {
        ctx.strokeStyle = 'rgba(0, 255, 204, 0.65)';
        ctx.lineWidth = 2;
        ctx.strokeRect(renderX + 3, prof.climbTargetY * cs + 3, w - 6, h - 6);
      }
    }

    const cx = renderX + w / 2;
    const cy = renderY + h / 2;
    const activeDir =
      prof.state === 'LOOK_AROUND' ? prof.lookDirection : prof.direction;
    const dirSign = activeDir === 'RIGHT' ? 1 : -1;

    const isWalking = prof.state === 'WALK_LEFT' || prof.state === 'WALK_RIGHT';
    const walkFreq = prof.isPanic ? 0.7 : 0.35;
    const walkBob = isWalking
      ? Math.sin(snap.frameCount * walkFreq) * (prof.isPanic ? 4 : 2.5)
      : 0;
    const ouchSquash = prof.state === 'FALL_OUCH' ? 6 : 0;
    const wakeJump =
      prof.state === 'WAKE_UP'
        ? -Math.sin((prof.stateTimer / Math.max(1, prof.stateDuration)) * Math.PI) * 10
        : 0;

    // 身体（探検服）
    ctx.fillStyle =
      prof.state === 'CRUSHED' || prof.state === 'FALL_OUCH'
        ? '#e05252'
        : prof.isPanic
        ? '#e69d35'
        : '#d6b67e';
    ctx.beginPath();
    ctx.roundRect(
      cx - 18,
      cy - 2 + walkBob + ouchSquash + wakeJump,
      36,
      26 - ouchSquash,
      8
    );
    ctx.fill();
    ctx.strokeStyle = '#4a351c';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 足
    const legOffset = isWalking
      ? Math.sin(snap.frameCount * (prof.isPanic ? 0.8 : 0.4)) * 6
      : prof.state === 'FALL_STARTLE'
      ? 5
      : 0;
    ctx.fillStyle = '#5c3d1e';
    ctx.fillRect(cx - 14 + legOffset, renderY + h - 10 + wakeJump, 10, 9);
    ctx.fillRect(cx + 4 - legOffset, renderY + h - 10 + wakeJump, 10, 9);

    // 顔
    ctx.fillStyle = prof.isPanic ? '#f2c4c4' : '#f5d5b0';
    ctx.beginPath();
    ctx.arc(cx, cy - 10 + walkBob + ouchSquash + wakeJump, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 白い口ひげ
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(
      cx + (prof.state === 'TURN' ? 0 : dirSign * 4),
      cy - 4 + walkBob + ouchSquash + wakeJump,
      11,
      5,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // 目・眼鏡
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    const eyeX = cx + (prof.state === 'TURN' ? 0 : dirSign * 6);
    const eyeY = cy - 11 + walkBob + ouchSquash + wakeJump;

    if (prof.state === 'SLEEP') {
      ctx.beginPath();
      ctx.moveTo(eyeX - 4, eyeY);
      ctx.lineTo(eyeX + 4, eyeY);
      ctx.stroke();
    } else if (prof.state === 'FALL_STARTLE' || prof.state === 'WAKE_UP') {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (prof.state === 'FALL_OUCH' || prof.state === 'CRUSHED') {
      ctx.beginPath();
      ctx.moveTo(eyeX - 4, eyeY - 4);
      ctx.lineTo(eyeX + 4, eyeY + 4);
      ctx.moveTo(eyeX + 4, eyeY - 4);
      ctx.lineTo(eyeX - 4, eyeY + 4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ピスヘルメット（探検帽）
    const hatFloat =
      prof.state === 'FALL_STARTLE' || prof.state === 'WAKE_UP' ? -6 : 0;
    ctx.fillStyle = '#e8d6ad';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy - 20 + walkBob + ouchSquash + wakeJump + hatFloat,
      22,
      6,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      cx,
      cy - 20 + walkBob + ouchSquash + wakeJump + hatFloat,
      14,
      Math.PI,
      0
    );
    ctx.fill();
    ctx.stroke();

    // エモーション表現（Zzz / !? / !!）
    ctx.textAlign = 'center';
    if (prof.state === 'SLEEP') {
      const zOffset = (snap.frameCount % 60) * 0.25;
      ctx.fillStyle = '#70a1ff';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('Zzz...', cx + 18, renderY - 2 - zOffset);
    } else if (prof.state === 'WAKE_UP') {
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('!?', cx, renderY - 6);
    } else if (prof.state === 'FALL_STARTLE') {
      ctx.fillStyle = '#ff6b81';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('!!', cx, renderY - 6);
    }

    // ステートバッジも showHitbox が ON のときのみ頭上に描画
    if (this.visualOptions.showHitbox) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillRect(cx - 36, renderY + 2, 72, 14);
      ctx.fillStyle =
        prof.state === 'CLIMB_1' || prof.state === 'CLIMB_2'
          ? '#00ffcc'
          : prof.state === 'LOOK_AROUND' || prof.state === 'SLEEP'
          ? '#70a1ff'
          : prof.state === 'WAKE_UP' || prof.state === 'FALL_STARTLE'
          ? '#ffe066'
          : prof.state === 'FALL_OUCH' || prof.isPanic
          ? '#ff6b81'
          : '#ffffff';
      ctx.font = 'bold 9.5px monospace';
      ctx.fillText(prof.state, cx, renderY + 12);
    }

    ctx.restore();
  }

  private drawSpikedCeiling(
    ctx: CanvasRenderingContext2D,
    cols: number,
    snap: ReturnType<GameEngine['getSnapshot']>
  ): void {
    const cs = this.cellSize;
    const w = cols * cs;

    const ceilingBottomPx = (snap.ceiling.currentY + 1) * cs;
    const textureHeightPx = cs * 2;
    const ceilingTopPx = Math.max(0, ceilingBottomPx - textureHeightPx);
    const spikeHeight = 14;
    const bodyHeight = Math.max(0, ceilingBottomPx - ceilingTopPx - spikeHeight);

    ctx.save();

    if (ceilingTopPx > 0) {
      ctx.fillStyle = 'rgba(20, 12, 24, 0.42)';
      ctx.fillRect(0, 0, w, ceilingTopPx);

      ctx.strokeStyle = 'rgba(140, 120, 150, 0.55)';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      for (const chainCol of [1.5, 4.5, 5.5, 8.5]) {
        ctx.beginPath();
        ctx.moveTo(chainCol * cs, 0);
        ctx.lineTo(chainCol * cs, ceilingTopPx);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    const grad = ctx.createLinearGradient(0, ceilingTopPx, 0, ceilingBottomPx);
    grad.addColorStop(0, '#3a283d');
    grad.addColorStop(0.5, '#68465a');
    grad.addColorStop(1, '#432c3a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, ceilingTopPx, w, bodyHeight);

    ctx.strokeStyle = '#9c7a8c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(2, ceilingTopPx + 2, w - 4, bodyHeight - 4);

    const totalSpikes = cols * 2;
    const spikeWidth = w / totalSpikes;
    ctx.fillStyle = '#c8d0dc';
    ctx.strokeStyle = '#4c566a';
    ctx.lineWidth = 1.5;

    const spikeTopY = ceilingTopPx + bodyHeight;
    for (let i = 0; i < totalSpikes; i++) {
      const sx = i * spikeWidth;
      ctx.beginPath();
      ctx.moveTo(sx, spikeTopY);
      ctx.lineTo(sx + spikeWidth / 2, ceilingBottomPx);
      ctx.lineTo(sx + spikeWidth, spikeTopY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    const ratio =
      snap.ceiling.currentIntervalFrames > 0
        ? snap.ceiling.stepRemainingFrames / snap.ceiling.currentIntervalFrames
        : 0;
    const barWidth = Math.max(0, Math.min(w - 20, (w - 20) * ratio));
    const barY = ceilingTopPx + Math.floor(bodyHeight / 2) - 5;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(10, barY, w - 20, 10);
    ctx.fillStyle = ratio < 0.25 ? '#e04855' : '#d99218';
    ctx.fillRect(10, barY, barWidth, 10);

    ctx.restore();
  }

  private drawIntroBanner(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    snap: ReturnType<GameEngine['getSnapshot']>
  ): void {
    ctx.save();
    const secLeft = (snap.introRemainingFrames / FPS).toFixed(1);
    const bannerY = h * 0.26;

    ctx.fillStyle = 'rgba(15, 20, 35, 0.82)';
    ctx.fillRect(20, bannerY - 34, w - 40, 74);
    ctx.strokeStyle = '#f5b942';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, bannerY - 34, w - 40, 74);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(`READY... ${secLeft}s`, w / 2, bannerY - 2);

    ctx.fillStyle = '#d6deeb';
    ctx.font = '12px sans-serif';
    ctx.fillText('フィールド確認時間（開始後に教授が左右を見渡します）', w / 2, bannerY + 24);
    ctx.restore();
  }

  private drawEditingBanner(ctx: CanvasRenderingContext2D, w: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 180, 255, 0.85)';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = '#081420';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'STAGE EDITOR MODE : 盤面をクリック/ドラッグして配置',
      w / 2,
      16
    );
    ctx.restore();
  }

  private drawStatusOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    status: string
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 20, 0.76)';
    ctx.fillRect(0, 0, w, h);

    ctx.textAlign = 'center';
    ctx.font = 'bold 30px sans-serif';
    if (status === 'STAGE_CLEAR') {
      ctx.fillStyle = '#ffe066';
      ctx.fillText('STAGE CLEAR!', w / 2, h / 2 - 16);
      ctx.font = '15px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('教授が最下段に到達しました！', w / 2, h / 2 + 18);
    } else if (status === 'GAME_OVER') {
      ctx.fillStyle = '#ff4d4d';
      ctx.fillText('GAME OVER', w / 2, h / 2 - 16);
      ctx.font = '15px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('教授がトゲ付き釣り天井に押し潰されました…', w / 2, h / 2 + 18);
    } else if (status === 'PAUSED') {
      ctx.fillStyle = '#70a1ff';
      ctx.fillText('PAUSED', w / 2, h / 2);
    }

    ctx.font = '13px monospace';
    ctx.fillStyle = '#a4b0be';
    ctx.fillText('[R] キーまたは左パネルのボタンでリトライ', w / 2, h / 2 + 50);
    ctx.restore();
  }

  private renderNextMino(engine: GameEngine, nextType: TetrominoType): void {
    const ctx = this.nextCtx;
    const w = this.nextCanvas.width;
    const h = this.nextCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#141824';
    ctx.fillRect(0, 0, w, h);

    const matrix = engine.tetromino.shapes[nextType][0];
    const cellType = MINO_TO_CELL[nextType] as Exclude<CellType, CellType.EMPTY>;
    const baseHex = this.palette[cellType] || '#c94a4a';
    const lightHex = adjustHexBrightness(baseHex, 45);
    const previewCellSize = 24;
    const offsetX = (w - previewCellSize * 4) / 2;
    const offsetY = (h - previewCellSize * 4) / 2;

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (matrix[r][c] !== 0) {
          const px = offsetX + c * previewCellSize;
          const py = offsetY + r * previewCellSize;
          ctx.fillStyle = baseHex;
          ctx.fillRect(px, py, previewCellSize - 1, previewCellSize - 1);
          ctx.fillStyle = lightHex;
          ctx.fillRect(px, py, previewCellSize - 1, 3);
          ctx.fillRect(px, py, 3, previewCellSize - 1);
        }
      }
    }
  }
}
