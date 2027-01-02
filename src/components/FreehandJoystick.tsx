import React, { useRef, useState } from 'react';

interface FreehandJoystickProps {
  onChange: (x: number, y: number) => void;
  mode?: 'move' | 'drive';
}

export const FreehandJoystick: React.FC<FreehandJoystickProps> = ({ onChange, mode = 'move' }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false, sprint: false });

  const RADIUS = 46;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > RADIUS) {
      dx = (dx / dist) * RADIUS;
      dy = (dy / dist) * RADIUS;
    }
    const nx = dx / RADIUS;
    const ny = -dy / RADIUS; // screen up is positive forward
    const mag = Math.hypot(nx, ny);
    setKnob({ x: dx, y: dy, active: true, sprint: mag > 0.78 });
    onChange(nx, ny);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false, sprint: false });
    onChange(0, 0);
  };

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Movement joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="pointer-events-auto relative flex h-28 w-28 cursor-grab items-center justify-center rounded-full active:cursor-grabbing [@media(max-height:500px)]:h-24 [@media(max-height:500px)]:w-24"
      style={{
        background: 'rgba(12, 18, 24, 0.62)',
        border: knob.sprint
          ? '1.5px solid rgba(226, 141, 52, 0.88)'
          : '1.5px solid rgba(228, 236, 242, 0.24)',
        boxShadow: 'inset 0 0 18px rgba(0, 0, 0, 0.55)',
      }}
    >
      {/* Inner sprint threshold ring */}
      <div
        className="pointer-events-none absolute h-20 w-20 rounded-full [@media(max-height:500px)]:h-16 [@media(max-height:500px)]:w-16"
        style={{
          border: '1px dashed rgba(228, 236, 242, 0.16)',
        }}
      />
      {/* Directional ticks */}
      <span className="pointer-events-none absolute top-1.5 text-[9px] font-semibold tracking-wider text-white/45">
        {mode === 'drive' ? 'GAS' : 'N'}
      </span>
      <span className="pointer-events-none absolute bottom-1.5 text-[9px] font-semibold tracking-wider text-white/30">
        {mode === 'drive' ? 'REV' : 'S'}
      </span>
      <span className="pointer-events-none absolute left-2 text-[9px] font-semibold tracking-wider text-white/35">
        {mode === 'drive' ? '◀' : 'W'}
      </span>
      <span className="pointer-events-none absolute right-2 text-[9px] font-semibold tracking-wider text-white/35">
        {mode === 'drive' ? '▶' : 'E'}
      </span>

      {/* Movable freehand thumbstick knob */}
      <div
        className="pointer-events-none h-11 w-11 rounded-full transition-transform duration-75"
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          background: knob.sprint
            ? 'radial-gradient(circle at 35% 32%, #f5b35d, #c97224)'
            : knob.active
              ? 'radial-gradient(circle at 35% 32%, #e8eff5, #7e8d9b)'
              : 'radial-gradient(circle at 35% 32%, #bcc8d4, #55616d)',
          border: '1.5px solid rgba(255,255,255,0.45)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.55)',
        }}
      />
    </div>
  );
};
