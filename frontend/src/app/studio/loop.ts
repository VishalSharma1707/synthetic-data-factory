/** Draws again and again, but only while the host is on screen and motion is welcome. */
export class Loop {
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly cleanUp = new AbortController();
  private readonly sight: IntersectionObserver;
  private onScreen = false;
  private frame = 0;
  private last = 0;

  constructor(
    host: Element,
    private readonly draw: (step: number, still: boolean) => void,
  ) {
    const { signal } = this.cleanUp;
    this.sight = new IntersectionObserver((entries) => {
      this.onScreen = entries[entries.length - 1].isIntersecting;
      this.wake();
    });
    this.sight.observe(host);
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    this.still.addEventListener('change', () => this.wake(), { signal });
  }

  /** Asks for a picture. Needed after a change when motion is off; harmless otherwise. */
  wake(): void {
    if (this.frame || !this.onScreen || document.hidden) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.onScreen = false;
    this.cleanUp.abort();
    this.sight.disconnect();
  }

  private tick(time: number): void {
    this.frame = 0;
    if (!this.onScreen || document.hidden) return;
    const still = this.still.matches;
    this.draw(Math.min(Math.max((time - this.last) / 1000, 0), 0.05), still);
    this.last = time;
    if (!still) this.frame = requestAnimationFrame((next) => this.tick(next));
  }
}
