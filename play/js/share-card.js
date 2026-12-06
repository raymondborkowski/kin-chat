// Sharing a finished game as a picture, like the iPhone's share cards (Kin/DailyShare.swift): one family look
// (dark, warm, the game's own tint), the result as marks and tiles, never an answer, and "Kin-Chat · Daily" with
// the group's code. Drawn on a <canvas> into a PNG, then shared with the text and an invite link
// (Web Share with files), or the text alone where pictures can't be shared, or copied with the picture saved.
//
// A card is described, then drawn: { name, kicker, number, tint, subtitle?, glow?, title?, big?, blocks, footer? }
//   big     '+5', or { value: '3', label: 'guesses', size: 44 } (the top-right corner)
//   blocks  panel(...), pill(...), line(...), or any { height, draw(ctx, x, y, width) }, top to bottom
//   code    the group code on the card (the current group's by default; null for none)
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { state } from './state.js';
import { Icon } from './ui.js';

const WIDTH = 360, PAD = 30, GAP = 22, SCALE = 2;
const INK = '#211A17', CREAM = '#FFF5E8';
const ROUNDED = 'ui-rounded, "SF Pro Rounded", "Google Sans", Roboto, system-ui, sans-serif';
export const font = (size, weight = 800) => `${weight} ${size}px ${ROUNDED}`;

// The iPhone's colors (Theme.accent, GroupsPalette, TrioMark, …), for cards on the dark background.
export const COLORS = {
  accent: '#D96046', honey: '#FAC954', sage: '#99C980', apricot: '#F7996E', plum: '#C29EDB',
  hit: '#52A866', near: '#E3B033', miss: '#5C6069', right: '#4DB86B', wrong: '#EB5C54', gray: '#636366',
};

/** The invite every shared result ends with (Pitch.playWithUs). */
export const inviteLink = (code) => `https://raymondborkowski.github.io/kin-chat/join.html?code=${encodeURIComponent(code)}`;
export const withInvite = (text, code = state.family?.join_code) => (code ? `${text}\n\nPlay with us: ${inviteLink(code)}` : text);

/** rgba() from '#rrggbb' or 'rgb(r g b)'. */
export function alpha(color, a) {
  const hex = color.match(/^#(..)(..)(..)$/);
  const [r, g, b] = hex ? hex.slice(1).map((h) => parseInt(h, 16)) : color.match(/\d+/g).map(Number);
  return `rgba(${r},${g},${b},${a})`;
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

function text(ctx, value, x, y, { size, weight = 800, color = CREAM, align = 'left', opacity = 1, tracking = 0 }) {
  ctx.save();
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.globalAlpha *= opacity;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking}px`;
  ctx.fillText(value, x, y);
  ctx.restore();
}

/** A small symbol: check, x, star, lens; anything else is drawn as text (an emoji). */
export function symbol(ctx, name, cx, cy, size, color = CREAM) {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = size * 0.18;
  ctx.lineCap = ctx.lineJoin = 'round';
  const s = size / 2;
  ctx.beginPath();
  if (name === 'check') { ctx.moveTo(cx - s * 0.8, cy); ctx.lineTo(cx - s * 0.2, cy + s * 0.6); ctx.lineTo(cx + s * 0.85, cy - s * 0.6); ctx.stroke(); }
  else if (name === 'x') { ctx.moveTo(cx - s * 0.6, cy - s * 0.6); ctx.lineTo(cx + s * 0.6, cy + s * 0.6); ctx.moveTo(cx + s * 0.6, cy - s * 0.6); ctx.lineTo(cx - s * 0.6, cy + s * 0.6); ctx.stroke(); }
  else if (name === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? s * 0.45 : s, a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    ctx.closePath(); ctx.fill();
  } else if (name === 'lens') {
    ctx.lineWidth = size * 0.14;
    ctx.arc(cx - s * 0.15, cy - s * 0.15, s * 0.5, 0, Math.PI * 2);
    ctx.moveTo(cx + s * 0.22, cy + s * 0.22); ctx.lineTo(cx + s * 0.75, cy + s * 0.75); ctx.stroke();
  } else {
    ctx.font = `${size}px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, cx, cy + size * 0.05);
  }
  ctx.restore();
}

/** A tile in the cards' style: the color with a soft shine on top and a glow beneath. */
export function tile(ctx, x, y, w, h, r, color, { glow = true } = {}) {
  ctx.save();
  // Shadows ignore the context's scale, so they're given in the canvas's own pixels.
  if (glow) { ctx.shadowColor = alpha(color, 0.4); ctx.shadowBlur = 6 * SCALE; ctx.shadowOffsetY = 3 * SCALE; }
  rounded(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  const shine = ctx.createLinearGradient(0, y, 0, y + h / 2);
  shine.addColorStop(0, 'rgba(255,255,255,.25)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  rounded(ctx, x, y, w, h, r);
  ctx.fillStyle = shine;
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------
// Blocks

/** The soft panel the marks sit on; `inner` is a block drawn centered inside it. */
export const panel = (inner, pad = 16) => ({
  height: inner.height + pad * 2,
  draw(ctx, x, y, w) {
    rounded(ctx, x, y, w, inner.height + pad * 2, 22);
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fill();
    inner.draw(ctx, x + pad, y + pad, w - pad * 2);
  },
});

/** Rows of tiles, centered: each cell { color, icon?, label? } (label: a caption on the row's left). */
export function tiles(rows, { size = 44, height = size, radius = 11, gap = 7, shape = 'square', label = 0 } = {}) {
  return {
    height: rows.length * height + (rows.length - 1) * gap,
    draw(ctx, x, y, w) {
      rows.forEach((row, i) => {
        const cells = row.cells || row;
        const lead = row.label != null ? label + gap : 0;
        const natural = cells.length * size + (cells.length - 1) * gap;
        const k = Math.min(1, (w - lead) / natural); // a long row shrinks to fit rather than run off the card
        const [sz, ht, gp] = [size * k, height * k, gap * k];
        let cx = x + (w - lead - natural * k) / 2;
        const cy = y + i * (height + gap) + (height - ht) / 2;
        if (row.label != null) { text(ctx, row.label, cx, cy + ht / 2 + 4, { size: 12, weight: 700, opacity: 0.6 }); cx += lead; }
        for (const c of cells) {
          tile(ctx, cx, cy, sz, ht, shape === 'circle' ? sz / 2 : radius * k, c.color, { glow: c.glow !== false });
          if (c.icon) symbol(ctx, c.icon, cx + sz / 2, cy + ht / 2, (c.iconSize || Math.min(size, height) * 0.42) * k, c.iconColor || CREAM);
          cx += sz + gp;
        }
      });
    },
  };
}

/** A rounded pill: points, a streak, a crown. */
export const pill = (label, icon, tint) => ({
  height: 34,
  draw(ctx, x, y, w) {
    ctx.save();
    ctx.font = font(15, 700);
    const width = ctx.measureText(label).width + (icon ? 22 : 0) + 26;
    ctx.restore();
    const left = x + (w - width) / 2;
    rounded(ctx, left, y, width, 34, 17);
    ctx.fillStyle = alpha(tint, 0.22);
    ctx.fill();
    ctx.strokeStyle = alpha(tint, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (icon) symbol(ctx, icon, left + 13 + 7, y + 17, 14, icon.length > 2 ? CREAM : tint);
    text(ctx, label, left + 13 + (icon ? 22 : 0), y + 22.5, { size: 15, weight: 700 });
  },
});

/** A line of big text, centered. */
export const line = (value, size = 22) => ({
  height: Math.round(size * 1.2),
  draw(ctx, x, y, w) { text(ctx, value, x + w / 2, y + size * 0.95, { size, align: 'center' }); },
});

/** Two blocks side by side, spaced: [block, block] with a gap. */
export const row = (blocks, gap = 10) => ({
  height: Math.max(...blocks.map((b) => b.height)),
  draw(ctx, x, y, w) {
    const each = (w - gap * (blocks.length - 1)) / blocks.length;
    blocks.forEach((b, i) => b.draw(ctx, x + i * (each + gap), y, each));
  },
});

// ---------------------------------------------------------------------------------------------
// The card

function header(card) {
  const sub = card.subtitle ? 22 : 0;
  const big = typeof card.big === 'string' ? { value: card.big, size: 52 } : card.big;
  return {
    height: Math.max(16 + 2 + 40 + sub, big ? big.size * 1.05 + (big.label ? 20 : 0) : 0),
    draw(ctx, x, y, w) {
      text(ctx, card.kicker, x, y + 13, { size: 13, color: card.tint, tracking: 1.6 });
      text(ctx, card.title || `No. ${card.number}`, x, y + 18 + 34, { size: 34 });
      if (card.subtitle) text(ctx, card.subtitle, x, y + 58 + 17, { size: 15, weight: 600, opacity: 0.7 });
      if (!big) return;
      text(ctx, big.value, x + w, y + big.size * 0.9, { size: big.size, align: 'right' });
      if (big.label) text(ctx, big.label, x + w, y + big.size * 0.9 + 20, { size: 15, weight: 600, opacity: 0.7, align: 'right' });
    },
  };
}

function footer(card, code) {
  return {
    height: 18 + (code ? 23 : 0),
    draw(ctx, x, y, w) {
      text(ctx, card.footer || 'Kin-Chat · Daily', x + w / 2, y + 14, { size: 14, weight: 700, opacity: 0.6, align: 'center' });
      if (!code) return;
      const lead = 'Join us with code ';
      const mono = '800 13px ui-monospace, Menlo, "Roboto Mono", monospace';
      // Measure and draw in one state, with no letter spacing left over from the kicker.
      ctx.save();
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = font(13, 600);
      const a = ctx.measureText(lead).width;
      ctx.font = mono;
      const b = ctx.measureText(code).width;
      const left = x + (w - a - b) / 2;
      ctx.font = font(13, 600);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = CREAM;
      ctx.fillText(lead, left, y + 18 + 18);
      ctx.globalAlpha = 1;
      ctx.font = mono;
      ctx.fillStyle = COLORS.accent;
      ctx.fillText(code, left + a, y + 18 + 18);
      ctx.restore();
    },
  };
}

/** The card drawn on a canvas, 3x for a crisp picture in Messages. */
export async function drawCard(card) {
  const code = card.code !== undefined ? card.code : state.family?.join_code;
  await document.fonts?.ready;
  const parts = [header(card), ...card.blocks, footer(card, code)];
  const height = PAD * 2 + parts.reduce((sum, p) => sum + p.height, 0) + GAP * (parts.length - 1);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = Math.ceil(height * SCALE);
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  // The dark warm card and its two glows: the game's tint top right, a softer one bottom left.
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, WIDTH, height);
  const glow = (cx, cy, r, color, a) => {
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
    g.addColorStop(0, alpha(color, a));
    g.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, height);
  };
  glow(WIDTH, 0, 320, card.tint, 0.55);
  glow(0, height, 300, card.glow || COLORS.accent, 0.28);
  let y = PAD;
  for (const p of parts) { p.draw(ctx, PAD, y, WIDTH - PAD * 2); y += p.height + GAP; }
  return canvas;
}

/** The card as a PNG file to share. */
export async function cardFile(card) {
  const canvas = await drawCard(card);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No picture');
  return new File([blob], `${card.name || 'kin-chat'}.png`, { type: 'image/png' });
}

function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** The picture with the text and invite; the text alone where pictures can't go; else copy, and save the picture. */
export async function shareResult({ text: message, file, toast, title }) {
  const full = withInvite(message);
  try {
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: full, title }); return; }
    if (navigator.share) { await navigator.share({ text: full, title }); return; }
    await navigator.clipboard.writeText(full);
    if (file) download(file);
    toast?.(file ? 'Copied, and the picture is saved' : 'Copied to clipboard');
  } catch (e) {
    if (e?.name !== 'AbortError') toast?.("Couldn't share");
  }
}

/** Share: draws the card as soon as the result shows, so a tap shares at once (Safari wants the share right
    in the tap). `card` is a function, so nothing is worked out until it's needed. */
export function ShareButton({ text: message, card, toast, title, label = 'Share', className = 'btn filled wide' }) {
  const [file, setFile] = useState(null);
  const pending = useRef(null);
  useEffect(() => {
    let live = true;
    pending.current = cardFile(card()).then((f) => { if (live) setFile(f); return f; }, (e) => { console.warn('Share card', e); return null; });
    return () => { live = false; };
  }, [message]);
  const share = async () => shareResult({ text: message, file: file || await pending.current, toast, title });
  if (className.includes('glass-circle')) {
    return html`<button class=${className} onClick=${share} aria-label=${label}><${Icon} name="shareUp" size=${22} /><span class="sr-only">${label}</span></button>`;
  }
  return html`<button class=${className} onClick=${share}>
    <${Icon} name="share" size=${20} /> ${label}</button>`;
}
