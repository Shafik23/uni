import { TERRAIN } from '../world/Chunk.ts';

/**
 * Minimal HTML overlay for the start screen, instructions, and in-game HUD.
 * No external UI framework; everything is plain DOM elements.
 */
export class Hud {
  public readonly container: HTMLDivElement;
  public readonly startScreen: HTMLDivElement;
  public readonly instructions: HTMLDivElement;
  public readonly stats: HTMLDivElement;
  public readonly crosshair: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.id = 'ui-root';
    parent.appendChild(this.container);

    this.startScreen = this.createStartScreen();
    this.instructions = this.createInstructions();
    this.stats = this.createStats();
    this.crosshair = this.createCrosshair();

    this.container.append(this.startScreen, this.instructions, this.stats, this.crosshair);
    this.applyStyles();
  }

  private createStartScreen(): HTMLDivElement {
    const el = document.createElement('div');
    el.id = 'start-screen';
    el.innerHTML = `
      <h1>Free World Explorer</h1>
      <p>Click anywhere to enter the world</p>
      <p><small>Seed: <strong>${TERRAIN.SEED}</strong></small></p>
    `;
    return el;
  }

  private createInstructions(): HTMLDivElement {
    const el = document.createElement('div');
    el.id = 'instructions';
    el.innerHTML = `
      <p><strong>WASD</strong> move · <strong>Shift</strong> sprint · <strong>Space</strong> jump</p>
      <p><strong>Mouse</strong> look · <strong>Esc</strong> release cursor · <strong>R</strong> reset position</p>
    `;
    return el;
  }

  private createStats(): HTMLDivElement {
    const el = document.createElement('div');
    el.id = 'stats';
    el.style.display = 'none';
    return el;
  }

  private createCrosshair(): HTMLDivElement {
    const el = document.createElement('div');
    el.id = 'crosshair';
    return el;
  }

  /** Updates the coordinates/seed readout. */
  updatePosition(x: number, y: number, z: number): void {
    this.stats.innerHTML = `
      <div>X ${x.toFixed(1)} · Y ${y.toFixed(1)} · Z ${z.toFixed(1)}</div>
      <div>Seed: ${TERRAIN.SEED}</div>
    `;
  }

  private applyStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      #ui-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        color: #fff;
        text-shadow: 0 1px 3px rgba(0,0,0,0.5);
      }
      #start-screen {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(3px);
        pointer-events: auto;
        cursor: pointer;
        transition: opacity 0.3s ease;
        z-index: 10;
      }
      #start-screen h1 {
        font-size: 2.6rem;
        font-weight: 300;
        letter-spacing: 0.05em;
        margin-bottom: 0.5rem;
      }
      #start-screen p {
        font-size: 1.1rem;
        opacity: 0.9;
      }
      #instructions {
        position: absolute;
        bottom: 1.5rem;
        left: 50%;
        transform: translateX(-50%);
        text-align: center;
        font-size: 0.85rem;
        opacity: 0.85;
        transition: opacity 0.3s ease;
        z-index: 5;
      }
      #instructions p {
        margin: 0.2rem 0;
      }
      #stats {
        position: absolute;
        top: 1rem;
        left: 1rem;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.85rem;
        line-height: 1.5;
        opacity: 0.9;
        z-index: 5;
      }
      #crosshair {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 6px;
        height: 6px;
        margin: -3px 0 0 -3px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.7);
        z-index: 5;
      }
    `;
    document.head.appendChild(style);
  }
}
