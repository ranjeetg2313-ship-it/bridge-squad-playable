import type { UnsubscribeCallback, YTGameSDK } from '../types/ytgame';

export const MAX_SAVE_BYTES = 3_145_727;
export const MAX_UPGRADE_LEVEL = 10;
const LOCAL_STORAGE_KEY = 'bridge_squad_playable_save_v1';

export type MetaUpgradeKind = 'squad' | 'damage' | 'income';

export interface PlayerSaveData {
  version: 2;
  bestScore: number;
  highestStage: number;
  totalKills: number;
  hapticsEnabled: boolean;
  coins: number;
  squadUpgradeLevel: number;
  damageUpgradeLevel: number;
  incomeUpgradeLevel: number;
}

export const DEFAULT_SAVE_DATA: PlayerSaveData = {
  version: 2,
  bestScore: 0,
  highestStage: 1,
  totalKills: 0,
  hapticsEnabled: true,
  coins: 0,
  squadUpgradeLevel: 1,
  damageUpgradeLevel: 1,
  incomeUpgradeLevel: 1,
};

function sanitizeNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
}

function sanitizeUpgradeLevel(value: unknown): number {
  return Math.max(1, Math.min(MAX_UPGRADE_LEVEL, sanitizeNonNegativeInt(value, 1)));
}

export function getMetaUpgradeCost(currentLevel: number): number {
  const lvl = Math.max(1, Math.floor(currentLevel));
  return 60 * lvl + (lvl - 1) * 40;
}

export function getMetaModifiers(save: Readonly<PlayerSaveData>): {
  startSquad: number;
  damageMult: number;
  bountyMult: number;
} {
  return {
    startSquad: Math.max(1, save.squadUpgradeLevel),
    damageMult: 1 + (save.damageUpgradeLevel - 1) * 0.15,
    bountyMult: 1 + (save.incomeUpgradeLevel - 1) * 0.2,
  };
}

export function purchaseMetaUpgrade(
  save: Readonly<PlayerSaveData>,
  kind: MetaUpgradeKind
): { ok: boolean; nextSave: PlayerSaveData } {
  const levelKey =
    kind === 'squad'
      ? 'squadUpgradeLevel'
      : kind === 'damage'
        ? 'damageUpgradeLevel'
        : 'incomeUpgradeLevel';
  const currentLevel = save[levelKey];
  if (currentLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, nextSave: { ...save } };
  }
  const cost = getMetaUpgradeCost(currentLevel);
  if (save.coins < cost) {
    return { ok: false, nextSave: { ...save } };
  }
  return {
    ok: true,
    nextSave: {
      ...save,
      coins: save.coins - cost,
      [levelKey]: currentLevel + 1,
    },
  };
}

export function parseSaveData(raw: string): PlayerSaveData {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_SAVE_DATA };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_SAVE_DATA };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      version: 2,
      bestScore: sanitizeNonNegativeInt(obj.bestScore, 0),
      highestStage: Math.max(1, sanitizeNonNegativeInt(obj.highestStage, 1)),
      totalKills: sanitizeNonNegativeInt(obj.totalKills, 0),
      hapticsEnabled: typeof obj.hapticsEnabled === 'boolean' ? obj.hapticsEnabled : true,
      coins: sanitizeNonNegativeInt(obj.coins, 0),
      squadUpgradeLevel: sanitizeUpgradeLevel(obj.squadUpgradeLevel),
      damageUpgradeLevel: sanitizeUpgradeLevel(obj.damageUpgradeLevel),
      incomeUpgradeLevel: sanitizeUpgradeLevel(obj.incomeUpgradeLevel),
    };
  } catch {
    return { ...DEFAULT_SAVE_DATA };
  }
}

export function serializeSaveData(data: PlayerSaveData): string {
  const payload = JSON.stringify({
    version: 2,
    bestScore: sanitizeNonNegativeInt(data.bestScore, 0),
    highestStage: Math.max(1, sanitizeNonNegativeInt(data.highestStage, 1)),
    totalKills: sanitizeNonNegativeInt(data.totalKills, 0),
    hapticsEnabled: Boolean(data.hapticsEnabled),
    coins: sanitizeNonNegativeInt(data.coins, 0),
    squadUpgradeLevel: sanitizeUpgradeLevel(data.squadUpgradeLevel),
    damageUpgradeLevel: sanitizeUpgradeLevel(data.damageUpgradeLevel),
    incomeUpgradeLevel: sanitizeUpgradeLevel(data.incomeUpgradeLevel),
  });
  const byteSize = new TextEncoder().encode(payload).length;
  if (byteSize > MAX_SAVE_BYTES) {
    throw new Error(`Save payload (${byteSize} bytes) exceeds Playables 3 MiB limit`);
  }
  return payload;
}

export interface PlayablesLifecycleHandlers {
  onPause: () => void;
  onResume: () => void;
  onAudioChange: (enabled: boolean) => void;
}

export class YouTubePlayablesAdapter {
  private readonly sdk: YTGameSDK | undefined;
  private firstFrameSent = false;
  private gameReadySent = false;
  private dataLoaded = false;
  private cachedSave: PlayerSaveData = { ...DEFAULT_SAVE_DATA };
  private unsubscribers: UnsubscribeCallback[] = [];
  private localAudioEnabled = true;

  constructor(sdkOverride?: YTGameSDK) {
    this.sdk = sdkOverride ?? (typeof window !== 'undefined' ? window.ytgame : undefined);
  }

  public isInPlayablesEnv(): boolean {
    return Boolean(this.sdk && this.sdk.IN_PLAYABLES_ENV === true);
  }

  public isAudioEnabled(): boolean {
    if (this.sdk?.system?.isAudioEnabled) {
      try {
        return this.sdk.system.isAudioEnabled();
      } catch {
        return this.localAudioEnabled;
      }
    }
    return this.localAudioEnabled;
  }

  public setLocalAudioEnabled(enabled: boolean): void {
    this.localAudioEnabled = enabled;
  }

  public notifyFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      this.sdk?.game?.firstFrameReady();
    } catch {
      // Non-fatal outside certified host
    }
  }

  public notifyGameReady(): void {
    if (!this.firstFrameSent) {
      this.notifyFirstFrameReady();
    }
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.sdk?.game?.gameReady();
    } catch {
      // Non-fatal outside certified host
    }
  }

  public subscribeLifecycle(handlers: PlayablesLifecycleHandlers): () => void {
    this.disposeSubscriptions();
    if (this.sdk?.system) {
      try {
        const unsubPause = this.sdk.system.onPause(handlers.onPause);
        const unsubResume = this.sdk.system.onResume(handlers.onResume);
        const unsubAudio = this.sdk.system.onAudioEnabledChange((enabled: boolean) => {
          this.localAudioEnabled = enabled;
          handlers.onAudioChange(enabled);
        });
        if (typeof unsubPause === 'function') this.unsubscribers.push(unsubPause);
        if (typeof unsubResume === 'function') this.unsubscribers.push(unsubResume);
        if (typeof unsubAudio === 'function') this.unsubscribers.push(unsubAudio);
      } catch {
        // Safe fallback in standalone browser
      }
    }
    return () => this.disposeSubscriptions();
  }

  public disposeSubscriptions(): void {
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore unsubscribe failures
      }
    }
    this.unsubscribers = [];
  }

  public async getLanguage(): Promise<string> {
    if (this.sdk?.system?.getLanguage) {
      try {
        const tag = await this.sdk.system.getLanguage();
        if (typeof tag === 'string' && tag.trim().length > 0) {
          return tag.trim();
        }
      } catch {
        // Fall through to navigator fallback when outside Playables
      }
    }
    if (!this.isInPlayablesEnv() && typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language;
    }
    return 'en';
  }

  public async loadData(): Promise<PlayerSaveData> {
    let raw = '';
    if (this.sdk?.game?.loadData && this.isInPlayablesEnv()) {
      try {
        raw = await this.sdk.game.loadData();
      } catch {
        raw = '';
      }
    } else if (this.sdk?.game?.loadData && !this.isInPlayablesEnv()) {
      try {
        raw = await this.sdk.game.loadData();
      } catch {
        raw = '';
      }
    }

    if (!raw && !this.isInPlayablesEnv()) {
      raw = this.readLocalFallback();
    }

    this.cachedSave = parseSaveData(raw);
    this.dataLoaded = true;
    return { ...this.cachedSave };
  }

  public async saveData(next: PlayerSaveData): Promise<void> {
    if (!this.dataLoaded) {
      await this.loadData();
    }
    this.cachedSave = {
      version: 2,
      bestScore: Math.max(this.cachedSave.bestScore, sanitizeNonNegativeInt(next.bestScore, 0)),
      highestStage: Math.max(
        this.cachedSave.highestStage,
        Math.max(1, sanitizeNonNegativeInt(next.highestStage, 1))
      ),
      totalKills: Math.max(this.cachedSave.totalKills, sanitizeNonNegativeInt(next.totalKills, 0)),
      hapticsEnabled: next.hapticsEnabled,
      coins: sanitizeNonNegativeInt(next.coins, this.cachedSave.coins),
      squadUpgradeLevel: Math.max(
        this.cachedSave.squadUpgradeLevel,
        sanitizeUpgradeLevel(next.squadUpgradeLevel)
      ),
      damageUpgradeLevel: Math.max(
        this.cachedSave.damageUpgradeLevel,
        sanitizeUpgradeLevel(next.damageUpgradeLevel)
      ),
      incomeUpgradeLevel: Math.max(
        this.cachedSave.incomeUpgradeLevel,
        sanitizeUpgradeLevel(next.incomeUpgradeLevel)
      ),
    };
    const serialized = serializeSaveData(this.cachedSave);

    if (this.sdk?.game?.saveData && this.isInPlayablesEnv()) {
      await this.sdk.game.saveData(serialized);
      return;
    }

    if (this.sdk?.game?.saveData) {
      try {
        await this.sdk.game.saveData(serialized);
      } catch {
        // Ignore no-op errors in local browser
      }
    }

    if (!this.isInPlayablesEnv()) {
      this.writeLocalFallback(serialized);
    }
  }

  public getCachedSave(): PlayerSaveData {
    return { ...this.cachedSave };
  }

  public async sendScore(score: number): Promise<void> {
    const safeScore = sanitizeNonNegativeInt(score, 0);
    if (!this.sdk?.engagement?.sendScore) {
      return;
    }
    try {
      await this.sdk.engagement.sendScore({ value: safeScore });
    } catch {
      // Non-fatal in standalone/test harness
    }
  }

  public logError(): void {
    try {
      this.sdk?.health?.logError();
    } catch {
      // Ignore
    }
  }

  public hasSentFirstFrame(): boolean {
    return this.firstFrameSent;
  }

  public hasSentGameReady(): boolean {
    return this.gameReadySent;
  }

  private readLocalFallback(): string {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(LOCAL_STORAGE_KEY) ?? '';
      }
    } catch {
      // localStorage may be null or blocked in sandboxed environments
    }
    return '';
  }

  private writeLocalFallback(serialized: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
      }
    } catch {
      // localStorage may be null or blocked in sandboxed environments
    }
  }
}
