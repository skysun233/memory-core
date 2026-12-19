'use strict';

const Galaxy = (() => {
  const tau = Math.PI * 2;
  const radius = 457;
  const textureSize = 1536;
  const textureSpan = 1120;
  const armOrder = [0, 2, 1, 3];
  const armColors = ['#779aff', '#9275ff', '#80bcff', '#b37de6'];
  const starColors = ['#aebdff', '#d3dcff', '#e2e8ff', '#fabada', '#ffe1b4'];
  let discTexture;
  const sprites = new Map();
  const palette = ['#7590fa', '#719adb', '#8567d6', '#b174cb', '#4874be'];

  function random(seed) {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function hash(value) {
    let state = 2166136261;
    for (let i = 0; i < value.length; i++) state = Math.imul(state ^ value.charCodeAt(i), 16777619);
    return state >>> 0;
  }

  function spread(next) {
    return (next() + next() + next() - 1.5) * 1.55;
  }

  function armPoint(arm, progress, across = 0, height = 0) {
    const distance = 47 + (radius - 47) * progress;
    const angle = .28 + arm * tau / 4 + 1.93 * Math.log(distance / 47);
    const r = distance + across;
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r, z: height };
  }

  function clusterPoint(x, y, z) {
    const rotation = .28;
    return { x: x * Math.cos(rotation) - y * Math.sin(rotation), y: x * Math.sin(rotation) + y * Math.cos(rotation), z };
  }

  function projection(tilt, roll, spin) {
    const cosTilt = Math.cos(tilt), sinTilt = Math.sin(tilt);
    const cosRoll = Math.cos(roll), sinRoll = Math.sin(roll);
    const cosSpin = Math.cos(spin), sinSpin = Math.sin(spin);
    return {
      cosTilt,
      a: cosRoll * cosSpin - sinRoll * cosTilt * sinSpin,
      b: sinRoll * cosSpin + cosRoll * cosTilt * sinSpin,
      c: -cosRoll * sinSpin - sinRoll * cosTilt * cosSpin,
      d: -sinRoll * sinSpin + cosRoll * cosTilt * cosSpin,
      zx: sinRoll * sinTilt,
      zy: -cosRoll * sinTilt,
      dx: sinSpin * sinTilt,
      dy: cosSpin * sinTilt,
    };
  }

  function camera(side, spin = 0) {
    return projection(side ? 1.27 : .68, -.22, spin);
  }

  function project(point, view, result = {}) {
    result.x = point.x * view.a + point.y * view.c + point.z * view.zx;
    result.y = point.x * view.b + point.y * view.d + point.z * view.zy;
    result.depth = point.x * view.dx + point.y * view.dy + point.z * view.cosTilt;
    return result;
  }

  function layout(groups) {
    for (const [index, group] of groups.entries()) {
      const slot = index % armOrder.length;
      const arm = armOrder[slot];
      const armGroups = Math.ceil((groups.length - slot) / armOrder.length);
      const band = Math.floor(index / armOrder.length);
      const bandStart = .12 + band * .8 / armGroups;
      const bandWidth = .75 / armGroups;
      const labelFraction = bandStart + bandWidth * .83;
      group.labelPoint = armPoint(arm, labelFraction, Math.min(32, 13 + bandWidth * 23));
      group.accent = armColors[arm];
      for (const [order, node] of group.nodes.entries()) {
        const seed = hash(group.key + ':' + (node.event.id || '') + ':' + order);
        const next = random(seed);
        const relative = (order + .28 + next() * .44) / group.nodes.length;
        const armIndex = groups.length === 1 ? armOrder[order % armOrder.length] : arm;
        const progress = node.layer?.layers.includes('work') ? .042 + next()*.12 :
          groups.length === 1 ? .10 + .87 * relative : bandStart + bandWidth * relative;
        const width = 12 + progress * 29;
        node.point = armPoint(armIndex, progress, spread(next) * width, spread(next) * (9 + 11 * progress));
        node.twinklePhase = next() * tau;
        node.twinkleRate = .9 + next() * 1.4;
      }
      for (const node of group.nodes) {
        if (!node.parent || !node.layer.layers.includes('episode')) continue;
        const p=node.parent.point, angle=node.twinklePhase, radius=17+node.twinkleRate*5;
        node.point={x:p.x+radius*Math.cos(angle), y:p.y+radius*Math.sin(angle), z:p.z+6};
      }
    }
  }

  function createAtmosphere() {
    const next = random(141658);
    const gas = [];
    const dust = [];
    const stars = [];
    for (let arm = 0; arm < 4; arm++) {
      const major = arm % 2 === 0;
      const armWeight = major ? 1 : .62;
      for (let index = 0; index < 92; index++) {
        const progress = (index + next() * .5) / 92;
        const armWidth = 14 + progress * 22;
        const hue = progress < .17 ? '#a089d5' : palette[(index * 3 + arm) % palette.length];
        const fade = Math.sin(Math.PI * (.14 + progress * .85));
        gas.push({
          point: armPoint(arm, progress, spread(next) * armWidth, spread(next) * 14),
          color: hue, size: (21 + next() * 36) * (1 + progress * .35),
          alpha: (.095 + next() * .068) * armWeight * (.35 + fade * .65),
        });
        if (index > 7 && index < 79) {
          dust.push({
            point: armPoint(arm, progress, -(8 + progress * 22) + spread(next) * 10, 0),
            size: 9 + progress * 16 + next() * 12,
            alpha: .14 + next() * .07,
          });
        }
      }
      for (let index = 0; index < (major ? 1580 : 980); index++) {
        const progress = Math.pow(next(), 1.27);
        const gap = spread(next) * (14 + progress * 28);
        const bright = next();
        stars.push({
          point: armPoint(arm, progress, gap, spread(next) * (12 + progress * 13)),
          color: starColors[Math.floor(next() * starColors.length)],
          size: bright > .987 ? 1.85 : .39 + next() * 1.02,
          alpha: (.10 + Math.pow(bright, 2.2) * .59) * (.8 + armWeight * .2) * (1 - progress * .33),
        });
      }
    }

    for (let index = 0; index < 820; index++) {
      const bright = next();
      stars.push({
        point: clusterPoint(spread(next) * 97, spread(next) * 43, spread(next) * 48),
        color: bright > .72 ? '#fff4d2' : '#f7b78c',
        size: .45 + next() * 1.15,
        alpha: .10 + bright * bright * .45,
      });
    }

    for (let index = 0; index < 780; index++) {
      const angle = next() * tau;
      const r = Math.pow(next(), .64) * radius * 1.06;
      stars.push({
        point: { x: Math.cos(angle) * r, y: Math.sin(angle) * r, z: spread(next) * 26 },
        color: starColors[index % 3],
        size: .34 + next() * .56,
        alpha: (.04 + next() * .16) * (1 - r / (radius * 1.25)),
      });
    }
    return { gas, dust, stars };
  }

  const atmosphere = createAtmosphere();

  function glow(color) {
    if (sprites.has(color)) return sprites.get(color);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const paint = canvas.getContext('2d');
    const gradient = paint.createRadialGradient(48, 48, 0, 48, 48, 48);
    gradient.addColorStop(0, color);
    gradient.addColorStop(.24, color + 'b0');
    gradient.addColorStop(.57, color + '2a');
    gradient.addColorStop(1, color + '00');
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, 96, 96);
    sprites.set(color, canvas);
    return canvas;
  }

  function paintAtmosphere(paint, x, y, scale) {
    const stamp = (point, size, color, alpha, height = size) => {
      const cx = x + point.x * scale;
      const cy = y + point.y * scale;
      const rx = size * scale;
      const ry = height * scale;
      paint.globalAlpha = alpha;
      paint.drawImage(glow(color), cx - rx, cy - ry, rx * 2, ry * 2);
    };

    paint.save();
    paint.globalCompositeOperation = 'lighter';
    stamp(clusterPoint(0, 0, 0), 328, '#44346e', .23, 255);
    for (const [index, gas] of atmosphere.gas.entries()) {
      if (index % 3 === 0) {
        stamp(gas.point, gas.size * 1.7, gas.color, gas.alpha * .26, gas.size * 1.35);
      }
      stamp(gas.point, gas.size, gas.color, gas.alpha);
    }
    paint.globalCompositeOperation = 'destination-out';
    for (const dust of atmosphere.dust) {
      stamp(dust.point, dust.size, '#ffffff', dust.alpha);
    }

    paint.globalCompositeOperation = 'lighter';
    for (const [cx, spreadX, spreadY, color, alpha] of [
      [0, 149, 66, '#cd9874', .24],
      [-49, 79, 43, '#e5aa8d', .19],
      [49, 79, 43, '#e5aa8d', .19],
      [0, 91, 55, '#efbb91', .33],
      [-22, 60, 43, '#f9c597', .25],
      [26, 60, 43, '#f9c597', .25],
      [0, 45, 38, '#ffdeb3', .56],
      [0, 20, 16, '#fff0d8', .58],
    ]) {
      stamp(clusterPoint(cx, 0, 0), spreadX, color, alpha, spreadY);
    }
    paint.globalCompositeOperation = 'source-over';
    for (const star of atmosphere.stars) {
      const size = star.size * scale;
      paint.fillStyle = star.color;
      paint.globalAlpha = star.alpha;
      paint.fillRect(x + star.point.x * scale - size / 2, y + star.point.y * scale - size / 2, size, size);
    }
    paint.restore();
  }

  function drawBackground(paint, view, x, y, scale, muted) {
    if (!discTexture) {
      discTexture = document.createElement('canvas');
      discTexture.width = discTexture.height = textureSize;
      paintAtmosphere(discTexture.getContext('2d'), textureSize / 2, textureSize / 2, textureSize / textureSpan);
    }
    const opacity = muted ? .37 : 1;
    const extent = textureSpan / 2;
    paint.save();
    paint.globalAlpha = opacity;
    // The same disk projection drives the texture and every interactive star.
    paint.transform(view.a * scale, view.b * scale, view.c * scale, view.d * scale, x, y);
    paint.drawImage(discTexture, -extent, -extent, textureSpan, textureSpan);
    paint.restore();
    const bulgeX = 66 * scale;
    const bulgeY = (16 + view.cosTilt * 16) * scale;
    paint.save();
    paint.globalCompositeOperation = 'lighter';
    paint.globalAlpha = opacity * (1 - view.cosTilt) * .36;
    paint.drawImage(glow('#fccda2'), x - bulgeX, y - bulgeY, bulgeX * 2, bulgeY * 2);
    paint.restore();
  }

  function bounds(view) {
    const points = Array.from({ length: 32 }, (_, index) => {
      const angle = index * tau / 32;
      return project({ x: 478 * Math.cos(angle), y: 478 * Math.sin(angle), z: 0 }, view);
    });
    return {
      left: Math.min(...points.map((point) => point.x)) - 8,
      right: Math.max(...points.map((point) => point.x)) + 8,
      top: Math.min(...points.map((point) => point.y)) - 24,
      bottom: Math.max(...points.map((point) => point.y)) + 24,
    };
  }

  return { bounds, camera, drawBackground, layout, project };
})();
