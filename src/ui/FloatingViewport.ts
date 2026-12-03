export class FloatingViewport {
  private readonly events = new AbortController();
  private readonly intersection: IntersectionObserver;
  private readonly dialogState: MutationObserver;
  private frame: number | undefined;
  private floating = false;
  private modalOpen = false;
  private suspended = false;
  private horizontal = 1;
  private vertical = 1;
  private availableX = 0;
  private availableY = 0;

  constructor(
    private readonly slot: HTMLElement,
    private readonly viewport: HTMLElement,
    private readonly cancelSceneInteraction: () => void,
  ) {
    const doc = slot.ownerDocument;
    const win = doc.defaultView!;
    const visual = win.visualViewport;
    const options = { signal: this.events.signal, passive: true };
    const handle = viewport.querySelector<HTMLButtonElement>('.floating-viewport-handle')!;
    let drag: { id: number; x: number; y: number } | undefined;
    handle.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      handle.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }, options);
    handle.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      this.move(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    }, options);
    handle.addEventListener('lostpointercapture', event => {
      if (drag?.id === event.pointerId) drag = undefined;
    }, options);
    handle.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = 24;
      const x = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
      const y = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
      if (!x && !y) return;
      event.preventDefault();
      event.stopPropagation();
      this.move(x * step, y * step);
    }, { signal: options.signal });

    // A small positive threshold adds a notification when the slot leaves edge contact.
    // Scroll and visual viewport updates still use the exact intersection dimensions.
    this.intersection = new IntersectionObserver(this.schedule, { threshold: [0, 1e-12] });
    this.intersection.observe(slot);
    this.dialogState = new MutationObserver(this.schedule);
    for (const dialog of doc.querySelectorAll('dialog')) {
      this.dialogState.observe(dialog, { attributeFilter: ['open'] });
    }
    win.addEventListener('scroll', this.schedule, { ...options, capture: true });
    win.addEventListener('resize', this.schedule, options);
    visual?.addEventListener('scroll', this.schedule, options);
    visual?.addEventListener('resize', this.schedule, options);
    win.addEventListener('pagehide', event => {
      if (event.persisted) {
        this.suspended = true;
        this.cancelFrame();
        this.cancelSceneInteraction();
      }
    }, options);
    win.addEventListener('pageshow', () => {
      this.suspended = false;
      this.schedule();
    }, options);
    this.update();
  }

  private readonly schedule = (): void => {
    if (this.frame !== undefined || this.suspended || this.events.signal.aborted) return;
    this.frame = this.slot.ownerDocument.defaultView!.requestAnimationFrame(() => {
      this.frame = undefined;
      this.update();
    });
  };

  private cancelFrame(): void {
    if (this.frame === undefined) return;
    this.slot.ownerDocument.defaultView!.cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }

  private move(x: number, y: number): void {
    if (!this.floating) return;
    if (this.availableX > 0) this.horizontal = Math.max(0, Math.min(1, this.horizontal + x / this.availableX));
    if (this.availableY > 0) this.vertical = Math.max(0, Math.min(1, this.vertical + y / this.availableY));
    this.schedule();
  }

  private update(): void {
    const doc = this.slot.ownerDocument;
    const root = doc.documentElement;
    const visual = doc.defaultView!.visualViewport;
    const left = visual?.offsetLeft ?? 0;
    const top = visual?.offsetTop ?? 0;
    const width = visual?.width ?? root.clientWidth;
    const height = visual?.height ?? root.clientHeight;
    const right = left + width;
    const bottom = top + height;
    const slot = this.slot.getBoundingClientRect();
    const hasArea = Math.min(slot.right, right) > Math.max(slot.left, left)
      && Math.min(slot.bottom, bottom) > Math.max(slot.top, top);
    const floating = width > 0 && height > 0 && !hasArea;
    const modalOpen = doc.querySelector('dialog:modal') !== null;

    if (floating) {
      const side = Math.min(width, height);
      this.availableX = width - side;
      this.availableY = height - side;
      this.viewport.style.setProperty('--visual-right', `${Math.max(0, root.clientWidth - right) + this.availableX * (1 - this.horizontal)}px`);
      this.viewport.style.setProperty('--visual-bottom', `${Math.max(0, root.clientHeight - bottom) + this.availableY * (1 - this.vertical)}px`);
      this.viewport.style.setProperty('--visual-width', `${width}px`);
      this.viewport.style.setProperty('--visual-height', `${height}px`);
    }
    if (floating !== this.floating || (modalOpen && !this.modalOpen)) this.cancelSceneInteraction();
    this.floating = floating;
    this.modalOpen = modalOpen;
    this.viewport.toggleAttribute('data-floating', floating);
  }

  dispose(): void {
    this.events.abort();
    this.cancelFrame();
    this.intersection.disconnect();
    this.dialogState.disconnect();
    this.viewport.removeAttribute('data-floating');
    for (const property of ['--visual-right', '--visual-bottom', '--visual-width', '--visual-height']) {
      this.viewport.style.removeProperty(property);
    }
  }
}
