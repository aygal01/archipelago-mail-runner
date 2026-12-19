// main.js — Archipelago Mail Runner game director: screens, input (keyboard
// and mouse), the 30-mission campaign, ring courses, cargo drops, photo
// runs, landing debriefs, stamps, unlocks, achievements, the local
// leaderboard and the save file. Rendering lives in render.js, instruments
// in hud.js, menus in menus.js, flight in physics.js, data in world.js.

import { ISLANDS, MISSIONS, AIRCRAFT, WEATHER, DIFFICULTIES, ACHIEVEMENTS, islandById, terrainHeight, hashNoise } from './world.js';
import { stepFlight, spawnOnStrip, spawnAirborne, bearingTo, distanceTo, angleDelta, clamp, wrapDegrees, DEG } from './physics.js';
import { Renderer } from './render.js';
import { drawFlightHud, formatClock } from './hud.js';
import { drawTitleScreen, drawMissionBoard, drawHelpCard, drawPauseCard, drawDebrief } from './menus.js';
import { FlightAudio } from './audio.js';

const SAVE_KEY = 'archipelago-mail-runner-v1';

function freshSave() {
  return {
    completed: [], bestTimes: {}, stamps: 0, bestScore: 0,
    achievements: [], leaderboard: [], landedIslands: [],
    ringsTotal: 0, photosTotal: 0, cleanMissions: 0, planeId: 'petrel',
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { ...freshSave(), ...JSON.parse(raw) };
  } catch (err) { /* private mode: fly without a logbook */ }
  return freshSave();
}

export class MailRunnerGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.renderer = new Renderer();
    this.audio = new FlightAudio();
    this.save = loadSave();
    this.plane = AIRCRAFT.find((p) => p.id === this.save.planeId) || AIRCRAFT[0];
    this.difficulty = 1;
    this.mode = 'title';
    this.menuIndex = 0;
    this.boardIndex = 0;
    this.boardFocus = 'missions';
    this.hangarIndex = 0;
    this.pauseIndex = 0;
    this.cameraMode = 'chase';
    this.keys = new Set();
    this.mouse = { down: false, x: 0, y: 0, pitch: 0, roll: 0 };
    this.score = 0;
    this.mission = null;
    this.rings = [];
    this.nextRing = 0;
    this.dropZone = null;
    this.fallingCargo = null;
    this.banner = null;
    this.toast = null;
    this.debrief = null;
    this.stallWarning = false;
    this.groundBelow = 0;
    this.targetBearing = null;
    this.objective = null;
    this.objectiveText = '';
    this.destination = null;
    this.missionTime = 0;
    this.weather = WEATHER.golden;
    this.hour = this.weather.hour;
    this.state = spawnAirborne(-2800, -500, 340, 82, 58, this.plane, 40);
    this.demoAngle = 0;
    this.lastTouchdown = null;
    this.photoTaken = false;
    this.cargoDropped = false;
    this.dropScore = 0;
    this.ringCombo = 0;
    this.warnCooldown = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindInput();
    this.applyShotPose();
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  nextMissionName() {
    const next = MISSIONS.find((m) => !this.save.completed.includes(m.id)) || MISSIONS[0];
    return `${next.name} · ${islandById(next.from).name} → ${islandById(next.to).name}`;
  }

  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (err) { /* logbook stays in memory */ }
  }

  showBanner(text, seconds = 3.2) {
    this.banner = { text, until: performance.now() + seconds * 1000 };
  }

  showToast(text, seconds = 3.6) {
    this.toast = { text, until: performance.now() + seconds * 1000 };
  }

  // ---- mission setup -------------------------------------------------
  startMission(mission) {
    this.mission = mission;
    this.weather = WEATHER[mission.weather];
    this.hour = this.weather.hour;
    const from = islandById(mission.from);
    this.destination = islandById(mission.to);
    this.state = spawnOnStrip(from, this.plane, Math.min(mission.kg, this.plane.cargoKg));
    this.missionTime = 0;
    this.score = 0;
    this.nextRing = 0;
    this.ringCombo = 0;
    this.photoTaken = false;
    this.cargoDropped = false;
    this.dropScore = 0;
    this.fallingCargo = null;
    this.lastTouchdown = null;
    this.rings = mission.kind === 'rings' ? this.buildRingCourse(mission) : [];
    this.dropZone = mission.kind === 'drop'
      ? { x: this.destination.x + this.destination.r * 0.34, z: this.destination.z - this.destination.r * 0.22 }
      : null;
    this.mode = 'flying';
    this.updateObjective();
    this.showBanner(`${mission.name} — ${this.objectiveText}`, 4.2);
    this.audio.ensureStarted();
  }

  startFreeFlight() {
    this.mission = null;
    this.rings = [];
    this.dropZone = null;
    this.destination = null;
    this.objective = null;
    this.objectiveText = 'Free flight';
    this.targetBearing = null;
    const names = Object.keys(WEATHER);
    const pick = names[Math.floor(Math.random() * names.length)];
    this.weather = WEATHER[pick];
    this.hour = this.weather.hour;
    this.state = spawnOnStrip(ISLANDS[0], this.plane, 0);
    this.mode = 'flying';
    this.showBanner(`Free flight — ${this.weather.name}. Press X for other weather.`);
    this.audio.ensureStarted();
  }

  // A ring course arcs from departure to destination, gates alternating
  // height and offset so the pilot must work throttle and bank together.
  buildRingCourse(mission) {
    const from = islandById(mission.from);
    const to = islandById(mission.to);
    const rings = [];
    const count = mission.rings || 6;
    const course = bearingTo({ x: from.x, z: from.z }, to.x, to.z);
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1);
      const loop = mission.from === mission.to;
      let x, z;
      if (loop) {
        const a = (i / count) * Math.PI * 2 + 0.5;
        x = from.x + Math.cos(a) * from.r * 1.55;
        z = from.z + Math.sin(a) * from.r * 1.55;
      } else {
        const sway = Math.sin(t * Math.PI * 2.2) * 900;
        x = from.x + (to.x - from.x) * t + Math.cos(course * DEG) * sway;
        z = from.z + (to.z - from.z) * t - Math.sin(course * DEG) * sway;
      }
      rings.push({
        x, z,
        y: 240 + (i % 3) * 130 + hashNoise(i * 7.7) * 60,
        radius: 62,
        heading: loop ? wrapDegrees(course + i * (360 / count)) : course,
      });
    }
    return rings;
  }

  updateObjective() {
    const m = this.mission;
    if (!m) { this.objective = null; this.targetBearing = null; return; }
    const dest = this.destination;
    if (m.kind === 'rings' && this.nextRing < this.rings.length) {
      const ring = this.rings[this.nextRing];
      this.objective = { x: ring.x, z: ring.z };
      this.objectiveText = `Thread ring ${this.nextRing + 1} of ${this.rings.length}, then land at ${dest.name}`;
    } else if (m.kind === 'drop' && !this.cargoDropped) {
      this.objective = this.dropZone;
      this.objectiveText = `Drop ${m.cargo} on the target at ${dest.name} (Space)`;
    } else if (m.kind === 'photo' && !this.photoTaken) {
      this.objective = { x: dest.x - dest.r * 0.52, z: dest.z + dest.r * 0.4 };
      this.objectiveText = `Fly low over the ${dest.landmark} at ${dest.name} for the photograph`;
    } else {
      this.objective = { x: dest.x, z: dest.z };
      this.objectiveText = m.kind === 'rescue'
        ? `Land gently at ${dest.strip.name} — a patient is waiting`
        : `Deliver ${m.cargo} — land at ${dest.strip.name}`;
    }
    this.targetBearing = this.objective ? bearingTo(this.state, this.objective.x, this.objective.z) : null;
  }

  // ---- per-frame update ----------------------------------------------
  frame(now) {
    const dt = clamp((now - (this.lastFrame || now)) / 1000, 0, 0.05);
    this.lastFrame = now;
    if (this.mode === 'flying') this.updateFlight(dt);
    else if (this.mode === 'title' || this.mode === 'board' || this.mode === 'help') this.updateDemo(dt);
    this.draw();
    requestAnimationFrame((t) => this.frame(t));
  }

  // The title-screen aeroplane circles Brine Cay on its own, so the menu
  // always sits over a living archipelago.
  updateDemo(dt) {
    this.demoAngle += dt * 0.055;
    const r = 2900;
    const s = this.state;
    s.x = Math.cos(this.demoAngle) * r;
    s.z = Math.sin(this.demoAngle) * r;
    s.y = 360 + Math.sin(this.demoAngle * 3) * 46;
    s.heading = wrapDegrees(Math.atan2(-Math.sin(this.demoAngle), Math.cos(this.demoAngle)) / DEG + 180);
    s.roll = -24;
    s.pitch = 1.5;
    s.speed = 58;
    s.throttle = 0.68;
    s.gearDown = false;
    s.airborne = true;
    if (!this.rings.length) {
      this.rings = [
        { x: 1500, z: 2400, y: 380, radius: 64, heading: 40 },
        { x: 300, z: 3200, y: 460, radius: 64, heading: 90 },
        { x: -1400, z: 2600, y: 340, radius: 64, heading: 130 },
      ];
      this.nextRing = 0;
    }
    this.groundBelow = terrainHeight(s.x, s.z);
  }

  readInput() {
    const k = this.keys;
    const input = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0 };
    if (k.has('arrowup')) input.pitch += 1;
    if (k.has('arrowdown')) input.pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) input.roll -= 1;
    if (k.has('arrowright') || k.has('d')) input.roll += 1;
    if (k.has('q')) input.rudder -= 1;
    if (k.has('e')) input.rudder += 1;
    if (k.has('w') || k.has('shift')) input.throttleDelta += 1;
    if (k.has('s') || k.has('control')) input.throttleDelta -= 1;
    if (this.mouse.down) {
      input.pitch += this.mouse.pitch;
      input.roll += this.mouse.roll;
    }
    input.pitch = clamp(input.pitch, -1, 1);
    input.roll = clamp(input.roll, -1, 1);
    return input;
  }

  updateFlight(dt) {
    const s = this.state;
    const diff = DIFFICULTIES[this.difficulty];
    const env = { ...this.weather, windScale: diff.windScale, damageScale: diff.damageScale };
    const events = stepFlight(s, this.plane, this.readInput(), env, dt);
    this.missionTime += dt;
    this.hour = (this.hour + dt / 240) % 24;
    this.groundBelow = terrainHeight(s.x, s.z);
    this.stallWarning = events.stallWarning;
    this.warnCooldown -= dt;
    if (events.stallWarning && this.warnCooldown <= 0) {
      this.audio.stallHorn();
      this.warnCooldown = 1.6;
    }
    if (events.touchdown) this.onTouchdown(events.touchdown);
    if (events.terrainStrike && this.warnCooldown <= 0) {
      this.audio.crashCrunch();
      this.showToast('Wing strike! Level the wings before touchdown.');
      this.warnCooldown = 2;
    }
    this.checkRings();
    this.checkPhoto();
    this.updateFallingCargo(dt);
    this.updateObjective();
    this.audio.updateFlightAudio(s.throttle, s.speed, this.weather.rain, s.airborne);
    if (s.groundSpeed * 1.944 > 194) this.unlock('century');
    if (s.lowTime > 30) this.unlock('low-and-slow');
    // Sortie endings: parked at the destination, or bent beyond flying.
    if (this.mission && this.lastTouchdown && !s.airborne && s.speed < 4) {
      const atDest = this.lastTouchdown.island && this.lastTouchdown.island.id === this.destination.id;
      const objectivesDone = this.objectivesComplete();
      if (atDest && objectivesDone) this.finishMission(true);
      else if (atDest && !objectivesDone) {
        this.showToast('Landed at the destination, but the job is not finished yet.');
        this.lastTouchdown = null;
      }
    }
    if (s.damage >= 100 && this.mode === 'flying') this.finishMission(false, 'The airframe gave up. The mail is drying on a beach somewhere.');
    if (!this.mission && !s.airborne && s.speed < 1 && s.throttle < 0.05 && this.missionTime > 20) {
      this.showToast('Parked. Esc for the board, or throttle up and go again.', 5);
      this.missionTime = 0;
    }
  }

  objectivesComplete() {
    const m = this.mission;
    if (!m) return false;
    if (m.kind === 'rings') return this.nextRing >= this.rings.length;
    if (m.kind === 'drop') return this.cargoDropped;
    if (m.kind === 'photo') return this.photoTaken;
    return true;
  }

  onTouchdown(touch) {
    this.lastTouchdown = touch;
    this.audio.touchdownThump(touch.sink);
    this.showBanner(`Touchdown ${touch.grade} — ${touch.score}/100 · ${touch.verdict}`, 3.6);
    if (touch.island && !this.save.landedIslands.includes(touch.island.id)) {
      this.save.landedIslands.push(touch.island.id);
      if (this.save.landedIslands.length >= 6) this.unlock('island-hopper');
      if (this.save.landedIslands.length >= 12) this.unlock('full-chart');
      this.persist();
    }
    if (touch.grade === 'S') this.unlock('greased');
    if (this.state.fuel <= 0) this.unlock('dead-stick');
  }

  checkRings() {
    if (!this.mission || this.mission.kind !== 'rings') return;
    const ring = this.rings[this.nextRing];
    if (!ring) return;
    const s = this.state;
    const d = Math.hypot(s.x - ring.x, s.z - ring.z);
    const dy = Math.abs(s.y - ring.y);
    if (d < ring.radius * 0.92 && dy < ring.radius * 0.92) {
      this.nextRing += 1;
      this.ringCombo += 1;
      this.save.ringsTotal += 1;
      this.score += 60 + this.ringCombo * 10;
      this.audio.ringChime(this.ringCombo);
      this.showToast(`Ring ${this.nextRing}/${this.rings.length} threaded! +${60 + this.ringCombo * 10}★`);
      if (this.save.ringsTotal >= 25) this.unlock('ring-master');
      this.persist();
      this.updateObjective();
    }
  }

  checkPhoto() {
    if (!this.mission || this.mission.kind !== 'photo' || this.photoTaken) return;
    const dest = this.destination;
    const lx = dest.x - dest.r * 0.52, lz = dest.z + dest.r * 0.4;
    const d = Math.hypot(this.state.x - lx, this.state.z - lz);
    const agl = this.state.y - terrainHeight(lx, lz);
    if (d < 520 && agl > 40 && agl < 330 && this.state.airborne) {
      this.photoTaken = true;
      this.save.photosTotal += 1;
      this.score += 150;
      this.audio.photoShutter();
      this.showBanner('📷 Photograph taken! Now land and deliver the plate.', 3.6);
      if (this.save.photosTotal >= 5) this.unlock('photo-finish');
      this.persist();
      this.updateObjective();
    }
  }

  releaseCargo() {
    const s = this.state;
    if (!this.mission || this.mission.kind !== 'drop' || this.cargoDropped || !s.cargoAboard) return;
    if (!s.airborne) { this.showToast('You must be airborne to drop cargo.'); return; }
    s.cargoAboard = false;
    const hdg = s.heading * DEG;
    this.fallingCargo = {
      x: s.x, y: s.y - 3, z: s.z,
      vx: Math.sin(hdg) * s.speed * 0.55, vz: Math.cos(hdg) * s.speed * 0.55, vy: 0,
    };
    this.audio.cargoRelease();
    this.showToast('Cargo away!');
  }

  updateFallingCargo(dt) {
    const c = this.fallingCargo;
    if (!c) return;
    c.vy = Math.max(c.vy - dt * 14, -13);
    c.vx *= 1 - dt * 0.7;
    c.vz *= 1 - dt * 0.7;
    c.x += (c.vx + this.state.windX * 0.6) * dt;
    c.z += (c.vz + this.state.windZ * 0.6) * dt;
    c.y += c.vy * dt;
    const ground = terrainHeight(c.x, c.z);
    if (c.y <= ground + 1) {
      const miss = Math.hypot(c.x - this.dropZone.x, c.z - this.dropZone.z);
      this.cargoDropped = true;
      this.dropScore = Math.max(0, Math.round(300 - miss * 1.6));
      this.score += this.dropScore;
      this.showBanner(miss < 30
        ? `Dead centre! Cargo landed ${Math.round(miss)} m from the mark. +${this.dropScore}★`
        : `Cargo down ${Math.round(miss)} m from the mark. +${this.dropScore}★`, 4);
      if (miss < 25) this.unlock('drop-zone');
      this.fallingCargo = null;
      this.updateObjective();
    }
  }

  unlock(id) {
    if (this.save.achievements.includes(id)) return;
    this.save.achievements.push(id);
    this.pendingAchievements = this.pendingAchievements || [];
    this.pendingAchievements.push(id);
    this.persist();
  }

  finishMission(success, failureReason = '') {
    const m = this.mission;
    const diff = DIFFICULTIES[this.difficulty];
    const lines = [];
    let total = this.score;
    const newAchievements = [];
    if (m) {
      lines.push(['Mission', m.name]);
      lines.push(['Time', `${formatClock(this.missionTime)} (par ${formatClock(m.par)})`]);
      if (this.lastTouchdown) lines.push(['Landing', `${this.lastTouchdown.grade} · ${this.lastTouchdown.score}/100`]);
      lines.push(['Fuel remaining', `${Math.round(this.state.fuel)} L`]);
      lines.push(['Airframe', `${Math.round(100 - this.state.damage)}%`]);
      if (success) {
        const timeBonus = Math.max(0, Math.round((m.par - this.missionTime) * 1.2));
        const landingBonus = this.lastTouchdown ? this.lastTouchdown.score * 2 : 0;
        const gentleBonus = m.kind === 'rescue' && this.lastTouchdown && this.lastTouchdown.sink < 1.6 ? 160 : 0;
        total += m.reward + timeBonus + landingBonus + gentleBonus;
        lines.push(['Delivery fee', `${m.reward}★`]);
        if (timeBonus) lines.push(['Under-par bonus', `${timeBonus}★`]);
        if (landingBonus) lines.push(['Landing bonus', `${landingBonus}★`]);
        if (gentleBonus) lines.push(['Gentle rescue bonus', `${gentleBonus}★`]);
        let stamps = 1;
        if (this.missionTime < m.par) stamps += 1;
        if (this.lastTouchdown && (this.lastTouchdown.grade === 'S' || this.lastTouchdown.grade === 'A')) stamps += 1;
        if (!this.save.completed.includes(m.id)) {
          this.save.completed.push(m.id);
          this.save.stamps += stamps;
          lines.push(['Stamps earned', `✉ ${stamps} (total ${this.save.stamps})`]);
        }
        const prevBest = this.save.bestTimes[m.id];
        if (!prevBest || this.missionTime < prevBest) this.save.bestTimes[m.id] = Math.round(this.missionTime);
        if (this.state.damage < 1) {
          this.save.cleanMissions += 1;
          if (this.save.cleanMissions >= 10) this.unlock('untouchable');
        }
        this.unlock('first-flight');
        if (m.weather === 'night') this.unlock('night-owl');
        if (m.weather === 'storm') this.unlock('storm-rider');
        if (m.kg >= 300) this.unlock('heavy-hauler');
        if (m.kind === 'timed' && this.state.fuel > this.plane.fuelTank * 0.6) this.unlock('fuel-miser');
        if (this.save.completed.length >= MISSIONS.length) this.unlock('postmaster');
        this.audio.deliveryStamp();
      }
    }
    total = Math.round(total * diff.scoreScale);
    this.save.bestScore = Math.max(this.save.bestScore, total);
    if (m && total > 0) {
      this.save.leaderboard.push({ name: 'Postie', score: total, mission: m.name });
      this.save.leaderboard.sort((a, b) => b.score - a.score);
      this.save.leaderboard = this.save.leaderboard.slice(0, 8);
    }
    for (const id of this.pendingAchievements || []) {
      const found = ACHIEVEMENTS_LOOKUP(id);
      if (found) newAchievements.push(found);
    }
    this.pendingAchievements = [];
    this.persist();
    this.debrief = {
      success,
      title: success ? 'Delivery complete' : 'Sortie failed',
      subtitle: success
        ? `${m ? m.cargo : 'The mail'} arrived at ${this.destination ? this.destination.name : 'home'}.`
        : failureReason,
      lines, score: total, newAchievements,
    };
    this.mode = 'debrief';
  }

  // ---- drawing ---------------------------------------------------------
  draw() {
    const { ctx, w, h } = this;
    this.renderer.draw(ctx, w, h, this);
    if (this.mode === 'flying' || this.mode === 'paused' || this.mode === 'debrief') {
      drawFlightHud(ctx, w, h, this);
    }
    if (this.mode === 'title') drawTitleScreen(ctx, w, h, this);
    else if (this.mode === 'board') drawMissionBoard(ctx, w, h, this);
    else if (this.mode === 'help') drawHelpCard(ctx, w, h);
    else if (this.mode === 'paused') drawPauseCard(ctx, w, h, this);
    else if (this.mode === 'debrief') drawDebrief(ctx, w, h, this);
  }

  // ---- input -----------------------------------------------------------
  bindInput() {
    window.addEventListener('keydown', (ev) => {
      const key = ev.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) ev.preventDefault();
      this.audio.ensureStarted();
      if (!ev.repeat) this.onKeyDown(key, ev);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (ev) => this.keys.delete(ev.key.toLowerCase()));
    this.canvas.addEventListener('mousedown', (ev) => {
      this.audio.ensureStarted();
      this.mouse.down = true;
      this.mouse.x = ev.clientX;
      this.mouse.y = ev.clientY;
      this.onClick(ev.clientX, ev.clientY);
    });
    window.addEventListener('mouseup', () => {
      this.mouse.down = false;
      this.mouse.pitch = 0;
      this.mouse.roll = 0;
    });
    window.addEventListener('mousemove', (ev) => {
      if (!this.mouse.down || this.mode !== 'flying') return;
      this.mouse.roll = clamp((ev.clientX - this.mouse.x) / 190, -1, 1);
      this.mouse.pitch = clamp((this.mouse.y - ev.clientY) / 170, -1, 1);
    });
    window.addEventListener('wheel', (ev) => {
      if (this.mode === 'flying') {
        this.state.throttle = clamp(this.state.throttle - Math.sign(ev.deltaY) * 0.06, 0, 1);
      }
    }, { passive: true });
  }

  onClick(x, y) {
    const { w, h } = this;
    if (this.mode === 'title') {
      for (let i = 0; i < 4; i++) {
        const iy = h * 0.47 + i * 74;
        if (Math.abs(x - w / 2) < 330 && Math.abs(y - iy) < 32) {
          this.menuIndex = i;
          this.activateTitleItem();
          return;
        }
      }
    } else if (this.mode === 'board') {
      const colW = Math.min(428, w * 0.335);
      for (let i = 0; i < MISSIONS.length; i++) {
        const col = Math.floor(i / 15), row = i % 15;
        const mx = 44 + col * (colW + 22), my = 112 + row * 38;
        if (x > mx - 8 && x < mx + colW && Math.abs(y - my) < 17) {
          this.boardIndex = i;
          this.boardFocus = 'missions';
          this.startMission(MISSIONS[i]);
          return;
        }
      }
    }
  }

  activateTitleItem() {
    this.audio.uiClick();
    if (this.menuIndex === 0) {
      const next = MISSIONS.find((m) => !this.save.completed.includes(m.id)) || MISSIONS[0];
      this.startMission(next);
    } else if (this.menuIndex === 1) this.mode = 'board';
    else if (this.menuIndex === 2) this.startFreeFlight();
    else this.mode = 'help';
  }

  onKeyDown(key, ev) {
    const s = this.state;
    if (key === 'm') {
      this.audio.setMuted(!this.audio.muted);
      this.showToast(this.audio.muted ? 'Sound off' : 'Sound on');
      return;
    }
    if (this.mode === 'title') {
      if (key === 'arrowup') this.menuIndex = (this.menuIndex + 3) % 4;
      else if (key === 'arrowdown') this.menuIndex = (this.menuIndex + 1) % 4;
      else if (key === 'arrowleft') this.difficulty = (this.difficulty + 2) % 3;
      else if (key === 'arrowright') this.difficulty = (this.difficulty + 1) % 3;
      else if (key === 'enter') this.activateTitleItem();
      return;
    }
    if (this.mode === 'board') {
      if (key === 'escape') this.mode = 'title';
      else if (key === 'tab') {
        ev.preventDefault();
        this.boardFocus = this.boardFocus === 'missions' ? 'hangar' : 'missions';
      } else if (this.boardFocus === 'missions') {
        if (key === 'arrowdown') this.boardIndex = Math.min(MISSIONS.length - 1, this.boardIndex + 1);
        else if (key === 'arrowup') this.boardIndex = Math.max(0, this.boardIndex - 1);
        else if (key === 'arrowright') this.boardIndex = Math.min(MISSIONS.length - 1, this.boardIndex + 15);
        else if (key === 'arrowleft') this.boardIndex = Math.max(0, this.boardIndex - 15);
        else if (key === 'enter') this.startMission(MISSIONS[this.boardIndex]);
      } else {
        if (key === 'arrowdown') this.hangarIndex = Math.min(AIRCRAFT.length - 1, this.hangarIndex + 1);
        else if (key === 'arrowup') this.hangarIndex = Math.max(0, this.hangarIndex - 1);
        else if (key === 'enter') {
          const plane = AIRCRAFT[this.hangarIndex];
          if (this.save.stamps >= plane.stamps) {
            this.plane = plane;
            this.save.planeId = plane.id;
            this.persist();
            this.showToast(`${plane.name} rolled out of the hangar.`);
          } else {
            this.showToast(`The ${plane.name} needs ${plane.stamps} stamps.`);
          }
        }
      }
      return;
    }
    if (this.mode === 'help') {
      if (key === 'escape' || key === 'enter' || key === 'h') this.mode = 'title';
      return;
    }
    if (this.mode === 'paused') {
      if (key === 'arrowdown') this.pauseIndex = (this.pauseIndex + 1) % 4;
      else if (key === 'arrowup') this.pauseIndex = (this.pauseIndex + 3) % 4;
      else if (key === 'escape' || key === 'p') this.mode = 'flying';
      else if (key === 'enter') {
        if (this.pauseIndex === 0) this.mode = 'flying';
        else if (this.pauseIndex === 1) { if (this.mission) this.startMission(this.mission); else this.startFreeFlight(); }
        else if (this.pauseIndex === 2) this.mode = 'board';
        else this.mode = 'title';
      }
      return;
    }
    if (this.mode === 'debrief') {
      if (key === 'enter') {
        const next = MISSIONS.find((m) => !this.save.completed.includes(m.id));
        if (next) this.startMission(next);
        else this.mode = 'board';
      } else if (key === 'escape') this.mode = 'board';
      return;
    }
    // Flying keys.
    if (key === 'escape' || key === 'p') { this.mode = 'paused'; this.pauseIndex = 0; }
    else if (key === 'f') {
      s.flaps = (s.flaps + 1) % 3;
      this.showToast(s.flaps ? `Flaps ${s.flaps}/2` : 'Flaps up');
    } else if (key === 'g') {
      s.gearDown = !s.gearDown;
      this.showToast(s.gearDown ? 'Gear down — three greens' : 'Gear up');
    } else if (key === 'b') {
      s.brakes = !s.brakes;
      this.showToast(s.brakes ? 'Brakes set' : 'Brakes released');
    } else if (key === 'c') {
      this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : this.cameraMode === 'cockpit' ? 'orbit' : 'chase';
      this.showToast(`Camera: ${this.cameraMode}`);
    } else if (key === ' ') {
      this.releaseCargo();
    } else if (key === 'x' && !this.mission) {
      const names = Object.keys(WEATHER);
      const idx = names.findIndex((n) => WEATHER[n] === this.weather);
      this.weather = WEATHER[names[(idx + 1) % names.length]];
      this.hour = this.weather.hour;
      this.showToast(`Weather: ${this.weather.name}`);
    } else if (key === 'h') {
      this.mode = 'help';
    } else if (key === 'r') {
      if (this.mission) this.startMission(this.mission);
    }
  }

  // Screenshot poses: ?shot=cover|storm|night|board puts the game in a
  // representative moment so the maker can photograph real renders.
  applyShotPose() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (!shot) return;
    if (shot === 'cover') {
      this.mission = MISSIONS[18];
      this.weather = WEATHER.golden;
      this.hour = 17.9;
      this.destination = islandById('vesper');
      this.plane = AIRCRAFT[1];
      this.state = spawnAirborne(-2050, -360, 285, 84, 60, this.plane, 14);
      this.state.roll = -13;
      this.state.gearDown = false;
      this.state.fuel = 96;
      this.rings = [
        { x: -820, z: -160, y: 300, radius: 70, heading: 84 },
        { x: 700, z: 60, y: 420, radius: 64, heading: 84 },
        { x: 2400, z: 320, y: 500, radius: 64, heading: 84 },
      ];
      this.nextRing = 0;
      this.missionTime = 96;
      this.score = 1240;
      this.mode = 'flying';
      this.updateObjective();
      this.objectiveText = 'Thread ring 1 of 10, then land at Vesper Atoll';
      this.showBanner('Grand Archipelago Circuit — golden hour over Brine Cay', 60);
    } else if (shot === 'storm') {
      this.mission = MISSIONS[16];
      this.weather = WEATHER.storm;
      this.hour = 17.2;
      this.destination = islandById('brine');
      this.plane = AIRCRAFT[3];
      this.state = spawnAirborne(-4300, -2750, 430, 57, 76, this.plane, 16);
      this.state.roll = 17;
      this.state.gearDown = false;
      this.state.fuel = 58;
      this.rings = [];
      this.missionTime = 171;
      this.score = 860;
      this.mode = 'flying';
      this.updateObjective();
      this.showBanner('Sable Cay Storm Post — mind the squall line', 60);
    } else if (shot === 'night') {
      this.mission = MISSIONS[9];
      this.weather = WEATHER.night;
      this.hour = 22.4;
      this.destination = islandById('sable');
      this.plane = AIRCRAFT[5];
      const sable = islandById('sable');
      this.state = spawnAirborne(sable.x + 1520, sable.z + 1310, 215, 228, 46, this.plane, 35);
      this.state.roll = -6;
      this.state.flaps = 2;
      this.state.gearDown = true;
      this.state.throttle = 0.42;
      this.state.fuel = 121;
      this.rings = [];
      this.missionTime = 214;
      this.score = 1530;
      this.mode = 'flying';
      this.updateObjective();
      this.showBanner('Inkport Night Mail — final approach, gear down', 60);
    } else if (shot === 'board') {
      this.save = {
        ...this.save,
        completed: MISSIONS.slice(0, 14).map((m) => m.id),
        stamps: 27, bestScore: 4210,
        achievements: ['first-flight', 'greased', 'ring-master', 'night-owl', 'storm-rider', 'island-hopper', 'photo-finish', 'drop-zone'],
        leaderboard: [
          { name: 'Postie', score: 4210, mission: 'Grand Archipelago Circuit' },
          { name: 'Postie', score: 3680, mission: 'Midnight Comet Trial' },
          { name: 'Postie', score: 3120, mission: 'Cinder Peak Ring of Fire' },
        ],
        bestTimes: { m01: 201, m03: 154, m09: 188 },
      };
      this.plane = AIRCRAFT[4];
      this.boardIndex = 18;
      this.mode = 'board';
      this.weather = WEATHER.golden;
      this.hour = 18.0;
    }
    this.groundBelow = terrainHeight(this.state.x, this.state.z);
  }
}

function ACHIEVEMENTS_LOOKUP(id) {
  const found = ACHIEVEMENTS.find((a) => a.id === id);
  return found ? found.name : null;
}

const canvas = document.getElementById('game');
if (canvas) {
  const game = new MailRunnerGame(canvas);
  window.__mailRunner = game;
}
