import * as THREE from 'three';

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable tangent-space normal map from a grayscale height canvas.
 */
function buildNormalFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const dst = outCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      d[idx] = Math.floor(((-dx * invLen) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.floor(((-dy * invLen) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.floor(((dz * invLen) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return finalizeTexture(outCanvas, anisotropy, repeatX, repeatY, false);
}

export interface ProceduralTexturePack {
  forestGround: THREE.CanvasTexture;
  forestGroundNormal: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  dirtTrail: THREE.CanvasTexture;
  brickWall: THREE.CanvasTexture;
  brickNormal: THREE.CanvasTexture;
  concreteWall: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  woodCabin: THREE.CanvasTexture;
  woodCabinNormal: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  corrugatedMetal: THREE.CanvasTexture;
  corrugatedNormal: THREE.CanvasTexture;
  treeBark: THREE.CanvasTexture;
  treeBarkNormal: THREE.CanvasTexture;
  windowFacade: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  pineBough: THREE.CanvasTexture;
  grassBlade: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  mistPuff: THREE.CanvasTexture;
  dinerSign: THREE.CanvasTexture;
  depotSign: THREE.CanvasTexture;
  bunkerSign: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  bunkerFloor: THREE.CanvasTexture;
  manhole: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(anisotropy: number): ProceduralTexturePack {
  const all: THREE.Texture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. Dark Pacific-Northwest Forest Floor (Albedo + Normal)
  const forestAlbedoC = document.createElement('canvas');
  forestAlbedoC.width = 512;
  forestAlbedoC.height = 512;
  const forestHeightC = document.createElement('canvas');
  forestHeightC.width = 512;
  forestHeightC.height = 512;
  {
    const ctx = forestAlbedoC.getContext('2d')!;
    const hCtx = forestHeightC.getContext('2d')!;
    const rng = createRng(101);
    ctx.fillStyle = '#1b2416';
    ctx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 650; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 6 + rng() * 32;
      const shade = rng();
      ctx.fillStyle =
        shade < 0.32
          ? 'rgba(22, 34, 17, 0.42)'
          : shade < 0.65
            ? 'rgba(38, 48, 25, 0.32)'
            : 'rgba(56, 40, 24, 0.34)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const hv = Math.floor(60 + rng() * 110);
      hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
      hCtx.beginPath();
      hCtx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      hCtx.fill();
    }
    for (let i = 0; i < 4200; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const len = 3 + rng() * 11;
      const ang = rng() * Math.PI * 2;
      const isNeedle = rng() < 0.34;
      ctx.strokeStyle = isNeedle
        ? 'rgba(92, 66, 36, 0.62)'
        : rng() < 0.72
          ? 'rgba(42, 64, 28, 0.72)'
          : 'rgba(64, 88, 38, 0.56)';
      ctx.lineWidth = isNeedle ? 1.1 : 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();

      hCtx.strokeStyle = 'rgba(210,210,210,0.45)';
      hCtx.beginPath();
      hCtx.moveTo(x, y);
      hCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      hCtx.stroke();
    }
  }
  const forestGround = track(finalizeTexture(forestAlbedoC, anisotropy, 28, 28, true));
  const forestGroundNormal = track(buildNormalFromHeight(forestHeightC, 2.4, anisotropy, 28, 28));

  // 2. Wet Rain-Dampened North American Asphalt (Albedo + Normal + Roughness puddles!)
  const asphaltC = document.createElement('canvas');
  asphaltC.width = 512;
  asphaltC.height = 512;
  const asphaltHC = document.createElement('canvas');
  asphaltHC.width = 512;
  asphaltHC.height = 512;
  const asphaltRC = document.createElement('canvas');
  asphaltRC.width = 512;
  asphaltRC.height = 512;
  {
    const ctx = asphaltC.getContext('2d')!;
    const hCtx = asphaltHC.getContext('2d')!;
    const rCtx = asphaltRC.getContext('2d')!;
    const rng = createRng(202);
    ctx.fillStyle = '#1c2024';
    ctx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#7c7c7c';
    hCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = '#d4d4d4'; // default matte road
    rCtx.fillRect(0, 0, 512, 512);

    // Fine aggregate gravel grain
    for (let i = 0; i < 16000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = Math.floor(18 + rng() * 44);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(x, y, 2, 2);
      const hv = Math.floor(90 + rng() * 90);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 2, 2);
    }
    // Hairline cracks
    for (let c = 0; c < 12; c++) {
      let cx = rng() * 512;
      let cy = rng() * 512;
      ctx.strokeStyle = 'rgba(8,10,12,0.75)';
      hCtx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 1.4;
      hCtx.lineWidth = 2.0;
      ctx.beginPath();
      hCtx.beginPath();
      ctx.moveTo(cx, cy);
      hCtx.moveTo(cx, cy);
      for (let s = 0; s < 14; s++) {
        cx += (rng() - 0.5) * 32;
        cy += (rng() - 0.5) * 32;
        ctx.lineTo(cx, cy);
        hCtx.lineTo(cx, cy);
      }
      ctx.stroke();
      hCtx.stroke();
    }
    // Damp reflective rain puddles (low roughness dark areas!)
    for (let i = 0; i < 18; i++) {
      const px = rng() * 512;
      const py = rng() * 512;
      const pr = 40 + rng() * 88;
      const g = ctx.createRadialGradient(px, py, 8, px, py, pr);
      g.addColorStop(0, 'rgba(9,12,16,0.52)');
      g.addColorStop(1, 'rgba(9,12,16,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      const rg = rCtx.createRadialGradient(px, py, 6, px, py, pr);
      rg.addColorStop(0, 'rgba(26,26,26,0.92)'); // glassy puddle reflection!
      rg.addColorStop(0.65, 'rgba(72,72,72,0.7)');
      rg.addColorStop(1, 'rgba(210,210,210,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, 0, 512, 512);
    }
    // Tire wear polish
    rCtx.fillStyle = 'rgba(130,130,130,0.45)';
    rCtx.fillRect(102, 0, 62, 512);
    rCtx.fillRect(348, 0, 62, 512);
  }
  const asphalt = track(finalizeTexture(asphaltC, anisotropy, 2, 10, true));
  const asphaltNormal = track(buildNormalFromHeight(asphaltHC, 2.0, anisotropy, 2, 10));
  const asphaltRoughness = track(finalizeTexture(asphaltRC, anisotropy, 2, 10, false));

  // 3. Concrete Sidewalk slabs + recessed joints
  const swC = document.createElement('canvas');
  swC.width = 512;
  swC.height = 512;
  const swHC = document.createElement('canvas');
  swHC.width = 512;
  swHC.height = 512;
  {
    const ctx = swC.getContext('2d')!;
    const hCtx = swHC.getContext('2d')!;
    const rng = createRng(303);
    ctx.fillStyle = '#5c6064';
    ctx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6000; i++) {
      const v = Math.floor(74 + rng() * 36);
      const x = rng() * 512;
      const y = rng() * 512;
      ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.42)`;
      ctx.fillRect(x, y, 2, 2);
      const hv = Math.floor(175 + rng() * 45);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(22,25,28,0.8)';
    hCtx.strokeStyle = '#181818';
    ctx.lineWidth = 4;
    hCtx.lineWidth = 6;
    for (let p = 0; p <= 512; p += 128) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
      hCtx.beginPath(); hCtx.moveTo(p, 0); hCtx.lineTo(p, 512); hCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(0, p); hCtx.lineTo(512, p); hCtx.stroke();
    }
  }
  const sidewalk = track(finalizeTexture(swC, anisotropy, 6, 6, true));
  const sidewalkNormal = track(buildNormalFromHeight(swHC, 2.8, anisotropy, 6, 6));

  // 4. Forest Dirt Logging Trail
  const dirtTrail = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const rng = createRng(404);
      ctx.fillStyle = '#403020';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4200; i++) {
        const shade = rng();
        ctx.fillStyle =
          shade < 0.45
            ? 'rgba(48,35,22,0.58)'
            : shade < 0.8
              ? 'rgba(86,66,44,0.48)'
              : 'rgba(116,102,82,0.36)';
        ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 3, 2 + rng() * 3);
      }
      return finalizeTexture(c, anisotropy, 1, 14, true);
    })()
  );

  // 5. Weathered North American Red Brick (Albedo + Deep Mortar Normal)
  const brC = document.createElement('canvas');
  brC.width = 512;
  brC.height = 512;
  const brHC = document.createElement('canvas');
  brHC.width = 512;
  brHC.height = 512;
  {
    const ctx = brC.getContext('2d')!;
    const hCtx = brHC.getContext('2d')!;
    const rng = createRng(505);
    ctx.fillStyle = '#433f3a';
    ctx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#262626';
    hCtx.fillRect(0, 0, 512, 512);
    const bw = 64;
    const bh = 28;
    for (let row = 0; row < 20; row++) {
      const y = row * (bh + 4);
      const offset = row % 2 === 0 ? 0 : bw / 2;
      for (let col = -1; col < 10; col++) {
        const x = col * (bw + 4) + offset;
        const r = Math.floor(96 + rng() * 48);
        const g = Math.floor(42 + rng() * 24);
        const b = Math.floor(34 + rng() * 18);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, bw, bh);
        const hv = Math.floor(178 + rng() * 56);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(x, y, bw, bh);
        // Brick grain pitting
        for (let p = 0; p < 12; p++) {
          ctx.fillStyle = `rgba(0,0,0,${rng() * 0.2})`;
          ctx.fillRect(x + rng() * bw, y + rng() * bh, 3, 2);
        }
      }
    }
  }
  const brickWall = track(finalizeTexture(brC, anisotropy, 2.5, 1.5, true));
  const brickNormal = track(buildNormalFromHeight(brHC, 3.6, anisotropy, 2.5, 1.5));

  // 6. Grimy Concrete Wall (Albedo + Normal)
  const ccC = document.createElement('canvas');
  ccC.width = 256;
  ccC.height = 256;
  const ccHC = document.createElement('canvas');
  ccHC.width = 256;
  ccHC.height = 256;
  {
    const ctx = ccC.getContext('2d')!;
    const hCtx = ccHC.getContext('2d')!;
    const rng = createRng(606);
    ctx.fillStyle = '#60666b';
    ctx.fillRect(0, 0, 256, 256);
    hCtx.fillStyle = '#a0a0a0';
    hCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3600; i++) {
      const v = Math.floor(72 + rng() * 48);
      const x = rng() * 256;
      const y = rng() * 256;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.34)`;
      ctx.fillRect(x, y, 2, 2);
      const hv = Math.floor(110 + rng() * 80);
      hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.45)`;
      hCtx.fillRect(x, y, 2, 2);
    }
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = 'rgba(24,28,32,0.22)';
      ctx.fillRect(rng() * 256, 0, 2 + rng() * 8, rng() * 256);
    }
    // Panel seam lines
    ctx.strokeStyle = 'rgba(28,32,36,0.45)';
    hCtx.strokeStyle = '#303030';
    ctx.lineWidth = 2;
    hCtx.lineWidth = 3;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.strokeRect(128, 128, 128, 128);
    hCtx.strokeRect(0, 0, 128, 128);
    hCtx.strokeRect(128, 128, 128, 128);
  }
  const concreteWall = track(finalizeTexture(ccC, anisotropy, 2, 1.5, true));
  const concreteNormal = track(buildNormalFromHeight(ccHC, 2.2, anisotropy, 2, 1.5));

  // 7. Timber Log Cabin Wall (Albedo + Rounded Log Normal)
  const wcC = document.createElement('canvas');
  wcC.width = 512;
  wcC.height = 512;
  const wcHC = document.createElement('canvas');
  wcHC.width = 512;
  wcHC.height = 512;
  {
    const ctx = wcC.getContext('2d')!;
    const hCtx = wcHC.getContext('2d')!;
    const rng = createRng(707);
    const planks = 8;
    const ph = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const grad = ctx.createLinearGradient(0, y, 0, y + ph);
      grad.addColorStop(0, '#1e140d');
      grad.addColorStop(0.28, '#5a3d25');
      grad.addColorStop(0.55, '#472e1c');
      grad.addColorStop(1, '#1a110b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, 512, ph);

      const hGrad = hCtx.createLinearGradient(0, y, 0, y + ph);
      hGrad.addColorStop(0, '#0c0c0c');
      hGrad.addColorStop(0.5, '#f0f0f0');
      hGrad.addColorStop(1, '#0c0c0c');
      hCtx.fillStyle = hGrad;
      hCtx.fillRect(0, y, 512, ph);

      for (let g = 0; g < 60; g++) {
        ctx.strokeStyle = `rgba(22,14,8,${0.14 + rng() * 0.22})`;
        ctx.beginPath();
        const gy = y + rng() * ph;
        ctx.moveTo(0, gy);
        ctx.lineTo(512, gy + (rng() - 0.5) * 4);
        ctx.stroke();
      }
    }
  }
  const woodCabin = track(finalizeTexture(wcC, anisotropy, 2, 1.2, true));
  const woodCabinNormal = track(buildNormalFromHeight(wcHC, 4.2, anisotropy, 2, 1.2));

  // 8. Interior Wooden Plank Floor
  const woodFloor = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const rng = createRng(808);
      ctx.fillStyle = '#332418';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        const shade = Math.floor((rng() - 0.5) * 20);
        ctx.fillStyle = `rgb(${64 + shade},${44 + shade},${29 + shade})`;
        ctx.fillRect(0, i * 32 + 1, 256, 30);
      }
      return finalizeTexture(c, anisotropy, 3, 3, true);
    })()
  );

  // 9. Corrugated Warehouse Steel (Albedo + Ribbed Normal)
  const cmC = document.createElement('canvas');
  cmC.width = 256;
  cmC.height = 256;
  const cmHC = document.createElement('canvas');
  cmHC.width = 256;
  cmHC.height = 256;
  {
    const ctx = cmC.getContext('2d')!;
    const hCtx = cmHC.getContext('2d')!;
    const rng = createRng(909);
    for (let x = 0; x < 256; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#242a30');
      g.addColorStop(0.5, '#525d68');
      g.addColorStop(1, '#20252b');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, 256);

      const hg = hCtx.createLinearGradient(x, 0, x + 16, 0);
      hg.addColorStop(0, '#101010');
      hg.addColorStop(0.5, '#f2f2f2');
      hg.addColorStop(1, '#101010');
      hCtx.fillStyle = hg;
      hCtx.fillRect(x, 0, 16, 256);
    }
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = `rgba(116,64,32,${0.12 + rng() * 0.16})`;
      ctx.fillRect(rng() * 256, 150 + rng() * 106, 4 + rng() * 14, 10 + rng() * 55);
    }
  }
  const corrugatedMetal = track(finalizeTexture(cmC, anisotropy, 4, 1, true));
  const corrugatedNormal = track(buildNormalFromHeight(cmHC, 4.5, anisotropy, 4, 1));

  // 10. Douglas Fir Bark (Albedo + Deep Furrow Normal)
  const tbC = document.createElement('canvas');
  tbC.width = 256;
  tbC.height = 256;
  const tbHC = document.createElement('canvas');
  tbHC.width = 256;
  tbHC.height = 256;
  {
    const ctx = tbC.getContext('2d')!;
    const hCtx = tbHC.getContext('2d')!;
    const rng = createRng(1010);
    ctx.fillStyle = '#2d1f15';
    ctx.fillRect(0, 0, 256, 256);
    hCtx.fillStyle = '#606060';
    hCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 220; i++) {
      const dark = rng() < 0.5;
      const x = rng() * 256;
      const y = rng() * 256;
      const w = 3 + rng() * 7;
      const h = 18 + rng() * 52;
      ctx.fillStyle = dark ? '#1c120b' : '#4a3423';
      ctx.fillRect(x, y, w, h);
      hCtx.fillStyle = dark ? '#1e1e1e' : '#e0e0e0';
      hCtx.fillRect(x, y, w, h);
    }
  }
  const treeBark = track(finalizeTexture(tbC, anisotropy, 1, 2.5, true));
  const treeBarkNormal = track(buildNormalFromHeight(tbHC, 4.0, anisotropy, 1, 2.5));

  // 11. Distant City Building Window Grid
  const windowFacade = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const rng = createRng(1111);
      ctx.fillStyle = '#181d25';
      ctx.fillRect(0, 0, 256, 512);
      const cols = 6;
      const rows = 16;
      const cw = 256 / cols;
      const rh = 512 / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const lit = rng();
          if (lit < 0.28) {
            ctx.fillStyle = rng() < 0.72 ? '#f0b86c' : '#8cb8de';
          } else if (lit < 0.44) {
            ctx.fillStyle = '#384654';
          } else {
            ctx.fillStyle = '#0e1217';
          }
          ctx.fillRect(col * cw + 7, r * rh + 7, cw - 14, rh - 14);
        }
      }
      return finalizeTexture(c, anisotropy, 1, 1, true);
    })()
  );

  // 12. Subtle Fabric Weave Bump Map for Realistic Character Clothing
  const fabricBump = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)';
        ctx.fillRect(0, y, 128, 1);
      }
      for (let x = 0; x < 128; x += 2) {
        ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
        ctx.fillRect(x, 0, 1, 128);
      }
      return finalizeTexture(c, anisotropy, 3, 3, false);
    })()
  );

  // 13. Soft Radial Contact Shadow
  const contactShadow = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      g.addColorStop(0, 'rgba(0,0,0,0.72)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      return finalizeTexture(c, 1, 1, 1, true);
    })()
  );

  // 14. Skin micro-pore bump texture
  const skinBump = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      const rng = createRng(1414);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 3000; i++) {
        const v = Math.floor(110 + rng() * 36);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rng() * 128, rng() * 128, 1, 1);
      }
      return finalizeTexture(c, anisotropy, 2, 2, false);
    })()
  );

  // 15. Alpha-cutout Douglas Fir Needle Branch Card (organic conifer foliage!)
  const pineBough = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const rng = createRng(1515);
      ctx.clearRect(0, 0, 512, 512);

      // Central woody twig spine
      ctx.strokeStyle = '#3d2a1b';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(256, 488);
      ctx.quadraticCurveTo(252, 250, 256, 36);
      ctx.stroke();

      // Secondary lateral branchlets with dense needle tufts
      const rows = 26;
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1); // 0 bottom (wide), 1 top (narrow)
        const yBase = 472 - t * 428;
        const span = (1 - t * 0.78) * 224 * (0.85 + rng() * 0.28);
        for (const side of [-1, 1]) {
          const xEnd = 256 + side * span;
          const yEnd = yBase - 22 - (1 - t) * 24 + (rng() - 0.5) * 16;
          ctx.strokeStyle = '#342416';
          ctx.lineWidth = 4 * (1 - t * 0.6);
          ctx.beginPath();
          ctx.moveTo(256, yBase);
          ctx.quadraticCurveTo(256 + side * span * 0.5, yBase - 8, xEnd, yEnd);
          ctx.stroke();

          // Fan individual pine needles along each branchlet
          const needles = 38;
          for (let n = 0; n < needles; n++) {
            const nt = n / (needles - 1);
            const nx = THREE.MathUtils.lerp(256, xEnd, nt);
            const ny = THREE.MathUtils.lerp(yBase, yEnd, nt);
            for (const ns of [-1, 1]) {
              const ang = Math.atan2(yEnd - yBase, xEnd - 256) + ns * (0.55 + rng() * 0.55);
              const len = (18 + rng() * 24) * (1 - nt * 0.35);
              const gTone = Math.floor(46 + rng() * 38 + nt * 14);
              const rTone = Math.floor(20 + rng() * 18 + nt * 6);
              const bTone = Math.floor(22 + rng() * 16);
              ctx.strokeStyle = `rgb(${rTone},${gTone},${bTone})`;
              ctx.lineWidth = 3.2;
              ctx.beginPath();
              ctx.moveTo(nx, ny);
              ctx.lineTo(nx + Math.cos(ang) * len, ny + Math.sin(ang) * len);
              ctx.stroke();
            }
          }
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    })()
  );

  // 16. Alpha-cutout Tall Grass / Forest Fern Tuft Card
  const grassBlade = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const rng = createRng(1616);
      ctx.clearRect(0, 0, 256, 256);
      for (let i = 0; i < 22; i++) {
        const bx = 42 + rng() * 172;
        const lean = (bx - 128) * 0.48 + (rng() - 0.5) * 44;
        const h = 110 + rng() * 126;
        const w = 6 + rng() * 7;
        const grad = ctx.createLinearGradient(bx, 256, bx + lean, 256 - h);
        grad.addColorStop(0, '#182412');
        grad.addColorStop(0.5, rng() < 0.5 ? '#2f4922' : '#3d5628');
        grad.addColorStop(1, '#586f34');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx - w, 256);
        ctx.quadraticCurveTo(bx + lean * 0.35 - w * 0.3, 256 - h * 0.55, bx + lean, 256 - h);
        ctx.quadraticCurveTo(bx + lean * 0.35 + w * 0.3, 256 - h * 0.55, bx + w, 256);
        ctx.closePath();
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    })()
  );

  // 17. Seamless Animated Creek Water Ripple Normal Map
  const waterHC = document.createElement('canvas');
  waterHC.width = 256;
  waterHC.height = 256;
  {
    const ctx = waterHC.getContext('2d')!;
    const img = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = (x / 256) * Math.PI * 2;
        const v = (y / 256) * Math.PI * 2;
        const h =
          0.5 +
          0.2 * Math.sin(u * 4 + v * 2) +
          0.16 * Math.cos(u * 3 - v * 5) +
          0.1 * Math.sin(u * 9 + v * 7) +
          0.08 * Math.cos(u * 6 - v * 11);
        const val = Math.max(0, Math.min(255, Math.floor(h * 255)));
        const idx = (y * 256 + x) * 4;
        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const waterNormal = track(buildNormalFromHeight(waterHC, 2.8, anisotropy, 2, 18));

  // 18. Soft Ground-Hugging Forest Mist Puff
  const mistPuff = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
      g.addColorStop(0, 'rgba(175, 198, 214, 0.34)');
      g.addColorStop(0.5, 'rgba(130, 156, 176, 0.14)');
      g.addColorStop(1, 'rgba(90, 118, 138, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );

  // 19. Crisp Weathered North American Signage ("HARBOR DINER" & "DEPOT 04")
  const makeSign = (bg: string, border: string, title: string, sub: string, textColor: string) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = border;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 140);
    ctx.fillStyle = textColor;
    ctx.font = '800 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 68);
    ctx.font = '600 24px monospace';
    ctx.fillStyle = border;
    ctx.fillText(sub, 256, 120);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  };
  const dinerSign = track(makeSign('#2b1414', '#e8a852', 'HARBOR DINER', 'OPEN 24 HOURS · COFFEE', '#ffe5bd'));
  const depotSign = track(makeSign('#1b2229', '#c97e32', 'FREIGHT DEPOT 04', 'AUTHORIZED PERSONNEL ONLY', '#e8edf2'));
  const bunkerSign = track(makeSign('#14181e', '#eab308', 'SUB-LEVEL 04', 'UNDERGROUND SYNDICATE GARAGE', '#fef08a'));

  // 21. Hazard Warning Chevron Stripes (underground ramp portal & pillar bases)
  const hazardStripe = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#181a1c';
      for (let x = -64; x < 320; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + 24, 64);
        ctx.lineTo(x + 56, 0);
        ctx.lineTo(x + 32, 0);
        ctx.closePath();
        ctx.fill();
      }
      // Subtle grime/wear
      ctx.fillStyle = 'rgba(20, 20, 20, 0.16)';
      ctx.fillRect(0, 44, 256, 20);
      return finalizeTexture(c, anisotropy, 6, 1, true);
    })()
  );

  // 22. Underground Garage Oil-Stained Concrete Slab with Expansion Joints
  const bunkerFloor = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const rng = createRng(904);
      ctx.fillStyle = '#2d3136';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 480; i++) {
        const x = rng() * 512;
        const y = rng() * 512;
        const r = 8 + rng() * 34;
        ctx.fillStyle = rng() < 0.45 ? 'rgba(18, 20, 23, 0.22)' : 'rgba(66, 72, 78, 0.14)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Oil drip stains
      for (let i = 0; i < 10; i++) {
        const x = rng() * 512;
        const y = rng() * 512;
        ctx.fillStyle = 'rgba(12, 13, 15, 0.34)';
        ctx.beginPath();
        ctx.ellipse(x, y, 22 + rng() * 34, 14 + rng() * 20, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Concrete grid joints
      ctx.strokeStyle = 'rgba(14, 16, 18, 0.72)';
      ctx.lineWidth = 4;
      for (let g = 0; g <= 512; g += 128) {
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, g);
        ctx.lineTo(512, g);
        ctx.stroke();
      }
      return finalizeTexture(c, anisotropy, 12, 8, true);
    })()
  );

  // 20. Cast-iron Manhole Cover
  const manhole = track(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#26292c';
      ctx.beginPath();
      ctx.arc(64, 64, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3d4247';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(64, 64, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#181a1c';
      ctx.lineWidth = 3;
      for (let i = 16; i < 112; i += 14) {
        ctx.beginPath();
        ctx.moveTo(22, i);
        ctx.lineTo(106, i);
        ctx.stroke();
      }
      return finalizeTexture(c, anisotropy, 1, 1, true);
    })()
  );

  return {
    forestGround,
    forestGroundNormal,
    asphalt,
    asphaltNormal,
    asphaltRoughness,
    sidewalk,
    sidewalkNormal,
    dirtTrail,
    brickWall,
    brickNormal,
    concreteWall,
    concreteNormal,
    woodCabin,
    woodCabinNormal,
    woodFloor,
    corrugatedMetal,
    corrugatedNormal,
    treeBark,
    treeBarkNormal,
    windowFacade,
    fabricBump,
    skinBump,
    pineBough,
    grassBlade,
    waterNormal,
    mistPuff,
    dinerSign,
    depotSign,
    bunkerSign,
    hazardStripe,
    bunkerFloor,
    manhole,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
