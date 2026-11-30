import { motion, useReducedMotion } from 'motion/react';

interface TruckProgressLoaderProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

export function TruckProgressLoader({
  label = 'Loading fleet data...',
  compact = false,
  className = '',
}: TruckProgressLoaderProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col gap-2 ${compact ? 'w-full max-w-[240px]' : 'w-full max-w-sm'} ${className}`}
    >
      <div className="relative h-8 rounded-full bg-stone-200/80 dark:bg-[#14181C] border border-stone-300/70 dark:border-zinc-800 overflow-hidden flex items-center px-3">
        {/* Dashed highway center line */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            y1="50%"
            x2="100%"
            y2="50%"
            stroke="#F59E0B"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeDasharray="10 10"
            className={prefersReduced ? '' : 'animate-road-dash'}
          />
        </svg>

        {/* Small driving truck */}
        <motion.div
          aria-hidden="true"
          className="relative z-10 flex items-center"
          initial={prefersReduced ? { x: '35%' } : { x: '-15%' }}
          animate={
            prefersReduced
              ? { x: '35%' }
              : {
                  x: ['-12%', '95%'],
                }
          }
          transition={
            prefersReduced
              ? undefined
              : {
                  duration: 2.1,
                  repeat: Infinity,
                  ease: 'linear',
                }
          }
          style={{ width: '100%' }}
        >
          <svg
            width="36"
            height="20"
            viewBox="0 0 36 20"
            fill="none"
            className={prefersReduced ? '' : 'animate-truck-bounce'}
          >
            <rect x="2" y="3" width="20" height="11" rx="2" fill="#F59E0B" />
            <path d="M22 6H28L33 10.5V14H22V6Z" fill="#0F766E" />
            <rect x="24" y="7.5" width="4.5" height="3" rx="0.5" fill="#F6F4EF" />
            <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
              <circle cx="8" cy="15.5" r="2.8" fill="#14181C" stroke="#E4E4E7" strokeWidth="1" />
              <line x1="8" y1="13" x2="8" y2="18" stroke="#F59E0B" strokeWidth="0.9" />
            </g>
            <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
              <circle cx="27" cy="15.5" r="2.8" fill="#14181C" stroke="#E4E4E7" strokeWidth="1" />
              <line x1="27" y1="13" x2="27" y2="18" stroke="#F59E0B" strokeWidth="0.9" />
            </g>
          </svg>
        </motion.div>
      </div>

      {label && (
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 text-center">
          {label}
        </span>
      )}
    </div>
  );
}

export function SubtleRoadBackground() {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      {/* Distant silhouette hills */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-24 left-0 w-full h-40 opacity-[0.07] dark:opacity-[0.12]"
      >
        <path
          d="M0 240 Q 220 140 460 210 T 940 180 T 1440 220 L 1440 320 L 0 320 Z"
          fill="#0F766E"
        />
        <path
          d="M0 270 Q 320 200 640 250 T 1220 210 L 1440 250 L 1440 320 L 0 320 Z"
          fill="#F59E0B"
        />
      </svg>

      {/* Faint highway strip at bottom */}
      <div className="absolute bottom-0 inset-x-0 h-28 border-t border-stone-300/40 dark:border-zinc-800/70 bg-stone-200/35 dark:bg-[#0F1316]/65">
        <svg
          className="w-full h-full"
          viewBox="0 0 1440 112"
          preserveAspectRatio="none"
        >
          <line
            x1="0"
            y1="56"
            x2="1440"
            y2="56"
            stroke="#F59E0B"
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeDasharray="26 24"
            className={prefersReduced ? '' : 'animate-road-dash'}
          />
        </svg>

        {/* Faint ambient truck gliding across bottom corridor */}
        <motion.div
          className="absolute top-6 left-0 opacity-25 dark:opacity-30"
          initial={prefersReduced ? { x: '42vw' } : { x: '-140px' }}
          animate={
            prefersReduced
              ? { x: '42vw' }
              : {
                  x: ['-140px', '108vw'],
                }
          }
          transition={
            prefersReduced
              ? undefined
              : {
                  duration: 14,
                  repeat: Infinity,
                  ease: 'linear',
                }
          }
        >
          <svg
            width="92"
            height="42"
            viewBox="0 0 92 42"
            fill="none"
            className={prefersReduced ? '' : 'animate-truck-bounce'}
          >
            <rect x="4" y="6" width="52" height="24" rx="4" fill="#F59E0B" />
            <path d="M56 12H72L85 21V30H56V12Z" fill="#0F766E" />
            <rect x="61" y="15" width="11" height="7" rx="1" fill="#F6F4EF" />
            <polygon points="85,24 112,18 112,32 85,29" fill="#F59E0B" fillOpacity="0.32" />
            <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
              <circle cx="20" cy="32" r="5.5" fill="#14181C" stroke="#94A3B8" strokeWidth="1.5" />
            </g>
            <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
              <circle cx="44" cy="32" r="5.5" fill="#14181C" stroke="#94A3B8" strokeWidth="1.5" />
            </g>
            <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
              <circle cx="71" cy="32" r="5.5" fill="#14181C" stroke="#94A3B8" strokeWidth="1.5" />
            </g>
          </svg>
        </motion.div>
      </div>
    </div>
  );
}
