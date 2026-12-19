// hud.js — the instruments and the paperwork: a lit panel of dials across
// the bottom (airspeed, artificial horizon, altimeter, heading, vertical
// speed, fuel, throttle), speed and altitude tapes, a compass ribbon, the
// mission card, a chart minimap, warnings, and the title / mission-board /
// debrief screens. Everything is drawn in the same brass-and-cream style so
// the panel looks flown, not pasted on.

import { ISLANDS, MISSIONS, AIRCRAFT, ACHIEVEMENTS, KIND_LABEL } from './world.js';
import { DEG, clamp, wrapDegrees, angleDelta } from './physics.js';

export const CREAM = '#f6ecd7';
export const BRASS = '#d9a441';
export const INK = '#17202e';

export function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(16,24,38,0.82)';
  ctx.strokeStyle = 'rgba(217,164,65,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill(); ctx.stroke();
}

export function label(ctx, text, x, y, size = 13, color = CREAM, align = 'center', weight = '700') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function cardinal(heading) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(wrapDegrees(heading) / 45) % 8];
}

// One round brass-rimmed dial with tick marks, a needle and a digital
// readout underneath — the workhorse of the instrument panel.
export function drawDial(ctx, cx, cy, r, value, min, max, title, unit, dangerFrom = null) {
  ctx.fillStyle = '#101826';
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(246,236,215,0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, 7); ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (i / 10) * (a1 - a0);
    const major = i % 5 === 0;
    ctx.strokeStyle = dangerFrom !== null && min + (i / 10) * (max - min) >= dangerFrom ? '#ff6b5e' : CREAM;
    ctx.lineWidth = major ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.lineTo(cx + Math.cos(a) * (r - (major ? 19 : 15)), cy + Math.sin(a) * (r - (major ? 19 : 15)));
    ctx.stroke();
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const na = a0 + t * (a1 - a0);
  ctx.strokeStyle = '#ffb03a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
  ctx.stroke();
  ctx.fillStyle = BRASS;
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fill();
  label(ctx, title, cx, cy + r * 0.52, 11, 'rgba(246,236,215,0.75)');
  label(ctx, `${Math.round(value)}${unit}`, cx, cy + r + 13, 15, CREAM);
}

// Artificial horizon: sky, sea-ground, pitch ladder, roll pointer and the
// fixed aircraft symbol the whole world moves behind.
export function drawHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll * DEG);
  const pitchPx = clamp(pitch, -30, 30) * r * 0.028;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const y = pitchPx - deg * r * 0.028;
    const half = deg % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath(); ctx.moveTo(-half, y); ctx.lineTo(half, y); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffb03a';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, 7); ctx.fill();
  const ra = (-90 - roll) * DEG;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ra) * (r - 3), cy + Math.sin(ra) * (r - 3));
  ctx.lineTo(cx + Math.cos(ra + 0.16) * (r - 14), cy + Math.sin(ra + 0.16) * (r - 14));
  ctx.lineTo(cx + Math.cos(ra - 0.16) * (r - 14), cy + Math.sin(ra - 0.16) * (r - 14));
  ctx.closePath(); ctx.fill();
  label(ctx, 'HORIZON', cx, cy + r + 13, 11, 'rgba(246,236,215,0.75)');
}

// Heading dial with the destination bug riding the rim.
export function drawHeadingDial(ctx, cx, cy, r, heading, targetBearing) {
  ctx.fillStyle = '#101826';
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.stroke();
  for (let deg = 0; deg < 360; deg += 30) {
    const a = (deg - heading - 90) * DEG;
    const major = deg % 90 === 0;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = major ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.lineTo(cx + Math.cos(a) * (r - (major ? 18 : 14)), cy + Math.sin(a) * (r - (major ? 18 : 14)));
    ctx.stroke();
    if (major) {
      label(ctx, cardinal(deg), cx + Math.cos(a) * (r - 29), cy + Math.sin(a) * (r - 29), 13, deg === 0 ? '#ff8a7a' : CREAM);
    }
  }
  if (targetBearing !== null && targetBearing !== undefined) {
    const a = (targetBearing - heading - 90) * DEG;
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.lineTo(cx + Math.cos(a + 0.14) * (r - 15), cy + Math.sin(a + 0.14) * (r - 15));
    ctx.lineTo(cx + Math.cos(a - 0.14) * (r - 15), cy + Math.sin(a - 0.14) * (r - 15));
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.52); ctx.lineTo(cx - 6, cy + r * 0.3); ctx.lineTo(cx + 6, cy + r * 0.3);
  ctx.closePath(); ctx.fill();
  label(ctx, `${String(Math.round(wrapDegrees(heading))).padStart(3, '0')}° ${cardinal(heading)}`, cx, cy + r + 13, 15, CREAM);
}

// Vertical bar gauge for throttle, fuel and damage.
export function drawBarGauge(ctx, x, y, w, h, frac, title, color, text) {
  panel(ctx, x - 6, y - 24, w + 12, h + 52, 10);
  label(ctx, title, x + w / 2, y - 12, 11, 'rgba(246,236,215,0.8)');
  ctx.fillStyle = '#0b1220';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();
  const fh = clamp(frac, 0, 1) * h;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y + h - fh, w, fh, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(246,236,215,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(x, y + (h / 4) * i); ctx.lineTo(x + w, y + (h / 4) * i); ctx.stroke();
  }
  label(ctx, text, x + w / 2, y + h + 14, 14, CREAM);
}

export function drawCompassRibbon(ctx, w, heading, targetBearing) {
  const cw = Math.min(520, w * 0.44), x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 44, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, cw - 8, 36, 9); ctx.clip();
  for (let deg = -90; deg <= 90; deg += 15) {
    const world = wrapDegrees(Math.round((heading + deg) / 15) * 15);
    const off = angleDelta(world, heading);
    const px = w / 2 + off * (cw / 130);
    const major = world % 45 === 0;
    ctx.strokeStyle = major ? CREAM : 'rgba(246,236,215,0.45)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(px, y + 26); ctx.lineTo(px, y + (major ? 12 : 18)); ctx.stroke();
    if (major) label(ctx, cardinal(world), px, y + 36, 12, world === 0 ? '#ff8a7a' : CREAM);
  }
  if (targetBearing !== null && targetBearing !== undefined) {
    const off = clamp(angleDelta(targetBearing, heading), -62, 62);
    const px = w / 2 + off * (cw / 130);
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    ctx.moveTo(px, y + 6); ctx.lineTo(px - 7, y + 16); ctx.lineTo(px + 7, y + 16);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath();
  ctx.moveTo(w / 2, y + 2); ctx.lineTo(w / 2 - 8, y - 8 + 2); ctx.lineTo(w / 2 + 8, y - 8 + 2);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 44, y + 46, 88, 26, 8);
  label(ctx, `HDG ${String(Math.round(wrapDegrees(heading))).padStart(3, '0')}°`, w / 2, y + 59, 15, '#ffc93c');
}

// Speed tape on the left, altitude tape on the right, each with the
// current value boxed in brass — readable at a glance in a thumbnail.
export function drawTape(ctx, x, cy, value, step, title, unit, dangerBelow = null) {
  const h = 250, wdt = 76;
  panel(ctx, x, cy - h / 2, wdt, h, 12);
  label(ctx, title, x + wdt / 2, cy - h / 2 + 16, 11, 'rgba(246,236,215,0.8)');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, cy - h / 2 + 26, wdt - 6, h - 52, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let k = -4; k <= 4; k++) {
    const v = base + k * step;
    if (v < 0) continue;
    const py = cy - (v - value) * (h / (step * 7.4));
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6b5e' : 'rgba(246,236,215,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 8, py); ctx.lineTo(x + 24, py); ctx.stroke();
    label(ctx, String(v), x + wdt - 8, py, 14, dangerBelow !== null && v < dangerBelow ? '#ff8a7a' : CREAM, 'right');
  }
  ctx.restore();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath(); ctx.roundRect(x + 6, cy - 17, wdt - 12, 34, 8); ctx.fill();
  label(ctx, `${Math.round(value)}`, x + wdt / 2, cy - 1, 21, INK);
  label(ctx, unit, x + wdt / 2, cy + h / 2 - 14, 11, 'rgba(246,236,215,0.8)');
}

// Chart minimap: every island, the destination pulsing gold, rings as
// dots, and the aircraft arrow in the middle of its own little world.
export function drawMinimap(ctx, x, y, size, game) {
  panel(ctx, x, y, size, size + 30, 14);
  label(ctx, 'ARCHIPELAGO CHART', x + size / 2, y + 15, 11, 'rgba(246,236,215,0.85)');
  const cx = x + size / 2, cy = y + 30 + size / 2 - 8, r = size / 2 - 12;
  ctx.fillStyle = '#0d2c44';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(217,164,65,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  const s = game.state;
  const scale = r / 12500;
  const plot = (wx, wz) => [cx + (wx - s.x) * scale, cy - (wz - s.z) * scale];
  for (const island of ISLANDS) {
    const [px, py] = plot(island.x, island.z);
    if (Math.hypot(px - cx, py - cy) > r - 4) continue;
    const isDest = game.destination && game.destination.id === island.id;
    ctx.fillStyle = isDest ? '#ffc93c' : `hsl(${island.hue},45%,52%)`;
    ctx.beginPath(); ctx.arc(px, py, Math.max(3, island.r * scale), 0, 7); ctx.fill();
    if (isDest) {
      ctx.strokeStyle = `rgba(255,201,60,${0.6 + 0.4 * Math.sin(performance.now() * 0.006)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(px, py, Math.max(8, island.r * scale + 6), 0, 7); ctx.stroke();
    }
  }
  for (const ring of game.rings || []) {
    const [px, py] = plot(ring.x, ring.z);
    if (Math.hypot(px - cx, py - cy) > r - 4) continue;
    ctx.fillStyle = '#40e0d0';
    ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fill();
  }
  // Route line to the objective.
  if (game.objective) {
    const [ox, oy] = plot(game.objective.x, game.objective.z);
    ctx.strokeStyle = 'rgba(255,201,60,0.75)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(clamp(ox, cx - r, cx + r), clamp(oy, cy - r, cy + r)); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(s.heading * DEG);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  label(ctx, 'N', cx, cy - r + 10, 12, '#ff8a7a');
}

// The mission card, top-left: what, where, how far, how long, what it pays.
export function drawMissionCard(ctx, game) {
  const wdt = 386;
  panel(ctx, 16, 16, wdt, game.mission ? 132 : 92, 14);
  if (!game.mission) {
    label(ctx, 'FREE FLIGHT', 32, 40, 19, '#ffc93c', 'left');
    label(ctx, 'Explore the archipelago. Land anywhere.', 32, 66, 14, CREAM, 'left', '500');
    label(ctx, `${game.weather.name} · wind ${game.weather.windSpeed} m/s`, 32, 88, 13, 'rgba(246,236,215,0.75)', 'left', '500');
    return;
  }
  const m = game.mission;
  label(ctx, `${KIND_LABEL[m.kind]} · ${m.name}`, 32, 38, 17, '#ffc93c', 'left');
  label(ctx, game.objectiveText, 32, 63, 14.5, CREAM, 'left', '600');
  const dist = game.objective ? Math.hypot(game.objective.x - game.state.x, game.objective.z - game.state.z) : 0;
  label(ctx, `▸ ${(dist / 1000).toFixed(1)} km · brg ${game.targetBearing !== null ? String(Math.round(game.targetBearing)).padStart(3, '0') + '°' : '—'}`, 32, 87, 14, '#9fe8dc', 'left', '600');
  label(ctx, `⏱ ${formatClock(game.missionTime)} / par ${formatClock(m.par)}   ✉ ${m.kg} kg   ⛽ ${Math.round(game.state.fuel)} L`, 32, 110, 13.5, 'rgba(246,236,215,0.85)', 'left', '600');
  label(ctx, `★ ${game.score}    stamps ${game.save.stamps}    ${game.plane.name}`, 32, 131, 13, BRASS, 'left', '700');
}

export function drawWarnings(ctx, w, h, game) {
  const s = game.state;
  const warnings = [];
  if (s.stalled) warnings.push(['STALL — nose down, add power', '#ff5040']);
  else if (game.stallWarning) warnings.push(['STALL WARNING', '#ffb03a']);
  if (s.airborne && s.y - game.groundBelow < 55 && s.verticalSpeed < -6) warnings.push(['SINK RATE', '#ffb03a']);
  if (s.fuel < game.plane.fuelTank * 0.14 && s.fuel > 0) warnings.push(['FUEL LOW', '#ffb03a']);
  if (s.fuel <= 0 && s.airborne) warnings.push(['ENGINE OUT — glide to a strip', '#ff5040']);
  if (s.damage > 55) warnings.push(['AIRFRAME DAMAGE CRITICAL', '#ff5040']);
  if (!s.gearDown && s.airborne && s.y - game.groundBelow < 120 && s.speed < 45) warnings.push(['GEAR UP', '#ffb03a']);
  warnings.slice(0, 2).forEach(([text, color], i) => {
    const blink = Math.floor(performance.now() / 420) % 2 === 0;
    if (!blink && color === '#ff5040') return;
    const tw = ctx.measureText(text).width;
    panel(ctx, w / 2 - 190, h * 0.24 + i * 44, 380, 38, 10);
    label(ctx, `⚠ ${text}`, w / 2, h * 0.24 + i * 44 + 19, 17, color);
    void tw;
  });
}

// Full flight HUD: mission card, compass, minimap, tapes, instrument
// panel, warnings and the off-screen objective arrow.
export function drawFlightHud(ctx, w, h, game) {
  const s = game.state;
  drawMissionCard(ctx, game);
  drawCompassRibbon(ctx, w, s.heading, game.targetBearing);
  drawMinimap(ctx, w - 196, 16, 180, game);
  drawTape(ctx, 18, h * 0.46, s.speed * 1.944, 20, 'SPEED', 'knots', game.plane.stall * 1.944);
  drawTape(ctx, w - 94, h * 0.46, Math.max(0, s.y * 3.281), 200, 'ALTITUDE', 'feet');
  label(ctx, `AGL ${Math.max(0, Math.round(s.y - game.groundBelow))} m · VS ${s.verticalSpeed >= 0 ? '+' : ''}${s.verticalSpeed.toFixed(1)} m/s`, w - 18, h * 0.46 + 148, 12.5, CREAM, 'right');

  // Instrument panel across the bottom centre.
  const pw = Math.min(880, w * 0.72), ph = 190;
  const px = w / 2 - pw / 2, py = h - ph - 12;
  panel(ctx, px, py, pw, ph, 18);
  const cy = py + 72, r = 52;
  const slots = 6;
  const slotX = (i) => px + (pw / slots) * (i + 0.5);
  drawDial(ctx, slotX(0), cy, r, s.speed * 1.944, 0, 280, 'AIRSPEED', ' kt', 240);
  drawHorizon(ctx, slotX(1), cy, r + 4, s.pitch, s.roll);
  drawDial(ctx, slotX(2), cy, r, Math.max(0, s.y * 3.281), 0, 6000, 'ALTIMETER', ' ft');
  drawHeadingDial(ctx, slotX(3), cy, r, s.heading, game.targetBearing);
  drawDial(ctx, slotX(4), cy, r, s.verticalSpeed * 196.85, -2000, 2000, 'VERT SPEED', ' fpm');
  // Fuel / throttle / damage cluster in the last slot.
  const gx = slotX(5);
  drawBarGauge(ctx, gx - 52, py + 40, 26, 86, s.fuel / game.plane.fuelTank, 'FUEL', s.fuel < game.plane.fuelTank * 0.15 ? '#ff6b5e' : '#57c785', `${Math.round(s.fuel)}L`);
  drawBarGauge(ctx, gx - 8, py + 40, 26, 86, s.throttle, 'THR', '#ffb03a', `${Math.round(s.throttle * 100)}%`);
  drawBarGauge(ctx, gx + 36, py + 40, 26, 86, 1 - s.damage / 100, 'HULL', s.damage > 55 ? '#ff6b5e' : '#7fc8e8', `${Math.round(100 - s.damage)}%`);
  // Gear, flaps and brake annunciators under the dials.
  const lights = [
    ['GEAR', s.gearDown, '#57c785'],
    ['FLAPS ' + (s.flaps ? s.flaps + '/2' : 'UP'), s.flaps > 0, '#ffc93c'],
    ['BRAKE', s.brakes, '#ff8a7a'],
    ['CARGO', s.cargoAboard, '#9fe8dc'],
  ];
  lights.forEach(([text, on, color], i) => {
    const lx = px + pw * 0.3 + i * 118;
    ctx.fillStyle = on ? color : 'rgba(120,130,145,0.4)';
    ctx.beginPath(); ctx.arc(lx, py + ph - 18, 6, 0, 7); ctx.fill();
    label(ctx, text, lx + 12, py + ph - 18, 12.5, on ? CREAM : 'rgba(246,236,215,0.45)', 'left');
  });
  drawWarnings(ctx, w, h, game);
  if (game.banner && performance.now() < game.banner.until) {
    panel(ctx, w / 2 - 320, h * 0.155, 640, 52, 14);
    label(ctx, game.banner.text, w / 2, h * 0.155 + 26, 21, '#ffc93c');
  }
  if (game.toast && performance.now() < game.toast.until) {
    panel(ctx, w / 2 - 280, h - ph - 74, 560, 40, 12);
    label(ctx, game.toast.text, w / 2, h - ph - 54, 16, CREAM);
  }
}
