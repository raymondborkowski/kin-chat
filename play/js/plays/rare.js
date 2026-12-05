// Placeholder until this game shows its play: the result's own grid or summary.
import { html } from '../../vendor/preact-htm.js';
import { MiniGrid } from '../ui.js';

export default function Play({ row }) {
  if (row.grid) return html`<${MiniGrid} grid=${row.grid} size=${16} />`;
  return html`<p class="play-fallback">${row.detail}</p>`;
}
