export const isChartPoint = (p) => p.x != null && Number.isFinite(+p.x) && Number.isFinite(p.y);

// A single x-coordinate owns a tooltip. Each series contributes only values
// observed at that instant, so a missing point never borrows a neighbor.
export function timeline(tracks) {
  const byTime = new Map();
  for (const track of tracks) {
    for (const point of track.pts) {
      if (!isChartPoint(point)) continue;
      const time = +point.x;
      if (!byTime.has(time)) byTime.set(time, { time, values: [] });
      byTime.get(time).values.push({ track, point });
    }
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function cursorIndex(key, current, last) {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, current - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(last, current + 1);
    case 'PageDown':
      return Math.max(0, current - 10);
    case 'PageUp':
      return Math.min(last, current + 10);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}

// One tab stop per chart. A tap leaves values visible until blur or Escape.
// Browser-generated clicks work for touch without claiming vertical scrolling.
export function chartCursor(svg, options) {
  const { last, describe, show, hide, pick } = options;
  let index = last;
  function choose(next, y) {
    if (next == null) return hide();
    index = next;
    const lines = describe(index);
    svg.attr('aria-valuenow', index).attr('aria-valuetext', lines.join('. '));
    show(index, lines, y);
  }
  svg
    .attr('role', 'slider')
    .attr('tabindex', 0)
    .attr('aria-valuemin', 0)
    .attr('aria-valuemax', last)
    .attr('aria-valuenow', index)
    .attr('aria-valuetext', describe(index).join('. '))
    .attr('aria-description', 'Use arrow keys to inspect values, Home or End to jump, Escape to dismiss.')
    .on('focus.cursor', () => choose(index))
    .on('blur.cursor', hide)
    .on('keydown.cursor', (event) => {
      if (event.key === 'Escape') return hide();
      const next = cursorIndex(event.key, index, last);
      if (next == null) return;
      event.preventDefault();
      choose(next);
    })
    .on('pointerleave.cursor', (event) => {
      if (event.pointerType !== 'touch') hide();
    })
    .on('pointermove.cursor click.cursor', (event) => {
      if (event.type === 'pointermove' && event.pointerType === 'touch') return;
      if (event.type === 'click') svg.node().focus({ preventScroll: true });
      const [px, py] = d3.pointer(event, svg.node());
      choose(pick(px), py);
    });
}
