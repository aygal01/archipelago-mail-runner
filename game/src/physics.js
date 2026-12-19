// physics.js — the flight model: throttle, pitch, roll and rudder answered
// at every speed, lift that fades into a stall, cargo weight that makes the
// nose heavy, wind drift, turbulence, fuel burn, ground effect, and the
// landing judge that grades every touchdown S, A, B, C or bent metal.

import { terrainHeight, islandById, ISLANDS } from './world.js';

export const DEG = Math.PI / 180;

export function wrapDegrees(d) {
  return ((d % 360) + 360) % 360;
}

export function angleDelta(a, b) {
  let d = wrapDegrees(a - b);
  if (d > 180) d -= 360;
  return d;
}

// A fresh aircraft state parked at the threshold of an island's strip,
// nose along the strip heading, engine idling, brakes set.
export function spawnOnStrip(island, plane, cargoKg) {
  const hdg = island.strip.heading * DEG;
  const back = island.strip.length * 0.42;
  return {
    x: island.x - Math.sin(hdg) * back,
    z: island.z - Math.cos(hdg) * back,
    y: terrainHeight(island.x, island.z) + 2.2,
    heading: island.strip.heading,
    pitch: 0, roll: 0, yawRate: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0, flaps: 0, gearDown: true, brakes: true,
    fuel: plane.fuelTank, cargoKg, cargoAboard: cargoKg > 0,
    damage: 0, airborne: false, stalled: false,
    groundSpeed: 0, windX: 0, windZ: 0,
    distanceFlown: 0, lowTime: 0,
  };
}

// Airborne start used by the screenshot poses and the "air start" option:
// already trimmed, on course for the destination, instruments alive.
export function spawnAirborne(x, z, y, heading, speed, plane, cargoKg) {
  const s = spawnOnStrip(islandById('brine'), plane, cargoKg);
  s.x = x; s.z = z; s.y = y; s.heading = heading;
  s.speed = speed; s.throttle = 0.72; s.brakes = false; s.airborne = true;
  s.pitch = 2;
  return s;
}

// One simulation step. input: {pitch, roll, rudder, throttleDelta} in
// -1..1. env: weather preset + difficulty. Returns event flags the game
// layer turns into sounds, banners and score.
export function stepFlight(s, plane, input, env, dt) {
  const events = { touchdown: null, stallWarning: false, terrainStrike: false };
  const weightFactor = 1 + (s.cargoAboard ? s.cargoKg : 0) / 900;
  const stallSpeed = plane.stall * Math.sqrt(weightFactor) * (1 - s.flaps * 0.09);

  // Throttle lever moves like a lever, not a switch.
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const engineAlive = s.fuel > 0;
  const thrust = engineAlive ? s.throttle * plane.topSpeed * 0.055 : 0;
  if (engineAlive) s.fuel = Math.max(0, s.fuel - dt * (0.25 + s.throttle * 1.15) * weightFactor);

  // Controls bite harder with airflow; at taxi speed the rudder steers.
  const authority = clamp(s.speed / 34, 0.12, 1);
  s.roll += (input.roll * 95 * authority - s.roll * 2.6) * dt;
  s.roll = clamp(s.roll, -72, 72);
  const pitchTarget = input.pitch * 26 * authority;
  s.pitch += (pitchTarget - s.pitch) * Math.min(1, dt * 2.4);
  s.yawRate = Math.sin(s.roll * DEG) * plane.turn * 34 * authority + input.rudder * 9 * authority;
  if (!s.airborne && s.speed > 2) s.yawRate += input.rudder * 16;
  s.heading = wrapDegrees(s.heading + s.yawRate * dt);

  // Energy: thrust fights drag, climbing bleeds speed, diving buys it back.
  const flapDrag = s.flaps * 0.012 * s.speed;
  const gearDrag = s.gearDown ? 0.35 : 0;
  const drag = 0.00042 * s.speed * s.speed + flapDrag + gearDrag * 0.01 * s.speed;
  const gravityAlongPath = Math.sin(s.pitch * DEG) * 9.81 * 0.82;
  s.speed += (thrust - drag - gravityAlongPath) * dt;
  if (s.brakes && !s.airborne) s.speed = Math.max(0, s.speed - dt * 14);
  s.speed = clamp(s.speed, 0, plane.topSpeed * 1.35);

  // Lift: enough airflow holds the flight path at the pitch angle; below
  // the stall the nose drops and the sink rate takes over.
  s.stalled = s.airborne && s.speed < stallSpeed;
  events.stallWarning = s.airborne && s.speed < stallSpeed * 1.18;
  let climb = Math.sin(s.pitch * DEG) * s.speed;
  climb = clamp(climb, -plane.climb * 2.4, plane.climb * (0.4 + s.throttle));
  if (s.stalled) {
    climb -= (stallSpeed - s.speed) * 0.85 + 3.5;
    s.pitch -= dt * 22;
    s.roll += Math.sin(performance.now() * 0.004) * dt * 26;
  }
  // Ground effect: a cushion of lift in the last metres that lets a
  // careful pilot grease it on, and floats a fast one down the strip.
  const ground = terrainHeight(s.x, s.z);
  const agl = s.y - ground;
  if (s.airborne && agl < 9 && s.speed > stallSpeed) climb += (9 - agl) * 0.16;
  s.verticalSpeed += (climb - s.verticalSpeed) * Math.min(1, dt * 1.9);

  // Wind and turbulence push the airframe around its course.
  const windHdg = env.windDir * DEG;
  s.windX = Math.sin(windHdg) * env.windSpeed * env.windScale;
  s.windZ = Math.cos(windHdg) * env.windSpeed * env.windScale;
  const gust = env.turbulence * (s.airborne ? 1 : 0.15);
  const t = performance.now() * 0.001;
  const gustX = Math.sin(t * 1.7 + s.x * 0.002) * gust * 2.4;
  const gustY = Math.sin(t * 2.3 + s.z * 0.003) * gust * 1.6;

  const hdg = s.heading * DEG;
  const vx = Math.sin(hdg) * s.speed + s.windX + gustX;
  const vz = Math.cos(hdg) * s.speed + s.windZ;
  s.groundSpeed = Math.hypot(vx, vz);
  s.x += vx * dt;
  s.z += vz * dt;
  if (s.airborne) {
    s.y += (s.verticalSpeed + gustY) * dt;
    s.distanceFlown += s.groundSpeed * dt;
    if (agl < 60 && ground > 4) s.lowTime += dt;
  }

  // Ground contact: on a strip it is a landing, anywhere else it is a
  // arrival the insurance office hears about.
  const floorY = terrainHeight(s.x, s.z) + 2.2;
  if (s.y <= floorY) {
    if (s.airborne) {
      events.touchdown = judgeTouchdown(s, plane, env);
      s.airborne = false;
    }
    s.y = floorY;
    s.verticalSpeed = 0;
    if (s.pitch < 0) s.pitch = 0;
    if (Math.abs(s.roll) > 14 && s.speed > 18) {
      s.damage += dt * 26 * env.damageScale;
      events.terrainStrike = true;
    }
    // Rolling resistance, and a gentle pull toward the strip centreline
    // so taxiing home feels like a reward, not a chore.
    if (s.throttle < 0.08) s.speed = Math.max(0, s.speed - dt * 3.2);
    s.roll *= Math.max(0, 1 - dt * 5);
  } else if (s.y > floorY + 1.2 && s.speed > stallSpeed * 0.92) {
    s.airborne = true;
  }
  // Rotation: enough speed and a raised nose lifts the wheels.
  if (!s.airborne && s.speed > stallSpeed * 1.04 && s.pitch > 4) {
    s.airborne = true;
    s.y = floorY + 0.4;
    s.verticalSpeed = Math.max(s.verticalSpeed, 1.6);
  }
  s.damage = clamp(s.damage, 0, 100);
  return events;
}

// Grade a touchdown on sink rate, centreline, alignment and speed. The
// verdict text is what the debrief card shows the pilot.
export function judgeTouchdown(s, plane, env) {
  const sink = -Math.min(0, s.verticalSpeed);
  const strip = stripGeometryAt(s.x, s.z);
  const onStrip = strip && strip.along > -strip.length / 2 - 30 && strip.along < strip.length / 2 + 30 && Math.abs(strip.across) < 26;
  const align = strip ? Math.min(Math.abs(angleDelta(s.heading, strip.heading)), Math.abs(angleDelta(s.heading, strip.heading + 180))) : 90;
  let score = 100;
  score -= Math.max(0, sink - 0.7) * 13;
  score -= Math.abs(s.roll) * 1.1;
  if (strip) score -= Math.abs(strip.across) * 0.9 + align * 1.4;
  if (!onStrip) score -= 42;
  if (!s.gearDown) score -= 55;
  score = Math.round(clamp(score, 0, 100));
  const grade = score >= 92 ? 'S' : score >= 78 ? 'A' : score >= 58 ? 'B' : score >= 34 ? 'C' : 'ROUGH';
  const bent = sink > 6.5 || !s.gearDown || Math.abs(s.roll) > 26;
  if (bent) s.damage += (sink > 6.5 ? (sink - 4.5) * 10 : 22) * env.damageScale;
  const verdict =
    grade === 'S' ? 'Greased it — the passengers applaud.' :
    grade === 'A' ? 'A tidy arrival, post intact.' :
    grade === 'B' ? 'Firm, but the mail survived.' :
    grade === 'C' ? 'The cargo felt that one.' :
    'Bent metal and scattered letters.';
  return { score, grade, sink, onStrip: !!onStrip, island: strip ? strip.island : null, verdict, bent };
}

// Where a chart position sits relative to the nearest airstrip: along and
// across in metres, so landings, the approach lights and the HUD localiser
// all agree with each other.
export function stripGeometryAt(x, z) {
  let best = null;
  for (const island of ISLANDS) {
    const hdg = island.strip.heading * DEG;
    const dx = x - island.x, dz = z - island.z;
    const along = dx * Math.sin(hdg) + dz * Math.cos(hdg);
    const across = dx * Math.cos(hdg) - dz * Math.sin(hdg);
    const dist = Math.hypot(dx, dz);
    if (!best || dist < best.dist) {
      best = { island, heading: island.strip.heading, length: island.strip.length, along, across, dist };
    }
  }
  return best;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function bearingTo(s, x, z) {
  return wrapDegrees(Math.atan2(x - s.x, z - s.z) / DEG);
}

export function distanceTo(s, x, z) {
  return Math.hypot(x - s.x, z - s.z);
}
