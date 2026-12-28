import type {
  GamePhase,
  SimulationState,
  StageEnvironment,
  StageTransitionEffect,
  WeaponTier,
} from '../game/types';
import type { Translations } from '../i18n/translations';
import {
  DEFAULT_SAVE_DATA,
  getMetaUpgradeCost,
  MAX_UPGRADE_LEVEL,
  type MetaUpgradeKind,
  type PlayerSaveData,
} from '../sdk/ytPlayables';

export interface HudCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStage: () => void;
  onPauseRequest: () => void;
  onToggleHaptics: () => void;
  onBuyUpgrade: (kind: MetaUpgradeKind) => void;
  onToggleLocalSound?: () => void;
}

export class GameHUD {
  private readonly root: HTMLElement;
  private t: Translations;
  private readonly callbacks: HudCallbacks;
  private readonly isInPlayablesEnv: boolean;
  private localSoundEnabled = true;
  private saveProfile: PlayerSaveData = { ...DEFAULT_SAVE_DATA };

  private stageLabelEl!: HTMLElement;
  private stageValueEl!: HTMLElement;
  private scoreLabelEl!: HTMLElement;
  private scoreValueEl!: HTMLElement;
  private squadLabelEl!: HTMLElement;
  private squadValueEl!: HTMLElement;
  private coinsLabelEl!: HTMLElement;
  private coinsValueEl!: HTMLElement;
  private weaponValueEl!: HTMLElement;
  private pauseBtn!: HTMLButtonElement;
  private progressFillEl!: HTMLElement;
  private feverFillEl!: HTMLElement;
  private comboBadgeEl!: HTMLElement;
  private dragHintEl!: HTMLElement;

  private modalBackdrop!: HTMLElement;
  private modalTitleEl!: HTMLElement;
  private modalSubtitleEl!: HTMLElement;
  private modalScoreLabelEl!: HTMLElement;
  private modalScoreValEl!: HTMLElement;
  private modalBestLabelEl!: HTMLElement;
  private modalBestValEl!: HTMLElement;
  private transitionEl!: HTMLElement;
  private transitionStageEl!: HTMLElement;
  private transitionWorldEl!: HTMLElement;
  private transitionFxLabelEl!: HTMLElement;
  private transitionTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private upgradeGridEl!: HTMLElement;
  private upgradeButtons!: Record<
    MetaUpgradeKind,
    { btn: HTMLButtonElement; nameEl: HTMLElement; lvlEl: HTMLElement; costEl: HTMLElement }
  >;
  private primaryBtn!: HTMLButtonElement;
  private secondaryBtn!: HTMLButtonElement;
  private hapticsBtn!: HTMLButtonElement;
  private soundBtn: HTMLButtonElement | null = null;

  private lastPhase: GamePhase | null = null;
  private lastHudKey = '';
  private lastProgressWidth = '';
  private lastFeverWidth = '';
  private lastOverdrive = false;
  private lastComboText = '';
  private lastComboVisible: boolean | null = null;
  private lastShowHint: boolean | null = null;
  private lastPauseVisible: boolean | null = null;
  private lastModalScore = '';
  private lastModalBest = '';

  constructor(
    root: HTMLElement,
    translations: Translations,
    callbacks: HudCallbacks,
    isInPlayablesEnv: boolean
  ) {
    this.root = root;
    this.t = translations;
    this.callbacks = callbacks;
    this.isInPlayablesEnv = isInPlayablesEnv;
    this.renderSkeleton();
  }

  public setTranslations(t: Translations): void {
    this.t = t;
    this.stageLabelEl.textContent = t.stage;
    this.scoreLabelEl.textContent = t.score;
    this.squadLabelEl.textContent = t.squad;
    this.coinsLabelEl.textContent = t.coins;
    this.modalScoreLabelEl.textContent = t.score;
    this.modalBestLabelEl.textContent = t.best;
    this.pauseBtn.setAttribute('aria-label', t.paused);
    this.lastPhase = null;
    this.lastHudKey = '';
    this.lastComboText = '';
    this.lastShowHint = null;
    this.refreshUpgradeButtons();
    this.refreshToggleLabels();
  }

  public setProfile(save: Readonly<PlayerSaveData>, localSoundEnabled: boolean): void {
    this.saveProfile = { ...save };
    this.localSoundEnabled = localSoundEnabled;
    this.refreshUpgradeButtons();
    this.refreshToggleLabels();
  }

  public update(state: Readonly<SimulationState>): void {
    const effectiveBest = Math.max(this.saveProfile.bestScore, state.score);
    const totalCoinsDisplay =
      this.saveProfile.coins + (state.phase === 'playing' || state.phase === 'paused' ? state.coinsEarned : 0);

    const hudKey = `${state.stage}|${state.score}|${state.squadCount}|${totalCoinsDisplay}|${state.weaponTier}|${state.hasMiniTank ? 1 : 0}`;
    if (hudKey !== this.lastHudKey) {
      this.lastHudKey = hudKey;
      this.stageValueEl.textContent = String(state.stage);
      this.scoreValueEl.textContent = String(state.score);
      this.squadValueEl.textContent = `x${state.squadCount}`;
      this.coinsValueEl.textContent = String(totalCoinsDisplay);
      this.weaponValueEl.textContent = this.formatWeapon(state);
    }

    const progressPct = Math.max(0, Math.min(100, (-state.squadZ / Math.max(1, state.stageLength)) * 100));
    const progressWidth = `${progressPct.toFixed(1)}%`;
    if (progressWidth !== this.lastProgressWidth) {
      this.lastProgressWidth = progressWidth;
      this.progressFillEl.style.width = progressWidth;
    }

    const isOverdrive = state.overdriveTimer > 0;
    if (isOverdrive !== this.lastOverdrive) {
      this.lastOverdrive = isOverdrive;
      this.feverFillEl.classList.toggle('hud-meter-fill--overdrive', isOverdrive);
    }

    if (isOverdrive) {
      const feverWidth = `${Math.min(100, (state.overdriveTimer / 5.5) * 100).toFixed(1)}%`;
      if (feverWidth !== this.lastFeverWidth) {
        this.lastFeverWidth = feverWidth;
        this.feverFillEl.style.width = feverWidth;
      }
      if (this.lastComboVisible !== true) {
        this.lastComboVisible = true;
        this.comboBadgeEl.classList.remove('hidden');
      }
      if (this.lastComboText !== this.t.overdrive) {
        this.lastComboText = this.t.overdrive;
        this.comboBadgeEl.textContent = this.t.overdrive;
      }
    } else {
      const feverWidth = `${Math.min(100, state.fever).toFixed(1)}%`;
      if (feverWidth !== this.lastFeverWidth) {
        this.lastFeverWidth = feverWidth;
        this.feverFillEl.style.width = feverWidth;
      }
      const showCombo = state.phase === 'playing' && state.comboCount >= 3;
      if (showCombo !== this.lastComboVisible) {
        this.lastComboVisible = showCombo;
        this.comboBadgeEl.classList.toggle('hidden', !showCombo);
      }
      if (showCombo) {
        const comboText = `COMBO x${state.comboCount}`;
        if (comboText !== this.lastComboText) {
          this.lastComboText = comboText;
          this.comboBadgeEl.textContent = comboText;
        }
      }
    }

    const showHint = state.phase === 'playing' && state.elapsed < 5.0;
    if (showHint !== this.lastShowHint) {
      this.lastShowHint = showHint;
      this.dragHintEl.classList.toggle('hidden', !showHint);
      this.dragHintEl.textContent = this.t.dragHint;
    }

    const pauseVisible = state.phase === 'playing';
    if (pauseVisible !== this.lastPauseVisible) {
      this.lastPauseVisible = pauseVisible;
      this.pauseBtn.style.visibility = pauseVisible ? 'visible' : 'hidden';
    }

    if (this.lastPhase !== state.phase) {
      this.lastPhase = state.phase;
      this.syncModal(state, effectiveBest);
    } else if (state.phase !== 'playing') {
      const sScore = String(state.score);
      if (sScore !== this.lastModalScore) {
        this.lastModalScore = sScore;
        this.modalScoreValEl.textContent = sScore;
      }
      const sBest = String(effectiveBest);
      if (sBest !== this.lastModalBest) {
        this.lastModalBest = sBest;
        this.modalBestValEl.textContent = sBest;
      }
    }
  }

  public playStageTransition(
    stage: number,
    env: StageEnvironment,
    effect: StageTransitionEffect,
    durationMs = 1350
  ): void {
    if (this.transitionTimeoutId !== null) {
      clearTimeout(this.transitionTimeoutId);
      this.transitionTimeoutId = null;
    }

    const effectTagMap: Record<StageTransitionEffect, string> = {
      hydropulse: 'TIDAL SURGE',
      sandstorm: 'SANDSTORM SWEEP',
      biowave: 'TOXIC BIO-WAVE',
      frost: 'GLACIAL SHATTER',
      sunset: 'SOLAR PRISM',
      magma: 'MAGMA ERUPTION',
      cyber: 'CYBER MATRIX WARP',
      void: 'VOID SINGULARITY',
    };

    this.transitionStageEl.textContent = `${this.t.stage} ${stage}`;
    this.transitionWorldEl.textContent = this.formatEnvironment(env);
    this.transitionFxLabelEl.textContent = effectTagMap[effect];
    this.transitionEl.dataset.effect = effect;
    this.transitionEl.classList.remove('hidden', 'hud-stage-transition--active');
    void this.transitionEl.offsetWidth;
    this.transitionEl.classList.add('hud-stage-transition--active');

    // Safety fallback in case animation frame loop is paused externally
    this.transitionTimeoutId = setTimeout(() => {
      this.clearStageTransition();
    }, durationMs + 450);
  }

  public clearStageTransition(): void {
    if (this.transitionTimeoutId !== null) {
      clearTimeout(this.transitionTimeoutId);
      this.transitionTimeoutId = null;
    }
    this.transitionEl.classList.remove('hud-stage-transition--active');
    this.transitionEl.classList.add('hidden');
  }

  public dispose(): void {
    this.clearStageTransition();
  }

  private renderSkeleton(): void {
    this.root.innerHTML = '';

    const topWrap = document.createElement('div');
    topWrap.className = 'hud-top-wrap';

    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';

    const stats = document.createElement('div');
    stats.className = 'hud-stats';

    const stagePill = this.makePill(this.t.stage, '1');
    this.stageLabelEl = stagePill.labelEl!;
    this.stageValueEl = stagePill.valueEl;

    const scorePill = this.makePill(this.t.score, '0', 'hud-pill-value--gold');
    this.scoreLabelEl = scorePill.labelEl!;
    this.scoreValueEl = scorePill.valueEl;

    const squadPill = this.makePill(this.t.squad, 'x1', 'hud-pill-value--cyan');
    this.squadLabelEl = squadPill.labelEl!;
    this.squadValueEl = squadPill.valueEl;

    const coinsPill = this.makePill(this.t.coins, '0', 'hud-pill-value--gold');
    this.coinsLabelEl = coinsPill.labelEl!;
    this.coinsValueEl = coinsPill.valueEl;

    const weaponPill = this.makePill('', this.t.weaponRifle, 'hud-pill-value--cyan');
    weaponPill.pill.classList.add('hud-pill--weapon');
    this.weaponValueEl = weaponPill.valueEl;

    stats.append(stagePill.pill, scorePill.pill, squadPill.pill, coinsPill.pill, weaponPill.pill);

    const actions = document.createElement('div');
    actions.className = 'hud-actions';

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'hud-icon-btn';
    this.pauseBtn.setAttribute('aria-label', this.t.paused);
    this.pauseBtn.textContent = 'II';
    this.pauseBtn.addEventListener('click', () => this.callbacks.onPauseRequest());

    actions.appendChild(this.pauseBtn);
    topbar.append(stats, actions);

    const metersRow = document.createElement('div');
    metersRow.className = 'hud-meters-row';

    const progBox = document.createElement('div');
    progBox.className = 'hud-meter-box';
    this.progressFillEl = document.createElement('div');
    this.progressFillEl.className = 'hud-meter-fill';
    progBox.appendChild(this.progressFillEl);

    const feverBox = document.createElement('div');
    feverBox.className = 'hud-meter-box';
    this.feverFillEl = document.createElement('div');
    this.feverFillEl.className = 'hud-meter-fill hud-meter-fill--fever';
    feverBox.appendChild(this.feverFillEl);

    this.comboBadgeEl = document.createElement('span');
    this.comboBadgeEl.className = 'hud-combo-badge hidden';

    metersRow.append(progBox, feverBox, this.comboBadgeEl);
    topWrap.append(topbar, metersRow);

    this.dragHintEl = document.createElement('div');
    this.dragHintEl.className = 'hud-drag-hint hidden';
    this.dragHintEl.textContent = this.t.dragHint;

    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'hud-modal-backdrop';
    this.modalBackdrop.setAttribute('role', 'dialog');
    this.modalBackdrop.setAttribute('aria-modal', 'true');

    const card = document.createElement('div');
    card.className = 'hud-card';

    this.modalTitleEl = document.createElement('h1');
    this.modalTitleEl.className = 'hud-title';

    this.modalSubtitleEl = document.createElement('p');
    this.modalSubtitleEl.className = 'hud-subtitle';

    const scoreGrid = document.createElement('div');
    scoreGrid.className = 'hud-score-grid';

    const scoreBox = this.makeScoreBox(this.t.score, '0');
    this.modalScoreLabelEl = scoreBox.labelEl;
    this.modalScoreValEl = scoreBox.valueEl;

    const bestBox = this.makeScoreBox(this.t.best, '0');
    this.modalBestLabelEl = bestBox.labelEl;
    this.modalBestValEl = bestBox.valueEl;

    scoreGrid.append(scoreBox.box, bestBox.box);

    this.upgradeGridEl = document.createElement('div');
    this.upgradeGridEl.className = 'hud-upgrade-grid';

    this.upgradeButtons = {
      squad: this.makeUpgradeButton('squad'),
      damage: this.makeUpgradeButton('damage'),
      income: this.makeUpgradeButton('income'),
    };
    this.upgradeGridEl.append(
      this.upgradeButtons.squad.btn,
      this.upgradeButtons.damage.btn,
      this.upgradeButtons.income.btn
    );

    const btnStack = document.createElement('div');
    btnStack.className = 'hud-btn-stack';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'hud-btn hud-btn--primary';

    this.secondaryBtn = document.createElement('button');
    this.secondaryBtn.type = 'button';
    this.secondaryBtn.className = 'hud-btn hud-btn--secondary';

    btnStack.append(this.primaryBtn, this.secondaryBtn);

    const toggleRow = document.createElement('div');
    toggleRow.className = 'hud-toggle-row';

    this.hapticsBtn = document.createElement('button');
    this.hapticsBtn.type = 'button';
    this.hapticsBtn.className = 'hud-toggle-chip';
    this.hapticsBtn.addEventListener('click', () => this.callbacks.onToggleHaptics());
    toggleRow.appendChild(this.hapticsBtn);

    if (!this.isInPlayablesEnv && this.callbacks.onToggleLocalSound) {
      this.soundBtn = document.createElement('button');
      this.soundBtn.type = 'button';
      this.soundBtn.className = 'hud-toggle-chip';
      this.soundBtn.addEventListener('click', () => this.callbacks.onToggleLocalSound?.());
      toggleRow.appendChild(this.soundBtn);
    }

    card.append(
      this.modalTitleEl,
      this.modalSubtitleEl,
      scoreGrid,
      this.upgradeGridEl,
      btnStack,
      toggleRow
    );
    this.modalBackdrop.appendChild(card);

    this.transitionEl = document.createElement('div');
    this.transitionEl.className = 'hud-stage-transition hidden';
    this.transitionEl.setAttribute('aria-live', 'polite');

    const txBg = document.createElement('div');
    txBg.className = 'hud-tx-bg';
    const txFx = document.createElement('div');
    txFx.className = 'hud-tx-fx';
    const txBanner = document.createElement('div');
    txBanner.className = 'hud-tx-banner';

    this.transitionStageEl = document.createElement('span');
    this.transitionStageEl.className = 'hud-tx-stage';
    this.transitionWorldEl = document.createElement('div');
    this.transitionWorldEl.className = 'hud-tx-world';
    this.transitionFxLabelEl = document.createElement('span');
    this.transitionFxLabelEl.className = 'hud-tx-sub';

    txBanner.append(this.transitionStageEl, this.transitionWorldEl, this.transitionFxLabelEl);
    this.transitionEl.append(txBg, txFx, txBanner);

    this.root.append(topWrap, this.dragHintEl, this.modalBackdrop, this.transitionEl);
    this.refreshUpgradeButtons();
    this.refreshToggleLabels();
  }

  private makeUpgradeButton(kind: MetaUpgradeKind) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-upgrade-btn';
    btn.dataset.upgrade = kind;

    const nameEl = document.createElement('span');
    nameEl.className = 'hud-upgrade-name';
    const lvlEl = document.createElement('span');
    lvlEl.className = 'hud-upgrade-lvl';
    const costEl = document.createElement('span');
    costEl.className = 'hud-upgrade-cost';

    btn.append(nameEl, lvlEl, costEl);
    btn.addEventListener('click', () => this.callbacks.onBuyUpgrade(kind));
    return { btn, nameEl, lvlEl, costEl };
  }

  private refreshUpgradeButtons(): void {
    const entries: Array<{ kind: MetaUpgradeKind; label: string; level: number }> = [
      { kind: 'squad', label: this.t.upgradeSquad, level: this.saveProfile.squadUpgradeLevel },
      { kind: 'damage', label: this.t.upgradeFirepower, level: this.saveProfile.damageUpgradeLevel },
      { kind: 'income', label: this.t.upgradeBounty, level: this.saveProfile.incomeUpgradeLevel },
    ];
    for (const item of entries) {
      const ui = this.upgradeButtons[item.kind];
      ui.nameEl.textContent = item.label;
      ui.lvlEl.textContent = `${this.t.lvl} ${item.level}`;
      if (item.level >= MAX_UPGRADE_LEVEL) {
        ui.costEl.textContent = this.t.max;
        ui.btn.disabled = true;
      } else {
        const cost = getMetaUpgradeCost(item.level);
        ui.costEl.textContent = `${cost} ${this.t.coins}`;
        ui.btn.disabled = this.saveProfile.coins < cost;
      }
    }
  }

  private makePill(label: string, initialValue: string, valueClass = ''): {
    pill: HTMLElement;
    labelEl: HTMLElement | null;
    valueEl: HTMLElement;
  } {
    const pill = document.createElement('div');
    pill.className = 'hud-pill';
    let labelEl: HTMLElement | null = null;
    if (label) {
      labelEl = document.createElement('span');
      labelEl.className = 'hud-pill-label';
      labelEl.textContent = label;
      pill.appendChild(labelEl);
    }
    const valueEl = document.createElement('span');
    valueEl.className = `hud-pill-value ${valueClass}`.trim();
    valueEl.textContent = initialValue;
    pill.appendChild(valueEl);
    return { pill, labelEl, valueEl };
  }

  private makeScoreBox(label: string, initialValue: string): {
    box: HTMLElement;
    labelEl: HTMLElement;
    valueEl: HTMLElement;
  } {
    const box = document.createElement('div');
    box.className = 'hud-score-box';
    const labelEl = document.createElement('span');
    labelEl.className = 'hud-score-box-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'hud-score-box-value';
    valueEl.textContent = initialValue;
    box.append(labelEl, valueEl);
    return { box, labelEl, valueEl };
  }

  private formatWeapon(state: Readonly<SimulationState>): string {
    const labels: Record<WeaponTier, string> = {
      rifle: this.t.weaponRifle,
      ak47: this.t.weaponAk47,
      minigun: this.t.weaponMinigun,
    };
    const base = labels[state.weaponTier];
    return state.hasMiniTank ? `${base} + ${this.t.weaponTank}` : base;
  }

  private formatEnvironment(env: StageEnvironment): string {
    const map: Record<StageEnvironment, string> = {
      ocean_bridge: this.t.envOcean,
      desert_canyon: this.t.envDesert,
      toxic_swamp: this.t.envSwamp,
      arctic_glacier: this.t.envArctic,
      sunset_viaduct: this.t.envSunset,
      lava_canyon: this.t.envLava,
      cyber_skyway: this.t.envCyber,
      void_citadel: this.t.envVoid,
    };
    return map[env];
  }

  private syncModal(state: Readonly<SimulationState>, effectiveBest: number): void {
    const phase = state.phase;
    this.modalBackdrop.classList.toggle('hidden', phase === 'playing');
    this.modalBackdrop.classList.toggle('hud-modal-backdrop--title', phase === 'title');
    if (phase === 'playing') return;

    this.modalTitleEl.className = 'hud-title';
    this.modalScoreValEl.textContent = String(state.score);
    this.modalBestValEl.textContent = String(effectiveBest);
    this.secondaryBtn.style.display = 'none';
    this.upgradeGridEl.style.display = phase === 'paused' ? 'none' : 'grid';
    this.refreshUpgradeButtons();

    if (phase === 'title') {
      this.modalTitleEl.textContent = this.t.title;
      this.modalSubtitleEl.textContent = this.t.subtitle;
      this.primaryBtn.textContent = this.t.play;
      this.primaryBtn.onclick = () => this.callbacks.onStart();
    } else if (phase === 'paused') {
      this.modalTitleEl.textContent = this.t.paused;
      this.modalSubtitleEl.textContent = this.t.dragHint;
      this.primaryBtn.textContent = this.t.resume;
      this.primaryBtn.onclick = () => this.callbacks.onResume();
      this.secondaryBtn.style.display = 'block';
      this.secondaryBtn.textContent = this.t.restart;
      this.secondaryBtn.onclick = () => this.callbacks.onRestart();
    } else if (phase === 'victory') {
      this.modalTitleEl.classList.add('hud-title--victory');
      this.modalTitleEl.textContent = this.t.victoryTitle;
      this.modalSubtitleEl.textContent = this.t.victorySubtitle;
      this.primaryBtn.textContent = this.t.nextStage;
      this.primaryBtn.onclick = () => this.callbacks.onNextStage();
      this.secondaryBtn.style.display = 'block';
      this.secondaryBtn.textContent = this.t.restart;
      this.secondaryBtn.onclick = () => this.callbacks.onRestart();
    } else if (phase === 'gameover') {
      this.modalTitleEl.classList.add('hud-title--gameover');
      this.modalTitleEl.textContent = this.t.gameOverTitle;
      this.modalSubtitleEl.textContent = this.t.gameOverSubtitle;
      this.primaryBtn.textContent = this.t.retry;
      this.primaryBtn.onclick = () => this.callbacks.onRestart();
    }
  }

  private refreshToggleLabels(): void {
    this.hapticsBtn.textContent = `${this.t.haptics}: ${this.saveProfile.hapticsEnabled ? this.t.on : this.t.off}`;
    if (this.soundBtn) {
      this.soundBtn.textContent = `${this.t.sound}: ${this.localSoundEnabled ? this.t.on : this.t.off}`;
    }
  }
}
