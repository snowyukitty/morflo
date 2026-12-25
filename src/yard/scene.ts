/** Everything that hangs is a spring. One clock moves them all, and it stops. */
interface Spring {
  at: number;
  speed: number;
  to: number;
}

/** Draws its part of the yard. Returns true while it still has to move. */
type Painter = (seconds: number) => boolean;

const STEP = 1 / 60;
const PULL = 0.055;
const DRAG = 0.13;

/**
 * Nothing runs while nothing moves: the clock is asked for a frame only when a
 * weight changed, and it is not asked again once everything hangs still. A
 * hidden window gets no frames at all.
 */
export class Scene {
  private readonly springs = new Map<string, Spring>();
  private readonly painters = new Set<Painter>();
  private frame = 0;
  private before = 0;
  private owed = 0;
  /** How strongly the picture on the line is swaying, from 0 to 1. */
  breeze = 0;
  seconds = 0;

  constructor(private readonly still: () => boolean = prefersStillness) {}

  get calm(): boolean {
    return this.still();
  }

  /** Give something a new weight. It starts from `from` when it is newly hung. */
  aim(key: string, to: number, from = to): void {
    const spring = this.springs.get(key);
    if (spring?.to === to) return;
    if (spring) spring.to = to;
    else this.springs.set(key, { at: this.calm ? to : from, speed: 0, to });
    this.wake();
  }

  /** Move something at once and let it swing back to rest. */
  swing(key: string, from: number): void {
    if (this.calm) return;
    this.springs.set(key, { at: from, speed: 0, to: 0 });
    this.wake();
  }

  at(key: string): number {
    return this.springs.get(key)?.at ?? 0;
  }

  speed(key: string): number {
    return this.springs.get(key)?.speed ?? 0;
  }

  drop(key: string): void {
    this.springs.delete(key);
  }

  ripple(strength: number): void {
    if (this.calm) return;
    this.breeze = Math.max(this.breeze, strength);
    this.wake();
  }

  paint(painter: Painter): () => void {
    this.painters.add(painter);
    this.wake();
    return () => this.painters.delete(painter);
  }

  wake = (): void => {
    if (this.frame !== 0) return;
    this.before = 0;
    this.frame = requestAnimationFrame(this.tick);
  };

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  get moving(): boolean {
    return this.frame !== 0;
  }

  /** One fixed step, so a fast display does not make a lighter rope. */
  private step(): boolean {
    let busy = false;
    for (const spring of this.springs.values()) {
      if (this.calm) {
        spring.at = spring.to;
        spring.speed = 0;
        continue;
      }
      spring.speed += (spring.to - spring.at) * PULL - spring.speed * DRAG;
      spring.at += spring.speed;
      if (Math.abs(spring.speed) > 0.01 || Math.abs(spring.to - spring.at) > 0.05) busy = true;
      else {
        spring.at = spring.to;
        spring.speed = 0;
      }
    }
    this.breeze = this.breeze > 0.012 ? this.breeze * 0.965 : 0;
    return busy || this.breeze > 0;
  }

  private tick = (now: number): void => {
    this.owed += this.before === 0 ? STEP : Math.min(0.1, (now - this.before) / 1000);
    this.before = now;
    let busy = this.owed < STEP;
    while (this.owed >= STEP) {
      busy = this.step();
      this.seconds += STEP;
      this.owed -= STEP;
    }
    for (const painter of this.painters) busy = painter(this.seconds) || busy;
    this.frame = busy ? requestAnimationFrame(this.tick) : 0;
    if (!busy) this.owed = 0;
  };
}

function prefersStillness(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const scene = new Scene();
