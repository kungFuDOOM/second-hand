/**
 * iOS Safari drops the WebGL context under memory pressure. Show a card and rebuild
 * instead of leaving a dead canvas.
 */
export function bindContextRecovery({ canvas, onLost, onRestored }) {
  if (!canvas) return () => {};
  const lost = (event) => {
    event.preventDefault();
    onLost?.();
  };
  const restored = () => onRestored?.();
  canvas.addEventListener('webglcontextlost', lost, false);
  canvas.addEventListener('webglcontextrestored', restored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', lost, false);
    canvas.removeEventListener('webglcontextrestored', restored, false);
  };
}
