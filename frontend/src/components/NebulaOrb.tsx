import React from 'react';
import { motion } from 'framer-motion';

interface NebulaOrbProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

export const NebulaOrb: React.FC<NebulaOrbProps> = ({
  size = 200,
  className = '',
  glow = true,
}) => {
  return (
    <div
      className={`relative flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Background radial glow */}
      {glow && (
        <div
          className="absolute inset-0 rounded-full blur-2xl opacity-40 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(51,90,100,0.6) 0%, rgba(63,25,50,0.4) 60%, transparent 100%)',
          }}
        />
      )}

      {/* SVG Intersecting Elliptical Rings */}
      <svg
        viewBox="0 0 200 200"
        className="w-full h-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Ring 1 - Teal Orbit */}
        <motion.ellipse
          cx="100"
          cy="100"
          rx="82"
          ry="38"
          stroke="#335A64"
          strokeWidth="3.5"
          strokeLinecap="round"
          animate={{ rotate: 360 }}
          transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
          style={{ transformOrigin: '100px 100px' }}
        />

        {/* Ring 2 - Sage Orbit */}
        <motion.ellipse
          cx="100"
          cy="100"
          rx="76"
          ry="32"
          stroke="#BDD1CF"
          strokeWidth="2.5"
          strokeDasharray="4 8"
          strokeLinecap="round"
          animate={{ rotate: -360 }}
          transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
          style={{ transformOrigin: '100px 100px' }}
        />

        {/* Ring 3 - Deep Plum Orbit */}
        <motion.ellipse
          cx="100"
          cy="100"
          rx="88"
          ry="44"
          stroke="#3F1932"
          strokeWidth="3"
          strokeLinecap="round"
          animate={{ rotate: 180 }}
          transition={{ duration: 32, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '100px 100px', transform: 'rotate(45deg)' }}
        />

        {/* Ring 4 - Terracotta Accent */}
        <motion.ellipse
          cx="100"
          cy="100"
          rx="70"
          ry="26"
          stroke="#A63826"
          strokeWidth="2"
          animate={{ rotate: -180 }}
          transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
          style={{ transformOrigin: '100px 100px', transform: 'rotate(-30deg)' }}
        />

        {/* Center Core Pulsing Particle */}
        <motion.circle
          cx="100"
          cy="100"
          r="6"
          fill="#BDD1CF"
          animate={{ scale: [1, 1.4, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        />
      </svg>
    </div>
  );
};
