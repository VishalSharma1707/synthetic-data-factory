import { HEADER, Mark, ROW, Slab, SLAB_WIDTH } from './model-graph';

/** The same shapes as in the legend, drawn in a box of 24 by 24. */
const SHAPES: Record<Mark, { path: string; fill: string; ink: string }> = {
  key: {
    path: 'M8.5 16a4.5 4.5 0 1 1 4.2-6.2H21v3.4h-2.2v2.6h-3.3v-2.6h-2.8A4.5 4.5 0 0 1 8.5 16Zm0-4.5v.1',
    fill: '#0b3bff',
    ink: '#ffffff',
  },
  link: {
    path: 'M10 13.8a4 4 0 0 0 5.8.2l3-3a4 4 0 0 0-5.7-5.7L12 6.4M14 10.2a4 4 0 0 0-5.8-.2l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1',
    fill: '#c3d0ff',
    ink: '#00104d',
  },
  personal: {
    path: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5',
    fill: '#8b2cf5',
    ink: '#ffffff',
  },
};
const FONT = "'Public Sans Variable', 'Segoe UI', system-ui, sans-serif";

function fit(pen: CanvasRenderingContext2D, text: string, width: number): string {
  if (pen.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 1 && pen.measureText(text.slice(0, end) + '…').width > width) end--;
  return text.slice(0, end) + '…';
}

/** Draws the front of a slab. All sizes are in scene units; `scale` is pixels per unit. */
export function drawFace(slab: Slab, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SLAB_WIDTH * scale);
  canvas.height = Math.round(slab.height * scale);
  const pen = canvas.getContext('2d')!;
  pen.scale(scale, scale);
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, SLAB_WIDTH, slab.height);
  const shade = pen.createLinearGradient(0, 0, SLAB_WIDTH, HEADER);
  shade.addColorStop(0, '#1a3fc4');
  shade.addColorStop(1, '#0b1f7a');
  pen.fillStyle = shade;
  pen.fillRect(0, 0, SLAB_WIDTH, HEADER);

  const left = 0.16;
  const room = SLAB_WIDTH - 2 * left;
  pen.textBaseline = 'middle';
  pen.fillStyle = '#ffffff';
  // A long name gets smaller letters before it is cut short.
  for (let size = 0.31; size > 0.2; size -= 0.02) {
    pen.font = `700 ${size}px ${FONT}`;
    if (pen.measureText(slab.name).width <= room) break;
  }
  pen.fillText(fit(pen, slab.name, room), left, 0.32);
  pen.fillStyle = '#e4eaff';
  pen.font = `500 0.185px ${FONT}`;
  const count = (n: number, word: string) =>
    `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
  const facts = [count(slab.columnCount, 'column')];
  if (slab.rowCount !== null) facts.unshift(count(slab.rowCount, 'row'));
  pen.fillText(facts.join(', '), left, 0.61);

  slab.rows.forEach((row, i) => {
    const top = HEADER + i * ROW;
    const middle = top + ROW / 2 + 0.01;
    if (row.marks.length) {
      pen.fillStyle = row.marks.includes('personal') ? '#f6f0ff' : '#f2f5ff';
      pen.fillRect(0, top, SLAB_WIDTH, ROW);
    }
    if (i) {
      pen.fillStyle = '#e1e5f0';
      pen.fillRect(left, top, room, 0.01);
    }
    let x = left;
    for (const mark of row.marks) {
      drawMark(pen, mark, x, middle - 0.14, 0.28);
      x += 0.33;
    }
    x = Math.max(x, left + 0.33) + 0.05;
    pen.fillStyle = '#0d1535';
    pen.font = `${row.marks.length ? 700 : 650} 0.235px ${FONT}`;
    const space = SLAB_WIDTH - left - x;
    const name = fit(pen, row.name, space);
    pen.fillText(name, x, middle);
    const used = pen.measureText(name).width;
    // The name matters more: its type is left out when both do not fit.
    pen.fillStyle = '#3b4464';
    pen.font = `650 0.2px ${FONT}`;
    const type = pen.measureText(row.type).width;
    if (used + type + 0.06 <= space) pen.fillText(row.type, SLAB_WIDTH - left - type, middle);
  });
  if (slab.more) {
    pen.fillStyle = '#4c5576';
    pen.font = `600 0.2px ${FONT}`;
    const middle = HEADER + (slab.rows.length + 0.5) * ROW;
    pen.fillText(`and ${slab.more} more`, left + 0.38, middle);
  }
  return canvas;
}

function drawMark(pen: CanvasRenderingContext2D, mark: Mark, x: number, y: number, size: number) {
  const { path, fill, ink } = SHAPES[mark];
  pen.fillStyle = fill;
  pen.beginPath();
  pen.roundRect(x, y, size, size, size * 0.28);
  pen.fill();
  pen.save();
  pen.translate(x + size * 0.15, y + size * 0.15);
  pen.scale((size * 0.7) / 24, (size * 0.7) / 24);
  pen.strokeStyle = ink;
  pen.lineWidth = 2.6;
  pen.lineCap = pen.lineJoin = 'round';
  pen.stroke(new Path2D(path));
  pen.restore();
}
