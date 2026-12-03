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
  FPS,
  FRAME_TIME_MS,
  GameStatus,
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
import { ClearProgressManager } from './progress/clearProgress';
import {
  STAGES,
  WORLD_LABELS,
  WORLD_ORDER,
  parseStageEntry,
  parseStagesFromJson,
  serializeStageToJson,
} from './stages/stageLoader';
import './style.css';
import { CanvasRenderer } from './view/CanvasRenderer';
import { DebugPanel } from './view/DebugPanel';
import { InputHandler } from './view/InputHandler';

/**
 * 開発者モード判定:
 * - ローカル開発（npm run dev）時のみ true
 * - 本番ビルド（npm run build / GitHub Pages）時は Vite により静的 false に置換され、
 *   パラメータ調整・デバッグ・エディタ機能はプレイヤーから完全に分離・削除される。
 */
const IS_DEV_MODE = import.meta.env.DEV;

const STORAGE_KEY_CUSTOM_STAGES = 'tetris_plus_custom_stages_v1';
const STORAGE_KEY_TUNING_PARAMS = 'tetris_plus_tuning_params_v3';
const STORAGE_KEY_VISUAL_OPTIONS = 'tetris_plus_visual_options_v1';
const STORAGE_KEY_ROTATION_SHAPES = 'tetris_plus_rotation_shapes_v1';

const STAGES_PER_PAGE = 30;

type AppScreen = 'select' | 'tutorial' | 'game';
type StatusFilter = 'all' | 'uncleared' | 'cleared';
type WorldFilter = 'all' | StageWorld | 'other';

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
      const normalized: StageConfig[] = [];
      for (const item of parsed) {
        try {
          normalized.push(parseStageEntry(item));
        } catch {
          // skip invalid legacy entries
        }
      }
      return normalized;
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
        showHitbox: IS_DEV_MODE ? Boolean(parsed.showHitbox) : false,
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

function createFallbackStage(): StageConfig {
  return {
    id: 1,
    name: 'Stage 1',
    description: 'ステージデータがありません。src/stages/data/ にJSONを追加してください。',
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

function renderStageThumbnail(
  canvas: HTMLCanvasElement,
  stage: StageConfig,
  palette: ColorPaletteMap
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cellW = canvas.width / BOARD_WIDTH;
  const cellH = canvas.height / BOARD_HEIGHT;

  // 背景
  ctx.fillStyle = '#0e131e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 初期天井エリア
  ctx.fillStyle = '#2d3446';
  ctx.fillRect(0, 0, canvas.width, (stage.initialCeilingY + 1) * cellH);
  ctx.fillStyle = '#d9534f';
  ctx.fillRect(0, (stage.initialCeilingY + 1) * cellH - 2, canvas.width, 2);

  // 初期ブロック
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      const val = stage.initialGrid[y]?.[x] ?? CellType.EMPTY;
      if (val !== CellType.EMPTY) {
        const color = palette[val as Exclude<CellType, CellType.EMPTY>] || '#7d8794';
        ctx.fillStyle = color;
        ctx.fillRect(x * cellW + 0.5, y * cellH + 0.5, cellW - 1, cellH - 1);
      }
    }
  }

  // ゴール床ライン
  ctx.fillStyle = 'rgba(46, 213, 115, 0.55)';
  ctx.fillRect(0, canvas.height - 2, canvas.width, 2);

  // 教授初期位置（2×2）
  ctx.fillStyle = '#ffe066';
  ctx.fillRect(
    stage.professorStart.x * cellW + 1,
    stage.professorStart.y * cellH + 1,
    cellW * 2 - 2,
    cellH * 2 - 2
  );
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    stage.professorStart.x * cellW + 1,
    stage.professorStart.y * cellH + 1,
    cellW * 2 - 2,
    cellH * 2 - 2
  );
}

function initApp(): void {
  // 本番ビルド時は開発者専用要素をDOMから完全削除し、プレイヤー画面固定にする
  if (!IS_DEV_MODE) {
    document.body.classList.add('player-view');
    document.querySelectorAll('.dev-only').forEach((el) => el.remove());
  } else {
    document.body.classList.add('dev-runtime');
  }

  const officialStages: StageConfig[] =
    STAGES.length > 0 ? STAGES : [createFallbackStage()];
  const officialStageIdSet = new Set(STAGES.map((st) => st.id));

  const progress = new ClearProgressManager();

  const mainCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const nextCanvas = document.getElementById('next-canvas') as HTMLCanvasElement;

  let currentStageIndex = 0;
  let activeScreen: AppScreen = 'select';
  let tutorialReturnScreen: 'select' | 'game' = 'select';
  let selectedWorld: WorldFilter = 'all';
  let selectedStatusFilter: StatusFilter = 'all';
  let currentPage = 0;
  let isPlayerPreviewInDev = false;
  let prevGameStatus: GameStatus = 'STAGE_INTRO';

  // 本番では必ず公式のデフォルトパラメータ・回転定義を使用する
  const initialParams = IS_DEV_MODE
    ? loadTuningParamsFromStorage()
    : { ...DEFAULT_TUNING_PARAMS };
  const initialShapes = IS_DEV_MODE
    ? loadRotationShapesFromStorage()
    : cloneShapeTable(DEFAULT_SHAPES);
  const persistedVisuals = loadVisualOptionsFromStorage();

  const engine = new GameEngine(
    officialStages[currentStageIndex],
    initialParams,
    initialShapes
  );
  const renderer = new CanvasRenderer(mainCanvas, nextCanvas);
  renderer.setVisualOptions(persistedVisuals);
  const debugPanel = new DebugPanel();

  // 画面DOM要素
  const screenStageSelect = document.getElementById('screen-stage-select')!;
  const screenTutorial = document.getElementById('screen-tutorial')!;
  const screenGame = document.getElementById('screen-game')!;

  const gameStageTitleEl = document.getElementById('game-stage-title')!;
  const gameStageClearBadgeEl = document.getElementById('game-stage-clear-badge')!;
  const stageDescEl = document.getElementById('stage-description')!;
  const btnPrevStage = document.getElementById('btn-prev-stage') as HTMLButtonElement;
  const btnNextStage = document.getElementById('btn-next-stage') as HTMLButtonElement;

  const resultBannerEl = document.getElementById('game-result-banner')!;
  const resultBannerTitleEl = document.getElementById('result-banner-title')!;
  const resultBannerSubEl = document.getElementById('result-banner-sub')!;
  const btnResultNext = document.getElementById('btn-result-next') as HTMLButtonElement;

  // 開発UI用の同期フック（本番では no-op）
  let syncSlidersFromParams: (params: GameTuningParams) => void = () => {};
  let syncEditorFieldsFromStage: (stage: StageConfig) => void = () => {};
  let updateEditButtonUI: () => void = () => {};
  let renderRotationEditorUI: () => void = () => {};

  const hideResultBanner = () => {
    resultBannerEl.classList.add('hidden');
    resultBannerEl.classList.remove('is-clear', 'is-gameover');
  };

  const updateGameHeader = () => {
    const st = engine.stage;
    const shortTitle = st.name.split('（')[0];
    gameStageTitleEl.textContent = shortTitle;
    gameStageTitleEl.title = st.name;
    stageDescEl.textContent = st.description;

    const isCleared = progress.isStageCleared(st.id);
    gameStageClearBadgeEl.classList.toggle('hidden', !isCleared);

    btnPrevStage.disabled = currentStageIndex <= 0;
    btnNextStage.disabled = currentStageIndex >= officialStages.length - 1;
  };

  const startStage = (stage: StageConfig, stageIdx?: number) => {
    if (typeof stageIdx === 'number') {
      currentStageIndex = stageIdx;
    }
    engine.loadStage(stage, false);
    prevGameStatus = engine.status;
    hideResultBanner();
    syncEditorFieldsFromStage(engine.stage);
    syncSlidersFromParams(engine.tuningParams);
    updateEditButtonUI();
    updateGameHeader();
    showScreen('game');
    mainCanvas.focus();
  };

  const retryCurrentStage = () => {
    engine.loadStage(engine.stage, false);
    prevGameStatus = engine.status;
    hideResultBanner();
    updateEditButtonUI();
    updateGameHeader();
    mainCanvas.focus();
  };

  const inputHandler = new InputHandler(
    () => retryCurrentStage(),
    () => engine.togglePause()
  );

  // ===========================================================================
  // 画面切り替え制御
  // ===========================================================================
  const btnTutorialBackTop = document.getElementById('btn-tutorial-back-top')!;
  const btnTutorialBackBottom = document.getElementById('btn-tutorial-back-bottom')!;

  function showScreen(next: AppScreen): void {
    activeScreen = next;
    screenStageSelect.classList.toggle('active', next === 'select');
    screenTutorial.classList.toggle('active', next === 'tutorial');
    screenGame.classList.toggle('active', next === 'game');

    inputHandler.setEnabled(next === 'game');

    if (next === 'select') {
      renderPlayerBar();
      renderWorldTabs();
      renderStageGrid();
    } else if (next === 'tutorial') {
      const backLabel =
        tutorialReturnScreen === 'game' ? '◀ ゲームへ戻る' : '◀ 面選択へ戻る';
      btnTutorialBackTop.textContent = backLabel;
      btnTutorialBackBottom.textContent = backLabel;
    } else if (next === 'game') {
      updateGameHeader();
      renderer.render(engine);
      mainCanvas.focus();
    }
  }

  // ===========================================================================
  // 面選択画面：プレイヤー管理・進捗表示・ワールドフィルタ・ページネーション
  // ===========================================================================
  const playerSelectEl = document.getElementById('player-select') as HTMLSelectElement;
  const btnDeletePlayer = document.getElementById('btn-delete-player') as HTMLButtonElement;
  const progressSummaryEl = document.getElementById('progress-summary')!;
  const progressBarFillEl = document.getElementById('progress-bar-fill') as HTMLDivElement;
  const worldTabsEl = document.getElementById('world-tabs')!;
  const stageGridEl = document.getElementById('stage-grid')!;
  const stagePaginationEl = document.getElementById('stage-pagination')!;
  const statusFilterButtons = document.querySelectorAll<HTMLButtonElement>('[data-status-filter]');

  const renderPlayerBar = () => {
    const players = progress.getPlayers();
    const active = progress.getActivePlayer();

    playerSelectEl.innerHTML = '';
    for (const p of players) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === active.id) {
        opt.selected = true;
      }
      playerSelectEl.appendChild(opt);
    }

    btnDeletePlayer.disabled = players.length <= 1;

    const total = officialStages.length;
    const cleared = progress.countCleared(officialStages);
    const pct = total > 0 ? Math.round((cleared / total) * 100) : 0;
    progressSummaryEl.textContent = `🏆 クリア状況: ${cleared} / ${total} ステージ (${pct}%)`;
    progressBarFillEl.style.width = `${pct}%`;
  };

  const getFilteredStages = (): { stage: StageConfig; officialIndex: number }[] => {
    const result: { stage: StageConfig; officialIndex: number }[] = [];
    officialStages.forEach((st, idx) => {
      if (selectedWorld === 'other') {
        if (st.world) return;
      } else if (selectedWorld !== 'all') {
        if (st.world !== selectedWorld) return;
      }

      const cleared = progress.isStageCleared(st.id);
      if (selectedStatusFilter === 'cleared' && !cleared) return;
      if (selectedStatusFilter === 'uncleared' && cleared) return;

      result.push({ stage: st, officialIndex: idx });
    });
    return result;
  };

  const renderWorldTabs = () => {
    worldTabsEl.innerHTML = '';

    const tabs: { key: WorldFilter; label: string; stages: StageConfig[] }[] = [
      { key: 'all', label: 'すべて', stages: officialStages },
    ];

    for (const w of WORLD_ORDER) {
      const list = officialStages.filter((st) => st.world === w);
      if (list.length > 0) {
        tabs.push({ key: w, label: WORLD_LABELS[w], stages: list });
      }
    }

    const otherList = officialStages.filter((st) => !st.world);
    if (otherList.length > 0) {
      tabs.push({ key: 'other', label: 'その他', stages: otherList });
    }

    if (!tabs.some((t) => t.key === selectedWorld)) {
      selectedWorld = 'all';
    }

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `world-tab-btn${selectedWorld === tab.key ? ' active' : ''}`;
      const clearedCount = progress.countCleared(tab.stages);
      btn.textContent = `${tab.label} (${clearedCount}/${tab.stages.length})`;
      btn.addEventListener('click', () => {
        selectedWorld = tab.key;
        currentPage = 0;
        renderWorldTabs();
        renderStageGrid();
      });
      worldTabsEl.appendChild(btn);
    }
  };

  const renderStageGrid = () => {
    const filtered = getFilteredStages();
    const totalPages = Math.max(1, Math.ceil(filtered.length / STAGES_PER_PAGE));
    if (currentPage >= totalPages) {
      currentPage = totalPages - 1;
    }

    stageGridEl.innerHTML = '';

    if (filtered.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'stage-grid-empty';
      emptyEl.textContent = '該当するステージがありません。フィルタ条件を変更してください。';
      stageGridEl.appendChild(emptyEl);
      stagePaginationEl.classList.add('hidden');
      return;
    }

    const startIdx = currentPage * STAGES_PER_PAGE;
    const pageItems = filtered.slice(startIdx, startIdx + STAGES_PER_PAGE);

    for (const { stage, officialIndex } of pageItems) {
      const clearRecord = progress.getStageClearRecord(stage.id);
      const isCleared = Boolean(clearRecord);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `stage-card${isCleared ? ' cleared' : ''}`;

      const thumb = document.createElement('canvas');
      thumb.className = 'stage-thumb';
      thumb.width = 60;
      thumb.height = 90;
      renderStageThumbnail(thumb, stage, renderer.palette);

      const body = document.createElement('div');
      body.className = 'stage-card-body';

      const topRow = document.createElement('div');
      topRow.className = 'stage-card-top';

      const numBadge = document.createElement('span');
      numBadge.className = 'stage-num-badge';
      numBadge.textContent = `STAGE ${stage.id}`;

      const statusBadge = document.createElement('span');
      statusBadge.className = `clear-pill${isCleared ? '' : ' uncleared'}`;
      statusBadge.textContent = isCleared ? '★ CLEAR' : '未クリア';

      topRow.appendChild(numBadge);
      topRow.appendChild(statusBadge);

      const title = document.createElement('div');
      title.className = 'stage-card-title';
      title.textContent = stage.name.replace(/^Stage\s*\d+\s*[:：]\s*/i, '');

      const meta = document.createElement('div');
      meta.className = 'stage-card-meta';

      if (stage.world) {
        const wTag = document.createElement('span');
        wTag.className = 'world-tag';
        wTag.textContent = WORLD_LABELS[stage.world];
        meta.appendChild(wTag);
      }

      const limitSpan = document.createElement('span');
      limitSpan.textContent = `制限 ${stage.totalLimitSeconds}s`;
      meta.appendChild(limitSpan);

      if (clearRecord?.bestRemainingSeconds !== undefined) {
        const bestSpan = document.createElement('span');
        bestSpan.textContent = `ベスト残 ${clearRecord.bestRemainingSeconds.toFixed(1)}s`;
        meta.appendChild(bestSpan);
      }

      body.appendChild(topRow);
      body.appendChild(title);
      body.appendChild(meta);

      card.appendChild(thumb);
      card.appendChild(body);

      card.addEventListener('click', () => {
        startStage(stage, officialIndex);
      });

      stageGridEl.appendChild(card);
    }

    // ページネーション描画（30面超の場合に表示）
    if (totalPages > 1) {
      stagePaginationEl.classList.remove('hidden');
      stagePaginationEl.innerHTML = '';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'stage-btn';
      prevBtn.textContent = '◀ 前へ';
      prevBtn.disabled = currentPage <= 0;
      prevBtn.addEventListener('click', () => {
        if (currentPage > 0) {
          currentPage--;
          renderStageGrid();
        }
      });
      stagePaginationEl.appendChild(prevBtn);

      for (let p = 0; p < totalPages; p++) {
        const pageBtn = document.createElement('button');
        pageBtn.type = 'button';
        pageBtn.className = `stage-btn${p === currentPage ? ' active' : ''}`;
        const from = p * STAGES_PER_PAGE + 1;
        const to = Math.min((p + 1) * STAGES_PER_PAGE, filtered.length);
        pageBtn.textContent = `${from}〜${to}`;
        pageBtn.addEventListener('click', () => {
          currentPage = p;
          renderStageGrid();
        });
        stagePaginationEl.appendChild(pageBtn);
      }

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'stage-btn';
      nextBtn.textContent = '次へ ▶';
      nextBtn.disabled = currentPage >= totalPages - 1;
      nextBtn.addEventListener('click', () => {
        if (currentPage < totalPages - 1) {
          currentPage++;
          renderStageGrid();
        }
      });
      stagePaginationEl.appendChild(nextBtn);
    } else {
      stagePaginationEl.classList.add('hidden');
    }
  };

  // プレイヤー選択・追加・名前変更・削除・リセット
  playerSelectEl.addEventListener('change', () => {
    progress.setActivePlayer(playerSelectEl.value);
    renderPlayerBar();
    renderWorldTabs();
    renderStageGrid();
  });

  document.getElementById('btn-add-player')?.addEventListener('click', () => {
    const defaultName = `Player ${progress.getPlayers().length + 1}`;
    const name = window.prompt('新しいプレイヤー名を入力してください:', defaultName);
    if (name !== null) {
      progress.createPlayer(name);
      renderPlayerBar();
      renderWorldTabs();
      renderStageGrid();
    }
  });

  document.getElementById('btn-rename-player')?.addEventListener('click', () => {
    const current = progress.getActivePlayer();
    const name = window.prompt('プレイヤー名を変更してください:', current.name);
    if (name !== null && name.trim()) {
      progress.renameActivePlayer(name);
      renderPlayerBar();
    }
  });

  btnDeletePlayer.addEventListener('click', () => {
    const current = progress.getActivePlayer();
    if (progress.getPlayers().length <= 1) return;
    const ok = window.confirm(
      `プレイヤー「${current.name}」とクリア記録を削除しますか？`
    );
    if (ok) {
      progress.deleteActivePlayer();
      renderPlayerBar();
      renderWorldTabs();
      renderStageGrid();
    }
  });

  document.getElementById('btn-reset-progress')?.addEventListener('click', () => {
    const current = progress.getActivePlayer();
    const ok = window.confirm(
      `プレイヤー「${current.name}」のクリア記録をすべてリセットしますか？`
    );
    if (ok) {
      progress.resetActivePlayerProgress();
      renderPlayerBar();
      renderWorldTabs();
      renderStageGrid();
    }
  });

  statusFilterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedStatusFilter = (btn.dataset.statusFilter as StatusFilter) || 'all';
      currentPage = 0;
      statusFilterButtons.forEach((b) => b.classList.toggle('active', b === btn));
      renderStageGrid();
    });
  });

  // ===========================================================================
  // ナビゲーションボタン（チュートリアル・面選択・前後ステージ・クリアバナー）
  // ===========================================================================
  document.getElementById('btn-open-tutorial')?.addEventListener('click', () => {
    tutorialReturnScreen = 'select';
    showScreen('tutorial');
  });

  document.getElementById('btn-game-tutorial')?.addEventListener('click', () => {
    tutorialReturnScreen = 'game';
    showScreen('tutorial');
  });

  const handleTutorialBack = () => {
    showScreen(tutorialReturnScreen);
  };
  btnTutorialBackTop.addEventListener('click', handleTutorialBack);
  btnTutorialBackBottom.addEventListener('click', handleTutorialBack);

  document.getElementById('btn-tutorial-play-first')?.addEventListener('click', () => {
    const firstUnclearedIdx = officialStages.findIndex(
      (st) => !progress.isStageCleared(st.id)
    );
    const targetIdx = firstUnclearedIdx >= 0 ? firstUnclearedIdx : 0;
    startStage(officialStages[targetIdx], targetIdx);
  });

  document.getElementById('btn-back-to-select')?.addEventListener('click', () => {
    showScreen('select');
  });

  btnPrevStage.addEventListener('click', () => {
    if (currentStageIndex > 0) {
      const nextIdx = currentStageIndex - 1;
      startStage(officialStages[nextIdx], nextIdx);
    }
  });

  btnNextStage.addEventListener('click', () => {
    if (currentStageIndex < officialStages.length - 1) {
      const nextIdx = currentStageIndex + 1;
      startStage(officialStages[nextIdx], nextIdx);
    }
  });

  btnResultNext.addEventListener('click', () => {
    if (currentStageIndex < officialStages.length - 1) {
      const nextIdx = currentStageIndex + 1;
      startStage(officialStages[nextIdx], nextIdx);
    } else {
      showScreen('select');
    }
  });

  document.getElementById('btn-result-retry')?.addEventListener('click', () => {
    retryCurrentStage();
  });

  document.getElementById('btn-result-select')?.addEventListener('click', () => {
    showScreen('select');
  });

  document.getElementById('btn-restart')?.addEventListener('click', () => {
    retryCurrentStage();
  });

  document.getElementById('btn-pause')?.addEventListener('click', () => {
    engine.togglePause();
  });

  // ===========================================================================
  // カラーパレット切替 ＆ グリッド表示（プレイヤーも利用可能）
  // ===========================================================================
  const btnPaletteClassic = document.getElementById('btn-palette-classic');
  const btnPaletteModern = document.getElementById('btn-palette-modern');
  const colorInputs = document.querySelectorAll<HTMLInputElement>('[data-color-cell]');
  const chkShowGrid = document.getElementById('chk-show-grid') as HTMLInputElement | null;
  const chkShowHitbox = document.getElementById('chk-show-hitbox') as HTMLInputElement | null;

  if (chkShowGrid) {
    chkShowGrid.checked = persistedVisuals.showGrid;
    chkShowGrid.addEventListener('change', () => {
      renderer.setVisualOptions({ showGrid: chkShowGrid.checked });
      saveVisualOptionsToStorage(renderer.visualOptions);
    });
  }

  if (IS_DEV_MODE && chkShowHitbox) {
    chkShowHitbox.checked = persistedVisuals.showHitbox;
    chkShowHitbox.addEventListener('change', () => {
      renderer.setVisualOptions({ showHitbox: chkShowHitbox.checked });
      saveVisualOptionsToStorage(renderer.visualOptions);
    });
  }

  const syncColorInputsWithRenderer = () => {
    colorInputs.forEach((inp) => {
      const cellCode = Number(inp.dataset.colorCell) as Exclude<CellType, CellType.EMPTY>;
      if (renderer.palette[cellCode]) {
        inp.value = renderer.palette[cellCode];
      }
    });
    if (IS_DEV_MODE) {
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
    }
  };

  const applyPalettePreset = (preset: ColorPaletteMap, isClassic: boolean) => {
    renderer.setPalette(preset);
    syncColorInputsWithRenderer();
    btnPaletteClassic?.classList.toggle('active-mode', isClassic);
    btnPaletteModern?.classList.toggle('active-mode', !isClassic);
    engine.lastEventMessage = isClassic
      ? 'カラーパレットを「本家テトリスプラス配色」に切り替えました'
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

  // ===========================================================================
  // 開発者専用機能（ローカル npm run dev 時のみ有効）
  // ===========================================================================
  if (IS_DEV_MODE) {
    // プレイヤー画面プレビュー切替ボタン
    const btnDevPreviewSelect = document.getElementById('btn-dev-preview-select');
    const btnDevPreviewGame = document.getElementById('btn-dev-preview-game');

    const updateDevPreviewUI = () => {
      document.body.classList.toggle('player-view', isPlayerPreviewInDev);
      if (btnDevPreviewSelect) {
        btnDevPreviewSelect.textContent = isPlayerPreviewInDev
          ? '👁 プレイヤー表示中（開発者モードへ戻す）'
          : '🛠 開発者モード中（プレイヤー表示に切替）';
      }
      if (btnDevPreviewGame) {
        btnDevPreviewGame.textContent = isPlayerPreviewInDev
          ? '🛠 開発者UIに戻す'
          : '👁 プレイヤー画面プレビュー';
      }
    };

    const toggleDevPreview = () => {
      isPlayerPreviewInDev = !isPlayerPreviewInDev;
      updateDevPreviewUI();
    };

    btnDevPreviewSelect?.addEventListener('click', toggleDevPreview);
    btnDevPreviewGame?.addEventListener('click', toggleDevPreview);
    updateDevPreviewUI();

    // 1. 全パラメータ調整スライダーUI
    syncSlidersFromParams = (params: GameTuningParams) => {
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

    document.getElementById('btn-copy-params')?.addEventListener('click', async () => {
      const snippet = `export const DEFAULT_TUNING_PARAMS: GameTuningParams = ${JSON.stringify(
        engine.tuningParams,
        null,
        2
      )};`;
      try {
        await navigator.clipboard.writeText(snippet);
        engine.lastEventMessage =
          'DEFAULT_TUNING_PARAMS のコードをクリップボードにコピーしました（src/core/types.ts に貼り付け可）';
      } catch {
        window.prompt('以下をコピーして src/core/types.ts に貼り付けてください:', snippet);
      }
    });

    document.getElementById('btn-reset-params')?.addEventListener('click', () => {
      engine.updateTuningParams({ ...DEFAULT_TUNING_PARAMS });
      saveTuningParamsToStorage(engine.tuningParams);
      syncSlidersFromParams(engine.tuningParams);
      engine.lastEventMessage = 'すべての調整パラメータをデフォルト値にリセットしました';
    });

    // 2. ミノ回転法則 GUIエディタ
    let editingRotMino: TetrominoType = 'I';
    const rotContainer = document.getElementById('rot-matrices-container');
    const rotTabButtons = document.querySelectorAll<HTMLButtonElement>('[data-rot-mino]');
    const rotLabels = ['Rot 0 (初期)', 'Rot 1 (右90°)', 'Rot 2 (180°)', 'Rot 3 (左90°)'];

    renderRotationEditorUI = () => {
      if (!rotContainer) return;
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

    // 3. GUI ステージエディタ
    let customStages: StageConfig[] = loadSavedStagesFromStorage();
    const btnToggleEdit = document.getElementById('btn-toggle-edit') as HTMLButtonElement;
    const editStageNameInput = document.getElementById('edit-stage-name') as HTMLInputElement;
    const editProfDirSelect = document.getElementById('edit-prof-dir') as HTMLSelectElement;
    const editCeilingYInput = document.getElementById('edit-ceiling-y') as HTMLInputElement;
    const savedStageSelect = document.getElementById('saved-stage-select') as HTMLSelectElement;

    let currentBrush = '8';
    let isPointerDownOnCanvas = false;

    syncEditorFieldsFromStage = (st: StageConfig) => {
      editStageNameInput.value = st.name;
      editProfDirSelect.value = st.professorStart.dir;
      editCeilingYInput.value = String(st.initialCeilingY);
    };
    syncEditorFieldsFromStage(engine.stage);

    updateEditButtonUI = () => {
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
        prevGameStatus = engine.status;
        hideResultBanner();
        syncSlidersFromParams(engine.tuningParams);
      } else {
        syncEditorFieldsFromStage(engine.stage);
        engine.enterEditMode();
        hideResultBanner();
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
          hideResultBanner();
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
        hideResultBanner();
        updateEditButtonUI();
      }
      const emptyGrid = Array.from({ length: engine.board.height }, () =>
        Array.from({ length: engine.board.width }, () => CellType.EMPTY)
      );
      engine.board.reset(emptyGrid);
      engine.stage.initialGrid = emptyGrid;
      engine.lastEventMessage = '盤面のブロックを全消去しました';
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
        world: engine.stage.world,
        name: editStageNameInput.value.trim() || `カスタムステージ ${customStages.length + 1}`,
        description: 'ステージエディタで作成されたカスタムステージです。',
        boardWidth: engine.board.width,
        boardHeight: engine.board.height,
        playableHeight: engine.stage.playableHeight,
        initialCeilingY: Math.max(1, Math.min(11, Number(editCeilingYInput.value) || 1)),
        totalLimitSeconds: engine.tuningParams.ceilingTotalSeconds,
        penaltySecondsPerBlock: engine.tuningParams.ceilingPenaltySeconds,
        minoFallIntervalFrames:
          engine.stage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL,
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
        startStage(customStages[idx]);
        engine.lastEventMessage = `保存済みステージ「${customStages[idx].name}」を読み込みました`;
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
        minoFallIntervalFrames:
          engine.stage.minoFallIntervalFrames || DEFAULT_MINO_FALL_INTERVAL,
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
      const jsonPayload = serializeStageToJson(exportStage);
      const blob = new Blob([JSON.stringify(jsonPayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stage_${String(exportStage.id).padStart(3, '0')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      engine.lastEventMessage = `ステージJSONファイルを書き出しました（src/stages/data/ に置くと自動読み込みされます）`;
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
          const parsed = JSON.parse(String(reader.result));
          const loadedStages = parseStagesFromJson(parsed);
          for (const st of loadedStages) {
            customStages.push(st);
          }
          saveStagesToStorage(customStages);
          refreshSavedStageDropdown();
          savedStageSelect.value = String(customStages.length - loadedStages.length);

          const firstStage = loadedStages[0];
          startStage(firstStage);
          engine.lastEventMessage =
            loadedStages.length > 1
              ? `JSONから ${loadedStages.length} ステージを読み込み、「${firstStage.name}」を開始しました！`
              : `JSONからステージ「${firstStage.name}」を読み込みました！`;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'JSONファイルの形式が正しくありません';
          engine.lastEventMessage = `エラー: ${msg}`;
        }
        fileImportInput.value = '';
      };
      reader.readAsText(file);
    });

    // 4. デバッグクイックトリガー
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
  }

  syncColorInputsWithRenderer();

  // ===========================================================================
  // 初期表示は「面選択画面」
  // ===========================================================================
  showScreen('select');

  // ===========================================================================
  // 固定タイムステップ（60fps基準）ゲームループ
  // ===========================================================================
  let lastTimestamp = performance.now();
  let accumulator = 0;

  function handleStatusTransitions(): void {
    if (engine.status === prevGameStatus) return;

    if (engine.status === 'STAGE_CLEAR') {
      const remainingSec = engine.ceiling.totalRemainingFrames / FPS;
      let isFirstClear = false;
      if (officialStageIdSet.has(engine.stage.id)) {
        isFirstClear = progress.markStageCleared(engine.stage.id, remainingSec);
      }

      updateGameHeader();
      resultBannerEl.classList.remove('hidden', 'is-gameover');
      resultBannerEl.classList.add('is-clear');
      resultBannerTitleEl.textContent = isFirstClear
        ? '🎉 初クリア！ STAGE CLEAR!'
        : '🎉 STAGE CLEAR!';

      const playerName = progress.getActivePlayer().name;
      resultBannerSubEl.textContent = `プレイヤー「${playerName}」のクリア記録を保存しました（残り時間: ${remainingSec.toFixed(
        1
      )}秒）`;

      const hasNext = currentStageIndex < officialStages.length - 1;
      btnResultNext.classList.toggle('hidden', !hasNext);
    } else if (engine.status === 'GAME_OVER') {
      resultBannerEl.classList.remove('hidden', 'is-clear');
      resultBannerEl.classList.add('is-gameover');
      resultBannerTitleEl.textContent = '💀 GAME OVER';
      resultBannerSubEl.textContent = '釣り天井に押し潰されてしまいました…';
      btnResultNext.classList.add('hidden');
    } else {
      hideResultBanner();
    }

    prevGameStatus = engine.status;
  }

  function gameLoop(now: number): void {
    let delta = now - lastTimestamp;
    lastTimestamp = now;

    if (activeScreen !== 'game') {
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
      handleStatusTransitions();
      accumulator -= FRAME_TIME_MS;
    }

    renderer.render(engine);
    if (IS_DEV_MODE) {
      debugPanel.update(engine);
    }

    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
}

window.addEventListener('DOMContentLoaded', initApp);
