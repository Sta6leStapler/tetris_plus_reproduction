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
  FPS,
  FRAME_TIME_MS,
  GameStatus,
  MODERN_PALETTE,
  PLAYABLE_HEIGHT,
  StageConfig,
  StageWorld,
  VisualDebugOptions,
} from './core/types';
import { ClearProgressManager } from './progress/clearProgress';
import { STAGES, WORLD_LABELS, WORLD_ORDER } from './stages/stageLoader';
import './style.css';
import { CanvasRenderer } from './view/CanvasRenderer';
import { InputHandler } from './view/InputHandler';

const STORAGE_KEY_VISUAL_OPTIONS = 'tetris_plus_visual_options_v1';
const STAGES_PER_PAGE = 30;

type AppScreen = 'select' | 'tutorial' | 'game';
type StatusFilter = 'all' | 'uncleared' | 'cleared';
type WorldFilter = 'all' | StageWorld | 'other';

function loadPlayerVisualOptions(): VisualDebugOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_VISUAL_OPTIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        showGrid: Boolean(parsed.showGrid),
        showHitbox: false,
      };
    }
  } catch {
    // ignore
  }
  return { showGrid: false, showHitbox: false };
}

function savePlayerVisualOptions(opts: VisualDebugOptions): void {
  try {
    localStorage.setItem(
      STORAGE_KEY_VISUAL_OPTIONS,
      JSON.stringify({ showGrid: opts.showGrid, showHitbox: false })
    );
  } catch {
    // ignore
  }
}

function createFallbackStage(): StageConfig {
  return {
    id: 1,
    name: 'Stage 1',
    description: 'ステージデータがありません。',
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

  ctx.fillStyle = '#0e131e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#2d3446';
  ctx.fillRect(0, 0, canvas.width, (stage.initialCeilingY + 1) * cellH);
  ctx.fillStyle = '#d9534f';
  ctx.fillRect(0, (stage.initialCeilingY + 1) * cellH - 2, canvas.width, 2);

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

  ctx.fillStyle = 'rgba(46, 213, 115, 0.55)';
  ctx.fillRect(0, canvas.height - 2, canvas.width, 2);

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

function initPlayerApp(): void {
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
  let prevGameStatus: GameStatus = 'STAGE_INTRO';

  const engine = new GameEngine(
    officialStages[currentStageIndex],
    { ...DEFAULT_TUNING_PARAMS },
    cloneShapeTable(DEFAULT_SHAPES)
  );
  const renderer = new CanvasRenderer(mainCanvas, nextCanvas);
  const persistedVisuals = loadPlayerVisualOptions();
  renderer.setVisualOptions(persistedVisuals);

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

  const startStageAtIndex = (stageIdx: number) => {
    const target = officialStages[stageIdx];
    if (!target) return;
    currentStageIndex = stageIdx;
    engine.loadStage(target, false);
    prevGameStatus = engine.status;
    hideResultBanner();
    updateGameHeader();
    showScreen('game');
    mainCanvas.focus();
  };

  const retryCurrentStage = () => {
    engine.loadStage(engine.stage, false);
    prevGameStatus = engine.status;
    hideResultBanner();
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
        startStageAtIndex(officialIndex);
      });

      stageGridEl.appendChild(card);
    }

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
  // ナビゲーション・基本操作ボタン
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
    startStageAtIndex(firstUnclearedIdx >= 0 ? firstUnclearedIdx : 0);
  });

  document.getElementById('btn-back-to-select')?.addEventListener('click', () => {
    showScreen('select');
  });

  btnPrevStage.addEventListener('click', () => {
    if (currentStageIndex > 0) {
      startStageAtIndex(currentStageIndex - 1);
    }
  });

  btnNextStage.addEventListener('click', () => {
    if (currentStageIndex < officialStages.length - 1) {
      startStageAtIndex(currentStageIndex + 1);
    }
  });

  btnResultNext.addEventListener('click', () => {
    if (currentStageIndex < officialStages.length - 1) {
      startStageAtIndex(currentStageIndex + 1);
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
  // カラーパレット切替 ＆ グリッド表示
  // ===========================================================================
  const btnPaletteClassic = document.getElementById('btn-palette-classic');
  const btnPaletteModern = document.getElementById('btn-palette-modern');
  const colorInputs = document.querySelectorAll<HTMLInputElement>('[data-color-cell]');
  const chkShowGrid = document.getElementById('chk-show-grid') as HTMLInputElement;

  chkShowGrid.checked = persistedVisuals.showGrid;
  chkShowGrid.addEventListener('change', () => {
    renderer.setVisualOptions({ showGrid: chkShowGrid.checked, showHitbox: false });
    savePlayerVisualOptions(renderer.visualOptions);
  });

  const syncColorInputsWithRenderer = () => {
    colorInputs.forEach((inp) => {
      const cellCode = Number(inp.dataset.colorCell) as Exclude<CellType, CellType.EMPTY>;
      if (renderer.palette[cellCode]) {
        inp.value = renderer.palette[cellCode];
      }
    });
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

  syncColorInputsWithRenderer();

  // 初期画面：面選択画面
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
    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
}

window.addEventListener('DOMContentLoaded', initPlayerApp);
