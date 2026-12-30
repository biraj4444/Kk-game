import React, { useEffect, useRef } from 'react';
import { MinimapEntity } from '../game/types';

interface MinimapRect {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' | 'underground';
}

interface MinimapProps {
  rects: MinimapRect[];
  entities: MinimapEntity[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
}

export const Minimap: React.FC<MinimapProps> = ({
  rects,
  entities,
  playerX,
  playerZ,
  playerYaw,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const S = c.width;
    const half = S / 2;
    const scale = 0.72; // px per meter

    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.clip();

    // Base dark terrain
    ctx.fillStyle = '#151e18';
    ctx.fillRect(0, 0, S, S);

    // City zone backdrop (east of creek)
    const citySplit = half + (4 - playerX) * scale;
    ctx.fillStyle = '#1f242a';
    ctx.fillRect(citySplit, 0, S, S);

    // Draw world rects centered on player
    for (const r of rects) {
      const rx = half + (r.x - r.w / 2 - playerX) * scale;
      const rz = half + (r.z - r.d / 2 - playerZ) * scale;
      const rw = r.w * scale;
      const rd = r.d * scale;
      if (r.kind === 'water') ctx.fillStyle = '#1b475c';
      else if (r.kind === 'trail') ctx.fillStyle = '#4f3e2b';
      else if (r.kind === 'road') ctx.fillStyle = '#31373e';
      else if (r.kind === 'enterable') ctx.fillStyle = '#735a3c';
      else if (r.kind === 'underground') {
        ctx.fillStyle = 'rgba(20, 34, 48, 0.92)';
        ctx.fillRect(rx, rz, Math.max(2, rw), Math.max(2, rd));
        ctx.save();
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(rx, rz, Math.max(2, rw), Math.max(2, rd));
        ctx.restore();
        continue;
      } else ctx.fillStyle = '#434b54';
      ctx.fillRect(rx, rz, Math.max(2, rw), Math.max(2, rd));
    }

    // Entities
    for (const e of entities) {
      const ex = half + (e.x - playerX) * scale;
      const ez = half + (e.z - playerZ) * scale;
      if (Math.hypot(ex - half, ez - half) > half - 4) continue;
      ctx.beginPath();
      if (e.kind === 'supplier') {
        ctx.fillStyle = '#f5b142';
        ctx.arc(ex, ez, 4.2, 0, Math.PI * 2);
      } else if (e.kind === 'enemy') {
        ctx.fillStyle = e.alert ? '#f04438' : '#d16a5e';
        ctx.arc(ex, ez, 3.0, 0, Math.PI * 2);
      } else if (e.kind === 'box') {
        ctx.fillStyle = '#fbbf24';
        ctx.moveTo(ex, ez - 4.4);
        ctx.lineTo(ex + 4.4, ez);
        ctx.lineTo(ex, ez + 4.4);
        ctx.lineTo(ex - 4.4, ez);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0c1014';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (e.kind === 'teammate') {
        ctx.fillStyle = '#38bdf8';
        ctx.arc(ex, ez, 4.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        continue;
      } else if (e.kind === 'vehicle') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(ex - 3.6, ez - 2.3, 7.2, 4.6);
        ctx.strokeStyle = '#08121a';
        ctx.lineWidth = 1;
        ctx.strokeRect(ex - 3.6, ez - 2.3, 7.2, 4.6);
        continue;
      } else if (e.kind === 'loot') {
        ctx.fillStyle = '#49b879';
        ctx.rect(ex - 2.2, ez - 2.2, 4.4, 4.4);
      } else {
        ctx.fillStyle = 'rgba(176, 200, 224, 0.72)';
        ctx.arc(ex, ez, 2.0, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // Player heading wedge + center triangle
    ctx.translate(half, half);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = 'rgba(235, 243, 249, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -Math.PI * 0.5 - 0.52, -Math.PI * 0.5 + 0.52);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f2f6fa';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(-4.5, 5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(4.5, 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [rects, entities, playerX, playerZ, playerYaw]);

  return (
    <div
      className="relative h-[112px] w-[112px] overflow-hidden rounded-full [@media(max-height:500px)]:h-[88px] [@media(max-height:500px)]:w-[88px]"
      style={{
        background: 'rgba(10, 14, 18, 0.75)',
        border: '1.5px solid rgba(226, 234, 240, 0.25)',
        boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
      }}
    >
      <canvas ref={canvasRef} width={112} height={112} className="block h-full w-full" />
      <span className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-bold tracking-widest text-amber-300/80">
        N
      </span>
    </div>
  );
};
