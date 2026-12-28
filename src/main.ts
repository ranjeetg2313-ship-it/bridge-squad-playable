import './styles.css';
import { SynthAudio } from './audio/synthAudio';
import { getStageTransitionEffect } from './game/levels';
import { BridgeRenderer3D } from './game/renderer3d';
import { GameSimulation } from './game/simulation';
import type { StageTransitionEffect } from './game/types';
import { getTranslations } from './i18n/translations';
import {
  DEFAULT_SAVE_DATA,
  getMetaModifiers,
  type MetaUpgradeKind,
  type PlayerSaveData,
  purchaseMetaUpgrade,
  YouTubePlayablesAdapter,
} from './sdk/ytPlayables';
import { GameHUD } from './ui/hud';

declare global {
  interface Window {
    __BRIDGE_SQUAD_DEBUG__?: () => {
      phase: string;
      stage: number;
      environment: string;
      pathLayout: string;
      curveProfile: string;
      forwardSpeed: number;
      score: number;
      coins: number;
      fever: number;
      overdriveTimer: number;
      squadCount: number;
      squadX: number;
      squadZ: number;
      weaponTier: string;
      hasMiniTank: boolean;
      fps: number;
      drawCalls: number;
      transitionActive: boolean;
      transitionEffect: StageTransitionEffect | null;
      inPlayablesEnv: boolean;
      firstFrameSent: boolean;
      gameReadySent: boolean;
      webglAvailable: boolean;
      viewportWidth: number;
      viewportHeight: number;
    };
  }
}

async function bootstrap(): Promise<void> {
  const viewportRoot = document.getElementById('viewport-root');
  const hudRoot = document.getElementById('hud-root');
  if (!viewportRoot || !hudRoot) {
    throw new Error('Missing root containers (#viewport-root / #hud-root)');
  }

  const yt = new YouTubePlayablesAdapter();
  const audio = new SynthAudio();
  audio.setEnabled(yt.isAudioEnabled());

  let saveData: PlayerSaveData = { ...DEFAULT_SAVE_DATA };
  const sim = new GameSimulation(1, 0, getMetaModifiers(saveData));
  const renderer = new BridgeRenderer3D(viewportRoot);

  let translations = getTranslations('en');
  let hostPaused = false;
  let rafId = 0;
  let lastFrameTime = performance.now();
  let creditedRunCoins = 0;
  let creditedRunKills = 0;
  let stageTransitionTimer = 0;
  let stageTransitionStartMs = 0;
  const STAGE_TRANSITION_DURATION_S = 1.35;
  let activeTransitionEffect: StageTransitionEffect | null = null;

  const persistProgress = async (submitScore: boolean): Promise<void> => {
    const state = sim.getState();
    const coinDelta = Math.max(0, state.coinsEarned - creditedRunCoins);
    const killDelta = Math.max(0, state.kills - creditedRunKills);
    creditedRunCoins += coinDelta;
    creditedRunKills += killDelta;

    saveData = {
      ...saveData,
      bestScore: Math.max(saveData.bestScore, state.score),
      highestStage: Math.max(saveData.highestStage, state.stage),
      totalKills: saveData.totalKills + killDelta,
      coins: saveData.coins + coinDelta,
    };
    hud.setProfile(saveData, audio.isEnabled());
    await yt.saveData(saveData);
    if (submitScore && saveData.bestScore > 0) {
      await yt.sendScore(saveData.bestScore);
    }
  };

  const triggerHaptic = (ms: number): void => {
    if (!saveData.hapticsEnabled) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Haptics optional across devices
    }
  };

  const hud = new GameHUD(
    hudRoot,
    translations,
    {
      onStart: () => {
        audio.unlock();
        creditedRunCoins = 0;
        creditedRunKills = 0;
        stageTransitionTimer = 0;
        activeTransitionEffect = null;
        sim.setModifiers(getMetaModifiers(saveData));
        sim.startRun(1, 0);
      },
      onResume: () => {
        audio.unlock();
        if (!hostPaused) {
          sim.resume();
        }
      },
      onRestart: () => {
        audio.unlock();
        creditedRunCoins = 0;
        creditedRunKills = 0;
        stageTransitionTimer = 0;
        activeTransitionEffect = null;
        sim.setModifiers(getMetaModifiers(saveData));
        sim.restartStage();
      },
      onNextStage: () => {
        audio.unlock();
        creditedRunCoins = 0;
        creditedRunKills = 0;
        sim.setModifiers(getMetaModifiers(saveData));
        sim.nextStage();
        const nextState = sim.getState();
        const effect = getStageTransitionEffect(nextState.environment);
        stageTransitionTimer = STAGE_TRANSITION_DURATION_S;
        stageTransitionStartMs = performance.now();
        activeTransitionEffect = effect;
        hud.playStageTransition(
          nextState.stage,
          nextState.environment,
          effect,
          STAGE_TRANSITION_DURATION_S * 1000
        );
        renderer.triggerStageTransition(
          nextState.environment,
          nextState.squadX,
          nextState.squadZ,
          nextState.curveProfile
        );
        audio.playStageTransition(nextState.stage);
        triggerHaptic(35);
      },
      onPauseRequest: () => {
        sim.pause();
        void persistProgress(false);
      },
      onToggleHaptics: () => {
        saveData = { ...saveData, hapticsEnabled: !saveData.hapticsEnabled };
        hud.setProfile(saveData, audio.isEnabled());
        void yt.saveData(saveData);
      },
      onBuyUpgrade: (kind: MetaUpgradeKind) => {
        const res = purchaseMetaUpgrade(saveData, kind);
        if (!res.ok) return;
        saveData = res.nextSave;
        sim.setModifiers(getMetaModifiers(saveData));
        hud.setProfile(saveData, audio.isEnabled());
        void yt.saveData(saveData);
      },
      onToggleLocalSound: () => {
        const next = !audio.isEnabled();
        audio.setEnabled(next);
        yt.setLocalAudioEnabled(next);
        if (next) audio.unlock();
        hud.setProfile(saveData, next);
      },
    },
    yt.isInPlayablesEnv()
  );

  renderer.render(sim.getState());
  hud.update(sim.getState());
  yt.notifyFirstFrameReady();

  yt.subscribeLifecycle({
    onPause: () => {
      hostPaused = true;
      audio.setPaused(true);
      sim.pause();
      hud.update(sim.getState());
      void persistProgress(false);
    },
    onResume: () => {
      hostPaused = false;
      audio.setPaused(false);
      lastFrameTime = performance.now();
      sim.resume();
      hud.update(sim.getState());
    },
    onAudioChange: (enabled: boolean) => {
      audio.setEnabled(enabled);
      hud.setProfile(saveData, enabled);
    },
  });

  try {
    const [loadedSave, locale] = await Promise.all([yt.loadData(), yt.getLanguage()]);
    saveData = loadedSave;
    sim.setModifiers(getMetaModifiers(saveData));
    translations = getTranslations(locale);
    hud.setTranslations(translations);
    hud.setProfile(saveData, yt.isAudioEnabled());
  } catch {
    yt.logError();
  }

  yt.notifyGameReady();

  const onViewportResize = (): void => {
    renderer.resize();
  };
  window.addEventListener('resize', onViewportResize);
  window.visualViewport?.addEventListener('resize', onViewportResize);

  let activePointerId: number | null = null;
  let lastPointerX = 0;

  viewportRoot.addEventListener('pointerdown', (e: PointerEvent) => {
    audio.unlock();
    if (sim.getState().phase !== 'playing') return;
    activePointerId = e.pointerId;
    lastPointerX = e.clientX;
    try {
      viewportRoot.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active capture
    }
  });

  viewportRoot.addEventListener('pointermove', (e: PointerEvent) => {
    if (activePointerId !== e.pointerId || sim.getState().phase !== 'playing') return;
    const width = Math.max(240, renderer.getMetrics().width);
    const deltaNorm = (e.clientX - lastPointerX) / width;
    lastPointerX = e.clientX;
    sim.shiftTargetX(deltaNorm * 11.5);
  });

  const endPointerDrag = (e: PointerEvent): void => {
    if (activePointerId === e.pointerId) {
      activePointerId = null;
    }
  };
  viewportRoot.addEventListener('pointerup', endPointerDrag);
  viewportRoot.addEventListener('pointercancel', endPointerDrag);

  const heldKeys = new Set<string>();
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      const phase = sim.getState().phase;
      if (phase === 'playing') {
        sim.pause();
        void persistProgress(false);
      } else if (phase === 'paused' && !hostPaused) {
        sim.resume();
      }
      return;
    }
    heldKeys.add(e.code);
    if ((e.code === 'Space' || e.code === 'Enter') && sim.getState().phase === 'title') {
      audio.unlock();
      creditedRunCoins = 0;
      creditedRunKills = 0;
      stageTransitionTimer = 0;
      activeTransitionEffect = null;
      sim.setModifiers(getMetaModifiers(saveData));
      sim.startRun(1, 0);
    }
  });

  window.addEventListener('keyup', (e: KeyboardEvent) => {
    heldKeys.delete(e.code);
  });

  window.__BRIDGE_SQUAD_DEBUG__ = () => {
    const s = sim.getState();
    const m = renderer.getMetrics();
    return {
      phase: s.phase,
      stage: s.stage,
      environment: s.environment,
      pathLayout: s.pathLayout,
      curveProfile: s.curveProfile,
      forwardSpeed: s.forwardSpeed,
      score: s.score,
      coins: saveData.coins + (s.phase === 'playing' || s.phase === 'paused' ? s.coinsEarned - creditedRunCoins : 0),
      fever: s.fever,
      overdriveTimer: Number(s.overdriveTimer.toFixed(2)),
      squadCount: s.squadCount,
      squadX: Number(s.squadX.toFixed(2)),
      squadZ: Number(s.squadZ.toFixed(2)),
      weaponTier: s.weaponTier,
      hasMiniTank: s.hasMiniTank,
      fps: Math.round(smoothedFps),
      drawCalls: renderer.getDrawCalls(),
      transitionActive: stageTransitionTimer > 0,
      transitionEffect: activeTransitionEffect,
      inPlayablesEnv: yt.isInPlayablesEnv(),
      firstFrameSent: yt.hasSentFirstFrame(),
      gameReadySent: yt.hasSentGameReady(),
      webglAvailable: renderer.isWebGLAvailable(),
      viewportWidth: m.width,
      viewportHeight: m.height,
    };
  };

  let lastPersistedScore = saveData.bestScore;
  const MAX_PHYSICS_STEP = 1 / 120; // Run natively at high refresh rates (60/90/120/144/240 Hz)
  let smoothedFps = 60;

  const tick = (now: number): void => {
    rafId = requestAnimationFrame(tick);
    const rawDt = Math.max(0.0005, (now - lastFrameTime) / 1000);
    const frameDt = Math.min(0.1, rawDt);
    lastFrameTime = now;
    if (rawDt > 0.001 && rawDt < 0.25) {
      smoothedFps = smoothedFps * 0.9 + (1 / rawDt) * 0.1;
    }

    if (!hostPaused && sim.getState().phase === 'playing') {
      if (stageTransitionTimer > 0) {
        const elapsedTxS = (now - stageTransitionStartMs) / 1000;
        stageTransitionTimer = Math.max(0, STAGE_TRANSITION_DURATION_S - elapsedTxS);
        if (stageTransitionTimer === 0) {
          activeTransitionEffect = null;
          hud.clearStageTransition();
        }
      } else {
        let keyDir = 0;
        if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) keyDir -= 1;
        if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) keyDir += 1;

        const substeps = Math.max(1, Math.min(12, Math.ceil(frameDt / MAX_PHYSICS_STEP)));
        const subDt = frameDt / substeps;
        for (let stepIdx = 0; stepIdx < substeps; stepIdx++) {
          if (keyDir !== 0) {
            sim.shiftTargetX(keyDir * 9.5 * subDt);
          }
          sim.step(subDt);
        }

        const events = sim.drainEvents();
        const state = sim.getState();
        audio.handleSimulationEvents(events, state.weaponTier);

        for (const ev of events) {
          if (ev.type === 'boss_slam' || ev.type === 'barrel_boom' || ev.type === 'hazard_hit') {
            triggerHaptic(45);
          } else if (ev.type === 'pedestal_break' || ev.type === 'overdrive_start') {
            triggerHaptic(22);
          } else if (ev.type === 'victory' || ev.type === 'gameover') {
            if (ev.type === 'victory') {
              renderer.spawnBurst(state.squadX, 2.2, state.squadZ, 0xffd54a, 24);
            }
            void persistProgress(true);
            lastPersistedScore = Math.max(lastPersistedScore, state.score);
          }
        }

        if (state.score > lastPersistedScore + 300) {
          lastPersistedScore = state.score;
          void persistProgress(false);
        }
      }
    }

    renderer.render(sim.getState());
    hud.update(sim.getState());
  };

  rafId = requestAnimationFrame(tick);

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(rafId);
    yt.disposeSubscriptions();
    hud.dispose();
    audio.dispose();
    renderer.dispose();
  });
}

void bootstrap();
