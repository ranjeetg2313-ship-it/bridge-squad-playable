import { describe, expect, it, vi } from 'vitest';
import { getTranslations, resolveLocale } from '../src/i18n/translations';
import {
  DEFAULT_SAVE_DATA,
  getMetaModifiers,
  getMetaUpgradeCost,
  MAX_SAVE_BYTES,
  parseSaveData,
  purchaseMetaUpgrade,
  serializeSaveData,
  YouTubePlayablesAdapter,
} from '../src/sdk/ytPlayables';
import type { YTGameSDK } from '../src/types/ytgame';

function createMockYTGame() {
  const calls: string[] = [];
  let pauseCb: (() => void) | null = null;
  let resumeCb: (() => void) | null = null;
  let audioCb: ((enabled: boolean) => void) | null = null;
  let audioEnabled = true;
  let cloudRaw = '';
  const sentScores: number[] = [];

  const sdk: YTGameSDK = {
    SDK_VERSION: '1.20261214.0100',
    IN_PLAYABLES_ENV: true,
    game: {
      firstFrameReady: () => {
        calls.push('firstFrameReady');
      },
      gameReady: () => {
        calls.push('gameReady');
      },
      loadData: async () => {
        calls.push('loadData');
        return cloudRaw;
      },
      saveData: async (data: string) => {
        calls.push('saveData');
        cloudRaw = data;
      },
    },
    system: {
      isAudioEnabled: () => audioEnabled,
      onAudioEnabledChange: (cb) => {
        audioCb = cb;
        return () => {
          audioCb = null;
        };
      },
      onPause: (cb) => {
        pauseCb = cb;
        return () => {
          pauseCb = null;
        };
      },
      onResume: (cb) => {
        resumeCb = cb;
        return () => {
          resumeCb = null;
        };
      },
      getLanguage: async () => 'es-419',
    },
    engagement: {
      sendScore: async ({ value }) => {
        sentScores.push(value);
      },
    },
    health: {
      logError: vi.fn(),
      logWarning: vi.fn(),
    },
  };

  return {
    sdk,
    calls,
    sentScores,
    getCloudRaw: () => cloudRaw,
    triggerPause: () => pauseCb?.(),
    triggerResume: () => resumeCb?.(),
    triggerAudio: (next: boolean) => {
      audioEnabled = next;
      audioCb?.(next);
    },
  };
}

describe('YouTubePlayablesAdapter', () => {
  it('enforces firstFrameReady before gameReady and loadData before saveData', async () => {
    const mock = createMockYTGame();
    const adapter = new YouTubePlayablesAdapter(mock.sdk);

    expect(adapter.isInPlayablesEnv()).toBe(true);
    adapter.notifyFirstFrameReady();
    adapter.notifyGameReady();
    // Duplicate calls should be idempotent
    adapter.notifyFirstFrameReady();
    adapter.notifyGameReady();

    expect(mock.calls.slice(0, 2)).toEqual(['firstFrameReady', 'gameReady']);

    // Saving before explicit loadData must auto-await loadData first
    await adapter.saveData({
      ...DEFAULT_SAVE_DATA,
      bestScore: 2450,
      highestStage: 2,
      totalKills: 48,
      coins: 120,
      hapticsEnabled: true,
    });
    expect(mock.calls.indexOf('loadData')).toBeLessThan(mock.calls.indexOf('saveData'));

    const loaded = await adapter.loadData();
    expect(loaded.bestScore).toBe(2450);
    expect(loaded.highestStage).toBe(2);
    expect(loaded.coins).toBe(120);
  });

  it('handles null localStorage safely when inside Playables sandbox', async () => {
    const mock = createMockYTGame();
    const adapter = new YouTubePlayablesAdapter(mock.sdk);
    const originalDesc = Object.getOwnPropertyDescriptor(window, 'localStorage');

    Object.defineProperty(window, 'localStorage', { value: null, configurable: true });
    try {
      await adapter.loadData();
      await adapter.saveData({
        ...DEFAULT_SAVE_DATA,
        bestScore: 999,
        highestStage: 1,
        totalKills: 10,
        coins: 50,
        hapticsEnabled: false,
      });
      expect(JSON.parse(mock.getCloudRaw()).bestScore).toBe(999);
    } finally {
      if (originalDesc) {
        Object.defineProperty(window, 'localStorage', originalDesc);
      }
    }
  });

  it('submits sanitized integer scores and dispatches pause/resume/audio callbacks', async () => {
    const mock = createMockYTGame();
    const adapter = new YouTubePlayablesAdapter(mock.sdk);

    const onPause = vi.fn();
    const onResume = vi.fn();
    const onAudioChange = vi.fn();
    const unsub = adapter.subscribeLifecycle({ onPause, onResume, onAudioChange });

    mock.triggerPause();
    mock.triggerResume();
    mock.triggerAudio(false);

    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(onAudioChange).toHaveBeenCalledWith(false);

    await adapter.sendScore(1234.89);
    await adapter.sendScore(-50);
    expect(mock.sentScores).toEqual([1234, 0]);

    unsub();
    mock.triggerPause();
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('guards save payload size and malformed data cleanly', () => {
    expect(parseSaveData('not-json').bestScore).toBe(0);
    const valid = serializeSaveData({
      ...DEFAULT_SAVE_DATA,
      bestScore: 500,
      highestStage: 3,
      totalKills: 75,
      coins: 80,
      hapticsEnabled: true,
    });
    expect(new TextEncoder().encode(valid).length).toBeLessThan(MAX_SAVE_BYTES);
  });

  it('purchases meta upgrades with coins and persists reduced coin balance', async () => {
    const mock = createMockYTGame();
    const adapter = new YouTubePlayablesAdapter(mock.sdk);
    await adapter.loadData();

    const cost = getMetaUpgradeCost(1);
    const initial = { ...DEFAULT_SAVE_DATA, coins: cost + 25 };
    const failRes = purchaseMetaUpgrade({ ...DEFAULT_SAVE_DATA, coins: 0 }, 'squad');
    expect(failRes.ok).toBe(false);

    const res = purchaseMetaUpgrade(initial, 'squad');
    expect(res.ok).toBe(true);
    expect(res.nextSave.squadUpgradeLevel).toBe(2);
    expect(res.nextSave.coins).toBe(25);
    expect(getMetaModifiers(res.nextSave).startSquad).toBe(2);

    await adapter.saveData(res.nextSave);
    const reloaded = await adapter.loadData();
    expect(reloaded.coins).toBe(25);
    expect(reloaded.squadUpgradeLevel).toBe(2);
  });

  it('resolves YouTube BCP-47 language tags to localized strings', async () => {
    const mock = createMockYTGame();
    const adapter = new YouTubePlayablesAdapter(mock.sdk);
    const lang = await adapter.getLanguage();
    expect(lang).toBe('es-419');
    expect(resolveLocale(lang)).toBe('es');
    expect(getTranslations(lang).play).toBe('DESPLEGAR');
    expect(resolveLocale('hi-IN')).toBe('hi');
    expect(resolveLocale('zz-UNKNOWN')).toBe('en');
  });
});
