import type { PanelAppearance } from './appearance';

type Point = { x: number; y: number };

type MoveBinding = {
  element: HTMLElement;
  key: string;
};

function positions(appearance: PanelAppearance): Record<string, Point> {
  return appearance.textPositions ?? {};
}

export function applyTextPositions(
  container: HTMLElement,
  bindings: MoveBinding[],
  appearance: PanelAppearance,
): void {
  const map = positions(appearance);
  for (const binding of bindings) {
    const point = map[binding.key];
    if (!point) {
      binding.element.style.translate = '';
      continue;
    }
    const x = (container.clientWidth * point.x) / 100;
    const y = (container.clientHeight * point.y) / 100;
    binding.element.style.translate = `${x}px ${y}px`;
  }
}

export function enableTextMove(container: HTMLElement, bindings: MoveBinding[]): () => void {
  container.classList.add('move-enabled');
  const cleanups: Array<() => void> = [];

  for (const binding of bindings) {
    const element = binding.element;
    element.classList.add('text-movable');
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseX = 0;
    let baseY = 0;

    const pointFromStyle = (): Point => {
      const [x = '0', y = '0'] = element.style.translate.split(' ').filter(Boolean);
      return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
    };

    const down = (event: PointerEvent) => {
      if (!container.classList.contains('move-enabled')) return;
      dragging = true;
      startX = event.clientX;
      startY = event.clientY;
      const base = pointFromStyle();
      baseX = base.x;
      baseY = base.y;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // synthetic event
      }
      event.preventDefault();
      event.stopPropagation();
    };

    const move = (event: PointerEvent) => {
      if (!dragging) return;
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const scaleX = width / Math.max(1, rect.width);
      const scaleY = height / Math.max(1, rect.height);
      const dx = (event.clientX - startX) * scaleX;
      const dy = (event.clientY - startY) * scaleY;
      const px = baseX + dx;
      const py = baseY + dy;
      element.style.translate = `${px}px ${py}px`;
      window.parent?.postMessage(
        {
          type: 'preview-text-position',
          element: binding.key,
          x: (px / width) * 100,
          y: (py / height) * 100,
        },
        '*',
      );
    };

    const up = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
      } catch {
        // synthetic event
      }
    };

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    cleanups.push(() => {
      element.classList.remove('text-movable');
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
    });
  }

  return () => {
    container.classList.remove('move-enabled');
    for (const cleanup of cleanups) cleanup();
  };
}

export function resetTextPositions(
  container: HTMLElement,
  bindings: MoveBinding[],
): void {
  for (const binding of bindings) {
    binding.element.style.translate = '';
  }
  window.parent?.postMessage({ type: 'preview-text-reset' }, '*');
}

export function clearTextPositions(bindings: MoveBinding[]): void {
  for (const binding of bindings) {
    binding.element.style.translate = '';
  }
}
