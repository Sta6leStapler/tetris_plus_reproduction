import { FPS } from './types';

export class CeilingTimer {
  public currentY: number;
  public readonly minY: number;
  public readonly maxY: number;

  public initialTotalFrames: number;
  public totalRemainingFrames: number;
  public currentIntervalFrames: number;
  public stepRemainingFrames: number;

  public penaltyFramesPerBlock: number;
  public penaltyCount = 0;
  public pushbackCount = 0;

  constructor(
    boardHeight: number,
    initialCeilingY: number,
    totalLimitSeconds: number,
    penaltySecondsPerBlock: number
  ) {
    this.minY = 1; // 2ライン分の高さ（y=0, 1）
    this.maxY = boardHeight - 2;
    this.currentY = Math.max(this.minY, initialCeilingY);

    this.initialTotalFrames = Math.max(1, Math.round(totalLimitSeconds * FPS));
    this.totalRemainingFrames = this.initialTotalFrames;
    this.penaltyFramesPerBlock = Math.max(0, Math.round(penaltySecondsPerBlock * FPS));

    this.currentIntervalFrames = 0;
    this.stepRemainingFrames = 0;
    this.recalculateInterval(true);
  }

  public reset(
    initialCeilingY: number,
    totalLimitSeconds: number,
    penaltySecondsPerBlock?: number
  ): void {
    this.currentY = Math.max(this.minY, initialCeilingY);
    this.initialTotalFrames = Math.max(1, Math.round(totalLimitSeconds * FPS));
    this.totalRemainingFrames = this.initialTotalFrames;
    if (penaltySecondsPerBlock !== undefined) {
      this.penaltyFramesPerBlock = Math.max(0, Math.round(penaltySecondsPerBlock * FPS));
    }
    this.penaltyCount = 0;
    this.pushbackCount = 0;
    this.recalculateInterval(true);
  }

  /**
   * ユーザーがスライダーで総制限時間やペナルティ時間をリアルタイム変更した際に反映する
   */
  public updateParameters(newTotalSeconds?: number, newPenaltySeconds?: number): void {
    if (newPenaltySeconds !== undefined) {
      this.penaltyFramesPerBlock = Math.max(0, Math.round(newPenaltySeconds * FPS));
    }
    if (newTotalSeconds !== undefined) {
      const newInitialFrames = Math.max(1, Math.round(newTotalSeconds * FPS));
      // 現在の経過割合を保ったまま残り総時間をスケーリングし、インターバルを再計算
      const ratio =
        this.initialTotalFrames > 0
          ? this.totalRemainingFrames / this.initialTotalFrames
          : 1;
      this.initialTotalFrames = newInitialFrames;
      this.totalRemainingFrames = Math.max(1, Math.round(newInitialFrames * ratio));
      this.recalculateInterval(true);
    }
  }

  public getRemainingSteps(): number {
    return Math.max(1, this.maxY - this.currentY);
  }

  public recalculateInterval(resetStepTimer: boolean): void {
    const steps = this.getRemainingSteps();
    this.currentIntervalFrames = Math.max(1, Math.floor(this.totalRemainingFrames / steps));
    if (resetStepTimer) {
      this.stepRemainingFrames = this.currentIntervalFrames;
    } else {
      this.stepRemainingFrames = Math.min(this.stepRemainingFrames, this.currentIntervalFrames);
    }
  }

  public tick(): boolean {
    if (this.currentY >= this.maxY) {
      return false;
    }

    if (this.totalRemainingFrames > 0) {
      this.totalRemainingFrames--;
    }
    if (this.stepRemainingFrames > 0) {
      this.stepRemainingFrames--;
    }

    if (this.stepRemainingFrames <= 0) {
      this.currentY = Math.min(this.maxY, this.currentY + 1);
      if (this.currentY < this.maxY) {
        this.recalculateInterval(true);
      } else {
        this.stepRemainingFrames = 0;
        this.totalRemainingFrames = 0;
      }
      return true;
    }

    return false;
  }

  public applyLineClearPushback(clearedLines: number): number {
    let pushback = 0;
    if (clearedLines === 3) {
      pushback = 1;
    } else if (clearedLines >= 4) {
      pushback = 2;
    }

    if (pushback > 0 && this.currentY > this.minY) {
      const prevY = this.currentY;
      this.currentY = Math.max(this.minY, this.currentY - pushback);
      const actualMoved = prevY - this.currentY;
      if (actualMoved > 0) {
        this.pushbackCount += actualMoved;
        this.recalculateInterval(true);
      }
      return actualMoved;
    }
    return 0;
  }

  public applyOverflowDestructionPenalty(destroyedBlockCount: number): void {
    if (destroyedBlockCount <= 0) return;

    this.penaltyCount += destroyedBlockCount;
    const penaltyFrames = destroyedBlockCount * this.penaltyFramesPerBlock;

    this.stepRemainingFrames = Math.max(1, this.stepRemainingFrames - penaltyFrames);
    this.totalRemainingFrames = Math.max(1, this.totalRemainingFrames - penaltyFrames);
  }

  public forceDescendOneStep(): boolean {
    if (this.currentY >= this.maxY) return false;
    this.totalRemainingFrames = Math.max(0, this.totalRemainingFrames - this.stepRemainingFrames);
    this.currentY++;
    if (this.currentY < this.maxY) {
      this.recalculateInterval(true);
    } else {
      this.stepRemainingFrames = 0;
      this.totalRemainingFrames = 0;
    }
    return true;
  }
}
