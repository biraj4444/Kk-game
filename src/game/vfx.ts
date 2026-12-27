import * as THREE from 'three';

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
}

interface TracerItem {
  line: THREE.Line;
  pos: THREE.BufferAttribute;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

interface FlashItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export class VfxPool {
  public readonly group = new THREE.Group();
  private particles: ParticleItem[] = [];
  private tracers: TracerItem[] = [];
  private flashes: FlashItem[] = [];
  private muzzleLight: THREE.PointLight;
  private muzzleLightLife = 0;

  private pIdx = 0;
  private tIdx = 0;
  private fIdx = 0;

  // Ambient twilight mist / fireflies
  private fireflies: THREE.Points;
  private fireflyBase: Float32Array;

  constructor(isSoftwareGl: boolean) {
    this.muzzleLight = new THREE.PointLight(0xffb85c, 0, 14, 2);
    this.group.add(this.muzzleLight);

    const pCount = isSoftwareGl ? 60 : 120;
    const pGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    for (let i = 0; i < pCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        gravity: 9.8,
        scaleStart: 1,
        scaleEnd: 0.1,
      });
    }

    const tCount = 24;
    for (let i = 0; i < tCount; i++) {
      const arr = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(arr, 3);
      geo.setAttribute('position', attr);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffd578,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.tracers.push({ line, pos: attr, mat, life: 0, maxLife: 0.09 });
    }

    const fGeo = new THREE.ConeGeometry(0.14, 0.42, 6);
    fGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffcb66,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(fGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.flashes.push({ mesh, life: 0, maxLife: 0.055 });
    }

    // Forest fireflies / floating dusk motes
    const count = isSoftwareGl ? 70 : 180;
    const pts = new Float32Array(count * 3);
    this.fireflyBase = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = -110 + Math.random() * 115;
      const y = 0.8 + Math.random() * 7.5;
      const z = -95 + Math.random() * 190;
      pts[i * 3] = x;
      pts[i * 3 + 1] = y;
      pts[i * 3 + 2] = z;
      this.fireflyBase[i * 3] = x;
      this.fireflyBase[i * 3 + 1] = y;
      this.fireflyBase[i * 3 + 2] = z;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const ffMat = new THREE.PointsMaterial({
      color: 0xcbe87d,
      size: 0.22,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(ffGeo, ffMat);
    this.group.add(this.fireflies);
  }

  public spawnMuzzle(origin: THREE.Vector3, dir: THREE.Vector3, intensity = 1) {
    const f = this.flashes[this.fIdx];
    this.fIdx = (this.fIdx + 1) % this.flashes.length;
    f.mesh.position.copy(origin);
    f.mesh.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
    f.mesh.scale.setScalar(0.85 * intensity + Math.random() * 0.45);
    f.mesh.visible = true;
    f.life = 0.055;
    f.maxLife = 0.055;

    this.muzzleLight.position.copy(origin);
    this.muzzleLight.intensity = 22 * intensity;
    this.muzzleLightLife = 0.06;

    // Subtle lingering barrel smoke wisps
    for (let s = 0; s < 2; s++) {
      const p = this.particles[this.pIdx];
      this.pIdx = (this.pIdx + 1) % this.particles.length;
      p.mesh.position.copy(origin).addScaledVector(dir, 0.14 + s * 0.08);
      const m = p.mesh.material as THREE.MeshBasicMaterial;
      m.color.setHex(0x8a9299);
      m.opacity = 0.36;
      p.vel
        .copy(dir)
        .multiplyScalar(0.8 + Math.random() * 0.8)
        .addScaledVector(new THREE.Vector3(0, 1, 0), 0.7 + Math.random() * 0.45);
      p.vel.x += (Math.random() - 0.5) * 0.5;
      p.vel.z += (Math.random() - 0.5) * 0.5;
      p.rotVel.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      p.gravity = -0.5;
      p.scaleStart = 0.75 * intensity;
      p.scaleEnd = 2.6 * intensity;
      p.life = 0.45 + Math.random() * 0.25;
      p.maxLife = p.life;
      p.mesh.visible = true;
    }
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffdc80) {
    const t = this.tracers[this.tIdx];
    this.tIdx = (this.tIdx + 1) % this.tracers.length;
    t.pos.setXYZ(0, start.x, start.y, start.z);
    t.pos.setXYZ(1, end.x, end.y, end.z);
    t.pos.needsUpdate = true;
    t.mat.color.setHex(colorHex);
    t.mat.opacity = 0.9;
    t.line.visible = true;
    t.life = 0.085;
    t.maxLife = 0.085;
  }

  public spawnShell(origin: THREE.Vector3, rightDir: THREE.Vector3) {
    const p = this.particles[this.pIdx];
    this.pIdx = (this.pIdx + 1) % this.particles.length;
    p.mesh.position.copy(origin);
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xc8a24a);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
    p.vel
      .copy(rightDir)
      .multiplyScalar(2.4 + Math.random() * 1.4)
      .addScaledVector(new THREE.Vector3(0, 1, 0), 2.1 + Math.random() * 0.9);
    p.rotVel.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
    p.gravity = 14;
    p.scaleStart = 0.48;
    p.scaleEnd = 0.42;
    p.life = 0.65;
    p.maxLife = 0.65;
    p.mesh.visible = true;
  }

  public spawnBurst(
    pos: THREE.Vector3,
    count: number,
    colorHex: number,
    speed: number,
    scale = 1,
    gravity = 9.8,
    maxLife = 0.45
  ) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.pIdx];
      this.pIdx = (this.pIdx + 1) % this.particles.length;
      p.mesh.position.copy(pos);
      const m = p.mesh.material as THREE.MeshBasicMaterial;
      m.color.setHex(colorHex);
      m.opacity = 1;
      p.vel.set(
        (Math.random() - 0.5) * speed * 2,
        Math.random() * speed * 1.2 + 0.4,
        (Math.random() - 0.5) * speed * 2
      );
      p.rotVel.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      p.gravity = gravity;
      p.scaleStart = scale * (0.7 + Math.random() * 0.8);
      p.scaleEnd = 0.08;
      p.life = maxLife * (0.6 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.mesh.visible = true;
    }
  }

  public update(dt: number, time: number, campfirePos: THREE.Vector3) {
    // Occasional rising campfire embers
    if (Math.random() < dt * 9) {
      const p = this.particles[this.pIdx];
      this.pIdx = (this.pIdx + 1) % this.particles.length;
      p.mesh.position.set(
        campfirePos.x + (Math.random() - 0.5) * 0.45,
        campfirePos.y + 0.45,
        campfirePos.z + (Math.random() - 0.5) * 0.45
      );
      const m = p.mesh.material as THREE.MeshBasicMaterial;
      m.color.setHex(Math.random() < 0.65 ? 0xff7b29 : 0x5c5c5c);
      m.opacity = 0.85;
      p.vel.set((Math.random() - 0.5) * 0.7, 1.8 + Math.random() * 1.4, (Math.random() - 0.5) * 0.7);
      p.rotVel.set(1, 2, 1);
      p.gravity = -0.3;
      p.scaleStart = 0.65;
      p.scaleEnd = 0.1;
      p.life = 1.1;
      p.maxLife = 1.1;
      p.mesh.visible = true;
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      const t = 1 - p.life / p.maxLife;
      const sc = THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t);
      p.mesh.scale.setScalar(sc);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
    }

    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.line.visible = false;
      } else {
        t.mat.opacity = (t.life / t.maxLife) * 0.9;
      }
    }

    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.mesh.visible = false;
    }

    if (this.muzzleLightLife > 0) {
      this.muzzleLightLife -= dt;
      if (this.muzzleLightLife <= 0) this.muzzleLight.intensity = 0;
    }

    // Gentle firefly drift
    const pos = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const bx = this.fireflyBase[i * 3];
      const by = this.fireflyBase[i * 3 + 1];
      const bz = this.fireflyBase[i * 3 + 2];
      pos.setXYZ(
        i,
        bx + Math.sin(time * 0.6 + i * 1.1) * 0.8,
        by + Math.sin(time * 0.9 + i * 0.7) * 0.45,
        bz + Math.cos(time * 0.55 + i * 1.3) * 0.8
      );
    }
    pos.needsUpdate = true;
  }
}
