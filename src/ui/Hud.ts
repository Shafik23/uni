import type * as THREE from 'three';
import { TERRAIN, type Biome } from '../world/Chunk.ts';
import './hud.css';

export interface HudActions {
  onPlay: () => void;
  onReset: () => void;
  onToggleSound: () => boolean;
  onJournalChange: (open: boolean) => void;
}

export interface Telemetry {
  position: Readonly<THREE.Vector3>;
  yaw: number;
  biome: Biome;
  nearestBearing: number | null;
  nearestDistance: number | null;
  echoCount: number;
  echoGoal: number;
  speed: number;
  pulseCooldown: number;
  sprinting: boolean;
  flow: number;
  gliding: boolean;
  dashing: boolean;
  windStepProgress: number;
  windStepUnlocked: boolean;
}

type HudState = 'ready' | 'playing' | 'paused' | 'error';

const BIOME_LABELS: Record<Biome, string> = {
  tideline: 'Tideline',
  meadow: 'Sun meadow',
  grove: 'Old-growth grove',
  highlands: 'Cloud highlands',
  aether: 'Aether field'
};

export class Hud {
  private readonly container: HTMLDivElement;
  private readonly overlay: HTMLElement;
  private readonly playButton: HTMLButtonElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly errorButton: HTMLButtonElement;
  private readonly coordValue: HTMLElement;
  private readonly biomeValue: HTMLElement;
  private readonly headingValue: HTMLElement;
  private readonly signalCount: HTMLElement;
  private readonly signalDistance: HTMLElement;
  private readonly objectiveMarker: HTMLElement;
  private readonly pulseFill: HTMLElement;
  private readonly pulseLabel: HTMLElement;
  private readonly speedValue: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly toastTitle: HTMLElement;
  private readonly toastBody: HTMLElement;
  private readonly journal: HTMLElement;
  private readonly journalEntries: HTMLOListElement;
  private readonly soundButton: HTMLButtonElement;
  private readonly windStepMeter: HTMLElement;
  private readonly controlsRibbon: HTMLElement;
  private readonly resonanceNotches: HTMLElement[];
  private readonly finale: HTMLElement;
  private readonly onJournalChange: (open: boolean) => void;
  private state: HudState = 'ready';
  private hasPlayed = false;
  private toastTimer = 0;
  private lastTelemetryUpdate = 0;
  private signalLockUntil = 0;
  private tutorialStage = 0;

  constructor(parent: HTMLElement, actions: HudActions) {
    this.onJournalChange = actions.onJournalChange;
    this.container = document.createElement('div');
    this.container.id = 'ui-root';
    this.container.dataset.state = 'ready';
    this.container.innerHTML = `
      <div class="survey-frame" aria-hidden="true">
        <i class="survey-corner corner-nw"></i><i class="survey-corner corner-ne"></i>
        <i class="survey-corner corner-sw"></i><i class="survey-corner corner-se"></i>
      </div>

      <header class="top-rail">
        <div class="field-mark">
          <strong>UNI</strong><span>FIELD SURVEY / 026</span>
        </div>
        <div class="compass" aria-label="Compass">
          <span>W</span><span>NW</span><span>N</span><span>NE</span><span>E</span>
          <i class="compass-center"></i>
          <i class="objective-marker" title="Nearest signal"></i>
        </div>
        <div class="heading-value">000° N</div>
      </header>

      <aside class="mission-panel">
        <p class="eyebrow">ACTIVE SURVEY</p>
        <div class="mission-title"><span>Recover the echoes</span><strong>0 / 7</strong></div>
        <div class="resonance-notches" aria-hidden="true">
          <i></i><i></i><i></i><i></i><i></i><i></i><i></i>
        </div>
        <p class="signal-distance">Press <kbd>Q</kbd> to send a pulse</p>
        <div class="pulse-meter"><i></i></div>
        <p class="pulse-label">Pulse ready</p>
      </aside>

      <aside class="telemetry-panel">
        <div><span>REGION</span><strong class="biome-value">Sun meadow</strong></div>
        <div><span>POSITION</span><strong class="coord-value">+000 / +000</strong></div>
        <div><span>PACE</span><strong class="speed-value">0.0 m/s</strong></div>
      </aside>

      <div class="reticle" aria-hidden="true">
        <i></i><i></i><i></i><i></i><b class="wind-step-meter"><i></i></b>
      </div>

      <div class="controls-ribbon">
        <span class="context-copy"><kbd>WASD</kbd> Move <b>·</b> <kbd>SHIFT</kbd> Build flow</span>
      </div>

      <section class="field-journal" aria-label="Field notes">
        <div class="journal-heading">
          <div><span>EXPEDITION LOG</span><strong>Recovered echoes</strong></div>
          <kbd>TAB</kbd>
        </div>
        <ol></ol>
        <p class="journal-empty">No echoes logged. Follow the compass marker or send a pulse.</p>
      </section>

      <div class="discovery-toast" role="status" aria-live="polite">
        <span></span><strong></strong><p></p>
      </div>

      <section class="finale-card" aria-live="polite">
        <span>CHORUS / 07</span>
        <h2>The horizon answers.</h2>
        <p>Seven voices, one living sky.</p>
      </section>

      <button class="sound-toggle" type="button" aria-label="Mute sound">SOUND / ON</button>

      <section class="game-overlay" role="dialog" aria-modal="true" aria-label="Expedition menu">
        <div class="overlay-vignette"></div>
        <div class="ready-card overlay-card">
          <p class="edition">FIELD SURVEY 026 <span>•</span> ${TERRAIN.SEED}</p>
          <h1>Every direction<br>is <em>forward.</em></h1>
          <p class="lede">Seven lost echoes are singing across an endless frontier. Run the ridges, read the compass, and bring them home.</p>
          <button class="primary-action play-action" type="button">Begin expedition <span>↗</span></button>
          <div class="quick-controls">
            <span><kbd>WASD</kbd> move</span><span><kbd>MOUSE</kbd> look</span>
            <span><kbd>Q</kbd> find signals</span>
          </div>
        </div>

        <div class="paused-card overlay-card">
          <p class="edition">SURVEY PAUSED</p>
          <h2>The frontier<br>will wait.</h2>
          <button class="primary-action resume-action" type="button">Resume expedition <span>↗</span></button>
          <button class="secondary-action reset-action" type="button">Return to origin</button>
          <p class="pause-tip">Press <kbd>Esc</kbd> at any time to release the cursor.</p>
          <div class="pause-controls">
            <span><kbd>WASD</kbd> move</span><span><kbd>SHIFT</kbd> build flow</span>
            <span><kbd>SPACE</kbd> leap / glide</span><span><kbd>E</kbd> wind-step</span>
            <span><kbd>Q</kbd> pulse</span><span><kbd>TAB</kbd> field notes</span>
            <span><kbd>M</kbd> sound on / off</span>
          </div>
        </div>

        <div class="error-card overlay-card">
          <p class="edition">CURSOR NOT CAPTURED</p>
          <h2>One more try.</h2>
          <p class="lede">Click below and allow pointer lock in your browser to look around.</p>
          <button class="primary-action error-action" type="button">Try again <span>↗</span></button>
        </div>

        <div class="unsupported-card overlay-card">
          <p class="edition">DESKTOP EXPEDITION</p>
          <h2>Keyboard + mouse required.</h2>
          <p class="lede">This field build needs pointer-lock controls. Open it on a desktop or laptop to explore.</p>
        </div>
      </section>
    `;
    parent.appendChild(this.container);

    this.overlay = this.query('.game-overlay');
    this.playButton = this.query('.play-action');
    this.resumeButton = this.query('.resume-action');
    this.errorButton = this.query('.error-action');
    this.coordValue = this.query('.coord-value');
    this.biomeValue = this.query('.biome-value');
    this.headingValue = this.query('.heading-value');
    this.signalCount = this.query('.mission-title strong');
    this.signalDistance = this.query('.signal-distance');
    this.objectiveMarker = this.query('.objective-marker');
    this.pulseFill = this.query('.pulse-meter i');
    this.pulseLabel = this.query('.pulse-label');
    this.speedValue = this.query('.speed-value');
    this.toast = this.query('.discovery-toast');
    this.toastTitle = this.query('.discovery-toast strong');
    this.toastBody = this.query('.discovery-toast p');
    this.journal = this.query('.field-journal');
    this.journalEntries = this.query('.field-journal ol');
    this.soundButton = this.query('.sound-toggle');
    this.windStepMeter = this.query('.wind-step-meter i');
    this.controlsRibbon = this.query('.controls-ribbon');
    this.resonanceNotches = Array.from(
      this.container.querySelectorAll<HTMLElement>('.resonance-notches i')
    );
    this.finale = this.query('.finale-card');

    this.playButton.addEventListener('click', actions.onPlay);
    this.resumeButton.addEventListener('click', actions.onPlay);
    this.errorButton.addEventListener('click', actions.onPlay);
    this.query<HTMLButtonElement>('.reset-action').addEventListener('click', () => {
      actions.onReset();
      actions.onPlay();
    });
    const toggleSound = (): void => {
      const muted = actions.onToggleSound();
      this.soundButton.textContent = muted ? 'SOUND / OFF' : 'SOUND / ON';
      this.soundButton.setAttribute('aria-label', muted ? 'Enable sound' : 'Mute sound');
    };
    this.soundButton.addEventListener('click', toggleSound);

    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyM') {
        toggleSound();
        return;
      }
      if (event.code !== 'Tab' || this.state !== 'playing') return;
      event.preventDefault();
      this.journal.classList.toggle('is-open');
      this.onJournalChange(this.journal.classList.contains('is-open'));
    });

    if (window.matchMedia('(pointer: coarse)').matches) {
      this.container.classList.add('is-coarse');
    }
  }

  setPlaying(locked: boolean): void {
    if (locked) {
      this.hasPlayed = true;
      this.setState('playing');
      this.journal.classList.remove('is-open');
      this.onJournalChange(false);
      return;
    }
    this.journal.classList.remove('is-open');
    this.onJournalChange(false);
    if (this.hasPlayed) {
      this.setState('paused');
      window.setTimeout(() => this.resumeButton.focus(), 0);
    }
  }

  showPointerLockError(): void {
    this.setState('error');
    window.setTimeout(() => this.errorButton.focus(), 0);
  }

  updateTelemetry(data: Telemetry): void {
    const now = performance.now();
    if (now - this.lastTelemetryUpdate < 90) return;
    this.lastTelemetryUpdate = now;

    const heading = ((-THREE_RAD_TO_DEG * data.yaw) % 360 + 360) % 360;
    this.headingValue.textContent = `${heading.toFixed(0).padStart(3, '0')}° ${cardinal(heading)}`;
    this.coordValue.textContent =
      `${signed(data.position.x)} / ${signed(data.position.z)}`;
    this.biomeValue.textContent = BIOME_LABELS[data.biome];
    this.signalCount.textContent = `${data.echoCount} / ${data.echoGoal}`;
    this.speedValue.textContent = `${data.speed.toFixed(1)} m/s`;
    this.container.classList.toggle('is-sprinting', data.sprinting);
    this.container.classList.toggle('has-flow', data.flow > 0.72);
    this.container.classList.toggle('is-gliding', data.gliding);
    this.container.classList.toggle('is-dashing', data.dashing);
    this.container.classList.toggle('wind-step-unlocked', data.windStepUnlocked);
    this.windStepMeter.style.transform = `scaleX(${data.windStepProgress.toFixed(3)})`;

    if (this.tutorialStage === 0 && data.speed > 2) {
      this.tutorialStage = 1;
      this.controlsRibbon.innerHTML =
        '<span class="context-copy"><kbd>Q</kbd> Pulse <b>·</b> Mark the nearest echo</span>';
    }
    if (this.tutorialStage === 2 && data.dashing) {
      this.container.classList.add('onboarding-complete');
      this.tutorialStage = 99;
    }
    if (this.tutorialStage === 3 && data.gliding) {
      this.container.classList.add('onboarding-complete');
      this.tutorialStage = 99;
    }

    const signalLocked = now < this.signalLockUntil;
    this.container.classList.toggle('signal-locked', signalLocked);
    if (data.nearestDistance === null || data.nearestBearing === null) {
      this.signalDistance.textContent =
        data.echoCount >= data.echoGoal
          ? 'Expedition complete / free roam'
          : 'The horizon is quiet';
      this.objectiveMarker.classList.add('is-hidden');
    } else {
      this.signalDistance.textContent =
        data.echoCount >= data.echoGoal
          ? `Free-roam echo / ${Math.ceil(data.nearestDistance)}m`
          : signalLocked
            ? `Echo locked / ${Math.ceil(data.nearestDistance)}m`
            : data.nearestDistance < 12
              ? 'Signal close'
              : data.nearestDistance < 45
                ? 'Signal rising'
                : 'Signal faint';
      const relative = normalizeAngle(data.nearestBearing - heading);
      const markerPosition = THREE_CLAMP(relative / 75, -1, 1);
      this.objectiveMarker.style.left = `${50 + markerPosition * 42}%`;
      this.objectiveMarker.classList.remove('is-hidden');
      this.objectiveMarker.classList.toggle('is-offscreen', Math.abs(relative) > 75);
    }

    const ready = data.pulseCooldown <= 0;
    const pulseProgress = ready ? 1 : 1 - data.pulseCooldown / 3.5;
    this.pulseFill.style.transform = `scaleX(${THREE_CLAMP(pulseProgress, 0, 1)})`;
    this.pulseLabel.textContent = ready
      ? 'Pulse ready'
      : `Pulse charging / ${data.pulseCooldown.toFixed(1)}s`;
  }

  recordDiscovery(count: number, goal: number, biome: Biome): void {
    const names = [
      'The near voice',
      'Moss memory',
      'Glass horizon',
      'A song under stone',
      'The long weather',
      'North of nowhere',
      'Home frequency'
    ];
    const transcripts = [
      'I remember the first footstep.',
      'The oldest trees lean toward a song.',
      'Distance is only light taking its time.',
      'Stone keeps every voice it is given.',
      'Weather is the world breathing out.',
      'North is wherever you choose to continue.',
      'You were never outside the chorus.'
    ];
    const entry = document.createElement('li');
    entry.innerHTML = `<span>${String(count).padStart(2, '0')}</span><div><strong>${names[(count - 1) % names.length]}</strong><p>Recovered in ${BIOME_LABELS[biome].toLowerCase()}</p><blockquote>${transcripts[(count - 1) % transcripts.length]}</blockquote></div>`;
    this.journalEntries.appendChild(entry);
    this.journal.classList.add('has-entries');
    this.resonanceNotches.forEach((notch, index) => {
      notch.classList.toggle('is-lit', index < count);
    });
    this.showToast(
      `Echo ${count} recovered`,
      count >= goal ? 'The chorus is complete. The frontier is yours.' : names[(count - 1) % names.length]
    );
    this.container.classList.add('discovery-flash');
    window.setTimeout(() => this.container.classList.remove('discovery-flash'), 650);
    if (count >= goal) {
      this.query('.mission-title span').textContent = 'Chorus restored';
      this.signalDistance.textContent = 'Expedition complete / free roam';
      this.container.classList.add('is-complete');
      const completion = document.createElement('div');
      completion.className = 'journal-completion';
      completion.innerHTML =
        '<span>FIELD SURVEY 026 / COMPLETE</span><strong>◆ ◆ ◆ ◆ ◆ ◆ ◆</strong><p>The frontier continues.</p>';
      this.journal.appendChild(completion);
      this.showFinale();
    }
  }

  showPulse(distance: number | null): void {
    this.signalLockUntil = performance.now() + 5500;
    if (this.tutorialStage === 1) {
      this.tutorialStage = 99;
      window.setTimeout(() => this.container.classList.add('onboarding-complete'), 1500);
    }
    this.showToast(
      distance === null ? 'The horizon is quiet' : 'Echo locked',
      distance === null
        ? 'Keep moving and send another pulse.'
        : `${Math.ceil(distance)}m away. Follow the sky-beam.`
    );
    this.container.classList.remove('pulse-flash');
    void this.container.offsetWidth;
    this.container.classList.add('pulse-flash');
  }

  showUnlock(kind: 'wind-step' | 'glide'): void {
    window.setTimeout(() => {
      this.container.classList.remove('onboarding-complete');
      if (kind === 'wind-step') {
        this.tutorialStage = 2;
        this.controlsRibbon.innerHTML =
          '<span class="context-copy"><kbd>E</kbd> Wind-step <b>·</b> Steer with <kbd>WASD</kbd></span>';
        this.showToast('Wind-step attuned', 'Press E to burst across the frontier.');
      } else {
        this.tutorialStage = 3;
        this.controlsRibbon.innerHTML =
          '<span class="context-copy"><kbd>SPACE</kbd> Hold airborne <b>·</b> Catch the aether</span>';
        this.showToast('Aether sail attuned', 'Hold Space while falling to glide.');
      }
    }, 1000);
  }

  showReset(): void {
    this.showToast('Returned to origin', 'Survey bearing and momentum recalibrated.');
  }

  private showFinale(): void {
    this.finale.classList.add('is-visible');
    this.container.classList.add('finale-active');
    window.setTimeout(() => {
      this.finale.classList.remove('is-visible');
      this.container.classList.remove('finale-active');
      this.showToast('Final transcript logged', 'Press Tab to read the completed chorus.');
    }, 7600);
  }

  private showToast(title: string, body: string): void {
    window.clearTimeout(this.toastTimer);
    this.toast.querySelector('span')!.textContent = 'FIELD NOTE';
    this.toastTitle.textContent = title;
    this.toastBody.textContent = body;
    this.toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-visible'), 3600);
  }

  private setState(state: HudState): void {
    this.state = state;
    this.container.dataset.state = state;
    this.overlay.setAttribute('aria-hidden', state === 'playing' ? 'true' : 'false');
  }

  private query<T extends Element = HTMLElement>(selector: string): T {
    const element = this.container.querySelector<T>(selector);
    if (!element) throw new Error(`HUD element not found: ${selector}`);
    return element;
  }
}

const THREE_RAD_TO_DEG = 180 / Math.PI;
const THREE_CLAMP = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

function signed(value: number): string {
  const rounded = Math.round(value);
  return `${rounded >= 0 ? '+' : '−'}${Math.abs(rounded).toString().padStart(3, '0')}`;
}

function cardinal(degrees: number): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(degrees / 45) % names.length];
}

function normalizeAngle(degrees: number): number {
  return ((degrees + 180) % 360 + 360) % 360 - 180;
}
