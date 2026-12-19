// render.js — the painter: a chase/cockpit camera over a stylised
// archipelago drawn with a hand-rolled perspective projection on canvas 2D.
// Sky by time of day, sea with foam and whitecaps, twelve islands with
// coastlines, contour hills, towns, trees, landmarks and lit airstrips,
// golden mail rings, clouds, rain, fog, birds, traffic, and a detailed
// aircraft in frame with spinning prop, nav lights and a ground shadow.

import { ISLANDS, coastline, hashNoise, terrainHeight } from './world.js';
import { DEG, clamp } from './physics.js';

const coastCache = new Map();
function coastOf(island) {
  if (!coastCache.has(island.id)) coastCache.set(island.id, coastline(island));
  return coastCache.get(island.id);
}

// Sun elevation and palette for an hour of day: dawn gold, noon blue,
// golden hour amber, night indigo with stars.
export function skyPalette(hour) {
  const day = clamp(Math.sin(((hour - 6) / 12) * Math.PI), -0.25, 1);
  const dusk = clamp(1 - Math.abs(day) * 3.2, 0, 1);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const top = mix(mix([10, 14, 44], [58, 132, 205], clamp(day, 0, 1)), [86, 62, 118], dusk * 0.55);
  const mid = mix(mix([24, 32, 72], [126, 190, 232], clamp(day, 0, 1)), [238, 140, 82], dusk * 0.75);
  const low = mix(mix([38, 46, 92], [196, 228, 240], clamp(day, 0, 1)), [255, 190, 110], dusk * 0.85);
  const sea = mix(mix([8, 26, 54], [18, 102, 140], clamp(day, 0, 1)), [64, 84, 128], dusk * 0.5);
  const seaFar = mix(mix([16, 38, 78], [72, 158, 196], clamp(day, 0, 1)), [226, 150, 96], dusk * 0.65);
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  return { day, dusk, top: css(top), mid: css(mid), low: css(low), sea: css(sea), seaFar: css(seaFar), night: clamp(-day * 3, 0, 1) };
}

export class Renderer {
  constructor() {
    this.time = 0;
    this.lightning = 0;
  }

  // Build the camera for this frame and a project() closure: world metres
  // (x east, z north, y up) to screen pixels, or null behind the camera.
  makeCamera(game, w, h) {
    const s = game.state;
    const hdg = s.heading * DEG;
    let camX, camZ, camY, lookHeading = s.heading, lookPitch = s.pitch * 0.45;
    if (game.cameraMode === 'cockpit') {
      camX = s.x + Math.sin(hdg) * 2; camZ = s.z + Math.cos(hdg) * 2; camY = s.y + 1.6;
      lookPitch = s.pitch * 0.8;
    } else if (game.cameraMode === 'orbit') {
      const a = (s.heading + 128) * DEG;
      camX = s.x + Math.sin(a) * 46; camZ = s.z + Math.cos(a) * 46; camY = s.y + 12;
      lookHeading = s.heading + 128 + 180;
    } else {
      camX = s.x - Math.sin(hdg) * 42; camZ = s.z - Math.cos(hdg) * 42;
      camY = Math.max(s.y + 13, terrainHeight(camX, camZ) + 9);
    }
    const lh = lookHeading * DEG;
    const sinH = Math.sin(lh), cosH = Math.cos(lh);
    const focal = h * 0.98;
    const horizon = h * 0.455 + lookPitch * h * 0.011;
    const project = (x, y, z) => {
      const dx = x - camX, dz = z - camZ;
      const depth = dx * sinH + dz * cosH;
      if (depth < 4) return null;
      const side = dx * cosH - dz * sinH;
      return {
        x: w / 2 + (side / depth) * focal,
        y: horizon - ((y - camY) / depth) * focal,
        depth,
        scale: focal / depth,
      };
    };
    return { camX, camY, camZ, horizon, project, lookHeading };
  }

  draw(ctx, w, h, game) {
    this.time += 1 / 60;
    const pal = skyPalette(game.hour);
    const cam = this.makeCamera(game, w, h);
    this.drawSky(ctx, w, h, game, pal, cam);
    ctx.save();
    // Banking rolls the horizon against the aircraft.
    ctx.translate(w / 2, cam.horizon);
    ctx.rotate(-game.state.roll * DEG * 0.62);
    ctx.translate(-w / 2, -cam.horizon);
    this.drawSea(ctx, w, h, game, pal, cam);
    this.drawIslands(ctx, game, pal, cam);
    this.drawRingsAndTargets(ctx, game, cam);
    this.drawClouds(ctx, game, pal, cam);
    this.drawTrafficAndBirds(ctx, game, cam);
    ctx.restore();
    if (game.cameraMode !== 'cockpit') this.drawAircraft(ctx, w, h, game, cam);
    else this.drawCockpitNose(ctx, w, h, game);
    this.drawWeatherOverlay(ctx, w, h, game, pal);
  }

  drawSky(ctx, w, h, game, pal, cam) {
    const g = ctx.createLinearGradient(0, 0, 0, cam.horizon * 1.25);
    g.addColorStop(0, pal.top);
    g.addColorStop(0.62, pal.mid);
    g.addColorStop(1, pal.low);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Stars fade in at night, fixed to the sky dome.
    if (pal.night > 0.05) {
      ctx.fillStyle = `rgba(255,255,240,${0.85 * pal.night})`;
      for (let i = 0; i < 150; i++) {
        const sx = (hashNoise(i * 1.31) * w + game.state.heading * 2.2) % w;
        const sy = hashNoise(i * 2.17) * cam.horizon * 0.92;
        const r = hashNoise(i * 3.9) * 1.5 + 0.4;
        ctx.globalAlpha = (0.35 + hashNoise(i * 5.1) * 0.65) * pal.night;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Sun by day, moon by night, both riding the horizon line.
    const sunAngle = ((game.hour - 6) / 12) * Math.PI;
    const rel = ((sunAngle / DEG - game.state.heading + 540) % 360) - 180;
    const sx = w / 2 + rel * w * 0.011;
    const sy = cam.horizon - Math.sin(sunAngle) * h * 0.42;
    if (pal.day > -0.08 && sx > -120 && sx < w + 120) {
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
      glow.addColorStop(0, `rgba(255,236,170,${0.95})`);
      glow.addColorStop(0.16, `rgba(255,196,96,${0.55 + pal.dusk * 0.3})`);
      glow.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 200, sy - 200, 400, 400);
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(sx, sy, 27, 0, 7); ctx.fill();
    }
    if (pal.night > 0.2) {
      const mx = w * 0.78 - (game.state.heading % 90), my = h * 0.14;
      ctx.fillStyle = `rgba(240,244,255,${pal.night})`;
      ctx.beginPath(); ctx.arc(mx, my, 21, 0, 7); ctx.fill();
      ctx.fillStyle = pal.top;
      ctx.beginPath(); ctx.arc(mx + 9, my - 5, 18, 0, 7); ctx.fill();
    }
  }

  drawSea(ctx, w, h, game, pal, cam) {
    const g = ctx.createLinearGradient(0, cam.horizon - 30, 0, h * 1.25);
    g.addColorStop(0, pal.seaFar);
    g.addColorStop(0.35, pal.sea);
    g.addColorStop(1, pal.sea);
    ctx.fillStyle = g;
    ctx.fillRect(-w * 0.4, cam.horizon - 2, w * 1.8, h * 1.5);
    // Sun glitter path and drifting whitecaps on a world grid.
    const s = game.state;
    ctx.lineWidth = 2;
    for (let i = 0; i < 260; i++) {
      const gx = Math.floor((s.x + (hashNoise(i * 7.3) - 0.5) * 9000) / 260) * 260 + hashNoise(i * 3.1) * 200;
      const gz = Math.floor((s.z + (hashNoise(i * 9.7) - 0.5) * 9000) / 260) * 260 + hashNoise(i * 4.3) * 200;
      if (terrainHeight(gx, gz) > 3) continue;
      const p = cam.project(gx, 0.6, gz);
      if (!p || p.x < -40 || p.x > w + 40 || p.y < cam.horizon || p.y > h + 30) continue;
      const tw = 0.5 + 0.5 * Math.sin(this.time * 2.2 + i * 1.7);
      ctx.strokeStyle = `rgba(230,248,255,${0.10 + tw * 0.22})`;
      const len = clamp(p.scale * 9, 2, 34);
      ctx.beginPath(); ctx.moveTo(p.x - len / 2, p.y); ctx.lineTo(p.x + len / 2, p.y); ctx.stroke();
    }
    // Foam collars where the sea meets each shore.
    for (const island of ISLANDS) {
      const pts = coastOf(island);
      ctx.strokeStyle = 'rgba(240,252,255,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      let started = false;
      for (const pt of pts) {
        const p = cam.project(pt.x, 1.2, pt.z);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath(); ctx.stroke();
    }
  }

  drawIslands(ctx, game, pal, cam) {
    const sorted = [...ISLANDS].sort((a, b) =>
      Math.hypot(b.x - cam.camX, b.z - cam.camZ) - Math.hypot(a.x - cam.camX, a.z - cam.camZ));
    for (const island of sorted) {
      const dist = Math.hypot(island.x - cam.camX, island.z - cam.camZ);
      if (dist > 19000) continue;
      this.drawIsland(ctx, island, game, pal, cam, dist);
    }
  }

  // One island as stacked contour layers: sand rim, meadow, forest, peak,
  // then its town, trees, landmark and lit airstrip on the flat shelf.
  drawIsland(ctx, island, game, pal, cam, dist) {
    const pts = coastOf(island);
    const shade = clamp(0.45 + pal.day * 0.55, 0.3, 1);
    const layers = [
      { scale: 1.0, y: 3, color: `hsl(44,62%,${62 * shade + 8}%)` },
      { scale: 0.86, y: island.peak * 0.16 + 6, color: `hsl(${island.hue},46%,${40 * shade + 6}%)` },
      { scale: 0.64, y: island.peak * 0.42 + 8, color: `hsl(${island.hue},42%,${32 * shade + 5}%)` },
      { scale: 0.4, y: island.peak * 0.72 + 8, color: `hsl(${island.hue + 8},34%,${26 * shade + 5}%)` },
      { scale: 0.18, y: island.peak + 6, color: island.peak > 700 ? `hsl(30,16%,${72 * shade}%)` : `hsl(${island.hue},30%,${22 * shade + 5}%)` },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      let started = false;
      for (const pt of pts) {
        const x = island.x + (pt.x - island.x) * layer.scale;
        const z = island.z + (pt.z - island.z) * layer.scale;
        const p = cam.project(x, layer.y, z);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath(); ctx.fill();
    }
    if (dist > 9000) return;
    this.drawTrees(ctx, island, cam, dist);
    this.drawTown(ctx, island, game, pal, cam);
    this.drawLandmark(ctx, island, game, pal, cam);
    this.drawAirstrip(ctx, island, game, pal, cam);
  }

  drawTrees(ctx, island, cam, dist) {
    const count = dist < 3500 ? 130 : 55;
    for (let i = 0; i < count; i++) {
      const a = hashNoise(island.x + i * 13.7) * Math.PI * 2;
      const rr = (0.3 + hashNoise(island.z + i * 7.9) * 0.58) * island.r;
      const x = island.x + Math.cos(a) * rr;
      const z = island.z + Math.sin(a) * rr;
      if (Math.hypot(x - island.x, z - island.z) < island.r * 0.34) continue;
      const y = terrainHeight(x, z);
      const p = cam.project(x, y, z);
      if (!p || p.depth > 6500) continue;
      const th = clamp(p.scale * 15, 2, 30);
      ctx.fillStyle = `hsl(${island.hue + 14},48%,${20 + hashNoise(i) * 12}%)`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - th);
      ctx.lineTo(p.x - th * 0.34, p.y);
      ctx.lineTo(p.x + th * 0.34, p.y);
      ctx.closePath(); ctx.fill();
    }
  }

  drawTown(ctx, island, game, pal, cam) {
    const baseY = terrainHeight(island.x, island.z);
    const houses = 26;
    for (let i = 0; i < houses; i++) {
      const a = hashNoise(island.x * 2 + i * 17.3) * Math.PI * 2;
      const rr = island.r * (0.2 + hashNoise(island.z * 2 + i * 11.1) * 0.17);
      const x = island.x + Math.cos(a) * rr + island.r * 0.16;
      const z = island.z + Math.sin(a) * rr - island.r * 0.1;
      const p = cam.project(x, terrainHeight(x, z), z);
      if (!p || p.depth > 7000) continue;
      const bw = clamp(p.scale * 17, 2, 44);
      const bh = bw * (0.55 + hashNoise(i * 3.3) * 0.5);
      ctx.fillStyle = `hsl(${28 + hashNoise(i * 5) * 30},42%,${58 + hashNoise(i * 7) * 16}%)`;
      ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
      ctx.fillStyle = `hsl(${8 + hashNoise(i * 9) * 22},58%,${34 + hashNoise(i * 4) * 12}%)`;
      ctx.beginPath();
      ctx.moveTo(p.x - bw * 0.62, p.y - bh);
      ctx.lineTo(p.x, p.y - bh - bw * 0.42);
      ctx.lineTo(p.x + bw * 0.62, p.y - bh);
      ctx.closePath(); ctx.fill();
      if (pal.night > 0.25 || pal.dusk > 0.4) {
        ctx.fillStyle = `rgba(255,206,110,${0.55 + pal.night * 0.45})`;
        ctx.fillRect(p.x - bw * 0.24, p.y - bh * 0.62, Math.max(1.4, bw * 0.16), Math.max(1.4, bh * 0.22));
        ctx.fillRect(p.x + bw * 0.1, p.y - bh * 0.62, Math.max(1.4, bw * 0.16), Math.max(1.4, bh * 0.22));
      }
    }
    // Church spire at the town heart, a navigation mark in its own right.
    const spire = cam.project(island.x + island.r * 0.16, baseY, island.z - island.r * 0.1);
    if (spire && spire.depth < 8000) {
      const sh = clamp(spire.scale * 44, 4, 90);
      ctx.fillStyle = '#e8e0cc';
      ctx.fillRect(spire.x - sh * 0.13, spire.y - sh * 0.72, sh * 0.26, sh * 0.72);
      ctx.fillStyle = '#5a4632';
      ctx.beginPath();
      ctx.moveTo(spire.x - sh * 0.2, spire.y - sh * 0.72);
      ctx.lineTo(spire.x, spire.y - sh);
      ctx.lineTo(spire.x + sh * 0.2, spire.y - sh * 0.72);
      ctx.closePath(); ctx.fill();
    }
  }

  drawLandmark(ctx, island, game, pal, cam) {
    const lx = island.x - island.r * 0.52, lz = island.z + island.r * 0.4;
    const ly = terrainHeight(lx, lz);
    const p = cam.project(lx, ly, lz);
    if (!p || p.depth > 11000) return;
    const u = clamp(p.scale, 0.02, 2.4);
    if (island.landmark === 'lighthouse') {
      const hh = 46 * u;
      for (let band = 0; band < 5; band++) {
        ctx.fillStyle = band % 2 ? '#c33b2e' : '#f2ead8';
        const bw = (13 - band * 1.1) * u;
        ctx.fillRect(p.x - bw / 2, p.y - hh + band * hh / 5, bw, hh / 5 + 1);
      }
      ctx.fillStyle = '#2b2b33';
      ctx.fillRect(p.x - 6 * u, p.y - hh - 8 * u, 12 * u, 8 * u);
      const beamOn = pal.night > 0.15 || pal.dusk > 0.35;
      ctx.fillStyle = beamOn ? '#ffe9a3' : '#8a94a6';
      ctx.beginPath(); ctx.arc(p.x, p.y - hh - 4 * u, 4.4 * u, 0, 7); ctx.fill();
      if (beamOn) {
        const sweep = Math.sin(this.time * 0.55 + island.x) * 0.9;
        const grad = ctx.createLinearGradient(p.x, p.y - hh, p.x + Math.cos(sweep) * 340 * u, p.y - hh + Math.sin(sweep) * 60 * u);
        grad.addColorStop(0, 'rgba(255,233,163,0.5)');
        grad.addColorStop(1, 'rgba(255,233,163,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh - 4 * u);
        ctx.lineTo(p.x + Math.cos(sweep - 0.09) * 360 * u, p.y - hh + Math.sin(sweep - 0.09) * 90 * u);
        ctx.lineTo(p.x + Math.cos(sweep + 0.09) * 360 * u, p.y - hh + Math.sin(sweep + 0.09) * 90 * u);
        ctx.closePath(); ctx.fill();
      }
    } else if (island.landmark === 'volcano') {
      const hh = 90 * u;
      ctx.fillStyle = '#4a3a34';
      ctx.beginPath();
      ctx.moveTo(p.x - 70 * u, p.y); ctx.lineTo(p.x - 14 * u, p.y - hh);
      ctx.lineTo(p.x + 14 * u, p.y - hh); ctx.lineTo(p.x + 70 * u, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff7a33';
      ctx.beginPath(); ctx.ellipse(p.x, p.y - hh, 14 * u, 4.5 * u, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,40,0.85)';
      ctx.lineWidth = Math.max(1.5, 4 * u);
      ctx.beginPath(); ctx.moveTo(p.x + 4 * u, p.y - hh); ctx.lineTo(p.x + 22 * u, p.y - hh * 0.35); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const rise = ((this.time * 14 + i * 26) % 150) * u;
        ctx.fillStyle = `rgba(210,205,200,${0.34 - rise / (520 * u)})`;
        ctx.beginPath();
        ctx.arc(p.x + Math.sin(i * 2.4 + this.time) * 10 * u + rise * 0.24, p.y - hh - rise, (9 + rise * 0.16), 0, 7);
        ctx.fill();
      }
    } else if (island.landmark === 'windmill') {
      const hh = 40 * u;
      ctx.fillStyle = '#e6dcc4';
      ctx.beginPath();
      ctx.moveTo(p.x - 11 * u, p.y); ctx.lineTo(p.x - 6 * u, p.y - hh);
      ctx.lineTo(p.x + 6 * u, p.y - hh); ctx.lineTo(p.x + 11 * u, p.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6b5136';
      ctx.lineWidth = Math.max(1.4, 3 * u);
      for (let blade = 0; blade < 4; blade++) {
        const a = this.time * 0.9 + blade * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh);
        ctx.lineTo(p.x + Math.cos(a) * 30 * u, p.y - hh + Math.sin(a) * 30 * u);
        ctx.stroke();
      }
    } else if (island.landmark === 'pagoda') {
      for (let tier = 0; tier < 4; tier++) {
        const tw = (34 - tier * 6) * u, ty = p.y - tier * 15 * u;
        ctx.fillStyle = '#a63d2f';
        ctx.fillRect(p.x - tw * 0.32, ty - 13 * u, tw * 0.64, 13 * u);
        ctx.fillStyle = '#33414f';
        ctx.beginPath();
        ctx.moveTo(p.x - tw / 2, ty - 13 * u); ctx.lineTo(p.x, ty - 21 * u); ctx.lineTo(p.x + tw / 2, ty - 13 * u);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#f7d154';
      ctx.beginPath(); ctx.arc(p.x, p.y - 66 * u, 3.4 * u, 0, 7); ctx.fill();
    } else {
      // Castle: keep, two towers, pennant snapping in the trade wind.
      ctx.fillStyle = '#8d8fa3';
      ctx.fillRect(p.x - 26 * u, p.y - 34 * u, 52 * u, 34 * u);
      ctx.fillRect(p.x - 34 * u, p.y - 52 * u, 15 * u, 52 * u);
      ctx.fillRect(p.x + 19 * u, p.y - 52 * u, 15 * u, 52 * u);
      ctx.fillStyle = '#4c4f66';
      for (const tx of [-26.5, 26.5]) {
        ctx.beginPath();
        ctx.moveTo(p.x + (tx - 10) * u, p.y - 52 * u);
        ctx.lineTo(p.x + tx * u, p.y - 68 * u);
        ctx.lineTo(p.x + (tx + 10) * u, p.y - 52 * u);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#e4572e';
      const flap = Math.sin(this.time * 6) * 3 * u;
      ctx.beginPath();
      ctx.moveTo(p.x + 26.5 * u, p.y - 68 * u);
      ctx.lineTo(p.x + 44 * u, p.y - 64 * u + flap);
      ctx.lineTo(p.x + 26.5 * u, p.y - 59 * u);
      ctx.closePath(); ctx.fill();
    }
  }

  drawAirstrip(ctx, island, game, pal, cam) {
    const hdg = island.strip.heading * DEG;
    const dirX = Math.sin(hdg), dirZ = Math.cos(hdg);
    const sideX = Math.cos(hdg), sideZ = -Math.sin(hdg);
    const halfL = island.strip.length / 2, halfW = 17;
    const y = terrainHeight(island.x, island.z) + 1.1;
    const corner = (along, across) => cam.project(
      island.x + dirX * along + sideX * across, y,
      island.z + dirZ * along + sideZ * across);
    const quad = (a0, a1, c0, c1, fill) => {
      const pts = [corner(a0, c0), corner(a1, c0), corner(a1, c1), corner(a0, c1)];
      if (pts.some((p) => !p)) return;
      ctx.fillStyle = fill;
      ctx.beginPath();
      pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath(); ctx.fill();
    };
    quad(-halfL - 26, halfL + 26, -halfW - 9, halfW + 9, 'rgba(120,96,64,0.9)');
    quad(-halfL, halfL, -halfW, halfW, pal.night > 0.4 ? '#2e3138' : '#43464e');
    // Threshold bars and centreline dashes.
    for (const end of [-1, 1]) {
      for (let bar = -2; bar <= 2; bar++) {
        quad(end * halfL - end * 4, end * halfL - end * 30, bar * 6 - 1.8, bar * 6 + 1.8, 'rgba(245,245,240,0.92)');
      }
    }
    for (let d = -halfL + 46; d < halfL - 40; d += 52) {
      quad(d, d + 26, -1.1, 1.1, 'rgba(250,250,244,0.95)');
    }
    // Edge lights, approach strobes and PAPI boxes glow as light fades.
    const lit = pal.night > 0.12 || pal.dusk > 0.3 || game.weather.fog > 0.4;
    for (let d = -halfL; d <= halfL; d += 64) {
      for (const side of [-1, 1]) {
        const p = corner(d, side * (halfW + 3));
        if (!p) continue;
        ctx.fillStyle = lit ? '#ffd97a' : '#cfd6dd';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.5, 1.2, 5), 0, 7); ctx.fill();
        if (lit) {
          ctx.fillStyle = 'rgba(255,205,90,0.22)';
          ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 5, 3, 16), 0, 7); ctx.fill();
        }
      }
    }
    for (let i = 1; i <= 5; i++) {
      const p = corner(-halfL - i * 55, 0);
      if (!p) continue;
      const on = Math.floor(this.time * 2.4 - i) % 5 === 0;
      ctx.fillStyle = on && lit ? '#ffffff' : 'rgba(200,215,230,0.55)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2, 1.2, 6), 0, 7); ctx.fill();
    }
    // Hangar, fuel drums and the windsock beside the threshold.
    const hangar = corner(-halfL + 60, halfW + 42);
    if (hangar && hangar.depth < 6000) {
      const u = clamp(hangar.scale, 0.02, 2);
      ctx.fillStyle = '#7a5c3e';
      ctx.fillRect(hangar.x - 30 * u, hangar.y - 20 * u, 60 * u, 20 * u);
      ctx.fillStyle = '#54402c';
      ctx.beginPath();
      ctx.moveTo(hangar.x - 34 * u, hangar.y - 20 * u);
      ctx.lineTo(hangar.x, hangar.y - 33 * u);
      ctx.lineTo(hangar.x + 34 * u, hangar.y - 20 * u);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2e2a26';
      ctx.fillRect(hangar.x - 20 * u, hangar.y - 17 * u, 40 * u, 17 * u);
    }
    const sock = corner(-halfL + 24, -halfW - 26);
    if (sock && sock.depth < 5000) {
      const u = clamp(sock.scale, 0.02, 2);
      ctx.strokeStyle = '#e8e8e8';
      ctx.lineWidth = Math.max(1, 2 * u);
      ctx.beginPath(); ctx.moveTo(sock.x, sock.y); ctx.lineTo(sock.x, sock.y - 26 * u); ctx.stroke();
      const windA = (game.weather.windDir - game.state.heading) * DEG;
      ctx.fillStyle = '#f2762e';
      ctx.beginPath();
      ctx.moveTo(sock.x, sock.y - 26 * u);
      ctx.lineTo(sock.x + Math.sin(windA) * 24 * u, sock.y - 22 * u + Math.cos(windA) * 3 * u);
      ctx.lineTo(sock.x, sock.y - 19 * u);
      ctx.closePath(); ctx.fill();
    }
  }

  drawRingsAndTargets(ctx, game, cam) {
    const rings = game.rings || [];
    rings.forEach((ring, idx) => {
      const isNext = idx === game.nextRing;
      const done = idx < game.nextRing;
      const hdg = ring.heading * DEG;
      const sideX = Math.cos(hdg), sideZ = -Math.sin(hdg);
      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const x = ring.x + sideX * Math.cos(a) * ring.radius;
        const z = ring.z + sideZ * Math.cos(a) * ring.radius;
        const y = ring.y + Math.sin(a) * ring.radius;
        const p = cam.project(x, y, z);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(this.time * 5) : 1;
      ctx.strokeStyle = done ? 'rgba(110,230,160,0.35)' : isNext ? `rgba(255,201,60,${pulse})` : 'rgba(64,224,208,0.75)';
      ctx.lineWidth = isNext ? 7 : 4;
      ctx.shadowColor = isNext ? 'rgba(255,180,40,0.9)' : 'rgba(64,224,208,0.6)';
      ctx.shadowBlur = isNext ? 18 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Chevron beacon on the next gate so the eye finds it at range.
      if (isNext) {
        const top = cam.project(ring.x, ring.y + ring.radius + 26 + Math.sin(this.time * 3) * 6, ring.z);
        if (top) {
          ctx.fillStyle = '#ffc93c';
          ctx.beginPath();
          ctx.moveTo(top.x - 13, top.y - 16); ctx.lineTo(top.x + 13, top.y - 16); ctx.lineTo(top.x, top.y + 4);
          ctx.closePath(); ctx.fill();
        }
      }
    });
    // Cargo drop zone: concentric target rings on the ground.
    if (game.dropZone) {
      const dz = game.dropZone;
      for (const [r, col] of [[90, 'rgba(255,90,80,0.85)'], [55, 'rgba(255,255,255,0.9)'], [25, 'rgba(255,201,60,0.95)']]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 5;
        ctx.beginPath();
        let started = false;
        for (let k = 0; k <= 32; k++) {
          const a = (k / 32) * Math.PI * 2;
          const p = cam.project(dz.x + Math.cos(a) * r, terrainHeight(dz.x, dz.z) + 2.5, dz.z + Math.sin(a) * r);
          if (!p) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }
    // Falling cargo crate under its little parachute.
    if (game.fallingCargo) {
      const c = game.fallingCargo;
      const p = cam.project(c.x, c.y, c.z);
      if (p) {
        const u = clamp(p.scale, 0.05, 3);
        ctx.fillStyle = '#e4572e';
        ctx.beginPath(); ctx.arc(p.x, p.y - 16 * u, 17 * u, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = '#f4f1de';
        ctx.lineWidth = Math.max(1, 1.6 * u);
        ctx.beginPath();
        ctx.moveTo(p.x - 17 * u, p.y - 16 * u); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + 17 * u, p.y - 16 * u); ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = '#8a6238';
        ctx.fillRect(p.x - 8 * u, p.y, 16 * u, 13 * u);
      }
    }
  }

  drawClouds(ctx, game, pal, cam) {
    const s = game.state;
    const stormy = game.weather.rain > 0.3;
    const puffs = [];
    for (let i = 0; i < 110; i++) {
      const span = 15000;
      let x = (hashNoise(i * 3.71) * span + this.time * game.weather.windSpeed * 2.2) % span;
      let z = hashNoise(i * 6.13) * span;
      x = s.x + ((x - s.x) % span + span * 1.5) % span - span / 2;
      z = s.z + ((z - s.z) % span + span * 1.5) % span - span / 2;
      const y = 620 + hashNoise(i * 8.9) * 520;
      const p = cam.project(x, y, z);
      if (!p || p.depth < 120 || p.depth > 15000) continue;
      puffs.push({ p, i, size: 130 + hashNoise(i * 4.4) * 260 });
    }
    puffs.sort((a, b) => b.p.depth - a.p.depth);
    for (const { p, i, size } of puffs) {
      const wdt = clamp(size * p.scale, 8, 560);
      const alpha = clamp(1.5 - p.depth / 11000, 0.12, 0.88);
      const base = stormy ? '96,104,122' : pal.night > 0.4 ? '52,60,92' : pal.dusk > 0.4 ? '255,205,170' : '252,253,255';
      for (let blob = 0; blob < 5; blob++) {
        const bx = p.x + (hashNoise(i * 10 + blob) - 0.5) * wdt * 0.95;
        const by = p.y + (hashNoise(i * 20 + blob) - 0.5) * wdt * 0.2;
        const br = wdt * (0.2 + hashNoise(i * 30 + blob) * 0.17);
        ctx.fillStyle = `rgba(${base},${alpha})`;
        ctx.beginPath(); ctx.ellipse(bx, by, br, br * 0.52, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = `rgba(90,110,140,${alpha * 0.28})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + wdt * 0.1, wdt * 0.46, wdt * 0.11, 0, 0, 7); ctx.fill();
    }
  }

  drawTrafficAndBirds(ctx, game, cam) {
    // Three fellow mail planes circling their home islands.
    const traffic = [
      { island: ISLANDS[4], r: 2600, h: 520, speed: 0.021, phase: 1.2, paint: '#1d7a8c' },
      { island: ISLANDS[1], r: 2200, h: 430, speed: -0.026, phase: 4.0, paint: '#e4572e' },
      { island: ISLANDS[10], r: 3000, h: 760, speed: 0.017, phase: 2.6, paint: '#31517d' },
    ];
    for (const t of traffic) {
      const a = this.time * t.speed + t.phase;
      const x = t.island.x + Math.cos(a) * t.r;
      const z = t.island.z + Math.sin(a) * t.r;
      const p = cam.project(x, t.h, z);
      if (!p || p.depth > 12000) continue;
      const u = clamp(p.scale * 9, 1.5, 26);
      ctx.fillStyle = t.paint;
      ctx.beginPath();
      ctx.moveTo(p.x - u * 2.1, p.y); ctx.lineTo(p.x + u * 2.1, p.y);
      ctx.lineTo(p.x + u * 0.5, p.y + u * 0.42); ctx.lineTo(p.x - u * 0.5, p.y + u * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(p.x - u * 0.24, p.y - u * 0.3, u * 0.48, u * 0.75);
    }
    // Gulls wheeling over the water near the coast.
    ctx.strokeStyle = 'rgba(250,252,255,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const a = this.time * 0.14 + i * 0.85;
      const gx = game.state.x + Math.cos(a) * (420 + i * 37);
      const gz = game.state.z + Math.sin(a) * (420 + i * 37);
      const p = cam.project(gx, game.state.y + 26 + Math.sin(this.time + i) * 9, gz);
      if (!p || p.depth < 60) continue;
      const flap = Math.sin(this.time * 7 + i * 2) * 5;
      const u = clamp(p.scale * 3.4, 2, 15);
      ctx.beginPath();
      ctx.moveTo(p.x - u, p.y + flap * 0.4);
      ctx.quadraticCurveTo(p.x - u * 0.4, p.y - u * 0.4 - flap * 0.3, p.x, p.y);
      ctx.quadraticCurveTo(p.x + u * 0.4, p.y - u * 0.4 - flap * 0.3, p.x + u, p.y + flap * 0.4);
      ctx.stroke();
    }
  }

  // The hero aircraft from chase view: tapered fuselage, high wing with
  // ailerons, tail feathers, glass canopy, cargo pod, spinning prop disc,
  // nav lights and strobe, exhaust puffs and a soft ground shadow.
  drawAircraft(ctx, w, h, game, cam) {
    const s = game.state;
    const plane = game.plane;
    // Ground shadow first, projected where the sun would put it.
    const shadowP = cam.project(s.x + 14, terrainHeight(s.x, s.z) + 1.5, s.z + 8);
    if (shadowP && s.y - terrainHeight(s.x, s.z) < 420) {
      const fade = clamp(1 - (s.y - terrainHeight(s.x, s.z)) / 420, 0.08, 0.5);
      ctx.fillStyle = `rgba(10,24,30,${fade})`;
      ctx.beginPath();
      ctx.ellipse(shadowP.x, shadowP.y, clamp(shadowP.scale * 13, 6, 130), clamp(shadowP.scale * 3.4, 2, 30), 0, 0, 7);
      ctx.fill();
    }
    const cx = w / 2 + Math.sin(this.time * 1.3) * 3;
    const cy = h * 0.645 + Math.sin(this.time * 2.1) * 4 - s.pitch * 1.6;
    const u = Math.min(w, h) / 445;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(s.roll * DEG * 0.34);
    // Contrail wisps at altitude.
    if (s.y > 850 && s.airborne) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 5 * u;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 118 * u, 6 * u);
        ctx.quadraticCurveTo(side * 150 * u, 46 * u, side * 120 * u, 130 * u);
        ctx.stroke();
      }
    }
    // Main wing with accent tips and aileron lines.
    const wingGrad = ctx.createLinearGradient(-150 * u, 0, 150 * u, 0);
    wingGrad.addColorStop(0, plane.accent);
    wingGrad.addColorStop(0.14, plane.paint);
    wingGrad.addColorStop(0.5, plane.paint);
    wingGrad.addColorStop(0.86, plane.paint);
    wingGrad.addColorStop(1, plane.accent);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-152 * u, -16 * u); ctx.lineTo(-30 * u, -30 * u);
    ctx.lineTo(30 * u, -30 * u); ctx.lineTo(152 * u, -16 * u);
    ctx.lineTo(146 * u, 2 * u); ctx.lineTo(28 * u, -4 * u);
    ctx.lineTo(-28 * u, -4 * u); ctx.lineTo(-146 * u, 2 * u);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,24,34,0.35)';
    ctx.lineWidth = 1.6 * u;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 84 * u, -21 * u); ctx.lineTo(side * 140 * u, -13 * u);
      ctx.moveTo(side * 84 * u, -2 * u); ctx.lineTo(side * 140 * u, 0);
      ctx.stroke();
      // Wing struts down to the fuselage.
      ctx.strokeStyle = 'rgba(30,34,44,0.75)';
      ctx.lineWidth = 3.4 * u;
      ctx.beginPath();
      ctx.moveTo(side * 62 * u, -8 * u); ctx.lineTo(side * 13 * u, 26 * u);
      ctx.stroke();
    }
    // Fuselage: rounded body tapering to the tail cone toward the camera.
    const bodyGrad = ctx.createLinearGradient(0, -34 * u, 0, 44 * u);
    bodyGrad.addColorStop(0, plane.paint);
    bodyGrad.addColorStop(0.55, plane.paint);
    bodyGrad.addColorStop(1, shadeColor(plane.paint, -38));
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -46 * u);
    ctx.bezierCurveTo(21 * u, -44 * u, 25 * u, -12 * u, 21 * u, 18 * u);
    ctx.bezierCurveTo(17 * u, 42 * u, 8 * u, 54 * u, 0, 56 * u);
    ctx.bezierCurveTo(-8 * u, 54 * u, -17 * u, 42 * u, -21 * u, 18 * u);
    ctx.bezierCurveTo(-25 * u, -12 * u, -21 * u, -44 * u, 0, -46 * u);
    ctx.fill();
    // Accent cheatline and cargo pod slung under the belly.
    ctx.fillStyle = plane.accent;
    ctx.fillRect(-22 * u, 8 * u, 44 * u, 6 * u);
    ctx.fillStyle = shadeColor(plane.paint, -22);
    ctx.beginPath();
    ctx.ellipse(0, 34 * u, 15 * u, 11 * u, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#f4f1de';
    ctx.font = `bold ${11 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('MAIL', 0, 38 * u);
    // Glass canopy with a sky reflection streak.
    const glass = ctx.createLinearGradient(0, -46 * u, 0, -14 * u);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.6, '#4d7fa8');
    glass.addColorStop(1, '#274b6b');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(0, -47 * u);
    ctx.bezierCurveTo(15 * u, -45 * u, 17 * u, -26 * u, 13 * u, -13 * u);
    ctx.lineTo(-13 * u, -13 * u);
    ctx.bezierCurveTo(-17 * u, -26 * u, -15 * u, -45 * u, 0, -47 * u);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3 * u;
    ctx.beginPath(); ctx.moveTo(-7 * u, -42 * u); ctx.lineTo(-10 * u, -20 * u); ctx.stroke();
    // Tailplane and fin, closest to the chase camera.
    ctx.fillStyle = plane.paint;
    ctx.beginPath();
    ctx.moveTo(-58 * u, 44 * u); ctx.lineTo(-9 * u, 36 * u);
    ctx.lineTo(9 * u, 36 * u); ctx.lineTo(58 * u, 44 * u);
    ctx.lineTo(54 * u, 56 * u); ctx.lineTo(-54 * u, 56 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = plane.accent;
    ctx.beginPath();
    ctx.moveTo(-3 * u, 56 * u); ctx.lineTo(0, 22 * u); ctx.lineTo(3 * u, 56 * u);
    ctx.closePath(); ctx.fill();
    // Landing gear legs and wheels when the gear is down.
    if (s.gearDown) {
      ctx.strokeStyle = '#2c3038';
      ctx.lineWidth = 4.4 * u;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 12 * u, 30 * u); ctx.lineTo(side * 26 * u, 58 * u);
        ctx.stroke();
        ctx.fillStyle = '#1d2026';
        ctx.beginPath(); ctx.ellipse(side * 27 * u, 63 * u, 7 * u, 10 * u, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#9aa4b2';
        ctx.beginPath(); ctx.arc(side * 27 * u, 63 * u, 3 * u, 0, 7); ctx.fill();
      }
    }
    // Propeller: blurred disc, two ghost blades and the spinner.
    const propSpin = this.time * (6 + s.throttle * 46);
    ctx.fillStyle = 'rgba(220,232,242,0.16)';
    ctx.beginPath(); ctx.ellipse(0, -50 * u, 52 * u, 15 * u, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,54,0.55)';
    ctx.lineWidth = 5 * u;
    for (let blade = 0; blade < 2; blade++) {
      const a = propSpin + blade * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -50 * u, -50 * u + Math.sin(a) * 13 * u);
      ctx.lineTo(Math.cos(a) * 50 * u, -50 * u - Math.sin(a) * 13 * u);
      ctx.stroke();
    }
    ctx.fillStyle = plane.accent;
    ctx.beginPath(); ctx.ellipse(0, -50 * u, 8 * u, 6 * u, 0, 0, 7); ctx.fill();
    // Nav lights: red port, green starboard, white strobe on the tail.
    const strobe = (this.time % 1.1) < 0.07;
    for (const [lx, col] of [[-150, '#ff4040'], [150, '#38e06c']]) {
      ctx.fillStyle = col;
      ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(lx * u, -8 * u, 4.4 * u, 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (strobe) {
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 22;
      ctx.beginPath(); ctx.arc(0, 54 * u, 4.6 * u, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
    }
    // Exhaust puffs curling from the cowling at high throttle.
    if (s.throttle > 0.55) {
      for (let i = 0; i < 5; i++) {
        const age = (this.time * 2.6 + i / 5) % 1;
        ctx.fillStyle = `rgba(225,230,236,${0.3 * (1 - age)})`;
        ctx.beginPath();
        ctx.arc((14 + age * 22) * u, (-38 + age * 66) * u, (4 + age * 11) * u, 0, 7);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawCockpitNose(ctx, w, h, game) {
    const u = Math.min(w, h) / 330;
    ctx.save();
    ctx.translate(w / 2, h * 1.02);
    ctx.rotate(game.state.roll * DEG * 0.12);
    ctx.fillStyle = game.plane.paint;
    ctx.beginPath();
    ctx.moveTo(-120 * u, 0);
    ctx.bezierCurveTo(-70 * u, -96 * u, -26 * u, -128 * u, 0, -132 * u);
    ctx.bezierCurveTo(26 * u, -128 * u, 70 * u, -96 * u, 120 * u, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(220,232,242,0.18)';
    ctx.beginPath(); ctx.ellipse(0, -140 * u, 120 * u, 26 * u, 0, 0, 7); ctx.fill();
    ctx.restore();
  }

  drawWeatherOverlay(ctx, w, h, game, pal) {
    const fog = game.weather.fog;
    if (fog > 0.08) {
      const g = ctx.createLinearGradient(0, h * 0.2, 0, h);
      g.addColorStop(0, `rgba(205,218,228,${fog * 0.34})`);
      g.addColorStop(0.55, `rgba(205,218,228,${fog * 0.13})`);
      g.addColorStop(1, 'rgba(205,218,228,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.weather.rain > 0.05) {
      ctx.strokeStyle = 'rgba(200,225,245,0.5)';
      ctx.lineWidth = 1.6;
      const slant = game.weather.windSpeed * 0.55;
      ctx.beginPath();
      for (let i = 0; i < 170 * game.weather.rain; i++) {
        const rx = (hashNoise(i * 1.93) * w + this.time * slant * 26) % (w + 80) - 40;
        const ry = (hashNoise(i * 2.71) * h + this.time * 760) % h;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - slant * 1.5, ry + 17);
      }
      ctx.stroke();
    }
    // Lightning in a proper storm, with the flash washing the whole frame.
    if (game.weather.rain > 0.8 && Math.random() < 0.006) this.lightning = 1;
    if (this.lightning > 0.02) {
      ctx.fillStyle = `rgba(235,242,255,${this.lightning * 0.5})`;
      ctx.fillRect(0, 0, w, h);
      this.lightning *= 0.72;
    }
    // Gentle vignette keeps the eye on the aircraft and instruments.
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(4,10,20,0.34)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

export function shadeColor(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amount, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((n & 0xff) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}
