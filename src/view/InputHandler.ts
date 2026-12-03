import { InputState } from '../core/GameEngine';

/**
 * キーボード入力制御（DAS: Delayed Auto Shift / ARR: Auto Repeat Rate 対応）
 * ※ ハードドロップ・ホールドは仕様により存在しない
 */
export class InputHandler {
  private keysDown: Set<string> = new Set();
  private justPressed: Set<string> = new Set();
  private enabled = false;

  private leftHoldFrames = 0;
  private rightHoldFrames = 0;
  private readonly dasFrames = 12; // 押しっぱなし開始までの遅延フレーム
  private readonly arrFrames = 3;  // 押しっぱなし時のリピート間隔フレーム

  private onRestartCallback?: () => void;
  private onPauseCallback?: () => void;

  constructor(onRestart?: () => void, onPause?: () => void) {
    this.onRestartCallback = onRestart;
    this.onPauseCallback = onPause;

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;

      // 入力フォーム（ステージ名・数値・セレクト等）の操作中はゲームキーを無効化
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const code = e.code;
      if (
        [
          'ArrowLeft',
          'ArrowRight',
          'ArrowDown',
          'ArrowUp',
          'KeyZ',
          'KeyX',
          'KeyA',
          'KeyD',
          'KeyS',
          'KeyW',
          'Space',
        ].includes(code)
      ) {
        e.preventDefault();
      }

      if (!this.keysDown.has(code)) {
        this.justPressed.add(code);

        if (code === 'KeyR') {
          this.onRestartCallback?.();
        } else if (code === 'KeyP') {
          this.onPauseCallback?.();
        }
      }
      this.keysDown.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearState();
    });
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearState();
    }
  }

  public clearState(): void {
    this.keysDown.clear();
    this.justPressed.clear();
    this.leftHoldFrames = 0;
    this.rightHoldFrames = 0;
  }

  /**
   * 毎フレーム（60fps）呼び出して、そのフレームで有効な入力イベントを取得する
   */
  public pollFrameInput(): InputState {
    const isLeftDown = this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA');
    const isRightDown = this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD');
    const isSoftDropDown = this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS');

    let moveLeft = false;
    let moveRight = false;

    if (isLeftDown && !isRightDown) {
      this.leftHoldFrames++;
      this.rightHoldFrames = 0;
      if (
        this.leftHoldFrames === 1 ||
        (this.leftHoldFrames >= this.dasFrames &&
          (this.leftHoldFrames - this.dasFrames) % this.arrFrames === 0)
      ) {
        moveLeft = true;
      }
    } else if (isRightDown && !isLeftDown) {
      this.rightHoldFrames++;
      this.leftHoldFrames = 0;
      if (
        this.rightHoldFrames === 1 ||
        (this.rightHoldFrames >= this.dasFrames &&
          (this.rightHoldFrames - this.dasFrames) % this.arrFrames === 0)
      ) {
        moveRight = true;
      }
    } else {
      this.leftHoldFrames = 0;
      this.rightHoldFrames = 0;
    }

    const rotateCW =
      this.justPressed.has('KeyX') ||
      this.justPressed.has('ArrowUp') ||
      this.justPressed.has('KeyW') ||
      this.justPressed.has('Space');

    const rotateCCW =
      this.justPressed.has('KeyZ') ||
      this.justPressed.has('ControlLeft') ||
      this.justPressed.has('ControlRight');

    this.justPressed.clear();

    return {
      moveLeft,
      moveRight,
      rotateCW,
      rotateCCW,
      softDrop: isSoftDropDown,
    };
  }
}

