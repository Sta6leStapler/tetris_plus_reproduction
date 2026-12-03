import { StageConfig } from '../core/types';

export interface StageClearRecord {
  clearedAt: string;
  bestRemainingSeconds?: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  clearedStages: Record<string, StageClearRecord>;
}

interface ProgressStoreData {
  version: number;
  activePlayerId: string;
  players: PlayerProfile[];
}

const STORAGE_KEY_PROGRESS = 'tetris_plus_player_progress_v1';

function createDefaultStore(): ProgressStoreData {
  return {
    version: 1,
    activePlayerId: 'player-1',
    players: [
      {
        id: 'player-1',
        name: 'Player 1',
        clearedStages: {},
      },
    ],
  };
}

export class ClearProgressManager {
  private data: ProgressStoreData;

  constructor() {
    this.data = this.load();
  }

  private load(): ProgressStoreData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PROGRESS);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ProgressStoreData>;
        if (Array.isArray(parsed.players) && parsed.players.length > 0) {
          const validPlayers: PlayerProfile[] = parsed.players
            .filter(
              (p): p is PlayerProfile =>
                Boolean(p) && typeof p.id === 'string' && typeof p.name === 'string'
            )
            .map((p) => ({
              id: p.id,
              name: p.name.trim() || 'Player',
              clearedStages:
                p.clearedStages && typeof p.clearedStages === 'object'
                  ? p.clearedStages
                  : {},
            }));

          if (validPlayers.length > 0) {
            const activeExists = validPlayers.some((p) => p.id === parsed.activePlayerId);
            return {
              version: 1,
              activePlayerId: activeExists
                ? (parsed.activePlayerId as string)
                : validPlayers[0].id,
              players: validPlayers,
            };
          }
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return createDefaultStore();
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(this.data));
    } catch {
      // ignore storage quota errors
    }
  }

  public getPlayers(): PlayerProfile[] {
    return this.data.players;
  }

  public getActivePlayer(): PlayerProfile {
    const found = this.data.players.find((p) => p.id === this.data.activePlayerId);
    if (found) return found;
    this.data.activePlayerId = this.data.players[0].id;
    return this.data.players[0];
  }

  public setActivePlayer(playerId: string): boolean {
    if (this.data.players.some((p) => p.id === playerId)) {
      this.data.activePlayerId = playerId;
      this.save();
      return true;
    }
    return false;
  }

  public createPlayer(name: string): PlayerProfile {
    const trimmed = name.trim() || `Player ${this.data.players.length + 1}`;
    const newProfile: PlayerProfile = {
      id: `player-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed.slice(0, 24),
      clearedStages: {},
    };
    this.data.players.push(newProfile);
    this.data.activePlayerId = newProfile.id;
    this.save();
    return newProfile;
  }

  public renameActivePlayer(newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const active = this.getActivePlayer();
    active.name = trimmed.slice(0, 24);
    this.save();
    return true;
  }

  public deleteActivePlayer(): boolean {
    if (this.data.players.length <= 1) {
      return false;
    }
    const activeId = this.data.activePlayerId;
    this.data.players = this.data.players.filter((p) => p.id !== activeId);
    this.data.activePlayerId = this.data.players[0].id;
    this.save();
    return true;
  }

  public isStageCleared(stageId: number): boolean {
    const active = this.getActivePlayer();
    return Boolean(active.clearedStages[String(stageId)]);
  }

  public getStageClearRecord(stageId: number): StageClearRecord | null {
    const active = this.getActivePlayer();
    return active.clearedStages[String(stageId)] ?? null;
  }

  public markStageCleared(stageId: number, remainingSeconds?: number): boolean {
    const active = this.getActivePlayer();
    const key = String(stageId);
    const existing = active.clearedStages[key];
    const isFirstClear = !existing;

    const prevBest = existing?.bestRemainingSeconds;
    const nextBest =
      typeof remainingSeconds === 'number' && Number.isFinite(remainingSeconds)
        ? prevBest !== undefined
          ? Math.max(prevBest, remainingSeconds)
          : remainingSeconds
        : prevBest;

    active.clearedStages[key] = {
      clearedAt: existing?.clearedAt ?? new Date().toISOString(),
      ...(nextBest !== undefined ? { bestRemainingSeconds: Number(nextBest.toFixed(1)) } : {}),
    };

    this.save();
    return isFirstClear;
  }

  public resetActivePlayerProgress(): void {
    const active = this.getActivePlayer();
    active.clearedStages = {};
    this.save();
  }

  public countCleared(stages: StageConfig[]): number {
    const active = this.getActivePlayer();
    let count = 0;
    for (const st of stages) {
      if (active.clearedStages[String(st.id)]) {
        count++;
      }
    }
    return count;
  }
}
