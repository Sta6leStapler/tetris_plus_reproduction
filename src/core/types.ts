export const FPS = 60;
export const FRAME_TIME_MS = 1000 / FPS;

/** オリジナル『テトリスプラス』準拠の固定盤面サイズ */
export const BOARD_WIDTH = 10;
export const BOARD_HEIGHT = 15;
export const PLAYABLE_HEIGHT = 13;
export const DEFAULT_MINO_FALL_INTERVAL = 42;

/** オリジナル『テトリスプラス』の遺跡ワールド区分 */
export type StageWorld = 'egypt' | 'angkor_wat' | 'maya' | 'knossos' | 'atlantis';

/**
 * セル（グリッド）の種類
 * テトリミノの7色（1〜7）と灰色（8）の計8色すべてを初期配置ブロック（ピクセルアート）および操作ミノとして使用可能。
 */
export enum CellType {
  EMPTY = 0,
  COLOR_I = 1,
  COLOR_O = 2,
  COLOR_S = 3,
  COLOR_Z = 4,
  COLOR_J = 5,
  COLOR_L = 6,
  COLOR_T = 7,
  COLOR_GRAY = 8, // 灰色ブロック（消去可能）
}

/**
 * テトリミノの7種類
 */
export type TetrominoType = 'I' | 'O' | 'S' | 'Z' | 'J' | 'L' | 'T';

export const TETROMINO_TYPES: TetrominoType[] = ['I', 'O', 'S', 'Z', 'J', 'L', 'T'];

export const MINO_TO_CELL: Record<TetrominoType, CellType> = {
  I: CellType.COLOR_I,
  O: CellType.COLOR_O,
  S: CellType.COLOR_S,
  Z: CellType.COLOR_Z,
  J: CellType.COLOR_J,
  L: CellType.COLOR_L,
  T: CellType.COLOR_T,
};

/**
 * ミノの回転法則テーブル型（7種 × 4回転状態 × 4行 × 4列）
 */
export type RotationShapeTable = Record<TetrominoType, number[][][]>;

/**
 * カラーパレット定義（テトリミノ7色＋灰色の計8色）
 */
export type ColorPaletteMap = Record<Exclude<CellType, CellType.EMPTY>, string>;

/**
 * 本家『テトリスプラス』（1996年アーケード）準拠のカラーパレット（彩度を少し落とした実機風トーン）
 * - I: 赤, O: 黄, T: 水色, S: マゼンタ, Z: 緑, L: 橙, J: 青, GRAY: 灰色
 */
export const CLASSIC_PALETTE: ColorPaletteMap = {
  [CellType.COLOR_I]: '#c94a4a',    // I: 赤（落ち着いたレトロレッド）
  [CellType.COLOR_O]: '#cca633',    // O: 黄（落ち着いたマスタードイエロー）
  [CellType.COLOR_S]: '#b554a3',    // S: マゼンタ（落ち着いたマゼンタパープル）
  [CellType.COLOR_Z]: '#48a860',    // Z: 緑（落ち着いたレトログリーン）
  [CellType.COLOR_J]: '#3e62b5',    // J: 青（落ち着いたディープブルー）
  [CellType.COLOR_L]: '#cc7839',    // L: 橙（落ち着いたアンバーオレンジ）
  [CellType.COLOR_T]: '#4da6b8',    // T: 水色（落ち着いたシアンブルー）
  [CellType.COLOR_GRAY]: '#7d8794', // GRAY: 灰色
};

/**
 * 現代のテトリス（ワールドルール / SRSガイドライン）のカラーパレット
 */
export const MODERN_PALETTE: ColorPaletteMap = {
  [CellType.COLOR_I]: '#36a9bf',    // I: シアン
  [CellType.COLOR_O]: '#c9ad36',    // O: イエロー
  [CellType.COLOR_S]: '#47a855',    // S: グリーン
  [CellType.COLOR_Z]: '#c44b4b',    // Z: レッド
  [CellType.COLOR_J]: '#4668bd',    // J: ブルー
  [CellType.COLOR_L]: '#c97a38',    // L: オレンジ
  [CellType.COLOR_T]: '#9a54bd',    // T: パープル
  [CellType.COLOR_GRAY]: '#7d8794', // GRAY: 灰色
};

/**
 * 教授の行動ステート
 */
export type ProfessorState =
  | 'LOOK_AROUND'   // ステージ開始時に左右を見渡すモーション
  | 'WALK_LEFT'
  | 'WALK_RIGHT'
  | 'TURN'          // 壁に突き当たった際の反転動作中
  | 'SLEEP'         // 2マス幅の袋小路で何度か反転した後の居眠り停止状態
  | 'WAKE_UP'       // 居眠りから「ハッと気づいて起きる」モーション状態
  | 'FALL_STARTLE'  // 3マス以上の落下開始時に空中で驚いて一瞬滞空する状態（※当たり判定は上に移動させない）
  | 'FALL'          // 垂直落下中
  | 'FALL_OUCH'     // 3マス以上の落下から着地した後に一瞬痛がる状態
  | 'CLIMB_1'       // 1マス登り
  | 'CLIMB_2'       // 2マス登り
  | 'GOAL'          // 最下段到達（ステージクリア）
  | 'CRUSHED';      // 釣り天井による圧死（ゲームオーバー）

export type Direction = 'LEFT' | 'RIGHT';

/**
 * ユーザーがリアルタイムに調整可能な全ゲームパラメータ（LocalStorageで永続化）
 */
export interface GameTuningParams {
  // --- ステージ開始・天井タイマー関連 ---
  /** ステージ開始前にフィールドを見渡せる時間（秒: デフォルト 2.5秒） */
  stageIntroSeconds: number;
  /** ステージ開始時に教授が左右を見渡すモーションの長さ（フレーム数: デフォルト 48f） */
  lookAroundFrames: number;
  /** 釣り天井が最下点まで下がりきるまでの総制限時間（秒） */
  ceilingTotalSeconds: number;
  /** 天井でブロックを破壊した時のペナルティ短縮時間（秒 / 1ブロックあたり） */
  ceilingPenaltySeconds: number;

  // --- テトリミノ操作・固定関連 ---
  /** テトリミノが接地してから固定されるまでの時間（フレーム数） */
  minoLockDelayFrames: number;
  /** 接地中に回転操作ができる回数の上限（回） */
  minoMaxGroundedRotations: number;

  // --- 教授の移動・当たり判定・アクション関連 ---
  /** 通常時の横移動速度（1マス進むのにかかるフレーム数） */
  walkFramesNormal: number;
  /** パニック時（天井との隙間が1マス以下）の横移動速度（1マス進むフレーム数） */
  walkFramesPanic: number;
  /** 通常時に壁に突き当たったときの反転動作にかかるフレーム数 */
  turnFramesNormal: number;
  /** パニック時に壁に突き当たったときの反転動作にかかるフレーム数 */
  turnFramesPanic: number;
  /** 1マス登り（CLIMB_1）にかかるフレーム数（※パニック時も不変） */
  climb1Frames: number;
  /** 2マス登り（CLIMB_2）にかかるフレーム数（※パニック時も不変） */
  climb2Frames: number;
  /** ブロックを登る速度の緩急（イージングの強さ: 0.0 = 等速直線, 1.0 = 緩急が強い） */
  climbEasingStrength: number;
  /**
   * 【崖から歩いて落下する際のめり込み許容閾値】
   * 教授が歩いて2マスの隙間（崖）に差し掛かった際、足元のブロックに対してどれだけめり込みを許容するか。
   */
  cliffFallOverlapAllowance: number;
  /**
   * 【ライン消しによる落下時のめり込み許容閾値】
   * 教授が3マスにまたがる状態で足元のラインが消えた際（および3マスまたがりで落下中の際）、
   * 左右端のブロックに対してどれだけめり込みを許容して落下させるか。
   */
  lineClearFallOverlapAllowance: number;
  /** 2マスの隙間に挟まれて何回壁反転したら居眠り（SLEEP）するか */
  turnsBeforeSleep: number;
  /** 居眠りから「ハッと気づいて起きる（WAKE_UP）」モーションの所要フレーム数 */
  wakeUpFrames: number;
  /** 落下1マスあたりにかかるフレーム数 */
  fallFramesPerCell: number;
  /** 3マス以上落下時：空中で驚いて一瞬滞空する（FALL_STARTLE）フレーム数 */
  fallStartleFrames: number;
  /** 3マス以上落下時：着地後に一瞬痛がる（FALL_OUCH）フレーム数 */
  fallOuchFrames: number;
}

export const DEFAULT_TUNING_PARAMS: GameTuningParams = {
  stageIntroSeconds: 2.5,
  lookAroundFrames: 48,
  ceilingTotalSeconds: 120,
  ceilingPenaltySeconds: 2.5,
  minoLockDelayFrames: 28,
  minoMaxGroundedRotations: 8,
  walkFramesNormal: 24,
  walkFramesPanic: 12,
  turnFramesNormal: 14,
  turnFramesPanic: 6,
  climb1Frames: 20,
  climb2Frames: 38,
  climbEasingStrength: 0.65,
  cliffFallOverlapAllowance: 0.55,
  lineClearFallOverlapAllowance: 0.55,
  turnsBeforeSleep: 4,
  wakeUpFrames: 22,
  fallFramesPerCell: 6,
  fallStartleFrames: 16,
  fallOuchFrames: 24,
};

/**
 * 描画オーバーレイの表示設定（デフォルトはすべて非表示＝OFF）
 */
export interface VisualDebugOptions {
  showGrid: boolean;
  showHitbox: boolean;
}

/**
 * ゲーム全体の進行状態
 */
export type GameStatus =
  | 'STAGE_INTRO'
  | 'PLAYING'
  | 'PAUSED'
  | 'STAGE_CLEAR'
  | 'GAME_OVER'
  | 'EDITING';

/**
 * ステージ設定データ（ランタイム内部表現）
 */
export interface StageConfig {
  id: number;
  world?: StageWorld;
  name: string;
  description: string;
  boardWidth: number;             // 固定 10
  boardHeight: number;            // 固定 15
  playableHeight: number;         // 固定 13（上部2段は初期天井格納領域）
  initialCeilingY: number;        // 初期状態での天井下端のY座標（高さ2ライン分なので y=1 が初期下端）
  totalLimitSeconds: number;      // 最下点到達までの総制限時間（秒）
  penaltySecondsPerBlock: number; // 天井はみ出し破壊1ブロックあたりのペナルティ短縮時間（秒）
  minoFallIntervalFrames: number; // テトリミノの自然落下間隔（フレーム数）
  professorStart: {
    x: number;                    // 左上X座標 (0〜8)
    y: number;                    // 左上Y座標 (0〜13)
    dir: Direction;               // 左右を見渡した後に歩き始める初期方向
  };
  /**
   * 初期盤面データ（boardHeight 行 × boardWidth 列）
   * 0: EMPTY, 1〜7: テトリミノ7色, 8: 灰色ブロック
   */
  initialGrid: number[][];
}

/**
 * UI・デバッグパネル表示用のスナップショット
 */
export interface GameSnapshot {
  status: GameStatus;
  introRemainingFrames: number;
  introTotalFrames: number;
  stage: StageConfig;
  frameCount: number;
  linesClearedTotal: number;
  lastClearedLines: number;
  mino: {
    groundedRotations: number;
    maxGroundedRotations: number;
    lockTimer: number;
    lockDelayFrames: number;
    spawnCount: number;
  };
  professor: {
    posX: number;                 // 連続実数X座標（現在地と一致する当たり判定の左上X）
    posY: number;                 // 連続実数Y座標（現在地と一致する当たり判定の左上Y）
    gridX: number;                // 基準整数グリッドX
    gridY: number;                // 基準整数グリッドY
    state: ProfessorState;
    direction: Direction;
    lookDirection: Direction;     // LOOK_AROUND 中に顔を向けている方向
    isPanic: boolean;             // 天井との隙間が1マス以下のパニック状態か
    clearanceAbove: number;       // 教授の上端と釣り天井の下端の間の空きマス数
    trappedTurnCount: number;     // 2マス袋小路での連続反転カウント
    currentFallDistance: number;  // 今回の落下の総落下予定マス数
    stateTimer: number;
    stateDuration: number;
    climbTargetY: number | null;
  };
  ceiling: {
    currentY: number;             // 現在天井の下端がある行インデックス
    maxY: number;                 // 最下点
    remainingSteps: number;       // 最下点までの残り降下段数
    totalRemainingFrames: number;
    initialTotalFrames: number;
    currentIntervalFrames: number;
    stepRemainingFrames: number;
    penaltyCount: number;
    pushbackCount: number;
  };
}
