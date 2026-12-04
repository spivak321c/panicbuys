import type { CSSProperties } from 'react';

interface CoinBurstProps {
  active: boolean;
  reducedMotion: boolean;
}

const PARTICLES = [
  { angle: -145, dist: 92, color: '#4BCC00', size: 10 },
  { angle: -120, dist: 112, color: '#FFC24B', size: 11 },
  { angle: -95, dist: 120, color: '#FFFFFF', size: 8 },
  { angle: -70, dist: 110, color: '#4BCC00', size: 10 },
  { angle: -45, dist: 96, color: '#FFC24B', size: 12 },
  { angle: -25, dist: 84, color: '#FFFFFF', size: 8 },
  { angle: -165, dist: 80, color: '#FFC24B', size: 9 },
  { angle: -108, dist: 82, color: '#4BCC00', size: 9 },
  { angle: -82, dist: 95, color: '#FFC24B', size: 11 },
  { angle: -56, dist: 86, color: '#FFFFFF', size: 9 },
  { angle: -132, dist: 72, color: '#FFFFFF', size: 8 },
  { angle: -34, dist: 106, color: '#4BCC00', size: 10 },
  { angle: -64, dist: 128, color: '#FFC24B', size: 9 },
  { angle: -114, dist: 126, color: '#4BCC00', size: 10 },
] as const;

export function CoinBurst({ active, reducedMotion }: CoinBurstProps) {
  if (!active || reducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible"
    >
      {PARTICLES.map((p, idx) => {
        const rad = (p.angle * Math.PI) / 180;
        const midX = Math.cos(rad) * (p.dist * 0.6);
        const midY = Math.sin(rad) * (p.dist * 0.6);
        const endX = Math.cos(rad) * p.dist;
        const endY = Math.sin(rad) * p.dist + 22;

        const style = {
          width: `${p.size}px`,
          height: `${p.size}px`,
          backgroundColor: p.color,
          '--tx-mid': `${midX.toFixed(1)}px`,
          '--ty-mid': `${midY.toFixed(1)}px`,
          '--tx-end': `${endX.toFixed(1)}px`,
          '--ty-end': `${endY.toFixed(1)}px`,
        } as CSSProperties;

        return (
          <span
            key={idx}
            style={style}
            className="anim-coin-particle absolute rounded-full border border-[#0D1217]/50"
          />
        );
      })}
    </div>
  );
}
