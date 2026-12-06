// This week's standings as a picture (Kin/LeagueShare.swift): the top five, the first three on a podium, in the
// share cards' dark warm look, with the same standings as text for chats that drop the picture.
import { html } from '../vendor/preact-htm.js';
import { firstName, dayDate, weekStart, addDays } from './core.js';
import { state, person } from './state.js';
import { useToast } from './ui.js';
import { ShareButton, panel, font, alpha, COLORS } from './share-card.js';

const MEDALS = ['#F5B829', '#9EA8B8', '#C7804D']; // LeagueMedal.color: gold, silver, bronze
const ORDINALS = ['1st', '2nd', '3rd'];
const CREAM = '#FFF5E8';

/** A friend's first name; mine too, not "You", since the picture leaves the app. */
const nameOf = (id) => firstName(person(id)?.name || 'Someone');

function avatar(ctx, id, cx, cy, size, ring) {
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  ctx.fill();
  if (ring) { ctx.strokeStyle = ring; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, size / 2 + 1.5, 0, Math.PI * 2); ctx.stroke(); }
  ctx.font = `${size * 0.55}px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = CREAM; // opaque, or the emoji comes out as faint as the circle behind it
  ctx.fillText(person(id)?.emoji || '🙂', cx, cy + size * 0.03);
}

function label(ctx, value, x, y, size, weight, opacity = 1, align = 'center') {
  ctx.save();
  ctx.font = font(size, weight);
  ctx.fillStyle = CREAM;
  ctx.globalAlpha = opacity;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
  ctx.restore();
}

/** The first three on pedestals, second on the left, first in the middle (taller), third on the right. */
const podium = (rows) => ({
  height: 260,
  draw(ctx, x, y, w) {
    const order = rows.length === 1 ? [null, 0, null] : rows.length === 2 ? [1, 0, null] : [1, 0, 2];
    const each = (w - 20) / 3, bottom = y + 260;
    order.forEach((i, slot) => {
      if (i == null) return;
      const row = rows[i], medal = MEDALS[Math.min(row.rank, 3) - 1], cx = x + slot * (each + 10) + each / 2;
      const block = row.rank === 1 ? 96 : row.rank === 2 ? 70 : 52, size = row.rank === 1 ? 60 : 48;
      const top = bottom - block;
      const g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, alpha(medal, 0.85));
      g.addColorStop(1, alpha(medal, 0.25));
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - each / 2, top, each, block, [14, 14, 4, 4]) : ctx.rect(cx - each / 2, top, each, block);
      ctx.fillStyle = g;
      ctx.fill();
      label(ctx, ORDINALS[Math.min(row.rank, 3) - 1], cx, top + 28, 20, 800);
      label(ctx, `${row.points} pts`, cx, top - 8, 14, 800, 0.8);
      label(ctx, nameOf(row.person_id), cx, top - 28, 15, 700);
      const ay = top - 46 - size / 2;
      avatar(ctx, row.person_id, cx, ay, size, medal);
      if (row.rank === 1) {
        ctx.save();
        ctx.translate(cx, ay - size / 2 - 6);
        ctx.rotate(-0.14);
        ctx.font = '22px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = CREAM;
        ctx.fillText('👑', 0, 0);
        ctx.restore();
      }
    });
  },
});

/** Fourth and fifth: rank, face, name and points. */
const rest = (rows) => ({
  height: rows.length * 34 + (rows.length - 1) * 8,
  draw(ctx, x, y, w) {
    rows.forEach((row, i) => {
      const cy = y + i * 42 + 17;
      label(ctx, String(row.rank), x + 11, cy + 6, 17, 800, 0.6);
      avatar(ctx, row.person_id, x + 22 + 12 + 17, cy, 34);
      label(ctx, nameOf(row.person_id), x + 22 + 12 + 34 + 12, cy + 6, 17, 600, 1, 'left');
      label(ctx, 'pts', x + w, cy + 6, 12, 700, 0.6, 'right');
      ctx.save();
      ctx.font = font(12, 700);
      const pts = ctx.measureText('pts').width;
      ctx.restore();
      label(ctx, String(row.points), x + w - pts - 4, cy + 7, 20, 800, 1, 'right');
    });
  },
});

const span = (today) => {
  const start = weekStart(today);
  const fmt = (k) => dayDate(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(addDays(start, 6))}`;
};

export const leagueCard = (rows, today) => ({
  name: `league-${weekStart(today)}`, kicker: 'THE LEAGUE · ALL GAMES', title: 'This week', subtitle: span(today),
  tint: COLORS.accent, glow: MEDALS[0], footer: 'Kin-Chat · The League', code: null,
  blocks: [podium(rows.slice(0, 3)), ...(rows.length > 3 ? [panel(rest(rows.slice(3, 5)), 14)] : [])],
});

export const leagueText = (rows) => {
  const medals = ['🥇', '🥈', '🥉'];
  const lines = rows.slice(0, 5).map((r) => `${r.rank <= 3 ? medals[r.rank - 1] : `${r.rank}.`} ${nameOf(r.person_id)} · ${r.points} pts`);
  return ['This week in the League · All games', '', ...lines, '', 'Kin-Chat · The League'].join('\n');
};

/** The League's Share: this week's top five as a picture, with the standings as text. */
export function LeagueShare({ rows, circle = false }) {
  const [toastView, toast] = useToast();
  if (!rows.length) return null;
  return html`<div class="league-share">
    <${ShareButton} text=${leagueText(rows)} card=${() => leagueCard(rows, state.today)} toast=${toast}
      title="This week in the League" label="Share this week" className=${circle ? 'glass-circle accent' : 'btn outlined wide'} />
    ${toastView}
  </div>`;
}
