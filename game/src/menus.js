// menus.js — the paperwork screens over the live archipelago: the title
// with its route map, the mission board (all 30 sorties, the hangar of six
// aircraft, achievements and the local leaderboard), the help card, the
// pause card and the debrief that stamps every completed delivery.

import { MISSIONS, AIRCRAFT, ACHIEVEMENTS, DIFFICULTIES, KIND_LABEL, islandById } from './world.js';
import { panel, label, formatClock, CREAM, BRASS, INK } from './hud.js';
import { clamp } from './physics.js';

export function drawTitleScreen(ctx, w, h, game) {
  ctx.fillStyle = 'rgba(8,16,30,0.38)';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  label(ctx, '✉  ARCHIPELAGO', cx, h * 0.16, 64, '#fff6dd');
  label(ctx, 'MAIL RUNNER', cx, h * 0.16 + 66, 64, '#ffc93c');
  label(ctx, 'Thirty mail sorties across twelve islands — rings, storm post, night express, cargo drops and greased landings.', cx, h * 0.16 + 116, 18, CREAM, 'center', '600');
  const items = [
    ['▶  FLY THE NEXT MISSION', game.nextMissionName()],
    ['▦  MISSION BOARD & HANGAR', '30 missions · 6 aircraft · 16 achievements'],
    ['✈  FREE FLIGHT', 'pick your weather, land anywhere'],
    ['?  HOW TO FLY', 'controls, landing grades, scoring'],
  ];
  items.forEach(([title, sub], i) => {
    const y = h * 0.47 + i * 74;
    const selected = game.menuIndex === i;
    panel(ctx, cx - 330, y - 30, 660, 62, 16);
    if (selected) {
      ctx.strokeStyle = '#ffc93c';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(cx - 330, y - 30, 660, 62, 16); ctx.stroke();
    }
    label(ctx, title, cx - 300, y - 8, 22, selected ? '#ffc93c' : CREAM, 'left');
    label(ctx, sub, cx - 300, y + 17, 14.5, 'rgba(246,236,215,0.8)', 'left', '500');
  });
  label(ctx, `Pilot log: ${game.save.completed.length}/30 missions · ${game.save.stamps} stamps · best score ${game.save.bestScore} · difficulty ${DIFFICULTIES[game.difficulty].name} (←/→)`, cx, h - 64, 15, CREAM, 'center', '600');
  label(ctx, '↑↓ choose · Enter select · mouse works too · M mute', cx, h - 36, 13.5, 'rgba(246,236,215,0.75)', 'center', '500');
}

export function drawMissionBoard(ctx, w, h, game) {
  ctx.fillStyle = 'rgba(8,16,30,0.72)';
  ctx.fillRect(0, 0, w, h);
  label(ctx, 'MISSION BOARD', 44, 46, 34, '#ffc93c', 'left');
  label(ctx, 'Enter flies the highlighted sortie · Esc back · Tab switches hangar', 44, 78, 14.5, CREAM, 'left', '500');
  // Two columns of fifteen missions with completion stamps.
  const colW = Math.min(428, w * 0.335);
  MISSIONS.forEach((m, i) => {
    const col = Math.floor(i / 15), row = i % 15;
    const x = 44 + col * (colW + 22);
    const y = 112 + row * 38;
    const selected = game.boardIndex === i && game.boardFocus === 'missions';
    const done = game.save.completed.includes(m.id);
    const best = game.save.bestTimes[m.id];
    if (selected) {
      ctx.fillStyle = 'rgba(255,201,60,0.18)';
      ctx.strokeStyle = '#ffc93c';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - 8, y - 16, colW, 34, 9); ctx.fill(); ctx.stroke();
    }
    label(ctx, done ? '★' : '☆', x + 4, y + 1, 17, done ? '#ffc93c' : 'rgba(246,236,215,0.5)', 'left');
    label(ctx, `${String(i + 1).padStart(2, '0')} ${m.name}`, x + 30, y + 1, 15.5, selected ? '#fff6dd' : CREAM, 'left', '700');
    label(ctx, `${KIND_LABEL[m.kind]} · ${islandById(m.from).name} → ${islandById(m.to).name}${best ? ' · ' + formatClock(best) : ''}`, x + 30, y + 17, 11.5, 'rgba(246,236,215,0.66)', 'left', '500');
    label(ctx, `${m.reward}★`, x + colW - 16, y + 1, 13.5, BRASS, 'right');
  });
  // Hangar column: six aircraft, locked ones show their stamp price.
  const hx = 44 + 2 * (colW + 22) + 6;
  const hw = w - hx - 36;
  if (hw > 240) {
    label(ctx, 'HANGAR', hx, 112, 22, '#ffc93c', 'left');
    AIRCRAFT.forEach((plane, i) => {
      const y = 146 + i * 62;
      const unlocked = game.save.stamps >= plane.stamps;
      const selected = game.boardFocus === 'hangar' && game.hangarIndex === i;
      const current = game.plane.id === plane.id;
      panel(ctx, hx, y - 26, hw, 54, 12);
      if (selected || current) {
        ctx.strokeStyle = current ? '#57c785' : '#ffc93c';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.roundRect(hx, y - 26, hw, 54, 12); ctx.stroke();
      }
      ctx.fillStyle = plane.paint;
      ctx.beginPath(); ctx.roundRect(hx + 12, y - 13, 44, 26, 7); ctx.fill();
      ctx.fillStyle = plane.accent;
      ctx.fillRect(hx + 12, y + 5, 44, 6);
      label(ctx, plane.name, hx + 68, y - 9, 16.5, unlocked ? CREAM : 'rgba(246,236,215,0.45)', 'left');
      label(ctx, unlocked
        ? `${plane.kind} · ${Math.round(plane.topSpeed * 1.944)} kt · ${plane.cargoKg} kg${current ? ' · SELECTED' : ''}`
        : `🔒 needs ${plane.stamps} stamps (you have ${game.save.stamps})`,
        hx + 68, y + 12, 12.5, 'rgba(246,236,215,0.72)', 'left', '500');
    });
    const ay = 146 + 6 * 62 + 16;
    label(ctx, `ACHIEVEMENTS ${game.save.achievements.length}/${ACHIEVEMENTS.length}`, hx, ay, 18, '#ffc93c', 'left');
    ACHIEVEMENTS.slice(0, 8).forEach((a, i) => {
      const got = game.save.achievements.includes(a.id);
      label(ctx, `${got ? '🏅' : '·'} ${a.name}`, hx + (i % 2) * (hw / 2), ay + 30 + Math.floor(i / 2) * 24, 13, got ? CREAM : 'rgba(246,236,215,0.45)', 'left', '600');
    });
    const ly = ay + 30 + 4 * 24 + 18;
    label(ctx, 'LOCAL LEADERBOARD', hx, ly, 18, '#ffc93c', 'left');
    const board = game.save.leaderboard.slice(0, 5);
    if (!board.length) label(ctx, 'No sorties logged yet — the sky is yours.', hx, ly + 28, 13, CREAM, 'left', '500');
    board.forEach((entry, i) => {
      label(ctx, `${i + 1}. ${entry.name} — ${entry.score}★ (${entry.mission})`, hx, ly + 28 + i * 23, 13.5, CREAM, 'left', '600');
    });
  }
}

export function drawHelpCard(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,16,30,0.66)';
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(880, w - 80), bh = Math.min(640, h - 80);
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 20);
  label(ctx, 'HOW TO FLY THE MAIL', w / 2, y + 44, 30, '#ffc93c');
  const rows = [
    ['W / S or Shift / Ctrl', 'throttle up / down'],
    ['↑ ↓ or mouse drag', 'pitch — climb and descend'],
    ['← → or A / D', 'bank and turn (rudder Q / E)'],
    ['F', 'flaps — slower, steeper approaches'],
    ['G', 'landing gear up / down'],
    ['B', 'wheel brakes on the ground'],
    ['Space', 'release cargo on a drop mission'],
    ['C', 'camera: chase → cockpit → orbit'],
    ['P / Esc', 'pause · M mute · H this card'],
  ];
  rows.forEach(([key, what], i) => {
    label(ctx, key, x + 70, y + 96 + i * 34, 16.5, '#9fe8dc', 'left');
    label(ctx, what, x + 380, y + 96 + i * 34, 16.5, CREAM, 'left', '500');
  });
  const tips = [
    'Take off: full throttle, release brakes (B), ease back at 70 kt.',
    'Land: flaps down, 60–75 kt, gentle sink, on the centreline — S grades pay bonus stamps.',
    'Cargo is heavy: a loaded plane stalls faster and climbs slower. Watch the fuel gauge.',
    'Wind pushes you off course — crab into it, and mind the fog bank and the Cinder storm.',
    'Gold ring is next. The compass bug and chart always point at your objective.',
  ];
  tips.forEach((tip, i) => {
    label(ctx, `• ${tip}`, x + 70, y + 96 + rows.length * 34 + 26 + i * 30, 15, 'rgba(246,236,215,0.9)', 'left', '500');
  });
  label(ctx, 'Esc or Enter to close', w / 2, y + bh - 30, 14, BRASS);
}

export function drawPauseCard(ctx, w, h, game) {
  ctx.fillStyle = 'rgba(8,16,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 260, h / 2 - 170, 520, 340, 20);
  label(ctx, 'PAUSED', w / 2, h / 2 - 118, 36, '#ffc93c');
  label(ctx, game.mission ? game.mission.name : 'Free flight', w / 2, h / 2 - 74, 17, CREAM, 'center', '600');
  const items = ['Resume flight', 'Restart sortie', 'Mission board', 'Title screen'];
  items.forEach((item, i) => {
    const y = h / 2 - 22 + i * 46;
    if (game.pauseIndex === i) {
      ctx.fillStyle = 'rgba(255,201,60,0.18)';
      ctx.beginPath(); ctx.roundRect(w / 2 - 200, y - 20, 400, 40, 10); ctx.fill();
    }
    label(ctx, item, w / 2, y, 19, game.pauseIndex === i ? '#ffc93c' : CREAM);
  });
}

export function drawDebrief(ctx, w, h, game) {
  const d = game.debrief;
  if (!d) return;
  ctx.fillStyle = 'rgba(8,16,30,0.5)';
  ctx.fillRect(0, 0, w, h);
  const bw = 620, bh = 470;
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 22);
  // The big rubber stamp, rotated like the postmaster means it.
  ctx.save();
  ctx.translate(w / 2 + 168, y + 96);
  ctx.rotate(-0.21);
  ctx.strokeStyle = d.success ? '#57c785' : '#ff6b5e';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(-118, -40, 236, 80, 12); ctx.stroke();
  label(ctx, d.success ? 'DELIVERED' : 'NOT DELIVERED', 0, -8, 30, d.success ? '#57c785' : '#ff6b5e');
  label(ctx, 'ARCHIPELAGO POST', 0, 20, 13, d.success ? '#57c785' : '#ff6b5e');
  ctx.restore();
  label(ctx, d.title, x + 44, y + 52, 27, '#ffc93c', 'left');
  label(ctx, d.subtitle, x + 44, y + 88, 15.5, CREAM, 'left', '600');
  d.lines.forEach((line, i) => {
    label(ctx, line[0], x + 44, y + 140 + i * 36, 16, 'rgba(246,236,215,0.8)', 'left', '600');
    label(ctx, line[1], x + bw - 44, y + 140 + i * 36, 17, CREAM, 'right');
  });
  const totalY = y + 140 + d.lines.length * 36 + 16;
  ctx.strokeStyle = 'rgba(217,164,65,0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x + 44, totalY - 18); ctx.lineTo(x + bw - 44, totalY - 18); ctx.stroke();
  label(ctx, 'SORTIE SCORE', x + 44, totalY + 8, 18, BRASS, 'left');
  label(ctx, `${d.score} ★`, x + bw - 44, totalY + 8, 26, '#ffc93c', 'right');
  if (d.newAchievements.length) {
    label(ctx, `🏅 ${d.newAchievements.join(' · ')}`, w / 2, totalY + 48, 15, '#9fe8dc');
  }
  label(ctx, 'Enter — next mission    Esc — mission board', w / 2, y + bh - 34, 15, CREAM, 'center', '600');
  void INK;
  void clamp;
}
