import { Board } from './Board';
import {
  DEFAULT_TUNING_PARAMS,
  Direction,
  GameTuningParams,
  ProfessorState,
} from './types';

/**
 * 教授（Professor）自律移動AIステートマシン（オリジナル『テトリスプラス』実機挙動完全準拠）
 *
 * 【今回修正・強化されたポイント】
 * 1. 高所からの落下に驚愕するモーション（FALL_STARTLE）で当たり判定（posY）を上に移動させない：
 *    - FALL_STARTLE 中に posY を上に浮かせていた処理を撤廃し、`posY = this.y` のまま固定。
 *      これにより、頭上1マスに釣り天井が迫っている状況で3ライン消しや3段以上の崖落下が起きても、
 *      驚愕モーションで天井に接触してゲームオーバーになることは一切起きない。
 *
 * 2. 「崖から落下する際のめり込み判定閾値（cliffFallOverlapAllowance）」と
 *    「ライン消しによる落下時のめり込み判定閾値（lineClearFallOverlapAllowance）」の分離：
 *    - 通常の歩行で崖（隙間）に差し掛かる際は `cliffFallOverlapAllowance` を適用する。
 *    - ライン消去によって足元のブロックが消えた際（および3マスにまたがってめり込みながら落下する際）は
 *      `lineClearFallOverlapAllowance` を適用する。
 *
 * 3. 3マスにまたがる位置で教授と重なるようにテトリミノが置かれた場合の挙動：
 *    - 教授の横座標 `posX` が整数値でない（3マスにまたがって歩行中）のときにテトリミノが重なるように置かれても、
 *      その場で即座にブロックを登り始めるのではなく、「教授の横座標が整数値になるまで歩かせてから」判定を行う。
 *    - そして横座標が整数値になった時点でブロックを登る判定を行う際、まず「教授の足元2マスのいずれかにブロックがあるか」を確認し、
 *      **足元2マスのいずれにもブロック（または最下段の床）がない場合は落下処理（FALL）を優先**し、
 *      足元にブロックがある場合のみブロックを登る（CLIMB_1 / CLIMB_2）。
 */
export class Professor {
  /** 基準となる整数グリッド座標 */
  public x: number;
  public y: number;

  /** 教授の現在地と合致する連続実数座標（当たり判定矩形は [posX, posX+2] × [posY, posY+2]） */
  public posX: number;
  public posY: number;

  public direction: Direction;
  public lookDirection: Direction;
  public state: ProfessorState = 'LOOK_AROUND';
  public params: GameTuningParams;

  public stateTimer = 0;
  public stateDuration = 48;
  public climbTargetY: number | null = null;
  private climbStartY = 0;

  public isPanic = false;
  public clearanceAbove = 10;
  public trappedTurnCount = 0;
  public currentFallDistance = 0;
  private wakeUpNextAction: 'WALK' | 'CLIMB' | 'FALL_3PLUS' = 'WALK';

  /** 今回の落下がライン消去起因か崖からの歩行起因かを保持（適用するめり込み閾値の切り替え用） */
  private activeFallMode: 'CLIFF' | 'LINE_CLEAR' = 'CLIFF';

  constructor(
    startX: number,
    startY: number,
    startDir: Direction,
    params: GameTuningParams = { ...DEFAULT_TUNING_PARAMS }
  ) {
    this.x = startX;
    this.y = startY;
    this.posX = startX;
    this.posY = startY;
    this.direction = startDir;
    this.lookDirection = startDir;
    this.params = { ...params };

    this.enterLookAroundState();
  }

  public reset(startX: number, startY: number, startDir: Direction): void {
    this.x = startX;
    this.y = startY;
    this.posX = startX;
    this.posY = startY;
    this.direction = startDir;
    this.lookDirection = startDir;
    this.isPanic = false;
    this.trappedTurnCount = 0;
    this.currentFallDistance = 0;
    this.climbTargetY = null;
    this.wakeUpNextAction = 'WALK';
    this.activeFallMode = 'CLIFF';

    this.enterLookAroundState();
  }

  private enterLookAroundState(): void {
    if (this.params.lookAroundFrames > 0) {
      this.state = 'LOOK_AROUND';
      this.stateTimer = 0;
      this.stateDuration = Math.max(1, this.params.lookAroundFrames);
    } else {
      this.resumeWalkFromCurrentPosX();
    }
  }

  public updateTuningParams(newParams: Partial<GameTuningParams>): void {
    this.params = { ...this.params, ...newParams };
    if (this.state === 'LOOK_AROUND') {
      this.stateDuration = Math.max(1, this.params.lookAroundFrames);
    } else if (this.state === 'WALK_LEFT' || this.state === 'WALK_RIGHT') {
      this.stateDuration = this.getWalkDuration();
    } else if (this.state === 'TURN') {
      this.stateDuration = this.getTurnDuration();
    } else if (this.state === 'CLIMB_1') {
      this.stateDuration = Math.max(1, this.params.climb1Frames);
    } else if (this.state === 'CLIMB_2') {
      this.stateDuration = Math.max(1, this.params.climb2Frames);
    } else if (this.state === 'WAKE_UP') {
      this.stateDuration = Math.max(1, this.params.wakeUpFrames);
    } else if (this.state === 'FALL') {
      this.stateDuration = this.params.fallFramesPerCell;
    } else if (this.state === 'FALL_STARTLE') {
      this.stateDuration = this.params.fallStartleFrames;
    } else if (this.state === 'FALL_OUCH') {
      this.stateDuration = this.params.fallOuchFrames;
    }
  }

  private getWalkDuration(): number {
    return Math.max(
      1,
      this.isPanic ? this.params.walkFramesPanic : this.params.walkFramesNormal
    );
  }

  private getTurnDuration(): number {
    return Math.max(
      1,
      this.isPanic ? this.params.turnFramesPanic : this.params.turnFramesNormal
    );
  }

  /**
   * 教授の横座標 `posX` が現在整数値（2マスちょうどに収まっている状態）かどうか判定する
   */
  public isAtIntegerX(atPosX = this.posX): boolean {
    return Math.abs(atPosX - Math.round(atPosX)) < 0.001;
  }

  /**
   * 整数横座標 `gridX` において、教授の2×2領域 `(gridX..gridX+1, gridY..gridY+1)` がブロックと重なっているか判定する
   */
  public isOverlappingBlocksAtIntegerX(
    board: Board,
    gridX = Math.round(this.posX),
    gridY = this.y
  ): boolean {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (!board.isEmpty(gridX + dx, gridY + dy)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 整数横座標 `gridX` において、教授の足元2マス `(gridX, gridY + 2)` と `(gridX + 1, gridY + 2)` の
   * いずれかにブロック（または最下段の床）があるか確認する
   */
  public hasFootSupportAtIntegerX(
    board: Board,
    gridX = Math.round(this.posX),
    gridY = this.y
  ): boolean {
    const belowY = gridY + 2;
    if (belowY >= board.height) {
      return true; // フィールド最下段の床
    }
    return !board.isEmpty(gridX, belowY) || !board.isEmpty(gridX + 1, belowY);
  }

  /**
   * 釣り天井との距離（空きマス数）を計算し、1マス以下ならパニック状態をONにする
   */
  public updatePanicState(ceilingY: number): void {
    const topGridY = Math.floor(this.posY + 0.01);
    this.clearanceAbove = topGridY - ceilingY - 1;
    const prevPanic = this.isPanic;
    this.isPanic = this.clearanceAbove <= 1;

    if (prevPanic !== this.isPanic) {
      if (this.state === 'WALK_LEFT' || this.state === 'WALK_RIGHT') {
        const oldDur = Math.max(1, this.stateDuration);
        const progress = this.stateTimer / oldDur;
        const newDur = this.getWalkDuration();
        this.stateDuration = newDur;
        this.stateTimer = Math.min(newDur - 1, Math.floor(progress * newDur));
      } else if (this.state === 'TURN') {
        const oldDur = Math.max(1, this.stateDuration);
        const progress = this.stateTimer / oldDur;
        const newDur = this.getTurnDuration();
        this.stateDuration = newDur;
        this.stateTimer = Math.min(newDur - 1, Math.floor(progress * newDur));
      }
    }
  }

  /**
   * 【連続当たり判定による足元の支えチェック（崖からの落下 vs ライン消しによる落下）】
   * @param allowance 適用するめり込み許容閾値（cliffFallOverlapAllowance または lineClearFallOverlapAllowance）
   * @param requireCenterOrThreshold true の場合（ライン消し・3マスまたがり落下中）、教授の中央横座標上にブロックがあるか、
   *   または `xOverlap > allowance` で支えるブロックがある場合に足場とみなす。
   */
  public hasContinuousSupportBelow(
    board: Board,
    atPosX = this.posX,
    atGridY = this.y,
    allowance = this.params.cliffFallOverlapAllowance,
    isLineClearOrFalling = false
  ): boolean {
    const belowY = atGridY + 2;
    if (belowY >= board.height) {
      return true; // フィールド最下段の床
    }

    // 整数座標にいる場合は、足元2マスのどちらかに1つでもブロックがあれば支えあり（1マス穴通過）
    if (this.isAtIntegerX(atPosX)) {
      const gx = Math.round(atPosX);
      return !board.isEmpty(gx, belowY) || !board.isEmpty(gx + 1, belowY);
    }

    const left = atPosX;
    const right = atPosX + 2.0;
    const minBx = Math.floor(left + 0.001);
    const maxBx = Math.ceil(right - 0.001) - 1;
    const centerCol = Math.floor(atPosX + 1.0);
    const clampedAllowance = Math.max(0.05, Math.min(0.95, allowance));

    if (isLineClearOrFalling) {
      // 【ライン消しによる落下時＆3マスまたがり落下中】
      // 左右端のブロックに対して clampedAllowance 以下のめり込みはすり抜けて落下し、
      // 教授の中央の横座標（centerCol）上にブロックがあるか、またはめり込み許容閾値を超えて（xOverlap > clampedAllowance）
      // 重なっているブロックがある高さまで落下が続く。
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (!board.isEmpty(bx, belowY)) {
          const xOverlap = Math.min(right, bx + 1.0) - Math.max(left, bx);
          if (bx === centerCol || xOverlap > clampedAllowance) {
            return true;
          }
        }
      }
      return false;
    } else {
      // 【教授が歩いて崖から落下する際】
      // 崖の端のブロックに対して (1.0 - clampedAllowance) 以上の引っかかりが残っている間は歩かせ、
      // 崖の隙間へのめり込みが閾値に達した時点で落下する。
      const minSupportWidth = Math.max(0.05, 1.0 - clampedAllowance);
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (!board.isEmpty(bx, belowY)) {
          const xOverlap = Math.min(right, bx + 1.0) - Math.max(left, bx);
          if (xOverlap >= minSupportWidth) {
            return true;
          }
        }
      }
      return false;
    }
  }

  /**
   * 現在の連続横座標 posX を保ったまま、真下の足場まで何マス落下するか（dropDistance）を計算する
   */
  public calculateDropDistanceAtPosX(
    board: Board,
    atPosX = this.posX,
    atGridY = this.y,
    mode: 'CLIFF' | 'LINE_CLEAR' = this.activeFallMode
  ): number {
    const allowance =
      mode === 'LINE_CLEAR'
        ? this.params.lineClearFallOverlapAllowance
        : this.params.cliffFallOverlapAllowance;
    let dist = 0;
    while (
      !this.hasContinuousSupportBelow(
        board,
        atPosX,
        atGridY + dist,
        allowance,
        true
      )
    ) {
      dist++;
      if (atGridY + dist >= board.height) break;
    }
    return dist;
  }

  /**
   * 進行方向のすぐ隣に壁または1段以上のブロックがあるか判定する
   */
  public isBlockedAhead(
    board: Board,
    dir: Direction = this.direction,
    atGridX = this.x,
    atGridY = this.y
  ): boolean {
    const checkX = dir === 'LEFT' ? atGridX - 1 : atGridX + 2;
    if (checkX < 0 || checkX >= board.width) {
      return true;
    }
    const topBlocked = !board.isEmpty(checkX, atGridY);
    const bottomBlocked = !board.isEmpty(checkX, atGridY + 1);
    return topBlocked || bottomBlocked;
  }

  /**
   * 左右両方とも壁（またはブロック）に挟まれた「幅2マスの袋小路」にいるか判定する
   */
  public isTrappedIn2WideGap(board: Board): boolean {
    const baseGridX = Math.round(this.posX);
    return (
      this.isBlockedAhead(board, 'LEFT', baseGridX, this.y) &&
      this.isBlockedAhead(board, 'RIGHT', baseGridX, this.y)
    );
  }

  /**
   * 【重要修正】教授がブロックと重なっている際の「落下優先チェック＆よじ登り判定」
   * - 教授の横座標 `posX` が整数値でない（3マスにまたがる位置にいる）場合は、
   *   即座によじ登りを発動せず、教授の横座標が整数値になるまで歩かせてから判定する！
   * - 横座標が整数値である場合：
   *   まず「教授の足元2マスのいずれかにブロック（または床）があるか」を確認し、
   *   **足元2マスのいずれにもブロックがない場合は落下処理を優先**する！
   *   足元にブロックがある場合のみ、よじ登り（CLIMB_1 / CLIMB_2）を開始する。
   */
  public checkAndStartClimbIfOverlapping(board: Board): boolean {
    if (this.state === 'CRUSHED' || this.state === 'GOAL') {
      return false;
    }

    // 歩行中で横座標 posX がまだ整数値でない（3マスにまたがる位置）場合は、
    // 即座に登らせず、次の整数座標まで歩かせてから判定させる！
    if (
      (this.state === 'WALK_LEFT' || this.state === 'WALK_RIGHT') &&
      !this.isAtIntegerX(this.posX)
    ) {
      return false;
    }

    const intX = Math.round(this.posX);
    this.x = intX;
    this.posX = intX;

    if (!this.isOverlappingBlocksAtIntegerX(board, intX, this.y)) {
      return false;
    }

    // 【仕様】ブロックを登る判定を行う際、教授の足元2マスのいずれにもブロックがない場合は落下処理を優先する！
    if (!this.hasFootSupportAtIntegerX(board, intX, this.y)) {
      this.beginFallSequence(board, 'CLIFF');
      return false;
    }

    this.trappedTurnCount = 0;
    const targetY = this.findClimbTargetY(board, intX, this.y);
    this.climbTargetY = targetY;

    if (this.state === 'SLEEP') {
      this.startWakeUp('CLIMB');
      return true;
    }

    this.startNextClimbStep();
    return true;
  }

  /**
   * ライン消去が発生した直後に GameEngine から呼び出される通知メソッド。
   * 「ライン消しによる落下時のめり込み判定閾値（lineClearFallOverlapAllowance）」を使って
   * 足元の支えを判定し、支えが消えていれば横座標 `posX` を維持したまま即座に落下を開始する。
   */
  public checkLineClearFall(board: Board): boolean {
    if (this.state === 'CRUSHED' || this.state === 'GOAL') {
      return false;
    }

    const hasSupport = this.hasContinuousSupportBelow(
      board,
      this.posX,
      this.y,
      this.params.lineClearFallOverlapAllowance,
      true
    );

    if (!hasSupport) {
      if (this.state === 'SLEEP') {
        const dropDist = this.calculateDropDistanceAtPosX(
          board,
          this.posX,
          this.y,
          'LINE_CLEAR'
        );
        this.currentFallDistance = dropDist;
        this.activeFallMode = 'LINE_CLEAR';
        if (dropDist >= 3) {
          this.startWakeUp('FALL_3PLUS');
        } else {
          this.y += 1;
          this.posY = this.y;
        }
        return true;
      }

      if (this.state !== 'FALL' && this.state !== 'FALL_STARTLE') {
        this.beginFallSequence(board, 'LINE_CLEAR');
        return true;
      }
    }
    return false;
  }

  private startWakeUp(nextAction: 'WALK' | 'CLIMB' | 'FALL_3PLUS'): void {
    this.state = 'WAKE_UP';
    this.stateTimer = 0;
    this.stateDuration = Math.max(1, this.params.wakeUpFrames);
    this.trappedTurnCount = 0;
    this.wakeUpNextAction = nextAction;
  }

  private findClimbTargetY(board: Board, gridX = this.x, fromGridY = this.y): number {
    let candidateY = fromGridY - 1;
    while (candidateY >= 0) {
      if (!this.isOverlappingBlocksAtIntegerX(board, gridX, candidateY)) {
        return candidateY;
      }
      candidateY--;
    }
    return 0;
  }

  private startNextClimbStep(): void {
    this.posY = this.y;

    if (this.climbTargetY === null || this.y <= this.climbTargetY) {
      this.climbTargetY = null;
      this.resumeWalkFromCurrentPosX();
      return;
    }

    const remainingHeight = this.y - this.climbTargetY;
    this.stateTimer = 0;
    this.climbStartY = this.y;

    if (remainingHeight >= 2) {
      this.state = 'CLIMB_2';
      this.stateDuration = Math.max(1, this.params.climb2Frames);
    } else {
      this.state = 'CLIMB_1';
      this.stateDuration = Math.max(1, this.params.climb1Frames);
    }
  }

  /**
   * 現在の連続横座標 posX を整数に強制スナップせず、
   * その小数位置（進行度）を維持したまま WALK_LEFT / WALK_RIGHT を再開する
   */
  private resumeWalkFromCurrentPosX(): void {
    this.posY = this.y;
    this.lookDirection = this.direction;
    this.state = this.direction === 'LEFT' ? 'WALK_LEFT' : 'WALK_RIGHT';
    const dur = this.getWalkDuration();
    this.stateDuration = dur;

    const frac = this.posX - Math.floor(this.posX);
    if (frac > 0.001 && frac < 0.999) {
      if (this.direction === 'RIGHT') {
        this.x = Math.floor(this.posX);
        this.stateTimer = Math.min(dur - 1, Math.round(frac * dur));
      } else {
        this.x = Math.ceil(this.posX);
        this.stateTimer = Math.min(dur - 1, Math.round((1.0 - frac) * dur));
      }
    } else {
      this.x = Math.round(this.posX);
      this.posX = this.x;
      this.stateTimer = 0;
    }
  }

  /**
   * 落下開始処理（教授の横座標 `posX` は整数にスナップせずそのまま維持）
   */
  private beginFallSequence(
    board: Board,
    mode: 'CLIFF' | 'LINE_CLEAR' = 'CLIFF'
  ): void {
    this.posY = this.y;
    this.activeFallMode = mode;

    const dropDist = this.calculateDropDistanceAtPosX(board, this.posX, this.y, mode);
    if (dropDist <= 0) {
      this.resumeWalkFromCurrentPosX();
      return;
    }

    this.currentFallDistance = dropDist;
    this.trappedTurnCount = 0;

    if (dropDist >= 3) {
      this.state = 'FALL_STARTLE';
      this.stateTimer = 0;
      this.stateDuration = Math.max(1, this.params.fallStartleFrames);
    } else {
      this.state = 'FALL';
      this.stateTimer = 0;
      this.stateDuration = Math.max(1, this.params.fallFramesPerCell);
    }
  }

  /**
   * 釣り天井による圧死チェック
   * 釣り天井は2マス分の高さ（行 `ceilingY - 1` が上側、行 `ceilingY` が下側、下端エッジの座標は `ceilingY + 1.0`）。
   * 教授の上半分が釣り天井の下側に触れた時点（`posY < ceilingY + 1.0 - 0.02`）でゲームオーバー。
   */
  public checkCeilingCrush(ceilingY: number): boolean {
    const ceilingBottomEdgeY = ceilingY + 1.0;
    if (this.posY < ceilingBottomEdgeY - 0.02) {
      this.state = 'CRUSHED';
      return true;
    }
    return false;
  }

  /**
   * 最下段到達（ステージクリア）チェック
   */
  public checkBottomRowReached(board: Board): boolean {
    if (this.state === 'CRUSHED') return false;
    const intX = Math.round(this.posX);
    if (
      this.y === board.height - 2 &&
      !this.isOverlappingBlocksAtIntegerX(board, intX, this.y)
    ) {
      this.posY = this.y;
      this.state = 'GOAL';
      return true;
    }
    return false;
  }

  /**
   * 毎フレームの自律AI更新
   */
  public update(board: Board, ceilingY: number): void {
    if (this.state === 'CRUSHED' || this.state === 'GOAL') {
      return;
    }

    // 1. 釣り天井との距離からパニック状態を更新（隙間1マス以下でパニックON）
    this.updatePanicState(ceilingY);

    // 2. ステージ開始直後の「左右を見渡すモーション（LOOK_AROUND）」
    if (this.state === 'LOOK_AROUND') {
      // 足元にブロックがない場合は落下を優先
      if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
        this.beginFallSequence(board, 'CLIFF');
        return;
      }
      // 開幕時点でブロックと重なっている初期配置ステージの場合はよじ登りを開始
      if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
        this.checkAndStartClimbIfOverlapping(board);
        return;
      }

      this.stateTimer++;
      const phase = Math.floor((this.stateTimer / Math.max(1, this.stateDuration)) * 4);
      if (phase === 0) {
        this.lookDirection = this.direction === 'RIGHT' ? 'LEFT' : 'RIGHT';
      } else if (phase === 1) {
        this.lookDirection = this.direction;
      } else if (phase === 2) {
        this.lookDirection = this.direction === 'RIGHT' ? 'LEFT' : 'RIGHT';
      } else {
        this.lookDirection = this.direction;
      }

      if (this.stateTimer >= this.stateDuration) {
        this.lookDirection = this.direction;
        this.resumeWalkFromCurrentPosX();
      }
      return;
    }

    // 3. 居眠り状態（SLEEP）の処理と起床（WAKE_UP）トリガー判定
    if (this.state === 'SLEEP') {
      if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
        const dropDist = this.calculateDropDistanceAtPosX(
          board,
          this.posX,
          this.y,
          'LINE_CLEAR'
        );
        this.currentFallDistance = dropDist;
        this.activeFallMode = 'LINE_CLEAR';
        if (dropDist >= 3) {
          this.startWakeUp('FALL_3PLUS');
          return;
        } else {
          this.y += 1;
          this.posY = this.y;
          return;
        }
      }

      if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
        this.climbTargetY = this.findClimbTargetY(board, this.x, this.y);
        this.startWakeUp('CLIMB');
        return;
      }

      if (this.isPanic) {
        this.startWakeUp('WALK');
        return;
      }

      this.stateTimer++;
      return;
    }

    // 4. ハッと気づいて起きるモーション（WAKE_UP）の処理
    if (this.state === 'WAKE_UP') {
      if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
        this.climbTargetY = this.findClimbTargetY(board, this.x, this.y);
        this.wakeUpNextAction = 'CLIMB';
      }

      this.stateTimer++;
      if (this.stateTimer >= this.stateDuration) {
        this.stateTimer = 0;
        // 足元にブロックがない場合は落下を優先
        if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
          this.beginFallSequence(board, this.activeFallMode);
        } else if (
          this.wakeUpNextAction === 'CLIMB' ||
          this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)
        ) {
          this.climbTargetY = this.findClimbTargetY(board, this.x, this.y);
          this.startNextClimbStep();
        } else {
          this.resumeWalkFromCurrentPosX();
        }
      }
      return;
    }

    // 5. よじ登りステート（CLIMB_1 / CLIMB_2）の処理
    if (this.state === 'CLIMB_1' || this.state === 'CLIMB_2') {
      if (!this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
        this.climbTargetY = null;
        this.posY = this.y;
        if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
          this.beginFallSequence(board, 'LINE_CLEAR');
        } else {
          this.resumeWalkFromCurrentPosX();
        }
        return;
      }

      this.climbTargetY = this.findClimbTargetY(board, this.x, this.y);
      this.stateTimer++;

      const climbSteps = this.state === 'CLIMB_2' ? 2 : 1;
      const t = Math.min(1, this.stateTimer / Math.max(1, this.stateDuration));
      const s = Math.max(0, Math.min(1, this.params.climbEasingStrength));
      const easeInOut = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const easedProgress = (1 - s) * t + s * easeInOut;
      this.posY = Math.max(0, this.climbStartY - easedProgress * climbSteps);

      if (this.stateTimer >= this.stateDuration) {
        this.y = Math.max(0, this.y - climbSteps);
        this.posY = this.y;
        this.stateTimer = 0;

        if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
          this.climbTargetY = null;
          this.beginFallSequence(board, 'CLIFF');
        } else if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
          this.climbTargetY = this.findClimbTargetY(board, this.x, this.y);
          this.startNextClimbStep();
        } else {
          this.climbTargetY = null;
          this.resumeWalkFromCurrentPosX();
        }
      }
      return;
    }

    // 6. 3マス以上落下開始時の「空中驚愕・一瞬滞空（FALL_STARTLE）」ステート
    // 【修正】驚愕モーション中に教授の当たり判定（posY）を上に移動させない！（posY = this.y で完全固定）
    if (this.state === 'FALL_STARTLE') {
      const allowance =
        this.activeFallMode === 'LINE_CLEAR'
          ? this.params.lineClearFallOverlapAllowance
          : this.params.cliffFallOverlapAllowance;
      this.posY = this.y; // 当たり判定を上に動かさない

      if (this.hasContinuousSupportBelow(board, this.posX, this.y, allowance, true)) {
        this.resumeWalkFromCurrentPosX();
        return;
      }
      this.stateTimer++;

      if (this.stateTimer >= this.stateDuration) {
        this.posY = this.y;
        this.state = 'FALL';
        this.stateTimer = 0;
        this.stateDuration = Math.max(1, this.params.fallFramesPerCell);
      }
      return;
    }

    // 7. 落下（FALL）ステートの処理
    // 横座標 posX はそのまま維持し、3マスにまたがる状態で左右端のブロックに浅くめり込む場合は
    // めり込み許容閾値に従ってめり込みながら落下し、教授の中央横座標上にあるブロックまで落下する。
    if (this.state === 'FALL') {
      const allowance =
        this.activeFallMode === 'LINE_CLEAR'
          ? this.params.lineClearFallOverlapAllowance
          : this.params.cliffFallOverlapAllowance;

      if (this.hasContinuousSupportBelow(board, this.posX, this.y, allowance, true)) {
        this.posY = this.y;
        this.onFallLanded(board);
        return;
      }

      this.stateTimer++;
      const t = Math.min(1, this.stateTimer / Math.max(1, this.stateDuration));
      this.posY = this.y + t;

      if (this.stateTimer >= this.stateDuration) {
        this.stateTimer = 0;
        this.y += 1;
        this.posY = this.y;

        if (this.hasContinuousSupportBelow(board, this.posX, this.y, allowance, true)) {
          this.onFallLanded(board);
        }
      }
      return;
    }

    // 8. 3マス以上落下して着地した後の「一瞬痛がる動作（FALL_OUCH）」ステート
    if (this.state === 'FALL_OUCH') {
      const allowance = this.params.lineClearFallOverlapAllowance;
      if (!this.hasContinuousSupportBelow(board, this.posX, this.y, allowance, true)) {
        this.beginFallSequence(board, 'LINE_CLEAR');
        return;
      }
      this.stateTimer++;
      if (this.stateTimer >= this.stateDuration) {
        this.currentFallDistance = 0;
        this.resumeWalkFromCurrentPosX();
      }
      return;
    }

    // 9. 壁に突き当たったときの反転動作（TURN）ステート
    if (this.state === 'TURN') {
      this.posY = this.y;
      if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
        this.beginFallSequence(board, 'LINE_CLEAR');
        return;
      }
      if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
        this.checkAndStartClimbIfOverlapping(board);
        return;
      }

      this.stateTimer++;
      if (this.stateTimer >= this.stateDuration) {
        this.stateTimer = 0;
        this.direction = this.direction === 'LEFT' ? 'RIGHT' : 'LEFT';
        this.lookDirection = this.direction;

        if (this.isTrappedIn2WideGap(board)) {
          this.trappedTurnCount++;
          if (!this.isPanic && this.trappedTurnCount >= this.params.turnsBeforeSleep) {
            this.state = 'SLEEP';
            this.stateTimer = 0;
            this.stateDuration = 60;
            return;
          }
        } else {
          this.trappedTurnCount = 0;
        }

        this.resumeWalkFromCurrentPosX();
      }
      return;
    }

    // 10. 横移動ステート（WALK_LEFT / WALK_RIGHT）
    // 【重要仕様】
    // - 教授が3マスにまたがる位置（stateTimer > 0 で posX が非整数）のときにブロックが重なるように置かれても、
    //   その場では即座に登らず、横座標が整数値になる（1マス分の歩行が完了する）まで歩かせてから判定する！
    // - 整数座標上でブロック登り判定を行う際は、まず足元2マスを確認し、足元2マスのいずれにもブロックがない場合は落下を優先する！
    if (this.state === 'WALK_LEFT' || this.state === 'WALK_RIGHT') {
      const dirSign = this.direction === 'LEFT' ? -1 : 1;

      // 整数座標上（一歩の開始時点）でのチェック
      if (this.stateTimer === 0) {
        this.x = Math.round(this.posX);
        this.posX = this.x;

        // ① まず足元2マスを確認し、どちらにもブロックがなければ落下処理を優先！
        if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
          this.beginFallSequence(board, 'CLIFF');
          return;
        }
        // ② 足元にブロックがあり、かつ自身の2×2領域がブロックと重なっていればよじ登りを開始！
        if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
          this.checkAndStartClimbIfOverlapping(board);
          return;
        }
        // ③ 進行方向の目の前に壁やブロックがある場合は壁反転モーション（TURN）へ
        if (this.isBlockedAhead(board, this.direction, this.x, this.y)) {
          this.enterTurnState();
          return;
        }
      }

      this.trappedTurnCount = 0;
      this.stateTimer++;

      const progress = Math.min(1, this.stateTimer / Math.max(1, this.stateDuration));
      this.posX = this.x + dirSign * progress;
      this.posY = this.y;

      // 歩行中（3マスまたがり中）に崖の隙間に差し掛かったかの判定（「崖から落下する際のめり込み判定閾値」を使用）
      if (
        !this.hasContinuousSupportBelow(
          board,
          this.posX,
          this.y,
          this.params.cliffFallOverlapAllowance,
          false
        )
      ) {
        this.beginFallSequence(board, 'CLIFF');
        return;
      }

      // 1マス分の移動が完了し、教授の横座標が整数値になった瞬間（progress >= 1.0）：
      if (this.stateTimer >= this.stateDuration) {
        this.stateTimer = 0;
        this.x += dirSign;
        this.posX = this.x;

        // ① 移動完了後の整数座標で、まず足元2マスのいずれにもブロックがない場合は落下処理を優先！
        if (!this.hasFootSupportAtIntegerX(board, this.x, this.y)) {
          this.beginFallSequence(board, 'CLIFF');
          return;
        }

        // ② 足元に支えがあり、かつ移動中に置かれたテトリミノ等と重なっていれば、ここでよじ登りを開始！
        if (this.isOverlappingBlocksAtIntegerX(board, this.x, this.y)) {
          this.checkAndStartClimbIfOverlapping(board);
          return;
        }

        // ③ 移動先の目の前が壁であれば反転動作へ
        if (this.isBlockedAhead(board, this.direction, this.x, this.y)) {
          this.enterTurnState();
        }
      }
    }
  }

  private onFallLanded(board: Board): void {
    // 着地時点で整数座標かつブロックと重なっていればよじ登りへ
    if (
      this.isAtIntegerX(this.posX) &&
      this.isOverlappingBlocksAtIntegerX(board, Math.round(this.posX), this.y)
    ) {
      this.checkAndStartClimbIfOverlapping(board);
      return;
    }

    if (this.currentFallDistance >= 3) {
      this.state = 'FALL_OUCH';
      this.stateTimer = 0;
      this.stateDuration = Math.max(1, this.params.fallOuchFrames);
    } else {
      this.currentFallDistance = 0;
      this.resumeWalkFromCurrentPosX();
    }
  }

  private enterTurnState(): void {
    this.x = Math.round(this.posX);
    this.posX = this.x;
    this.posY = this.y;
    this.state = 'TURN';
    this.stateTimer = 0;
    this.stateDuration = this.getTurnDuration();
  }

  public reverseDirection(): void {
    this.direction = this.direction === 'LEFT' ? 'RIGHT' : 'LEFT';
    this.lookDirection = this.direction;
    this.trappedTurnCount = 0;
    this.resumeWalkFromCurrentPosX();
  }
}
