import { GameEngine } from './core/GameEngine';
import { DEFAULT_SHAPES, cloneShapeTable } from './core/Tetromino';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CLASSIC_PALETTE,
  CellType,
  ColorPaletteMap,
  DEFAULT_MINO_FALL_INTERVAL,
  DEFAULT_TUNING_PARAMS,
  Direction,
  FRAME_TIME_MS,
  GameTuningParams,
  MINO_TO_CELL,
  MODERN_PALETTE,
  PLAYABLE_HEIGHT,
  RotationShapeTable,
  StageConfig,
  StageWorld,
  TetrominoType,
  VisualDebugOptions,
} from './core/types';
import {
  STAGES,
  WORLD_LABELS,
  parseStageEntry,
  parseStagesFromJson,
  serializeStageToJson,
} from './stages/stageLoader';
import './style.css';
import { CanvasRenderer } from './view/CanvasRenderer';
import { DebugPanel } from './view/DebugPanel';
import { InputHandler } from './view/InputHandler';

const STORAGE_KEY_CUSTOM_STAGES = 'tetris_plus_custom_stages_v1';
const STORAGE_KEY_TUNING_PARAMS = 'tetris_plus_tuning_params_v3';
const STORAGE_KEY_VISUAL_OPTIONS = 'tetris_plus_visual_options_v1';
const STORAGE_KEY_ROTATION_SHAPES = 'tetris_plus_rotation_shapes_v1';
const SESSION_KEY_DEV_STATE = 'tetris_plus_dev_studio_session_v1';

type DevScreen = 'editor' | 'play';

const PARAM_KEYS: (keyof GameTuningParams)[] = [
  'stageIntroSeconds',
  'lookAroundFrames',
  'ceilingTotalSeconds',
  'ceilingPenaltySeconds',
  'minoLockDelayFrames',
  'minoMaxGroundedRotations',
  'cliffFallOverlapAllowance',
  'lineClearFallOverlapAllowance',
  'walkFramesNormal',
  'walkFramesPanic',
  'turnFramesNormal',
  'turnFramesPanic',
  'climb1Frames',
  'climb2Frames',
  'climbEasingStrength',
  'turnsBeforeSleep',
  'wakeUpFrames',
  'fallStartleFrames',
  'fallOuchFrames',
];

function formatParamValue(key: keyof GameTuningParams, val: number): string {
  if (
    key === 'climbEasingStrength' ||
    key === 'cliffFallOverlapAllowance' ||
    key === 'lineClearFallOverlapAllowance'
  ) {
    return val.toFixed(2);
  }
  if (
    key === 'stageIntroSeconds' ||
    key === 'ceilingTotalSeconds' ||
    key === 'ceilingPenaltySeconds'
  ) {
    return `${val}s`;
  }
  if (key === 'turnsBeforeSleep' || key === 'minoMaxGroundedRotations') {
    return `${val}回`;
  }
  return `${val}f`;
}

function cloneStage(stage: StageConfig): StageConfig {
  return JSON.parse(JSON.stringify(stage)) as StageConfig;
}

function createEmptyStage(nextId: number): StageConfig {
  return {
    id: nextId,
    world: 'egypt',
    name: `Stage ${nextId}: 新規ステージ`,
    description: '',
    boardWidth: BOARD_WIDTH,
    boardHeight: BOARD_HEIGHT,
    playableHeight: PLAYABLE_HEIGHT,
    initialCeilingY: 1,
    totalLimitSeconds: DEFAULT_TUNING_PARAMS.ceilingTotalSeconds,
    penaltySecondsPerBlock: DEFAULT_TUNING_PARAMS.ceilingPenaltySeconds,
    minoFallIntervalFrames: DEFAULT_MINO_FALL_INTERVAL,
    professorStart: { x: 4, y: 11, dir: 'RIGHT' },
    initialGrid: Array.from({ length: BOARD_HEIGHT }, () =>
      Array.from({ length: BOARD_WIDTH }, () => CellType.EMPTY)
    ),
  };
}

function loadSavedDraftsFromStorage(): StageConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_STAGES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const normalized: StageConfig[] = [];
      for (const item of parsed) {
        try {
          normalized.push(parseStageEntry(item));
        } catch {
          // ignore
        }
      }
      return normalized;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveDraftsToStorage(stages: StageConfig[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM_STAGES, JSON.stringify(stages));
  } catch {
    // ignore
  }
}

function loadTuningParamsFromStorage(): GameTuningParams {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TUNING_PARAMS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_TUNING_PARAMS, ...parsed };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_TUNING_PARAMS };
}

function saveTuningParamsToStorage(params: GameTuningParams): void {
  try {
    localStorage.setItem(STORAGE_KEY_TUNING_PARAMS, JSON.stringify(params));
  } catch {
    // ignore
  }
}

function loadVisualOptionsFromStorage(): VisualDebugOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_VISUAL_OPTIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        showGrid: Boolean(parsed.showGrid),
        showHitbox: Boolean(parsed.showHitbox),
      };
    }
  } catch {
    // ignore
  }
  return { showGrid: false, showHitbox: false };
}

function saveVisualOptionsToStorage(opts: VisualDebugOptions): void {
  try {
    localStorage.setItem(STORAGE_KEY_VISUAL_OPTIONS, JSON.stringify(opts));
  } catch {
    // ignore
  }
}

function loadRotationShapesFromStorage(): RotationShapeTable {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ROTATION_SHAPES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.I && parsed.T) {
        return { ...cloneShapeTable(DEFAULT_SHAPES), ...parsed };
      }
    }
  } catch {
    // ignore
  }
  return cloneShapeTable(DEFAULT_SHAPES);
}

function saveRotationShapesToStorage(shapes: RotationShapeTable): void {
  try {
    localStorage.setItem(STORAGE_KEY_ROTATION_SHAPES, JSON.stringify(shapes));
  } catch {
    // ignore
  }
}

interface DevSessionSnapshot {
  screen: DevScreen;
  stageJson?: unknown;
  statusMessage?: string;
}

function loadSessionSnapshot(): DevSessionSnapshot | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_DEV_STATE);
    if (!raw) return null;
    sessionStorage.removeItem(SESSION_KEY_DEV_STATE);
    return JSON.parse(raw) as DevSessionSnapshot;
  } catch {
    return null;
  }
}

function saveSessionSnapshot(snap: DevSessionSnapshot): void {
  try {
    sessionStorage.setItem(SESSION_KEY_DEV_STATE, JSON.stringify(snap));
  } catch {
    // ignore
  }
}

function renderEditorCanvas(
  canvas: HTMLCanvasElement,
  stage: StageConfig,
  palette: ColorPaletteMap
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cellSize = canvas.width / BOARD_WIDTH;

  // 背景
  ctx.fillStyle = '#121622';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 初期天井ゾーン（0 〜 initialCeilingY）
  const ceilingBottomPx = (stage.initialCeilingY + 1) * cellSize;
  ctx.fillStyle = '#2b3245';
  ctx.fillRect(0, 0, canvas.width, ceilingBottomPx);

  // トゲ描画
  ctx.fillStyle = '#d9534f';
  const spikeCount = BOARD_WIDTH * 2;
  const spikeW = canvas.width / spikeCount;
  for (let i = 0; i < spikeCount; i++) {
    ctx.beginPath();
    ctx.moveTo(i * spikeW, ceilingBottomPx);
    ctx.lineTo((i + 0.5) * spikeW, ceilingBottomPx + 8);
    ctx.lineTo((i + 1) * spikeW, ceilingBottomPx);
    ctx.closePath();
    ctx.fill();
  }

  // ブロック描画
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      const val = stage.initialGrid[y]?.[x] ?? CellType.EMPTY;
      if (val !== CellType.EMPTY) {
        const px = x * cellSize;
        const py = y * cellSize;
        const hex = palette[val as Exclude<CellType, CellType.EMPTY>] || '#7d8794';
        ctx.fillStyle = hex;
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);

        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(px + 1, py + 1, cellSize - 2, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(px + 1, py + cellSize - 5, cellSize - 2, 4);
      }
    }
  }

  // グリッド線と座標番号
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= BOARD_WIDTH; x++) {
    ctx.beginPath();
    ctx.moveTo(x * cellSize, 0);
    ctx.lineTo(x * cellSize, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= BOARD_HEIGHT; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * cellSize);
    ctx.lineTo(canvas.width, y * cellSize);
    ctx.stroke();
  }

  ctx.font = '10px monospace';
  ctx.fillStyle = 'rgba(200, 214, 240, 0.45)';
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    ctx.fillText(`Y${y}`, 3, y * cellSize + 11);
  }
  for (let x = 0; x < BOARD_WIDTH; x++) {
    ctx.fillText(`${x}`, x * cellSize + cellSize - 9, canvas.height - 4);
  }

  // ゴール床ライン
  ctx.strokeStyle = '#2ed573';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, canvas.height - 1.5);
  ctx.lineTo(canvas.width, canvas.height - 1.5);
  ctx.stroke();

  // 教授初期位置（2×2枠）
  const px = stage.professorStart.x * cellSize;
  const py = stage.professorStart.y * cellSize;
  const pSize = cellSize * 2;
  ctx.fillStyle = 'rgba(255, 224, 102, 0.35)';
  ctx.fillRect(px + 2, py + 2, pSize - 4, pSize - 4);
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(px + 2, py + 2, pSize - 4, pSize - 4);

  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const arrow = stage.professorStart.dir === 'RIGHT' ? 'PROF →' : '← PROF';
  ctx.fillText(arrow, px + pSize / 2, py + pSize / 2);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function initDevStudio(): void {
  const officialStages: StageConfig[] =
    STAGES.length > 0 ? STAGES.map(cloneStage) : [createEmptyStage(1)];

  const restoredSession = loadSessionSnapshot();

  let activeScreen: DevScreen = restoredSession?.screen ?? 'editor';
  let editingStage: StageConfig = cloneStage(officialStages[0]);
  if (restoredSession?.stageJson) {
    try {
      editingStage = parseStageEntry(restoredSession.stageJson);
    } catch {
      // ignore
    }
  }
  let originalStageSnapshot: StageConfig = cloneStage(editingStage);

  const persistedParams = loadTuningParamsFromStorage();
  const persistedVisuals = loadVisualOptionsFromStorage();
  const persistedShapes = loadRotationShapesFromStorage();

  // 画面DOM要素
  const screenEditor = document.getElementById('dev-screen-editor')!;
  const screenPlay = document.getElementById('dev-screen-play')!;
  const tabEditor = document.getElementById('tab-editor') as HTMLButtonElement;
  const tabPlay = document.getElementById('tab-play') as HTMLButtonElement;

  // テストプレイ用キャンバス＆エンジン
  const mainCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const nextCanvas = document.getElementById('next-canvas') as HTMLCanvasElement;
  const engine = new GameEngine(cloneStage(editingStage), persistedParams, persistedShapes);
  const renderer = new CanvasRenderer(mainCanvas, nextCanvas);
  renderer.setVisualOptions(persistedVisuals);
  const debugPanel = new DebugPanel();

  // 編集専用キャンバス
  const editorCanvas = document.getElementById('editor-canvas') as HTMLCanvasElement;
  const editorStatusBanner = document.getElementById('editor-status-banner')!;
  const editorJsonPreview = document.getElementById('editor-json-preview')!;
  const editorSavePathHint = document.getElementById('editor-save-path-hint')!;

  if (restoredSession?.statusMessage) {
    editorStatusBanner.textContent = restoredSession.statusMessage;
  }

  // エディタメタデータ入力要素
  const editorStageSelect = document.getElementById('editor-stage-select') as HTMLSelectElement;
  const playStageSelect = document.getElementById('play-stage-select') as HTMLSelectElement;
  const playStageBadge = document.getElementById('play-stage-badge')!;
  const editStageIdInput = document.getElementById('edit-stage-id') as HTMLInputElement;
  const editStageWorldSelect = document.getElementById('edit-stage-world') as HTMLSelectElement;
  const editStageNameInput = document.getElementById('edit-stage-name') as HTMLInputElement;
  const editStageDescInput = document.getElementById('edit-stage-desc') as HTMLTextAreaElement;
  const editProfDirSelect = document.getElementById('edit-prof-dir') as HTMLSelectElement;
  const editCeilingYInput = document.getElementById('edit-ceiling-y') as HTMLInputElement;
  const editLimitSecInput = document.getElementById('edit-limit-sec') as HTMLInputElement;
  const editPenaltySecInput = document.getElementById('edit-penalty-sec') as HTMLInputElement;
  const editFallIntervalInput = document.getElementById('edit-fall-interval') as HTMLInputElement;

  const inputHandler = new InputHandler(
    () => {
      engine.loadStage(engine.stage, false);
    },
    () => engine.togglePause()
  );

  // ===========================================================================
  // ステージ一覧セレクトの更新
  // ===========================================================================
  const getNextAvailableStageId = (): number => {
    const maxId = officialStages.reduce((max, st) => Math.max(max, st.id), 0);
    return maxId + 1;
  };

  const refreshStageDropdowns = () => {
    officialStages.sort((a, b) => a.id - b.id);

    const buildOptions = (selectEl: HTMLSelectElement, selectedId: number) => {
      selectEl.innerHTML = '';
      for (const st of officialStages) {
        const opt = document.createElement('option');
        opt.value = String(st.id);
        const worldTag = st.world ? `[${WORLD_LABELS[st.world]}] ` : '';
        const shortName = st.name.split('（')[0];
        opt.textContent = `#${st.id} ${worldTag}${shortName}`;
        if (st.id === selectedId) {
          opt.selected = true;
        }
        selectEl.appendChild(opt);
      }
    };

    buildOptions(editorStageSelect, editingStage.id);
    buildOptions(playStageSelect, engine.stage.id);
  };

  // ===========================================================================
  // 画面切り替え（面作成画面 ⇔ テストプレイ＆デバッグ画面）
  // ===========================================================================
  const showDevScreen = (next: DevScreen, loadEditingStageIntoPlay = false) => {
    activeScreen = next;
    screenEditor.classList.toggle('active', next === 'editor');
    screenPlay.classList.toggle('active', next === 'play');
    tabEditor.classList.toggle('active', next === 'editor');
    tabPlay.classList.toggle('active', next === 'play');

    inputHandler.setEnabled(next === 'play');

    if (next === 'editor') {
      syncEditorFormFromStage();
      renderEditorView();
    } else {
      if (loadEditingStageIntoPlay) {
        engine.loadStage(cloneStage(editingStage), false);
        syncSlidersFromParams(engine.tuningParams);
        playStageBadge.textContent = `TEST PLAY: Stage ${editingStage.id}`;
        refreshStageDropdowns();
      }
      renderer.render(engine);
      mainCanvas.focus();
    }
  };

  tabEditor.addEventListener('click', () => {
    showDevScreen('editor');
  });

  tabPlay.addEventListener('click', () => {
    showDevScreen('play', false);
  });

  document.getElementById('btn-editor-to-play')?.addEventListener('click', () => {
    showDevScreen('play', true);
  });

  document.getElementById('btn-play-to-editor')?.addEventListener('click', () => {
    editingStage = cloneStage(engine.stage);
    editingStage.totalLimitSeconds = engine.tuningParams.ceilingTotalSeconds;
    editingStage.penaltySecondsPerBlock = engine.tuningParams.ceilingPenaltySeconds;
    originalStageSnapshot = cloneStage(editingStage);
    showDevScreen('editor');
  });

  // ===========================================================================
  // 面作成・JSON追加画面の制御
  // ===========================================================================
  const updateEditorSavePathAndPreview = () => {
    const fileName = `stage_${String(editingStage.id).padStart(3, '0')}.json`;
    const relPath = editingStage.world
      ? `src/stages/data/${editingStage.world}/${fileName}`
      : `src/stages/data/${fileName}`;
    editorSavePathHint.textContent = relPath;

    const jsonPayload = serializeStageToJson(editingStage);
    editorJsonPreview.textContent = JSON.stringify(jsonPayload, null, 2);
  };

  const renderEditorView = () => {
    renderEditorCanvas(editorCanvas, editingStage, renderer.palette);
    updateEditorSavePathAndPreview();
  };

  const syncEditorFormFromStage = () => {
    editStageIdInput.value = String(editingStage.id);
    editStageWorldSelect.value = editingStage.world ?? '';
    editStageNameInput.value = editingStage.name;
    editStageDescInput.value = editingStage.description;
    editProfDirSelect.value = editingStage.professorStart.dir;
    editCeilingYInput.value = String(editingStage.initialCeilingY);
    editLimitSecInput.value = String(editingStage.totalLimitSeconds);
    editPenaltySecInput.value = String(editingStage.penaltySecondsPerBlock);
    editFallIntervalInput.value = String(
      editingStage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL
    );
  };

  const applyFormToEditingStage = () => {
    const idVal = Math.max(1, Math.min(9999, Math.round(Number(editStageIdInput.value) || 1)));
    editingStage.id = idVal;
    const wVal = editStageWorldSelect.value;
    editingStage.world = wVal ? (wVal as StageWorld) : undefined;
    editingStage.name = editStageNameInput.value.trim() || `Stage ${idVal}`;
    editingStage.description = editStageDescInput.value;
    editingStage.professorStart.dir = editProfDirSelect.value as Direction;

    const cy = Math.max(1, Math.min(11, Math.round(Number(editCeilingYInput.value) || 1)));
    editingStage.initialCeilingY = cy;
    // 天井領域より上のブロックは自動除去
    for (let y = 0; y <= cy; y++) {
      for (let x = 0; x < BOARD_WIDTH; x++) {
        editingStage.initialGrid[y][x] = CellType.EMPTY;
      }
    }
    if (editingStage.professorStart.y <= cy) {
      editingStage.professorStart.y = Math.min(BOARD_HEIGHT - 2, cy + 1);
    }

    editingStage.totalLimitSeconds = Math.max(
      15,
      Math.min(300, Number(editLimitSecInput.value) || 120)
    );
    editingStage.penaltySecondsPerBlock = Math.max(
      0,
      Math.min(10, Number(editPenaltySecInput.value) || 0)
    );
    editingStage.minoFallIntervalFrames = Math.max(
      5,
      Math.min(120, Math.round(Number(editFallIntervalInput.value) || DEFAULT_MINO_FALL_INTERVAL))
    );

    renderEditorView();
  };

  [
    editStageIdInput,
    editStageWorldSelect,
    editStageNameInput,
    editStageDescInput,
    editProfDirSelect,
    editCeilingYInput,
    editLimitSecInput,
    editPenaltySecInput,
    editFallIntervalInput,
  ].forEach((el) => {
    el.addEventListener('input', applyFormToEditingStage);
    el.addEventListener('change', applyFormToEditingStage);
  });

  // 登録済みステージの読み込み・新規作成・複製
  document.getElementById('btn-load-official-stage')?.addEventListener('click', () => {
    const id = Number(editorStageSelect.value);
    const found = officialStages.find((st) => st.id === id);
    if (found) {
      editingStage = cloneStage(found);
      originalStageSnapshot = cloneStage(found);
      syncEditorFormFromStage();
      renderEditorView();
      editorStatusBanner.textContent = `Stage ${found.id}「${found.name}」を編集用に読み込みました`;
    }
  });

  document.getElementById('btn-new-stage')?.addEventListener('click', () => {
    const nextId = getNextAvailableStageId();
    editingStage = createEmptyStage(nextId);
    originalStageSnapshot = cloneStage(editingStage);
    syncEditorFormFromStage();
    renderEditorView();
    editorStatusBanner.textContent = `新規ステージ（ID: ${nextId}）を作成しました`;
  });

  document.getElementById('btn-clone-stage')?.addEventListener('click', () => {
    const nextId = getNextAvailableStageId();
    const cloned = cloneStage(editingStage);
    cloned.id = nextId;
    cloned.name = `Stage ${nextId}: ${editingStage.name.replace(/^Stage\s*\d+\s*[:：]\s*/i, '')} (複製)`;
    editingStage = cloned;
    originalStageSnapshot = cloneStage(cloned);
    syncEditorFormFromStage();
    renderEditorView();
    editorStatusBanner.textContent = `現在の盤面を複製して Stage ${nextId} として開きました`;
  });

  // ブラシ描画処理（編集専用キャンバス）
  let currentBrush = '8';
  let isPointerDownOnEditor = false;
  const brushButtons = document.querySelectorAll<HTMLButtonElement>('[data-brush]');

  brushButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentBrush = btn.dataset.brush || '8';
      brushButtons.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  const applyBrushOnEditorCanvas = (e: MouseEvent) => {
    const rect = editorCanvas.getBoundingClientRect();
    const scaleX = editorCanvas.width / rect.width;
    const scaleY = editorCanvas.height / rect.height;
    const cellSize = editorCanvas.width / BOARD_WIDTH;
    const gx = Math.floor(((e.clientX - rect.left) * scaleX) / cellSize);
    const gy = Math.floor(((e.clientY - rect.top) * scaleY) / cellSize);

    if (gx < 0 || gx >= BOARD_WIDTH || gy < 0 || gy >= BOARD_HEIGHT) {
      return;
    }

    if (currentBrush === 'PROF') {
      const px = Math.max(0, Math.min(BOARD_WIDTH - 2, gx));
      const py = Math.max(
        editingStage.initialCeilingY + 1,
        Math.min(BOARD_HEIGHT - 2, gy)
      );
      editingStage.professorStart.x = px;
      editingStage.professorStart.y = py;
    } else {
      if (gy <= editingStage.initialCeilingY) return;
      editingStage.initialGrid[gy][gx] = Number(currentBrush) as CellType;
    }

    renderEditorView();
  };

  editorCanvas.addEventListener('mousedown', (e) => {
    isPointerDownOnEditor = true;
    applyBrushOnEditorCanvas(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (isPointerDownOnEditor && activeScreen === 'editor') {
      applyBrushOnEditorCanvas(e);
    }
  });

  window.addEventListener('mouseup', () => {
    isPointerDownOnEditor = false;
  });

  document.getElementById('btn-clear-board')?.addEventListener('click', () => {
    editingStage.initialGrid = Array.from({ length: BOARD_HEIGHT }, () =>
      Array.from({ length: BOARD_WIDTH }, () => CellType.EMPTY)
    );
    renderEditorView();
    editorStatusBanner.textContent = '盤面のブロックを全消去しました';
  });

  document.getElementById('btn-revert-stage')?.addEventListener('click', () => {
    editingStage = cloneStage(originalStageSnapshot);
    syncEditorFormFromStage();
    renderEditorView();
    editorStatusBanner.textContent = '編集内容を読み込み時の状態に戻しました';
  });

  // プロジェクトの src/stages/data/ へ直接 JSON 保存する（Vite開発サーバーAPI）
  document.getElementById('btn-save-stage-disk')?.addEventListener('click', async () => {
    applyFormToEditingStage();
    const payload = serializeStageToJson(editingStage);

    try {
      saveSessionSnapshot({
        screen: 'editor',
        stageJson: payload,
        statusMessage: `✅ 保存完了: ${editorSavePathHint.textContent}（プレイヤー画面にも自動反映されます）`,
      });

      const res = await fetch('/__dev_api/save-stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = (await res.json()) as { ok: boolean; path?: string; error?: string };

      if (!res.ok || !result.ok) {
        throw new Error(result.error || '保存に失敗しました');
      }

      // メモリ内のステージ一覧も即時更新
      const existingIdx = officialStages.findIndex((st) => st.id === editingStage.id);
      if (existingIdx >= 0) {
        officialStages[existingIdx] = cloneStage(editingStage);
      } else {
        officialStages.push(cloneStage(editingStage));
      }
      originalStageSnapshot = cloneStage(editingStage);
      refreshStageDropdowns();
      editorStatusBanner.textContent = `✅ 保存完了: ${result.path}（面選択・プレイヤー画面に自動反映されます）`;
    } catch (err) {
      sessionStorage.removeItem(SESSION_KEY_DEV_STATE);
      const msg = err instanceof Error ? err.message : String(err);
      editorStatusBanner.textContent = `❌ 保存エラー: ${msg}`;
    }
  });

  // JSON ダウンロード / 読み込み / ブラウザ下書き
  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    applyFormToEditingStage();
    const jsonPayload = serializeStageToJson(editingStage);
    const blob = new Blob([JSON.stringify(jsonPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stage_${String(editingStage.id).padStart(3, '0')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    editorStatusBanner.textContent = `ステージJSONファイルをダウンロードしました`;
  });

  const fileImportInput = document.getElementById('file-import-json') as HTMLInputElement;
  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    fileImportInput.click();
  });

  let draftStages: StageConfig[] = loadSavedDraftsFromStorage();
  const savedStageSelect = document.getElementById('saved-stage-select') as HTMLSelectElement;

  const refreshSavedDraftsDropdown = () => {
    savedStageSelect.innerHTML = '';
    if (draftStages.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '(一時保存はありません)';
      savedStageSelect.appendChild(opt);
      return;
    }
    draftStages.forEach((st, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx + 1}. #${st.id} ${st.name}`;
      savedStageSelect.appendChild(opt);
    });
  };
  refreshSavedDraftsDropdown();

  fileImportInput.addEventListener('change', () => {
    const file = fileImportInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const loaded = parseStagesFromJson(parsed);
        editingStage = cloneStage(loaded[0]);
        originalStageSnapshot = cloneStage(editingStage);
        syncEditorFormFromStage();
        renderEditorView();
        editorStatusBanner.textContent = `JSONから「${editingStage.name}」を読み込みました`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'JSON形式が不正です';
        editorStatusBanner.textContent = `❌ 読込エラー: ${msg}`;
      }
      fileImportInput.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-save-draft')?.addEventListener('click', () => {
    applyFormToEditingStage();
    draftStages.push(cloneStage(editingStage));
    saveDraftsToStorage(draftStages);
    refreshSavedDraftsDropdown();
    savedStageSelect.value = String(draftStages.length - 1);
    editorStatusBanner.textContent = `ブラウザ下書きに「${editingStage.name}」を一時保存しました`;
  });

  document.getElementById('btn-load-saved')?.addEventListener('click', () => {
    const idx = Number(savedStageSelect.value);
    if (!Number.isNaN(idx) && draftStages[idx]) {
      editingStage = cloneStage(draftStages[idx]);
      originalStageSnapshot = cloneStage(editingStage);
      syncEditorFormFromStage();
      renderEditorView();
      editorStatusBanner.textContent = `下書き「${editingStage.name}」を読み込みました`;
    }
  });

  document.getElementById('btn-delete-saved')?.addEventListener('click', () => {
    const idx = Number(savedStageSelect.value);
    if (!Number.isNaN(idx) && draftStages[idx]) {
      const removed = draftStages.splice(idx, 1)[0];
      saveDraftsToStorage(draftStages);
      refreshSavedDraftsDropdown();
      editorStatusBanner.textContent = `下書き「${removed.name}」を削除しました`;
    }
  });

  // ===========================================================================
  // テストプレイ画面：ステージ切替・パラメータ調整・回転エディタ・デバッグトリガー
  // ===========================================================================
  playStageSelect.addEventListener('change', () => {
    const id = Number(playStageSelect.value);
    const found = officialStages.find((st) => st.id === id);
    if (found) {
      engine.loadStage(cloneStage(found), false);
      syncSlidersFromParams(engine.tuningParams);
      playStageBadge.textContent = `TEST PLAY: Stage ${found.id}`;
      mainCanvas.focus();
    }
  });

  const syncSlidersFromParams = (params: GameTuningParams) => {
    for (const key of PARAM_KEYS) {
      const inputEl = document.getElementById(`param-${key}`) as HTMLInputElement | null;
      const valEl = document.getElementById(`val-${key}`);
      if (inputEl && valEl) {
        inputEl.value = String(params[key]);
        valEl.textContent = formatParamValue(key, params[key]);
      }
    }
  };

  for (const key of PARAM_KEYS) {
    const inputEl = document.getElementById(`param-${key}`) as HTMLInputElement | null;
    const valEl = document.getElementById(`val-${key}`);
    if (inputEl && valEl) {
      inputEl.addEventListener('input', () => {
        const numVal = Number(inputEl.value);
        valEl.textContent = formatParamValue(key, numVal);
        engine.updateTuningParams({ [key]: numVal });
        saveTuningParamsToStorage(engine.tuningParams);
      });
    }
  }
  syncSlidersFromParams(engine.tuningParams);

  // パラメータを src/core/types.ts に直接保存する（本番反映用）
  document.getElementById('btn-save-params-disk')?.addEventListener('click', async () => {
    try {
      saveSessionSnapshot({
        screen: 'play',
        stageJson: serializeStageToJson(engine.stage),
      });
      const res = await fetch('/__dev_api/save-tuning-params', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(engine.tuningParams),
      });
      const result = (await res.json()) as { ok: boolean; path?: string; error?: string };
      if (!res.ok || !result.ok) {
        throw new Error(result.error || '保存に失敗しました');
      }
      engine.lastEventMessage = `✅ ${result.path} の DEFAULT_TUNING_PARAMS を更新しました！`;
    } catch (err) {
      sessionStorage.removeItem(SESSION_KEY_DEV_STATE);
      const msg = err instanceof Error ? err.message : String(err);
      engine.lastEventMessage = `❌ パラメータ保存エラー: ${msg}`;
    }
  });

  document.getElementById('btn-copy-params')?.addEventListener('click', async () => {
    const snippet = `export const DEFAULT_TUNING_PARAMS: GameTuningParams = ${JSON.stringify(
      engine.tuningParams,
      null,
      2
    )};`;
    try {
      await navigator.clipboard.writeText(snippet);
      engine.lastEventMessage =
        'DEFAULT_TUNING_PARAMS のコードをクリップボードにコピーしました';
    } catch {
      window.prompt('以下をコピーしてください:', snippet);
    }
  });

  document.getElementById('btn-reset-params')?.addEventListener('click', () => {
    engine.updateTuningParams({ ...DEFAULT_TUNING_PARAMS });
    saveTuningParamsToStorage(engine.tuningParams);
    syncSlidersFromParams(engine.tuningParams);
    engine.lastEventMessage = 'すべての調整パラメータをデフォルト値にリセットしました';
  });

  // 回転法則 GUIエディタ
  let editingRotMino: TetrominoType = 'I';
  const rotContainer = document.getElementById('rot-matrices-container')!;
  const rotTabButtons = document.querySelectorAll<HTMLButtonElement>('[data-rot-mino]');
  const rotLabels = ['Rot 0 (初期)', 'Rot 1 (右90°)', 'Rot 2 (180°)', 'Rot 3 (左90°)'];

  const renderRotationEditorUI = () => {
    rotContainer.innerHTML = '';
    const minoShapes = engine.tetromino.shapes[editingRotMino];
    const cellType = MINO_TO_CELL[editingRotMino] as Exclude<CellType, CellType.EMPTY>;
    const activeColor = renderer.palette[cellType] || '#c94a4a';

    for (let rotIdx = 0; rotIdx < 4; rotIdx++) {
      const box = document.createElement('div');
      box.className = 'rot-state-box';

      const title = document.createElement('div');
      title.className = 'rot-state-title';
      title.textContent = rotLabels[rotIdx];
      box.appendChild(title);

      const grid = document.createElement('div');
      grid.className = 'rot-4x4-grid';

      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const cellBtn = document.createElement('button');
          cellBtn.type = 'button';
          const isFilled = minoShapes[rotIdx][r][c] !== 0;
          cellBtn.className = `rot-cell-btn${isFilled ? ' filled' : ''}`;
          if (isFilled) {
            cellBtn.style.backgroundColor = activeColor;
          }
          cellBtn.addEventListener('click', () => {
            const curVal = engine.tetromino.shapes[editingRotMino][rotIdx][r][c];
            engine.tetromino.shapes[editingRotMino][rotIdx][r][c] = curVal ? 0 : 1;
            saveRotationShapesToStorage(engine.tetromino.shapes);
            renderRotationEditorUI();
            engine.lastEventMessage = `${editingRotMino}ミノ [${rotLabels[rotIdx]}] の回転形状を更新しました`;
          });
          grid.appendChild(cellBtn);
        }
      }

      box.appendChild(grid);
      rotContainer.appendChild(box);
    }
  };

  rotTabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      editingRotMino = (btn.dataset.rotMino as TetrominoType) || 'I';
      rotTabButtons.forEach((b) => b.classList.toggle('active', b === btn));
      renderRotationEditorUI();
    });
  });

  document.getElementById('btn-reset-rot-current')?.addEventListener('click', () => {
    engine.tetromino.shapes[editingRotMino] = JSON.parse(
      JSON.stringify(DEFAULT_SHAPES[editingRotMino])
    );
    saveRotationShapesToStorage(engine.tetromino.shapes);
    renderRotationEditorUI();
    engine.lastEventMessage = `${editingRotMino}ミノの回転法則を初期値にリセットしました`;
  });

  document.getElementById('btn-reset-rot-all')?.addEventListener('click', () => {
    engine.tetromino.setShapes(DEFAULT_SHAPES);
    saveRotationShapesToStorage(engine.tetromino.shapes);
    renderRotationEditorUI();
    engine.lastEventMessage = '全7種ミノの回転法則を初期値にリセットしました';
  });

  // カラーパレット・表示切替
  const btnPaletteClassic = document.getElementById('btn-palette-classic');
  const btnPaletteModern = document.getElementById('btn-palette-modern');
  const colorInputs = document.querySelectorAll<HTMLInputElement>('[data-color-cell]');
  const chkShowGrid = document.getElementById('chk-show-grid') as HTMLInputElement;
  const chkShowHitbox = document.getElementById('chk-show-hitbox') as HTMLInputElement;

  chkShowGrid.checked = persistedVisuals.showGrid;
  chkShowHitbox.checked = persistedVisuals.showHitbox;

  chkShowGrid.addEventListener('change', () => {
    renderer.setVisualOptions({ showGrid: chkShowGrid.checked });
    saveVisualOptionsToStorage(renderer.visualOptions);
  });

  chkShowHitbox.addEventListener('change', () => {
    renderer.setVisualOptions({ showHitbox: chkShowHitbox.checked });
    saveVisualOptionsToStorage(renderer.visualOptions);
  });

  const syncColorInputsWithRenderer = () => {
    colorInputs.forEach((inp) => {
      const cellCode = Number(inp.dataset.colorCell) as Exclude<CellType, CellType.EMPTY>;
      if (renderer.palette[cellCode]) {
        inp.value = renderer.palette[cellCode];
      }
    });
    brushButtons.forEach((btn) => {
      const b = btn.dataset.brush;
      if (b && b !== '0' && b !== 'PROF') {
        const cType = Number(b) as Exclude<CellType, CellType.EMPTY>;
        const hex = renderer.palette[cType];
        if (hex) {
          btn.style.borderLeft = `8px solid ${hex}`;
        }
      }
    });
    renderRotationEditorUI();
    renderEditorView();
  };

  const applyPalettePreset = (preset: ColorPaletteMap, isClassic: boolean) => {
    renderer.setPalette(preset);
    syncColorInputsWithRenderer();
    btnPaletteClassic?.classList.toggle('active-mode', isClassic);
    btnPaletteModern?.classList.toggle('active-mode', !isClassic);
  };

  btnPaletteClassic?.addEventListener('click', () => {
    applyPalettePreset(CLASSIC_PALETTE, true);
  });

  btnPaletteModern?.addEventListener('click', () => {
    applyPalettePreset(MODERN_PALETTE, false);
  });

  colorInputs.forEach((inp) => {
    inp.addEventListener('input', () => {
      const cellCode = Number(inp.dataset.colorCell) as Exclude<CellType, CellType.EMPTY>;
      renderer.setSingleColor(cellCode, inp.value);
      syncColorInputsWithRenderer();
      btnPaletteClassic?.classList.remove('active-mode');
      btnPaletteModern?.classList.remove('active-mode');
    });
  });

  // 基本コントロール＆デバッグクイックトリガー
  document.getElementById('btn-restart')?.addEventListener('click', () => {
    engine.loadStage(engine.stage, false);
  });

  document.getElementById('btn-pause')?.addEventListener('click', () => {
    engine.togglePause();
  });

  document.getElementById('btn-dbg-clear3')?.addEventListener('click', () => {
    engine.debugTriggerLineClear(3);
  });

  document.getElementById('btn-dbg-clear4')?.addEventListener('click', () => {
    engine.debugTriggerLineClear(4);
  });

  document.getElementById('btn-dbg-ceiling-down')?.addEventListener('click', () => {
    engine.debugForceCeilingStep();
  });

  document.getElementById('btn-dbg-prof-rev')?.addEventListener('click', () => {
    engine.professor.reverseDirection();
    engine.lastEventMessage = `[DEBUG] 教授の進行方向を ${engine.professor.direction} に反転`;
  });

  document.querySelectorAll<HTMLButtonElement>('[data-set-mino]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mino = btn.dataset.setMino as TetrominoType;
      engine.debugSetNextMino(mino);
    });
  });

  // 初期化実行
  refreshStageDropdowns();
  syncEditorFormFromStage();
  syncColorInputsWithRenderer();
  showDevScreen(activeScreen, false);

  // ===========================================================================
  // テストプレイ用 60fps ゲームループ（プレイ画面表示中のみ進行）
  // ===========================================================================
  let lastTimestamp = performance.now();
  let accumulator = 0;

  function gameLoop(now: number): void {
    let delta = now - lastTimestamp;
    lastTimestamp = now;

    if (activeScreen !== 'play') {
      accumulator = 0;
      requestAnimationFrame(gameLoop);
      return;
    }

    if (delta > 250) {
      delta = 250;
    }

    accumulator += delta;

    while (accumulator >= FRAME_TIME_MS) {
      const frameInput = inputHandler.pollFrameInput();
      engine.updateFrame(frameInput);
      accumulator -= FRAME_TIME_MS;
    }

    renderer.render(engine);
    debugPanel.update(engine);

    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
}

window.addEventListener('DOMContentLoaded', initDevStudio);
