import type { GamePhase, SimulationState, WeaponTier } from '../game/types';
import type { Translations } from '../i18n/translations';

export interface HudCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStage: () => void;
  onPauseRequest: () => void;
  onToggleHaptics: () => void;
  onToggleLocalSound?: () => void;
}

export class GameHUD {
  private readonly root: HTMLElement;
  private t: Translations;
  private readonly callbacks: HudCallbacks;
  private readonly isInPlayablesEnv: boolean;
  private hapticsEnabled = true;
  private localSoundEnabled = true;
  private bestScore = 0;

  private stageLabelEl!: HTMLElement;
  private stageValueEl!: HTMLElement;
  private scoreLabelEl!: HTMLElement;
  private scoreValueEl!: HTMLElement;
  private squadLabelEl!: HTMLElement;
  private squadValueEl!: HTMLElement;
  private weaponValueEl!: HTMLElement;
  private pauseBtn!: HTMLButtonElement;
  private dragHintEl!: HTMLElement;

  private modalBackdrop!: HTMLElement;
  private modalTitleEl!: HTMLElement;
  private modalSubtitleEl!: HTMLElement;
  private modalScoreLabelEl!: HTMLElement;
  private modalScoreValEl!: HTMLElement;
  private modalBestLabelEl!: HTMLElement;
  private modalBestValEl!: HTMLElement;
  private primaryBtn!: HTMLButtonElement;
  private secondaryBtn!: HTMLButtonElement;
  private hapticsBtn!: HTMLButtonElement;
  private soundBtn: HTMLButtonElement | null = null;

  private lastPhase: GamePhase | null = null;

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
    this.modalScoreLabelEl.textContent = t.score;
    this.modalBestLabelEl.textContent = t.best;
    this.pauseBtn.setAttribute('aria-label', t.paused);
    this.lastPhase = null;
    this.refreshToggleLabels();
  }

  public setPreferences(bestScore: number, hapticsEnabled: boolean, localSoundEnabled: boolean): void {
    this.bestScore = bestScore;
    this.hapticsEnabled = hapticsEnabled;
    this.localSoundEnabled = localSoundEnabled;
    this.refreshToggleLabels();
  }

  public update(state: Readonly<SimulationState>): void {
    this.bestScore = Math.max(this.bestScore, state.score);
    this.stageValueEl.textContent = String(state.stage);
    this.scoreValueEl.textContent = String(state.score);
    this.squadValueEl.textContent = `x${state.squadCount}`;
    this.weaponValueEl.textContent = this.formatWeapon(state);

    const showHint = state.phase === 'playing' && state.elapsed < 4.5;
    this.dragHintEl.classList.toggle('hidden', !showHint);
    this.dragHintEl.textContent = this.t.dragHint;

    this.pauseBtn.style.visibility = state.phase === 'playing' ? 'visible' : 'hidden';

    if (this.lastPhase !== state.phase) {
      this.lastPhase = state.phase;
      this.syncModal(state);
    } else if (state.phase !== 'playing') {
      this.modalScoreValEl.textContent = String(state.score);
      this.modalBestValEl.textContent = String(this.bestScore);
    }
  }

  private renderSkeleton(): void {
    this.root.innerHTML = '';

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

    const weaponPill = this.makePill('', this.t.weaponRifle, 'hud-pill-value--cyan');
    weaponPill.pill.classList.add('hud-pill--weapon');
    this.weaponValueEl = weaponPill.valueEl;

    stats.append(stagePill.pill, scorePill.pill, squadPill.pill, weaponPill.pill);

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

    // Avoid duplicating global mute control inside YouTube Playables environment
    if (!this.isInPlayablesEnv && this.callbacks.onToggleLocalSound) {
      this.soundBtn = document.createElement('button');
      this.soundBtn.type = 'button';
      this.soundBtn.className = 'hud-toggle-chip';
      this.soundBtn.addEventListener('click', () => this.callbacks.onToggleLocalSound?.());
      toggleRow.appendChild(this.soundBtn);
    }

    card.append(this.modalTitleEl, this.modalSubtitleEl, scoreGrid, btnStack, toggleRow);
    this.modalBackdrop.appendChild(card);

    this.root.append(topbar, this.dragHintEl, this.modalBackdrop);
    this.refreshToggleLabels();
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

  private syncModal(state: Readonly<SimulationState>): void {
    const phase = state.phase;
    this.modalBackdrop.classList.toggle('hidden', phase === 'playing');
    this.modalBackdrop.classList.toggle('hud-modal-backdrop--title', phase === 'title');
    if (phase === 'playing') return;

    this.modalTitleEl.className = 'hud-title';
    this.modalScoreValEl.textContent = String(state.score);
    this.modalBestValEl.textContent = String(this.bestScore);
    this.secondaryBtn.style.display = 'none';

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
    this.hapticsBtn.textContent = `${this.t.haptics}: ${this.hapticsEnabled ? this.t.on : this.t.off}`;
    if (this.soundBtn) {
      this.soundBtn.textContent = `${this.t.sound}: ${this.localSoundEnabled ? this.t.on : this.t.off}`;
    }
  }
}
