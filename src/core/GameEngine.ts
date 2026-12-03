import { Board } from './Board';
import { CeilingTimer } from './CeilingTimer';
import { Professor } from './Professor';
import { DEFAULT_SHAPES, TetrominoManager, cloneShapeTable } from './Tetromino';
import {
  DEFAULT_MINO_FALL_INTERVAL,
  DEFAULT_TUNING_PARAMS,
  FPS,
  GameSnapshot,
  GameStatus,
  GameTuningParams,
  RotationShapeTable,
  StageConfig,
  TetrominoType,
} from './types';

export interface InputState {
  moveLeft: boolean;
  moveRight: boolean;
  rotateCW: boolean;
  rotateCCW: boolean;
  softDrop: boolean;
}

export class GameEngine {
  public stage: StageConfig;
  public board: Board;
  public tetromino: TetrominoManager;
  public professor: Professor;
  public ceiling: CeilingTimer;
  public tuningParams: GameTuningParams;

  public status: GameStatus = 'STAGE_INTRO';
  public introRemainingFrames = 150;
  public introTotalFrames = 150;

  public frameCount = 0;
  public linesClearedTotal = 0;
  public lastClearedLines = 0;
  public lastEventMessage = 'ステージ開始前のフィールド確認中...';

  constructor(
    stage: StageConfig,
    initialParams: GameTuningParams = { ...DEFAULT_TUNING_PARAMS },
    customShapes: RotationShapeTable = cloneShapeTable(DEFAULT_SHAPES)
  ) {
    this.stage = JSON.parse(JSON.stringify(stage)) as StageConfig;
    this.tuningParams = {
      ...initialParams,
      ceilingTotalSeconds: this.stage.totalLimitSeconds,
      ceilingPenaltySeconds: this.stage.penaltySecondsPerBlock,
    };

    this.board = new Board(
      this.stage.boardWidth,
      this.stage.boardHeight,
      this.stage.initialGrid
    );
    this.tetromino = new TetrominoManager(
      this.tuningParams.minoLockDelayFrames,
      this.tuningParams.minoMaxGroundedRotations,
      customShapes
    );
    this.tetromino.normalFallInterval =
      this.stage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL;
    this.professor = new Professor(
      this.stage.professorStart.x,
      this.stage.professorStart.y,
      this.stage.professorStart.dir,
      this.tuningParams
    );
    this.ceiling = new CeilingTimer(
      this.stage.boardHeight,
      this.stage.initialCeilingY,
      this.stage.totalLimitSeconds,
      this.stage.penaltySecondsPerBlock
    );

    this.startStageIntro();
  }

  /**
   * ステージを読み込み・リトライする。
   * リトライするたびに `tetromino.reset()` によって毎回新しいツモ順（1・2個目は同一連続可、3個目以降は直前のミノと異なるミノ）が生成される。
   */
  public loadStage(stage: StageConfig, skipIntro = false): void {
    this.stage = JSON.parse(JSON.stringify(stage)) as StageConfig;
    this.tuningParams.ceilingTotalSeconds = this.stage.totalLimitSeconds;
    this.tuningParams.ceilingPenaltySeconds = this.stage.penaltySecondsPerBlock;

    this.frameCount = 0;
    this.linesClearedTotal = 0;
    this.lastClearedLines = 0;

    this.board.reset(this.stage.initialGrid);
    this.tetromino.reset();
    this.tetromino.normalFallInterval =
      this.stage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL;
    this.tetromino.lockDelayFrames = this.tuningParams.minoLockDelayFrames;
    this.tetromino.maxGroundedRotations = this.tuningParams.minoMaxGroundedRotations;

    this.professor.updateTuningParams(this.tuningParams);
    this.professor.reset(
      this.stage.professorStart.x,
      this.stage.professorStart.y,
      this.stage.professorStart.dir
    );
    this.ceiling = new CeilingTimer(
      this.stage.boardHeight,
      this.stage.initialCeilingY,
      this.stage.totalLimitSeconds,
      this.stage.penaltySecondsPerBlock
    );

    this.board.destroyBlocksAtOrAboveCeiling(this.ceiling.currentY);
    this.professor.updatePanicState(this.ceiling.currentY);

    if (skipIntro || this.tuningParams.stageIntroSeconds <= 0) {
      this.status = 'PLAYING';
      this.introRemainingFrames = 0;
      this.tetromino.spawnNext();
      this.lastEventMessage = `Stage ${this.stage.id}: 教授が左右を見渡しています (LOOK_AROUND)`;
    } else {
      this.startStageIntro();
    }
  }

  private startStageIntro(): void {
    this.board.destroyBlocksAtOrAboveCeiling(this.ceiling.currentY);
    this.professor.updatePanicState(this.ceiling.currentY);

    const introFrames = Math.round(this.tuningParams.stageIntroSeconds * FPS);
    if (introFrames > 0) {
      this.status = 'STAGE_INTRO';
      this.introTotalFrames = introFrames;
      this.introRemainingFrames = introFrames;
      this.tetromino.current = null;
      this.lastEventMessage = `READY... フィールド見渡し時間 (${this.tuningParams.stageIntroSeconds.toFixed(
        1
      )}秒)`;
    } else {
      this.status = 'PLAYING';
      this.introTotalFrames = 0;
      this.introRemainingFrames = 0;
      this.tetromino.spawnNext();
      this.lastEventMessage = 'START! 教授が左右を見渡しています (LOOK_AROUND)';
    }
  }

  public updateTuningParams(partial: Partial<GameTuningParams>): void {
    this.tuningParams = { ...this.tuningParams, ...partial };
    this.professor.updateTuningParams(this.tuningParams);

    if (partial.minoLockDelayFrames !== undefined) {
      this.tetromino.lockDelayFrames = partial.minoLockDelayFrames;
    }
    if (partial.minoMaxGroundedRotations !== undefined) {
      this.tetromino.maxGroundedRotations = partial.minoMaxGroundedRotations;
    }
    if (
      partial.ceilingTotalSeconds !== undefined ||
      partial.ceilingPenaltySeconds !== undefined
    ) {
      this.ceiling.updateParameters(
        partial.ceilingTotalSeconds,
        partial.ceilingPenaltySeconds
      );
      if (partial.ceilingTotalSeconds !== undefined) {
        this.stage.totalLimitSeconds = partial.ceilingTotalSeconds;
      }
      if (partial.ceilingPenaltySeconds !== undefined) {
        this.stage.penaltySecondsPerBlock = partial.ceilingPenaltySeconds;
      }
    }
  }

  public togglePause(): void {
    if (this.status === 'PLAYING' || this.status === 'STAGE_INTRO') {
      this.status = 'PAUSED';
    } else if (this.status === 'PAUSED') {
      this.status = this.introRemainingFrames > 0 ? 'STAGE_INTRO' : 'PLAYING';
    }
  }

  public enterEditMode(): void {
    this.status = 'EDITING';
    this.tetromino.current = null;
    this.board.reset(this.stage.initialGrid);
    this.professor.reset(
      this.stage.professorStart.x,
      this.stage.professorStart.y,
      this.stage.professorStart.dir
    );
    this.ceiling.reset(
      this.stage.initialCeilingY,
      this.tuningParams.ceilingTotalSeconds,
      this.tuningParams.ceilingPenaltySeconds
    );
    this.lastEventMessage =
      '【ステージエディット中】教授とブロックを重ねた初期配置もそのまま作成可能です';
  }

  public exitEditModeAndPlay(): void {
    this.stage.initialGrid = this.board.getGridCopy();
    this.loadStage(this.stage, false);
  }

  public updateFrame(input: InputState): void {
    if (this.status === 'STAGE_INTRO') {
      this.introRemainingFrames--;
      if (this.introRemainingFrames <= 0) {
        this.status = 'PLAYING';
        this.tetromino.spawnNext();
        this.lastEventMessage =
          'GO! 教授が左右を見渡してから行動を開始します (LOOK_AROUND)';
      }
      return;
    }

    if (this.status !== 'PLAYING') {
      return;
    }

    this.frameCount++;

    // 1. プレイヤーのテトリミノ操作
    if (input.moveLeft) {
      this.tetromino.moveHorizontal(this.board, -1);
    }
    if (input.moveRight) {
      this.tetromino.moveHorizontal(this.board, 1);
    }
    if (input.rotateCW) {
      this.tetromino.rotate(this.board, 1);
    }
    if (input.rotateCCW) {
      this.tetromino.rotate(this.board, -1);
    }

    // 2. テトリミノの自然落下・ソフトドロップ＆固定判定
    const lockedCells = this.tetromino.update(this.board, input.softDrop);

    if (lockedCells !== null) {
      this.handleTetrominoLocked();
    }

    // 3. 釣り天井タイマーの更新
    const ceilingDescended = this.ceiling.tick();
    if (ceilingDescended) {
      const destroyed = this.board.destroyBlocksAtOrAboveCeiling(this.ceiling.currentY);
      this.lastEventMessage = `釣り天井が降下 (下側行 Y=${this.ceiling.currentY})${
        destroyed > 0 ? ` / ブロック${destroyed}個粉砕` : ''
      }`;
    }

    // 4. 教授の自律移動AI更新
    const prevState = this.professor.state;
    this.professor.update(this.board, this.ceiling.currentY);
    if (prevState !== this.professor.state) {
      if (prevState === 'LOOK_AROUND') {
        this.lastEventMessage = `教授が左右を見渡し終え、${this.professor.direction} へ歩き始めました！`;
      } else if (this.professor.state === 'SLEEP') {
        this.lastEventMessage = '教授が2マスの隙間で反転を繰り返し、居眠り(SLEEP)を始めました…';
      } else if (this.professor.state === 'WAKE_UP') {
        this.lastEventMessage = '教授がハッと気づいて目を覚ましました(WAKE_UP)！';
      } else if (this.professor.state === 'FALL_STARTLE') {
        this.lastEventMessage = `3マス以上の落下(${this.professor.currentFallDistance}マス)！ 教授が空中で驚いています(当たり判定上移動なし)`;
      } else if (this.professor.state === 'FALL_OUCH') {
        this.lastEventMessage = '高い場所から着地して教授が痛がっています(FALL_OUCH)';
      } else if (this.professor.state === 'CLIMB_1' || this.professor.state === 'CLIMB_2') {
        this.lastEventMessage = `教授が整数横座標(X=${this.professor.x})でよじ登り(${this.professor.state})を開始しました！`;
      }
    }

    // 5. 勝敗判定
    if (this.professor.checkCeilingCrush(this.ceiling.currentY)) {
      this.status = 'GAME_OVER';
      this.lastEventMessage = 'GAME OVER: 教授の頭が釣り天井の下側に接触して押し潰されました！';
      return;
    }

    if (this.professor.checkBottomRowReached(this.board)) {
      this.status = 'STAGE_CLEAR';
      this.lastEventMessage = 'STAGE CLEAR: 教授が最下段の床に到達しました！';
      return;
    }
  }

  private handleTetrominoLocked(): void {
    const overflowDestroyed = this.board.destroyBlocksAtOrAboveCeiling(
      this.ceiling.currentY
    );
    if (overflowDestroyed > 0) {
      this.ceiling.applyOverflowDestructionPenalty(overflowDestroyed);
      this.lastEventMessage = `天井はみ出し破壊 (${overflowDestroyed}個) → 次降下タイマー短縮ペナルティ！`;
    }

    const cleared = this.board.clearCompletedLines();
    if (cleared > 0) {
      this.linesClearedTotal += cleared;
      this.lastClearedLines = cleared;

      const pushedUp = this.ceiling.applyLineClearPushback(cleared);
      if (pushedUp > 0) {
        this.lastEventMessage = `${cleared}ライン同時消し！ 釣り天井が ${pushedUp}段上昇＆インターバル再計算！`;
      } else {
        this.lastEventMessage = `${cleared}ライン消去！（1〜2ライン消しのため天井上昇なし）`;
      }

      // ライン消去による落下チェック（「ライン消しによる落下時のめり込み判定閾値」を適用）
      this.professor.checkLineClearFall(this.board);
    }

    // 教授とブロックが重なった場合の判定：
    // - 教授が3マスにまたがる位置（posX が非整数）を歩いている最中は即座に登らず、整数座標まで歩かせてから判定される。
    // - 整数座標にいる場合は、足元2マスのいずれにもブロックがなければ落下を優先し、足元があればよじ登りを開始する。
    const startedClimb = this.professor.checkAndStartClimbIfOverlapping(this.board);
    if (startedClimb) {
      this.lastEventMessage = `教授にブロックが重複 → ${
        this.professor.state === 'WAKE_UP'
          ? '居眠りからハッと起床(WAKE_UP)してよじ登り準備！'
          : `よじ登り (${this.professor.state}) 発動！`
      }`;
    }

    this.tetromino.spawnNext();
  }

  public debugTriggerLineClear(lines: 1 | 2 | 3 | 4): void {
    if (this.status !== 'PLAYING') return;
    this.linesClearedTotal += lines;
    this.lastClearedLines = lines;
    const pushedUp = this.ceiling.applyLineClearPushback(lines);
    if (pushedUp > 0) {
      this.lastEventMessage = `[DEBUG] ${lines}ライン消し発動 → 天井 ${pushedUp}段上昇＆インターバル短縮再計算！`;
    } else {
      this.lastEventMessage = `[DEBUG] ${lines}ライン消し発動 → 天井上昇なし`;
    }
  }

  public debugForceCeilingStep(): void {
    if (this.status !== 'PLAYING') return;
    if (this.ceiling.forceDescendOneStep()) {
      const destroyed = this.board.destroyBlocksAtOrAboveCeiling(this.ceiling.currentY);
      this.professor.updatePanicState(this.ceiling.currentY);
      this.lastEventMessage = `[DEBUG] 天井を1段強制降下 (Y=${this.ceiling.currentY}, 破壊=${destroyed})`;
      if (this.professor.checkCeilingCrush(this.ceiling.currentY)) {
        this.status = 'GAME_OVER';
        this.lastEventMessage = 'GAME OVER: 教授の頭が釣り天井の下側に接触して押し潰されました！';
      }
    }
  }

  public debugSetNextMino(type: TetrominoType): void {
    this.tetromino.forceSetNextType(type);
    this.lastEventMessage = `[DEBUG] NEXTミノを ${type} に設定しました`;
  }

  public getSnapshot(): GameSnapshot {
    const curMino = this.tetromino.current;
    return {
      status: this.status,
      introRemainingFrames: this.introRemainingFrames,
      introTotalFrames: this.introTotalFrames,
      stage: this.stage,
      frameCount: this.frameCount,
      linesClearedTotal: this.linesClearedTotal,
      lastClearedLines: this.lastClearedLines,
      mino: {
        groundedRotations: curMino ? curMino.groundedRotations : 0,
        maxGroundedRotations: this.tetromino.maxGroundedRotations,
        lockTimer: curMino ? curMino.lockTimer : 0,
        lockDelayFrames: this.tetromino.lockDelayFrames,
        spawnCount: this.tetromino.generatedCount,
      },
      professor: {
        posX: this.professor.posX,
        posY: this.professor.posY,
        gridX: this.professor.x,
        gridY: this.professor.y,
        state: this.professor.state,
        direction: this.professor.direction,
        lookDirection: this.professor.lookDirection,
        isPanic: this.professor.isPanic,
        clearanceAbove: this.professor.clearanceAbove,
        trappedTurnCount: this.professor.trappedTurnCount,
        currentFallDistance: this.professor.currentFallDistance,
        stateTimer: this.professor.stateTimer,
        stateDuration: this.professor.stateDuration,
        climbTargetY: this.professor.climbTargetY,
      },
      ceiling: {
        currentY: this.ceiling.currentY,
        maxY: this.ceiling.maxY,
        remainingSteps: this.ceiling.getRemainingSteps(),
        totalRemainingFrames: this.ceiling.totalRemainingFrames,
        initialTotalFrames: this.ceiling.initialTotalFrames,
        currentIntervalFrames: this.ceiling.currentIntervalFrames,
        stepRemainingFrames: this.ceiling.stepRemainingFrames,
        penaltyCount: this.ceiling.penaltyCount,
        pushbackCount: this.ceiling.pushbackCount,
      },
    };
  }
}
