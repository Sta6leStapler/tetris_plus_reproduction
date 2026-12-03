import { GameEngine } from './core/GameEngine';
import { DEFAULT_SHAPES, cloneShapeTable } from './core/Tetromino';
import {
  CLASSIC_PALETTE,
  CellType,
  ColorPaletteMap,
  DEFAULT_TUNING_PARAMS,
  Direction,
  FRAME_TIME_MS,
  GameTuningParams,
  MINO_TO_CELL,
  MODERN_PALETTE,
  RotationShapeTable,
  StageConfig,
  TetrominoType,
  VisualDebugOptions,
} from './core/types';
import { SAMPLE_STAGES } from './stages/sampleStages';
import './style.css';
import { CanvasRenderer } from './view/CanvasRenderer';
import { DebugPanel } from './view/DebugPanel';
import { InputHandler } from './view/InputHandler';

const STORAGE_KEY_CUSTOM_STAGES = 'tetris_plus_custom_stages_v1';
const STORAGE_KEY_TUNING_PARAMS = 'tetris_plus_tuning_params_v3';
const STORAGE_KEY_VISUAL_OPTIONS = 'tetris_plus_visual_options_v1';
const STORAGE_KEY_ROTATION_SHAPES = 'tetris_plus_rotation_shapes_v1';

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

function loadSavedStagesFromStorage(): StageConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_STAGES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveStagesToStorage(stages: StageConfig[]): void {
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

function initApp(): void {
  const mainCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const nextCanvas = document.getElementById('next-canvas') as HTMLCanvasElement;

  let currentStageIndex = 0;
  let customStages: StageConfig[] = loadSavedStagesFromStorage();
  const persistedParams = loadTuningParamsFromStorage();
  const persistedVisuals = loadVisualOptionsFromStorage();
  const persistedShapes = loadRotationShapesFromStorage();

  const engine = new GameEngine(
    SAMPLE_STAGES[currentStageIndex],
    persistedParams,
    persistedShapes
  );
  const renderer = new CanvasRenderer(mainCanvas, nextCanvas);
  renderer.setVisualOptions(persistedVisuals);
  const debugPanel = new DebugPanel();

  const inputHandler = new InputHandler(
    () => engine.loadStage(engine.stage),
    () => engine.togglePause()
  );

  // ===========================================================================
  // 1. 全パラメータ調整スライダーUIの同期・リアルタイム反映・自動永続化
  // ===========================================================================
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

  document.getElementById('btn-reset-params')?.addEventListener('click', () => {
    engine.updateTuningParams({ ...DEFAULT_TUNING_PARAMS });
    saveTuningParamsToStorage(engine.tuningParams);
    syncSlidersFromParams(engine.tuningParams);
    engine.lastEventMessage = 'すべての調整パラメータをデフォルト値にリセットしました';
  });

  // ===========================================================================
  // 2. ミノの回転法則 GUI エディタ（7種 × 4回転状態の 4×4 グリッド編集＆自動保存）
  // ===========================================================================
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

  // ===========================================================================
  // 3. カラーパレット切替 ＆ 背景グリッド・当たり判定の表示ON/OFF切り替え
  // ===========================================================================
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
    document.querySelectorAll<HTMLButtonElement>('[data-brush]').forEach((btn) => {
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
  };

  const applyPalettePreset = (preset: ColorPaletteMap, isClassic: boolean) => {
    renderer.setPalette(preset);
    syncColorInputsWithRenderer();
    btnPaletteClassic?.classList.toggle('active-mode', isClassic);
    btnPaletteModern?.classList.toggle('active-mode', !isClassic);
    engine.lastEventMessage = isClassic
      ? 'カラーパレットを「本家テトリスプラス配色（I=赤, O=黄, T=水, S=桃, Z=緑, L=橙, J=青）」に切り替えました'
      : 'カラーパレットを「現代（SRSガイドライン）配色」に切り替えました';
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

  syncColorInputsWithRenderer();

  // ===========================================================================
  // 4. GUI ステージエディタ ＆ ステージ保存・読み込み（教授とブロックの重複配置対応）
  // ===========================================================================
  const btnToggleEdit = document.getElementById('btn-toggle-edit') as HTMLButtonElement;
  const editStageNameInput = document.getElementById('edit-stage-name') as HTMLInputElement;
  const editProfDirSelect = document.getElementById('edit-prof-dir') as HTMLSelectElement;
  const editCeilingYInput = document.getElementById('edit-ceiling-y') as HTMLInputElement;
  const savedStageSelect = document.getElementById('saved-stage-select') as HTMLSelectElement;

  let currentBrush: string = '8';
  let isPointerDownOnCanvas = false;

  const syncEditorFieldsFromStage = (st: StageConfig) => {
    editStageNameInput.value = st.name;
    editProfDirSelect.value = st.professorStart.dir;
    editCeilingYInput.value = String(st.initialCeilingY);
  };
  syncEditorFieldsFromStage(engine.stage);

  const updateEditButtonUI = () => {
    const isEditing = engine.status === 'EDITING';
    btnToggleEdit.textContent = isEditing
      ? '▶ 編集を完了してテストプレイ開始'
      : '🛠 ステージ編集モード開始';
    btnToggleEdit.classList.toggle('active-edit', isEditing);
  };

  btnToggleEdit.addEventListener('click', () => {
    if (engine.status === 'EDITING') {
      engine.stage.name = editStageNameInput.value.trim() || 'カスタムステージ';
      engine.stage.professorStart.dir = editProfDirSelect.value as Direction;
      engine.stage.initialCeilingY = Math.max(
        1,
        Math.min(11, Number(editCeilingYInput.value) || 1)
      );
      engine.exitEditModeAndPlay();
      syncSlidersFromParams(engine.tuningParams);
    } else {
      syncEditorFieldsFromStage(engine.stage);
      engine.enterEditMode();
    }
    updateEditButtonUI();
  });

  const brushButtons = document.querySelectorAll<HTMLButtonElement>('[data-brush]');
  brushButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentBrush = btn.dataset.brush || '8';
      brushButtons.forEach((b) => b.classList.toggle('active', b === btn));
      if (engine.status !== 'EDITING') {
        syncEditorFieldsFromStage(engine.stage);
        engine.enterEditMode();
        updateEditButtonUI();
      }
    });
  });

  editProfDirSelect.addEventListener('change', () => {
    const dir = editProfDirSelect.value as Direction;
    engine.stage.professorStart.dir = dir;
    engine.professor.direction = dir;
    engine.professor.lookDirection = dir;
  });

  editCeilingYInput.addEventListener('input', () => {
    const cy = Math.max(1, Math.min(11, Number(editCeilingYInput.value) || 1));
    engine.stage.initialCeilingY = cy;
    engine.ceiling.currentY = cy;
    engine.board.destroyBlocksAtOrAboveCeiling(cy);
  });

  const applyBrushAtCanvasEvent = (e: MouseEvent) => {
    if (engine.status !== 'EDITING') return;
    const rect = mainCanvas.getBoundingClientRect();
    const scaleX = mainCanvas.width / rect.width;
    const scaleY = mainCanvas.height / rect.height;
    const gx = Math.floor(((e.clientX - rect.left) * scaleX) / renderer.cellSize);
    const gy = Math.floor(((e.clientY - rect.top) * scaleY) / renderer.cellSize);

    if (gx < 0 || gx >= engine.board.width || gy < 0 || gy >= engine.board.height) {
      return;
    }

    if (currentBrush === 'PROF') {
      const px = Math.max(0, Math.min(engine.board.width - 2, gx));
      const py = Math.max(
        engine.ceiling.currentY + 1,
        Math.min(engine.board.height - 2, gy)
      );
      engine.stage.professorStart.x = px;
      engine.stage.professorStart.y = py;
      engine.professor.reset(px, py, engine.stage.professorStart.dir);
    } else {
      if (gy <= engine.ceiling.currentY) return;
      const cellVal = Number(currentBrush) as CellType;
      engine.board.setCell(gx, gy, cellVal);
      engine.stage.initialGrid = engine.board.getGridCopy();
    }
  };

  mainCanvas.addEventListener('mousedown', (e) => {
    if (engine.status === 'EDITING') {
      isPointerDownOnCanvas = true;
      applyBrushAtCanvasEvent(e);
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (isPointerDownOnCanvas && engine.status === 'EDITING') {
      applyBrushAtCanvasEvent(e);
    }
  });

  window.addEventListener('mouseup', () => {
    isPointerDownOnCanvas = false;
  });

  document.getElementById('btn-clear-board')?.addEventListener('click', () => {
    if (engine.status !== 'EDITING') {
      engine.enterEditMode();
      updateEditButtonUI();
    }
    const emptyGrid = Array.from({ length: engine.board.height }, () =>
      Array.from({ length: engine.board.width }, () => 0)
    );
    engine.board.reset(emptyGrid);
    engine.stage.initialGrid = engine.board.getGridCopy();
    engine.lastEventMessage = '盤面のブロックをすべて消去しました';
  });

  const refreshSavedStageDropdown = () => {
    savedStageSelect.innerHTML = '';
    if (customStages.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '(保存されたステージはありません)';
      savedStageSelect.appendChild(opt);
      return;
    }
    customStages.forEach((st, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx + 1}. ${st.name}`;
      savedStageSelect.appendChild(opt);
    });
  };
  refreshSavedStageDropdown();

  document.getElementById('btn-save-stage')?.addEventListener('click', () => {
    const newStage: StageConfig = {
      id: Date.now(),
      name: editStageNameInput.value.trim() || `カスタムステージ ${customStages.length + 1}`,
      description: 'ステージエディタで作成されたカスタムステージです。',
      boardWidth: engine.board.width,
      boardHeight: engine.board.height,
      playableHeight: engine.stage.playableHeight,
      initialCeilingY: Math.max(1, Math.min(11, Number(editCeilingYInput.value) || 1)),
      totalLimitSeconds: engine.tuningParams.ceilingTotalSeconds,
      penaltySecondsPerBlock: engine.tuningParams.ceilingPenaltySeconds,
      professorStart: {
        x: engine.stage.professorStart.x,
        y: engine.stage.professorStart.y,
        dir: editProfDirSelect.value as Direction,
      },
      initialGrid:
        engine.status === 'EDITING'
          ? engine.board.getGridCopy()
          : engine.stage.initialGrid.map((r) => [...r]),
    };

    customStages.push(newStage);
    saveStagesToStorage(customStages);
    refreshSavedStageDropdown();
    savedStageSelect.value = String(customStages.length - 1);
    engine.lastEventMessage = `ステージ「${newStage.name}」を保存しました！`;
  });

  document.getElementById('btn-load-saved')?.addEventListener('click', () => {
    const idx = Number(savedStageSelect.value);
    if (!Number.isNaN(idx) && customStages[idx]) {
      const st = customStages[idx];
      syncEditorFieldsFromStage(st);
      engine.loadStage(st, false);
      syncSlidersFromParams(engine.tuningParams);
      updateEditButtonUI();
      engine.lastEventMessage = `保存済みステージ「${st.name}」を読み込みました`;
    }
  });

  document.getElementById('btn-delete-saved')?.addEventListener('click', () => {
    const idx = Number(savedStageSelect.value);
    if (!Number.isNaN(idx) && customStages[idx]) {
      const removed = customStages.splice(idx, 1)[0];
      saveStagesToStorage(customStages);
      refreshSavedStageDropdown();
      engine.lastEventMessage = `保存済みステージ「${removed.name}」を削除しました`;
    }
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const exportStage: StageConfig = {
      ...engine.stage,
      name: editStageNameInput.value.trim() || engine.stage.name,
      initialCeilingY: Math.max(1, Math.min(11, Number(editCeilingYInput.value) || 1)),
      totalLimitSeconds: engine.tuningParams.ceilingTotalSeconds,
      penaltySecondsPerBlock: engine.tuningParams.ceilingPenaltySeconds,
      professorStart: {
        x: engine.stage.professorStart.x,
        y: engine.stage.professorStart.y,
        dir: editProfDirSelect.value as Direction,
      },
      initialGrid:
        engine.status === 'EDITING'
          ? engine.board.getGridCopy()
          : engine.stage.initialGrid,
    };
    const blob = new Blob([JSON.stringify(exportStage, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportStage.name.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    engine.lastEventMessage = `ステージJSONファイルを書き出しました`;
  });

  const fileImportInput = document.getElementById('file-import-json') as HTMLInputElement;
  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    fileImportInput.click();
  });

  fileImportInput.addEventListener('change', () => {
    const file = fileImportInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const loaded = JSON.parse(String(reader.result)) as StageConfig;
        if (loaded && Array.isArray(loaded.initialGrid) && loaded.professorStart) {
          customStages.push(loaded);
          saveStagesToStorage(customStages);
          refreshSavedStageDropdown();
          savedStageSelect.value = String(customStages.length - 1);
          syncEditorFieldsFromStage(loaded);
          engine.loadStage(loaded, false);
          syncSlidersFromParams(engine.tuningParams);
          updateEditButtonUI();
          engine.lastEventMessage = `JSONからステージ「${loaded.name}」を読み込みました！`;
        }
      } catch {
        engine.lastEventMessage = 'エラー: JSONファイルの形式が正しくありません';
      }
      fileImportInput.value = '';
    };
    reader.readAsText(file);
  });

  // ===========================================================================
  // 5. サンプルステージ切り替え・基本コントロール・デバッグボタン
  // ===========================================================================
  const stageButtons = document.querySelectorAll<HTMLButtonElement>('[data-stage-index]');
  const updateStageButtonActive = () => {
    stageButtons.forEach((btn, idx) => {
      btn.classList.toggle('active', idx === currentStageIndex);
    });
  };
  stageButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.stageIndex);
      if (!Number.isNaN(idx) && SAMPLE_STAGES[idx]) {
        currentStageIndex = idx;
        syncEditorFieldsFromStage(SAMPLE_STAGES[currentStageIndex]);
        engine.loadStage(SAMPLE_STAGES[currentStageIndex], false);
        syncSlidersFromParams(engine.tuningParams);
        updateStageButtonActive();
        updateEditButtonUI();
        mainCanvas.focus();
      }
    });
  });
  updateStageButtonActive();

  document.getElementById('btn-restart')?.addEventListener('click', () => {
    engine.loadStage(engine.stage, false);
    updateEditButtonUI();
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

  // ===========================================================================
  // 6. 固定タイムステップ（60fps基準）ゲームループ
  // ===========================================================================
  let lastTimestamp = performance.now();
  let accumulator = 0;

  function gameLoop(now: number): void {
    let delta = now - lastTimestamp;
    lastTimestamp = now;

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

window.addEventListener('DOMContentLoaded', initApp);
