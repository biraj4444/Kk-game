import * as THREE from 'three';
import { ActionState, CharacterGender, DRESS_CODES, DressCodeId, WeaponId } from './types';

export interface HumanRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  weaponMount: THREE.Group;
  weaponMeshes: Partial<Record<WeaponId, THREE.Group>>;
  muzzlePoint: THREE.Object3D;
  bodyHeight: number;
  headHeight: number;
  hitMaterials: THREE.MeshStandardMaterial[];
  shadowDisc: THREE.Mesh;
}

export interface AnimalRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Mesh;
  wings?: [THREE.Group, THREE.Group];
  kind: 'deer' | 'wolf' | 'crow';
}

function makeFabricMat(
  color: number,
  roughness: number,
  fabricBump?: THREE.Texture,
  sheen = 0.45
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.02,
    sheen,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25),
    bumpMap: fabricBump ?? null,
    bumpScale: 0.012,
  });
}

function makeMat(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function buildSculptedTorsoGeometry(isWoman: boolean, heightScale: number): THREE.LatheGeometry {
  // Smooth anatomical Lathe profile (scaled slightly flatter front-to-back after creation)
  const h = 0.54 * heightScale;
  const pts = isWoman
    ? [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.145, 0.03),
        new THREE.Vector2(0.132, 0.14), // slender waist
        new THREE.Vector2(0.158, 0.29), // contoured chest
        new THREE.Vector2(0.172, 0.41), // upper bust/collar
        new THREE.Vector2(0.185, 0.48), // shoulders
        new THREE.Vector2(0.115, 0.53), // trapezius
        new THREE.Vector2(0.068, h), // neck base
      ]
    : [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.152, 0.03),
        new THREE.Vector2(0.162, 0.16), // athletic waist
        new THREE.Vector2(0.194, 0.34), // broad lats/chest
        new THREE.Vector2(0.218, 0.46), // wide shoulders
        new THREE.Vector2(0.138, 0.52), // traps
        new THREE.Vector2(0.075, h), // neck base
      ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.scale(1.06, 1.0, 0.67); // realistic human chest depth ratio
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedHeadGeometry(isWoman: boolean): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(isWoman ? 0.116 : 0.124, 28, 22);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Elongate cranium vertically and slightly narrow jawline at bottom
    y *= 1.19;
    z *= 1.07;
    if (y < -0.02) {
      const jawT = Math.min(1, (-y - 0.02) / 0.12);
      x *= 1 - jawT * (isWoman ? 0.35 : 0.25);
      if (z > 0) z += jawT * 0.018; // sculpted chin forward
    }
    // Subtle cheekbone prominence & brow ridge definition
    if (z > 0.04 && y > -0.01 && y < 0.03) {
      const cheek = Math.exp(-Math.pow((Math.abs(x) - 0.065) / 0.032, 2));
      z += cheek * 0.009;
    }
    if (z > 0.07 && y > 0.03 && y < 0.055) {
      z += isWoman ? 0.005 : 0.01;
    }
    // Flatten slightly at sides for realistic skull planes
    if (Math.abs(x) > 0.08 && y > -0.03 && y < 0.08) {
      x *= 0.94;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildBootMesh(bootMat: THREE.Material, soleMat: THREE.Material): THREE.Group {
  const bg = new THREE.Group();
  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.1, 12), bootMat);
  ankle.position.y = 0.06;
  const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.115, 6, 10), bootMat);
  foot.rotation.x = Math.PI / 2;
  foot.scale.set(1.05, 0.85, 1.0);
  foot.position.set(0, 0.036, 0.055);
  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.12, 4, 10), soleMat);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.08, 0.3, 1.02);
  sole.position.set(0, 0.014, 0.055);
  bg.add(ankle, foot, sole);
  bg.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return bg;
}

export function buildWeaponMesh(weapon: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0x2a3037,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.2,
  });
  const darkPoly = makeMat(0x14171a, 0.68, 0.15);
  const wood = makeMat(0x5a3921, 0.58, 0.04);
  const brass = makeMat(0xb2924e, 0.22, 0.92);

  if (weapon === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.24), steel);
    slide.position.set(0, 0.02, 0.08);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.034, 0.22), darkPoly);
    frame.position.set(0, -0.008, 0.07);
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.095, 5, 8), darkPoly);
    grip.position.set(0, -0.055, -0.005);
    grip.rotation.x = 0.2;
    const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.16, 12), darkPoly);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.024, 0.26);
    g.add(slide, frame, grip, suppressor);
  } else if (weapon === 'rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.092, 0.34), steel);
    receiver.position.set(0, 0.02, 0.08);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.26, 8), darkPoly);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(0, 0.026, 0.34);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.38, 10), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.028, 0.56);
    const flash = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.015, 0.055, 10), darkPoly);
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0.028, 0.74);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.22), darkPoly);
    stock.position.set(0, 0.0, -0.18);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.18, 0.062), darkPoly);
    mag.position.set(0, -0.09, 0.16);
    mag.rotation.x = 0.24;
    const optic = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 12), steel);
    optic.rotation.x = Math.PI / 2;
    optic.position.set(0, 0.095, 0.06);
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.08, 4, 8), darkPoly);
    grip.position.set(0, -0.06, -0.02);
    grip.rotation.x = 0.22;
    g.add(receiver, rail, barrel, flash, stock, mag, optic, grip);
  } else if (weapon === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.09, 0.26), steel);
    receiver.position.set(0, 0.02, 0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.58, 12), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.042, 0.42);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.44, 10), darkPoly);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.0, 0.36);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.032, 0.19, 10), wood);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.004, 0.34);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.115, 0.28), wood);
    stock.position.set(0, -0.025, -0.19);
    stock.rotation.x = -0.1;
    g.add(receiver, barrel, tube, pump, stock);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.085, 0.54), makeMat(0x2d332b, 0.68, 0.14));
    body.position.set(0, 0.01, 0.12);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.023, 0.68, 12), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.62);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.12, 0.28), makeMat(0x252a23, 0.72, 0.08));
    stock.position.set(0, -0.01, -0.22);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.034, 0.3, 16), darkPoly);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.115, 0.14);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.026, 12),
      new THREE.MeshPhysicalMaterial({ color: 0x3b6c94, metalness: 0.9, roughness: 0.08, clearcoat: 1 })
    );
    lens.position.set(0, 0.115, 0.292);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.05, 0.14), brass);
    mount.position.set(0, 0.08, 0.14);
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 10), steel);
    bolt.position.set(0.05, 0.045, 0.0);
    g.add(body, barrel, stock, scope, lens, mount, bolt);
  }

  g.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
    }
  });
  return g;
}

export function createHumanRig(opts: {
  gender: CharacterGender;
  dressCode: DressCodeId;
  shadowTexture: THREE.Texture;
  fabricBump?: THREE.Texture;
  skinBump?: THREE.Texture;
  overrideColors?: {
    jacket?: number;
    shirt?: number;
    pants?: number;
    skin?: number;
    hair?: number;
    vest?: number;
    hasBriefcase?: boolean;
    hasCap?: boolean;
    hasBandana?: boolean;
    roleTag?: 'supplier' | 'enemy' | 'civilian';
  };
  includeAllWeapons?: boolean;
}): HumanRig {
  const isWoman = opts.gender === 'woman';
  const spec = DRESS_CODES[opts.dressCode];
  const ov = opts.overrideColors;

  const heightScale = isWoman ? 0.935 : 1.0;
  const shoulderHalf = isWoman ? 0.175 : 0.215;
  const hipW = isWoman ? 0.165 : 0.15;
  const upperArmR = isWoman ? 0.045 : 0.054;
  const thighR = isWoman ? 0.072 : 0.08;

  const skinColor = ov?.skin ?? (isWoman ? 0xd9ad8e : 0xc99672);
  const hairColor = ov?.hair ?? (isWoman ? 0x221611 : 0x1b1511);

  const jacketMat = makeFabricMat(ov?.jacket ?? spec.jacketColor, spec.jacketRoughness, opts.fabricBump, 0.45);
  const shirtMat = makeFabricMat(ov?.shirt ?? spec.shirtColor, 0.86, opts.fabricBump, 0.3);
  const pantsMat = makeFabricMat(ov?.pants ?? spec.pantsColor, spec.pantsRoughness, opts.fabricBump, 0.35);
  const bootMat = makeMat(spec.bootsColor, 0.38, 0.18);
  const soleMat = makeMat(0x0c0e10, 0.9, 0.0);
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: 0.54,
    metalness: 0.0,
    sheen: 0.3,
    sheenColor: new THREE.Color(0xeab89b),
    bumpMap: opts.skinBump ?? null,
    bumpScale: 0.004,
  });
  const hairMat = makeFabricMat(hairColor, 0.62, opts.fabricBump, 0.6);
  const accentMat = makeMat(spec.accentColor, 0.58, 0.2);
  const vestMat = makeFabricMat(ov?.vest ?? spec.vestColor ?? 0x1c2126, 0.68, opts.fabricBump, 0.22);

  const hitMaterials: THREE.MeshStandardMaterial[] = [jacketMat, pantsMat, shirtMat];

  const root = new THREE.Group();

  // Grounded contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 1.18),
    new THREE.MeshBasicMaterial({
      map: opts.shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  const hips = new THREE.Group();
  hips.position.y = 0.95 * heightScale;
  root.add(hips);

  // Sculpted organic pelvis
  const pelvisGeo = new THREE.SphereGeometry(hipW, 18, 12);
  pelvisGeo.scale(1.12, 0.68, 0.78);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Fitted belt & brushed brass buckle
  const belt = new THREE.Mesh(new THREE.TorusGeometry(hipW * 0.98, 0.022, 8, 22), bootMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.1, 0.76, 1.0);
  belt.position.y = 0.05;
  hips.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.04, 0.024), makeMat(0xc4a259, 0.22, 0.9));
  buckle.position.set(0, 0.05, hipW * 0.77);
  hips.add(buckle);

  // Optional draped coat-tail (trench / suit / supplier overcoat)
  if ((spec.hasCoatTail && !ov?.roleTag) || ov?.roleTag === 'supplier') {
    const skirtGeo = new THREE.CylinderGeometry(hipW * 1.06, hipW * 1.24, 0.36, 18, 1, true);
    skirtGeo.scale(1.12, 1.0, 0.78);
    const coatMat = jacketMat.clone();
    coatMat.side = THREE.DoubleSide;
    const coatTail = new THREE.Mesh(skirtGeo, coatMat);
    coatTail.position.set(0, -0.14, 0);
    coatTail.castShadow = true;
    hips.add(coatTail);
  }

  // Sculpted anatomical torso
  const torso = new THREE.Group();
  torso.position.y = 0.04;
  hips.add(torso);

  const torsoGeo = buildSculptedTorsoGeometry(isWoman, heightScale);
  const torsoMesh = new THREE.Mesh(torsoGeo, jacketMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Subtle curved shirt front / collar V
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.026, 8, 18), jacketMat);
  collar.rotation.x = Math.PI / 2 + 0.14;
  collar.position.set(0, 0.495 * heightScale, 0.01);
  torso.add(collar);

  const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.24 * heightScale, 10), shirtMat);
  shirtV.rotation.x = Math.PI;
  shirtV.scale.set(1.0, 1.0, 0.4);
  shirtV.position.set(0, 0.36 * heightScale, 0.11);
  torso.add(shirtV);

  // Tactical plate carrier vest (contoured curved chest armor)
  if ((spec.hasVest && !ov?.roleTag) || ov?.vest) {
    const vestGeo = new THREE.CylinderGeometry(isWoman ? 0.172 : 0.205, isWoman ? 0.155 : 0.184, 0.34 * heightScale, 18);
    vestGeo.scale(1.06, 1.0, 0.72);
    const vest = new THREE.Mesh(vestGeo, vestMat);
    vest.position.set(0, 0.275 * heightScale, 0);
    vest.castShadow = true;
    torso.add(vest);
    // Rounded chest mag pouches
    for (const px of [-0.078, 0.0, 0.078]) {
      const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.065, 4, 8), accentMat);
      pouch.position.set(px, 0.175 * heightScale, 0.142);
      torso.add(pouch);
    }
    // Tactical armor plate beveled front & back + sternum buckle
    const frontPlate = new THREE.Mesh(
      new THREE.BoxGeometry(isWoman ? 0.22 : 0.25, 0.25 * heightScale, 0.036),
      makeMat(0x181c20, 0.52, 0.26)
    );
    frontPlate.position.set(0, 0.3 * heightScale, 0.132);
    const backPlate = frontPlate.clone();
    backPlate.position.z = -0.128;
    torso.add(frontPlate, backPlate);
    // Shoulder straps & brass D-rings
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.145, 0.22), vestMat);
      strap.position.set(s * 0.1, 0.45 * heightScale, 0);
      strap.rotation.z = s * -0.22;
      torso.add(strap);
      const epaulette = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.022, 0.055), accentMat);
      epaulette.position.set(s * (shoulderHalf - 0.02), 0.48 * heightScale, 0);
      epaulette.rotation.z = s * -0.18;
      torso.add(epaulette);
    }
    hitMaterials.push(vestMat);
  }

  if (spec.hasPack && !ov?.roleTag) {
    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 6, 12), accentMat);
    pack.scale.set(1.05, 1.0, 0.56);
    pack.position.set(0, 0.28 * heightScale, -0.155);
    pack.castShadow = true;
    torso.add(pack);
    // Tactical radio antenna or ranger bedroll
    if (opts.dressCode === 'tactical') {
      const radio = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.036), makeMat(0x16191d, 0.6, 0.3));
      radio.position.set(-0.11, 0.34 * heightScale, 0.125);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.22, 6), makeMat(0x181b1f, 0.5));
      ant.position.set(-0.11, 0.48 * heightScale, 0.125);
      torso.add(radio, ant);
    } else if (opts.dressCode === 'ranger') {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.28, 10), makeMat(0x5b503e, 0.9));
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.44 * heightScale, -0.175);
      torso.add(roll);
    }
  }

  if (spec.hasScarf && !ov?.roleTag) {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.032, 10, 20), accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.51 * heightScale, 0.0);
    // Draped front scarf tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.19, 0.022), accentMat);
    tail.position.set(0.045, 0.41 * heightScale, 0.122);
    tail.rotation.z = -0.12;
    tail.rotation.x = -0.14;
    torso.add(scarf, tail);
  }

  if (opts.dressCode === 'formal' && !ov?.roleTag) {
    // Crisp dark tie down shirt V
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22 * heightScale, 0.018), accentMat);
    tie.position.set(0, 0.35 * heightScale, 0.132);
    torso.add(tie);
  }

  // Sculpted organic Head + Facial Features + Hair
  const head = new THREE.Group();
  head.position.y = 0.53 * heightScale;
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(isWoman ? 0.048 : 0.056, isWoman ? 0.058 : 0.066, 0.12, 14), skinMat);
  neck.position.y = 0.04;
  head.add(neck);

  const skull = new THREE.Mesh(buildSculptedHeadGeometry(isWoman), skinMat);
  skull.position.y = 0.185;
  skull.castShadow = true;
  head.add(skull);

  // Sculpted nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.056, 8), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.175, 0.128);
  head.add(nose);

  // Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), skinMat);
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(s * (isWoman ? 0.114 : 0.122), 0.182, -0.005);
    head.add(ear);
  }

  // Realistic recessed eyes (sclera + detailed iris + glossy cornea glint) & brows
  const scleraMat = makeMat(0xe8e5de, 0.26);
  const irisMat = makeMat(0x2f4354, 0.08, 0.22);
  const pupilMat = makeMat(0x0b0d10, 0.04);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), scleraMat);
    eye.position.set(s * 0.038, 0.205, 0.106);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), irisMat);
    iris.position.set(s * 0.038, 0.205, 0.118);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 8, 8), pupilMat);
    pupil.position.set(s * 0.038, 0.205, 0.125);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.034, 4, 6), hairMat);
    brow.rotation.z = Math.PI / 2 + s * -0.09;
    brow.position.set(s * 0.038, 0.229, 0.116);
    head.add(eye, iris, pupil, brow);
  }

  // Subtle sculpted lip line
  const lip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.008, 0.032, 4, 6),
    makeMat(isWoman ? 0xa36459 : 0x996557, 0.55)
  );
  lip.rotation.z = Math.PI / 2;
  lip.position.set(0, 0.135, 0.112);
  head.add(lip);

  // Layered hair dome + side temple wisps for organic silhouette
  const hairDome = new THREE.Mesh(
    new THREE.SphereGeometry(isWoman ? 0.123 : 0.131, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairDome.scale.set(1.02, 1.16, 1.08);
  hairDome.position.set(0, 0.195, -0.008);
  head.add(hairDome);
  for (const s of [-1, 1]) {
    const sideLock = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.022, isWoman ? 0.11 : 0.055, 4, 8),
      hairMat
    );
    sideLock.position.set(s * (isWoman ? 0.108 : 0.114), isWoman ? 0.165 : 0.21, 0.025);
    sideLock.rotation.z = s * 0.12;
    head.add(sideLock);
  }
  const frontSweep = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.095, 4, 8), hairMat);
  frontSweep.rotation.z = Math.PI / 2 + 0.18;
  frontSweep.position.set(0.015, 0.295, 0.082);
  head.add(frontSweep);

  if (isWoman) {
    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 6, 10), hairMat);
    backHair.scale.set(1.2, 1.0, 0.65);
    backHair.position.set(0, 0.13, -0.105);
    backHair.rotation.x = 0.28;
    head.add(backHair);
  }

  // Tactical comms headset with boom mic on Tactical dress code
  if (opts.dressCode === 'tactical' && !ov?.roleTag) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.132, 0.011, 6, 18, Math.PI),
      makeMat(0x16191e, 0.55, 0.3)
    );
    band.position.set(0, 0.205, 0);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12), makeMat(0x21262c, 0.5, 0.3));
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.128, 0.185, 0);
      head.add(cup);
    }
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6), makeMat(0x15181c, 0.6));
    boom.rotation.x = Math.PI / 2;
    boom.rotation.z = -0.35;
    boom.position.set(-0.085, 0.145, 0.075);
    head.add(band, boom);
  }

  // Supplier fedora, bandit bandana, or tactical cap
  if (ov?.roleTag === 'supplier') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.016, 20), makeMat(0x181414, 0.72));
    brim.position.set(0, 0.29, 0);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.126, 0.11, 18), makeMat(0x1c1717, 0.72));
    crown.position.set(0, 0.345, 0);
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.127, 0.127, 0.022, 18), makeMat(0x8c2320, 0.55));
    ribbon.position.set(0, 0.305, 0);
    head.add(brim, crown, ribbon);
  } else if (ov?.hasBandana) {
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.11, 16), makeMat(0x191515, 0.88));
    mask.position.set(0, 0.13, 0.016);
    head.add(mask);
  } else if (ov?.hasCap) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), makeMat(0x212428, 0.82));
    cap.position.set(0, 0.23, 0);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.016, 14, 1, false, -1.0, 2.0), makeMat(0x15181c, 0.72));
    visor.position.set(0, 0.242, 0.052);
    head.add(cap, visor);
  }

  // Smooth articulated arms (deltoid cap + tapered capsule sleeves + rounded hands)
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * shoulderHalf, 0.44 * heightScale, 0);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(upperArmR * 1.15, 14, 10), jacketMat);
    shoulderCap.castShadow = true;
    arm.add(shoulderCap);

    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(upperArmR, 0.2 * heightScale, 6, 12),
      jacketMat
    );
    upper.position.y = -0.145 * heightScale;
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.29 * heightScale;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(upperArmR * 0.88, 10, 8), jacketMat);
    const lower = new THREE.Mesh(
      new THREE.CapsuleGeometry(upperArmR * 0.8, 0.19 * heightScale, 6, 12),
      jacketMat
    );
    lower.position.y = -0.135 * heightScale;
    lower.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), skinMat);
    hand.scale.set(0.95, 1.25, 0.78);
    hand.position.y = -0.285 * heightScale;
    forearm.add(elbow, lower, hand);
    arm.add(forearm);
    torso.add(arm);
    return { arm, forearm };
  };

  const leftA = buildArm(-1);
  const rightA = buildArm(1);

  if (ov?.hasBriefcase) {
    const bc = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.31, 0.44),
      new THREE.MeshPhysicalMaterial({ color: 0xbac3cc, metalness: 0.86, roughness: 0.22, clearcoat: 0.4 })
    );
    bc.position.set(-0.02, -0.44, 0);
    bc.castShadow = true;
    leftA.forearm.add(bc);
  }

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.295 * heightScale, 0.06);
  weaponMount.rotation.x = Math.PI / 2;
  rightA.forearm.add(weaponMount);

  const weaponMeshes: Partial<Record<WeaponId, THREE.Group>> = {};
  if (opts.includeAllWeapons) {
    (['pistol', 'rifle', 'shotgun', 'sniper'] as WeaponId[]).forEach((wid) => {
      const wm = buildWeaponMesh(wid);
      wm.visible = wid === 'rifle';
      weaponMount.add(wm);
      weaponMeshes[wid] = wm;
    });
  } else if (ov?.roleTag === 'enemy' || ov?.roleTag === 'supplier') {
    const wid: WeaponId = ov.roleTag === 'supplier' ? 'pistol' : 'rifle';
    const wm = buildWeaponMesh(wid);
    weaponMount.add(wm);
    weaponMeshes[wid] = wm;
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.03, 0.74);
  weaponMount.add(muzzlePoint);

  // Smooth articulated legs + tactical holster/knee pads + sculpted boots
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * (hipW * 0.54), -0.04, 0);
    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(thighR, 0.32 * heightScale, 8, 14),
      pantsMat
    );
    thigh.position.y = -0.22 * heightScale;
    thigh.castShadow = true;
    leg.add(thigh);

    // Tactical drop-leg holster on right thigh for player/combat operatives
    if (side === 1 && !ov?.roleTag && (opts.dressCode === 'tactical' || opts.dressCode === 'ranger')) {
      const holsterStrap = new THREE.Mesh(new THREE.TorusGeometry(thighR * 1.04, 0.012, 6, 16), bootMat);
      holsterStrap.rotation.x = Math.PI / 2;
      holsterStrap.position.y = -0.18 * heightScale;
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.15, 0.09), bootMat);
      holster.position.set(thighR + 0.012, -0.19 * heightScale, 0);
      leg.add(holsterStrap, holster);
    }

    const shin = new THREE.Group();
    shin.position.y = -0.44 * heightScale;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(thighR * 0.84, 12, 10), pantsMat);
    const kneePad = new THREE.Mesh(
      new THREE.BoxGeometry(thighR * 1.15, 0.095, 0.04),
      makeMat(0x16191d, 0.56, 0.18)
    );
    kneePad.position.set(0, 0.0, thighR * 0.72);
    const calf = new THREE.Mesh(
      new THREE.CapsuleGeometry(thighR * 0.74, 0.28 * heightScale, 8, 14),
      pantsMat
    );
    calf.position.y = -0.2 * heightScale;
    calf.castShadow = true;
    const boot = buildBootMesh(bootMat, soleMat);
    boot.position.y = -0.47 * heightScale;
    shin.add(knee, kneePad, calf, boot);
    leg.add(shin);
    hips.add(leg);
    return { leg, shin };
  };

  const leftL = buildLeg(-1);
  const rightL = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    leftArm: leftA.arm,
    rightArm: rightA.arm,
    leftForearm: leftA.forearm,
    rightForearm: rightA.forearm,
    leftLeg: leftL.leg,
    rightLeg: rightL.leg,
    leftShin: leftL.shin,
    rightShin: rightL.shin,
    weaponMount,
    weaponMeshes,
    muzzlePoint,
    bodyHeight: 1.8 * heightScale,
    headHeight: 1.62 * heightScale,
    hitMaterials,
    shadowDisc,
  };
}

export function animateHumanRig(
  rig: HumanRig,
  params: {
    phase: number;
    speedNorm: number;
    isGrounded: boolean;
    isCrouching: boolean;
    isAiming: boolean;
    recoil: number;
    meleeSwing: number;
    deadProgress: number;
    hasWeapon: boolean;
    dt: number;
    actionState?: ActionState;
    actionTime?: number;
  }
) {
  const {
    phase,
    speedNorm,
    isGrounded,
    isCrouching,
    isAiming,
    recoil,
    meleeSwing,
    deadProgress,
    hasWeapon,
    actionState,
    actionTime = 0,
  } = params;

  const hScale = rig.bodyHeight / 1.8;

  if (deadProgress > 0 || actionState === 'death') {
    const dp = actionState === 'death' ? Math.min(1, actionTime / 0.75) : deadProgress;
    rig.root.rotation.x = THREE.MathUtils.lerp(0, -Math.PI / 2, dp);
    rig.hips.position.y = THREE.MathUtils.lerp(0.92 * hScale, 0.22 * hScale, dp);
    rig.leftArm.rotation.z = THREE.MathUtils.lerp(0, -0.8, dp);
    rig.rightArm.rotation.z = THREE.MathUtils.lerp(0, 0.8, dp);
    rig.shadowDisc.scale.setScalar(1.3);
    return;
  }
  rig.root.rotation.x = 0;
  rig.shadowDisc.scale.setScalar(1);
  rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, 0, 12, params.dt);
  rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, 0, 12, params.dt);
  rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, 0, 12, params.dt);

  // Explicit activity overrides for full 16-action preview & synced online co-op
  if (actionState === 'drive') {
    const sway = Math.sin(actionTime * 2.2) * 0.12;
    rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, 0.54 * hScale, 14, params.dt);
    rig.torso.rotation.x = -0.1;
    rig.torso.rotation.y = sway * 0.25;
    rig.head.rotation.y = sway * 0.4;
    rig.leftLeg.rotation.x = -1.42;
    rig.rightLeg.rotation.x = -1.42;
    rig.leftShin.rotation.x = 1.32;
    rig.rightShin.rotation.x = 1.32;
    rig.leftArm.rotation.x = -1.12;
    rig.leftArm.rotation.y = 0.26 + sway * 0.25;
    rig.leftForearm.rotation.x = -0.45;
    rig.rightArm.rotation.x = -1.12;
    rig.rightArm.rotation.y = -0.26 + sway * 0.25;
    rig.rightForearm.rotation.x = -0.45;
    return;
  }

  if (actionState === 'reload') {
    const p = Math.sin((actionTime % 1.4) / 1.4 * Math.PI);
    rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, 0.9 * hScale, 14, params.dt);
    rig.torso.rotation.x = 0.16 * p;
    rig.torso.rotation.y = 0.1 * p;
    rig.head.rotation.x = 0.24 * p;
    rig.leftLeg.rotation.x = -0.14;
    rig.rightLeg.rotation.x = 0.12;
    rig.leftShin.rotation.x = 0.2;
    rig.rightShin.rotation.x = 0.15;
    rig.rightArm.rotation.x = -1.05 + 0.18 * p;
    rig.rightArm.rotation.y = -0.22;
    rig.rightForearm.rotation.x = -0.68;
    rig.leftArm.rotation.x = -0.62 - 0.58 * p;
    rig.leftArm.rotation.y = 0.58;
    rig.leftForearm.rotation.x = -0.95 - 0.2 * Math.sin(actionTime * 8);
    return;
  }

  if (actionState === 'heal') {
    const pulse = Math.sin(actionTime * 4.5);
    rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, 0.72 * hScale, 12, params.dt);
    rig.torso.rotation.x = 0.26;
    rig.torso.rotation.y = pulse * 0.05;
    rig.head.rotation.x = 0.34;
    rig.leftLeg.rotation.x = -0.58;
    rig.rightLeg.rotation.x = -0.52;
    rig.leftShin.rotation.x = 0.92;
    rig.rightShin.rotation.x = 0.85;
    rig.leftArm.rotation.x = -0.95 + pulse * 0.1;
    rig.leftArm.rotation.y = 0.62;
    rig.leftForearm.rotation.x = -1.2;
    rig.rightArm.rotation.x = -0.88 - pulse * 0.1;
    rig.rightArm.rotation.y = -0.58;
    rig.rightForearm.rotation.x = -1.15;
    return;
  }

  if (actionState === 'throw_grenade') {
    const cycle = (actionTime % 0.9) / 0.9;
    const wind = Math.sin(cycle * Math.PI * 2);
    rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, 0.92 * hScale, 14, params.dt);
    rig.torso.rotation.x = -0.1 + Math.max(0, cycle - 0.4) * 0.45;
    rig.torso.rotation.y = -0.35 + cycle * 0.85;
    rig.rightArm.rotation.x = cycle < 0.45 ? -2.2 - wind * 0.2 : -1.1 + (cycle - 0.45) * 1.4;
    rig.rightArm.rotation.y = -0.2 + cycle * 0.4;
    rig.rightForearm.rotation.x = cycle < 0.45 ? -0.9 : -0.2;
    rig.leftArm.rotation.x = -0.9 + cycle * 0.7;
    rig.leftArm.rotation.y = 0.25;
    rig.leftForearm.rotation.x = -0.35;
    rig.leftLeg.rotation.x = -0.2;
    rig.rightLeg.rotation.x = 0.22;
    return;
  }

  if (actionState === 'interact') {
    const p = Math.sin((actionTime % 0.95) / 0.95 * Math.PI);
    rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, (0.95 - 0.14 * p) * hScale, 12, params.dt);
    rig.torso.rotation.x = 0.36 * p;
    rig.head.rotation.x = 0.18 * p;
    rig.rightArm.rotation.x = -1.35 * p - 0.25;
    rig.rightArm.rotation.y = -0.1;
    rig.rightForearm.rotation.x = -0.25;
    rig.leftArm.rotation.x = -0.7 * p - 0.2;
    rig.leftForearm.rotation.x = -0.35;
    rig.leftLeg.rotation.x = -0.28 * p;
    rig.rightLeg.rotation.x = -0.16 * p;
    rig.leftShin.rotation.x = 0.45 * p;
    rig.rightShin.rotation.x = 0.3 * p;
    return;
  }

  const effectiveCrouch = isCrouching || actionState === 'crouch_idle' || actionState === 'crouch_walk';
  const effectiveSpeed =
    actionState === 'sprint'
      ? Math.max(speedNorm, 1.35)
      : actionState === 'run'
      ? Math.max(speedNorm, 0.95)
      : actionState === 'walk' || actionState === 'crouch_walk'
      ? Math.max(speedNorm, 0.52)
      : speedNorm;
  const effectiveGrounded = actionState === 'jump' ? false : isGrounded;
  const effectiveAim = isAiming || actionState === 'aim' || actionState === 'shoot';
  const effectiveRecoil = actionState === 'shoot' ? Math.max(recoil, Math.abs(Math.sin(actionTime * 14)) * 0.9) : recoil;
  const effectiveMelee = actionState === 'melee' ? Math.max(meleeSwing, Math.sin((actionTime % 0.55) / 0.55 * Math.PI)) : meleeSwing;

  const baseHipY = (effectiveCrouch ? 0.68 : 0.95) * hScale;
  const bob = effectiveSpeed > 0.08 && effectiveGrounded ? Math.abs(Math.sin(phase * 2)) * (0.042 * Math.min(1.3, effectiveSpeed)) : Math.sin(phase * 0.5) * 0.01;
  rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, baseHipY + bob, 14, params.dt);

  const stride = Math.min(1.1, effectiveSpeed * 0.72);
  if (effectiveGrounded) {
    rig.leftLeg.rotation.x = Math.sin(phase) * stride + (effectiveCrouch ? -0.45 : 0);
    rig.rightLeg.rotation.x = -Math.sin(phase) * stride + (effectiveCrouch ? -0.45 : 0);
    rig.leftShin.rotation.x = Math.max(0, -Math.sin(phase) * stride * 0.75) + (effectiveCrouch ? 0.72 : 0);
    rig.rightShin.rotation.x = Math.max(0, Math.sin(phase) * stride * 0.75) + (effectiveCrouch ? 0.72 : 0);
  } else {
    rig.leftLeg.rotation.x = -0.35;
    rig.rightLeg.rotation.x = 0.28;
    rig.leftShin.rotation.x = 0.55;
    rig.rightShin.rotation.x = 0.3;
  }

  rig.torso.rotation.x = effectiveCrouch ? 0.24 : effectiveSpeed * (actionState === 'sprint' ? 0.16 : 0.08);
  rig.torso.rotation.y = Math.sin(phase) * 0.055 * effectiveSpeed - effectiveMelee * 0.45;
  rig.head.rotation.y = Math.sin(phase * 0.35) * (effectiveSpeed < 0.1 ? 0.05 : 0);

  if (hasWeapon) {
    const aimRaise = effectiveAim ? -1.48 : actionState === 'sprint' ? -0.65 : -0.95;
    rig.rightArm.rotation.x = aimRaise - effectiveRecoil * 0.35 - effectiveMelee * 1.1;
    rig.rightArm.rotation.y = -0.08 - effectiveMelee * 0.7;
    rig.rightForearm.rotation.x = effectiveAim ? -0.18 : -0.58;
    rig.leftArm.rotation.x = effectiveAim ? -1.32 : -0.68 + Math.sin(phase) * stride * 0.25;
    rig.leftArm.rotation.y = 0.48;
    rig.leftForearm.rotation.x = -0.52;
  } else {
    rig.rightArm.rotation.x = -Math.sin(phase) * stride * 0.55;
    rig.leftArm.rotation.x = Math.sin(phase) * stride * 0.55;
    rig.rightArm.rotation.y = 0;
    rig.leftArm.rotation.y = 0;
    rig.rightForearm.rotation.x = -0.15;
    rig.leftForearm.rotation.x = -0.15;
  }
}

export function createAnimalRig(kind: 'deer' | 'wolf' | 'crow', shadowTexture: THREE.Texture): AnimalRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const legs: THREE.Group[] = [];

  if (kind === 'crow') {
    const black = makeMat(0x13161a, 0.55, 0.2);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 10), black);
    torso.rotation.x = Math.PI / 2;
    body.add(torso);
    const makeWing = (side: -1 | 1) => {
      const wg = new THREE.Group();
      wg.position.set(side * 0.06, 0.03, 0);
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.016, 0.2), black);
      feather.position.x = side * 0.27;
      wg.add(feather);
      body.add(wg);
      return wg;
    };
    const wL = makeWing(-1);
    const wR = makeWing(1);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.11, 7), makeMat(0x282b30, 0.5));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.02, 0.22);
    head.add(beak);
    body.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.18), black);
    tail.position.set(0, 0, -0.24);
    body.add(tail);
    root.add(body);
    return { root, body, head, legs, tail, wings: [wL, wR], kind };
  }

  const isDeer = kind === 'deer';
  const fur = makeFabricMat(isDeer ? 0x6f4d31 : 0x3f4348, 0.92, undefined, 0.55);
  const darkFur = makeFabricMat(isDeer ? 0x382618 : 0x22252a, 0.94, undefined, 0.45);

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(isDeer ? 1.5 : 1.2, isDeer ? 2.1 : 1.6),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.52 })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  const legH = isDeer ? 0.88 : 0.54;
  body.position.y = legH + (isDeer ? 0.22 : 0.16);
  // Sculpted rounded organic animal torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(isDeer ? 0.26 : 0.19, isDeer ? 0.82 : 0.68, 8, 14), fur);
  torso.rotation.x = Math.PI / 2;
  torso.scale.set(0.92, 1.0, 1.06);
  torso.castShadow = true;
  body.add(torso);
  root.add(body);

  head.position.set(0, isDeer ? 0.34 : 0.14, isDeer ? 0.66 : 0.52);
  if (isDeer) {
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), fur);
    neck.position.set(0, -0.16, -0.06);
    neck.rotation.x = 0.42;
    head.add(neck);
    const antMat = makeMat(0x8e7c62, 0.72);
    for (const s of [-1, 1]) {
      const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.4, 8), antMat);
      a1.position.set(s * 0.11, 0.26, -0.04);
      a1.rotation.z = s * -0.44;
      const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 0.24, 7), antMat);
      a2.position.set(s * 0.2, 0.35, 0.05);
      a2.rotation.x = 0.6;
      const a3 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.18, 6), antMat);
      a3.position.set(s * 0.25, 0.42, -0.02);
      a3.rotation.z = s * -0.3;
      head.add(a1, a2, a3);
    }
  } else {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 7), darkFur);
      ear.position.set(s * 0.095, 0.16, -0.02);
      head.add(ear);
    }
  }
  const skull = new THREE.Mesh(new THREE.SphereGeometry(isDeer ? 0.13 : 0.125, 14, 12), fur);
  skull.scale.set(0.86, 0.85, 1.32);
  skull.position.y = 0.04;
  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(isDeer ? 0.05 : 0.052, isDeer ? 0.12 : 0.1, 6, 8), darkFur);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.0, isDeer ? 0.2 : 0.18);
  head.add(skull, snout);
  body.add(head);

  // Smooth tapered animal legs
  const lxOff = isDeer ? 0.16 : 0.13;
  const lzOff = isDeer ? 0.44 : 0.34;
  for (const lx of [-lxOff, lxOff]) {
    for (const lz of [-lzOff, lzOff]) {
      const lg = new THREE.Group();
      lg.position.set(lx, -0.1, lz);
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(isDeer ? 0.036 : 0.04, legH - 0.12, 5, 10),
        darkFur
      );
      mesh.position.y = -legH / 2;
      mesh.castShadow = true;
      lg.add(mesh);
      body.add(lg);
      legs.push(lg);
    }
  }

  const tail = new THREE.Mesh(
    new THREE.CapsuleGeometry(isDeer ? 0.05 : 0.055, isDeer ? 0.12 : 0.34, 5, 8),
    isDeer ? makeMat(0xcac2b6, 0.9) : darkFur
  );
  tail.rotation.x = isDeer ? 0.2 : 1.05;
  tail.position.set(0, isDeer ? 0.08 : -0.04, isDeer ? -0.62 : -0.58);
  body.add(tail);

  return { root, body, head, legs, tail, kind };
}
