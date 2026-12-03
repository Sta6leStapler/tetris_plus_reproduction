import { GameEngine } from '../core/GameEngine';
import { FPS } from '../core/types';

export class DebugPanel {
  private elStatus: HTMLElement | null;
  private elEventLog: HTMLElement | null;
  private elProfState: HTMLElement | null;
  private elProfPanic: HTMLElement | null;
  private elProfPos: HTMLElement | null;
  private elProfDir: HTMLElement | null;
  private elProfClearance: HTMLElement | null;
  private elProfTurnCount: HTMLElement | null;
  private elProfTimer: HTMLElement | null;
  private elProfClimbTarget: HTMLElement | null;
  private elMinoRotations: HTMLElement | null;

  private elCeilingY: HTMLElement | null;
  private elCeilingRemainingSteps: HTMLElement | null;
  private elCeilingTotalTime: HTMLElement | null;
  private elCeilingStepTime: HTMLElement | null;
  private elCeilingInterval: HTMLElement | null;
  private elCeilingPenalty: HTMLElement | null;
  private elCeilingPushback: HTMLElement | null;

  private elLinesTotal: HTMLElement | null;
  private elLastLines: HTMLElement | null;
  private elStageDesc: HTMLElement | null;

  constructor() {
    this.elStatus = document.getElementById('dbg-status');
    this.elEventLog = document.getElementById('dbg-event-log');
    this.elProfState = document.getElementById('dbg-prof-state');
    this.elProfPanic = document.getElementById('dbg-prof-panic');
    this.elProfPos = document.getElementById('dbg-prof-pos');
    this.elProfDir = document.getElementById('dbg-prof-dir');
    this.elProfClearance = document.getElementById('dbg-prof-clearance');
    this.elProfTurnCount = document.getElementById('dbg-prof-turns');
    this.elProfTimer = document.getElementById('dbg-prof-timer');
    this.elProfClimbTarget = document.getElementById('dbg-prof-climb-target');
    this.elMinoRotations = document.getElementById('dbg-mino-rotations');

    this.elCeilingY = document.getElementById('dbg-ceiling-y');
    this.elCeilingRemainingSteps = document.getElementById('dbg-ceiling-steps');
    this.elCeilingTotalTime = document.getElementById('dbg-ceiling-total-time');
    this.elCeilingStepTime = document.getElementById('dbg-ceiling-step-time');
    this.elCeilingInterval = document.getElementById('dbg-ceiling-interval');
    this.elCeilingPenalty = document.getElementById('dbg-ceiling-penalty');
    this.elCeilingPushback = document.getElementById('dbg-ceiling-pushback');

    this.elLinesTotal = document.getElementById('dbg-lines-total');
    this.elLastLines = document.getElementById('dbg-lines-last');
    this.elStageDesc = document.getElementById('stage-description');
  }

  public update(engine: GameEngine): void {
    const snap = engine.getSnapshot();

    if (this.elStageDesc) {
      this.elStageDesc.textContent = snap.stage.description;
    }

    // 開発者デバッグパネルが存在しない（本番プレイヤー画面）場合はここで終了
    if (!this.elStatus || !this.elEventLog) {
      return;
    }

    this.elStatus.textContent =
      snap.status === 'STAGE_INTRO'
        ? `STAGE_INTRO (${(snap.introRemainingFrames / FPS).toFixed(1)}s)`
        : `${snap.status} (F:${snap.frameCount})`;
    this.elStatus.className = `badge status-${snap.status.toLowerCase()}`;
    this.elEventLog.textContent = engine.lastEventMessage;

    // 教授デバッグ情報（連続実数座標 posX, posY と整数グリッドを併記）
    if (this.elProfState) {
      this.elProfState.textContent = snap.professor.state;
      this.elProfState.className = `badge state-${snap.professor.state.toLowerCase()}`;
    }

    if (this.elProfPanic) {
      this.elProfPanic.textContent = snap.professor.isPanic
        ? 'PANIC (移動・反転高速化中!)'
        : '通常 (NORMAL)';
      this.elProfPanic.className = snap.professor.isPanic
        ? 'badge status-game_over'
        : 'badge';
    }

    if (this.elProfPos) {
      this.elProfPos.textContent = `実数(${snap.professor.posX.toFixed(
        2
      )}, ${snap.professor.posY.toFixed(2)}) / 基準[X:${snap.professor.gridX}, Y:${
        snap.professor.gridY
      }]`;
    }
    if (this.elProfDir) {
      this.elProfDir.textContent =
        snap.professor.state === 'LOOK_AROUND'
          ? `見渡し中(${snap.professor.lookDirection}) → 初期:${snap.professor.direction}`
          : snap.professor.direction;
    }
    if (this.elProfClearance) {
      this.elProfClearance.textContent = `空き ${snap.professor.clearanceAbove} マス`;
    }
    if (this.elProfTurnCount) {
      this.elProfTurnCount.textContent = `${snap.professor.trappedTurnCount} / ${engine.professor.params.turnsBeforeSleep} 回`;
    }
    if (this.elProfTimer) {
      this.elProfTimer.textContent = `${snap.professor.stateTimer} / ${snap.professor.stateDuration} f`;
    }
    if (this.elProfClimbTarget) {
      this.elProfClimbTarget.textContent =
        snap.professor.climbTargetY !== null ? `Y = ${snap.professor.climbTargetY}` : 'なし';
    }

    // テトリミノ接地・回転デバッグ情報
    if (this.elMinoRotations) {
      this.elMinoRotations.textContent = `回転 ${snap.mino.groundedRotations}/${snap.mino.maxGroundedRotations}回 | 固定猶予 ${snap.mino.lockTimer}/${snap.mino.lockDelayFrames}f`;
    }

    // 釣り天井タイマー情報
    const totalSec = (snap.ceiling.totalRemainingFrames / FPS).toFixed(2);
    const initSec = (snap.ceiling.initialTotalFrames / FPS).toFixed(0);
    const stepSec = (snap.ceiling.stepRemainingFrames / FPS).toFixed(2);
    const intervalSec = (snap.ceiling.currentIntervalFrames / FPS).toFixed(2);

    if (this.elCeilingY) {
      this.elCeilingY.textContent = `Y = ${snap.ceiling.currentY - 1}〜${
        snap.ceiling.currentY
      } (最下点 ${snap.ceiling.maxY})`;
    }
    if (this.elCeilingRemainingSteps) {
      this.elCeilingRemainingSteps.textContent = `残り ${snap.ceiling.remainingSteps} 段`;
    }
    if (this.elCeilingTotalTime) {
      this.elCeilingTotalTime.textContent = `${totalSec} 秒 / 初期 ${initSec} 秒`;
    }
    if (this.elCeilingStepTime) {
      this.elCeilingStepTime.textContent = `${stepSec} 秒 (${snap.ceiling.stepRemainingFrames} f)`;
    }
    if (this.elCeilingInterval) {
      this.elCeilingInterval.textContent = `${intervalSec} 秒/段 (${snap.ceiling.currentIntervalFrames} f)`;
    }
    if (this.elCeilingPenalty) {
      this.elCeilingPenalty.textContent = `${snap.ceiling.penaltyCount} ブロック分短縮`;
    }
    if (this.elCeilingPushback) {
      this.elCeilingPushback.textContent = `累計 ${snap.ceiling.pushbackCount} 段上昇`;
    }

    if (this.elLinesTotal) {
      this.elLinesTotal.textContent = `${snap.linesClearedTotal}`;
    }
    if (this.elLastLines) {
      this.elLastLines.textContent =
        snap.lastClearedLines > 0 ? `${snap.lastClearedLines}ライン` : '-';
    }
  }
}
