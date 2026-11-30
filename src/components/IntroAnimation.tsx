import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

interface IntroAnimationProps {
  onComplete: () => void;
}

const INTRO_SESSION_KEY = 'fleetsarthi_intro_seen';
const BRAND_LETTERS = 'Fleet Sarthi AI'.split('');

export function shouldShowIntroOnBoot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markIntroSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function IntroAnimation({ onComplete }: IntroAnimationProps) {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<'loading' | 'intro'>(
    prefersReduced ? 'intro' : 'loading'
  );
  const [loadPct, setLoadPct] = useState(18);
  const [exiting, setExiting] = useState(false);

  const finishIntro = () => {
    if (exiting) return;
    markIntroSeen();
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 450);
  };

  useEffect(() => {
    if (prefersReduced) {
      const t = window.setTimeout(() => finishIntro(), 1000);
      return () => window.clearTimeout(t);
    }

    const loadInterval = window.setInterval(() => {
      setLoadPct((prev) => Math.min(100, prev + 22));
    }, 160);

    const toIntroTimer = window.setTimeout(() => {
      window.clearInterval(loadInterval);
      setLoadPct(100);
      setPhase('intro');
    }, 950);

    const endTimer = window.setTimeout(() => {
      finishIntro();
    }, 5400);

    return () => {
      window.clearInterval(loadInterval);
      window.clearTimeout(toIntroTimer);
      window.clearTimeout(endTimer);
    };
  }, [prefersReduced]);

  return (
    <AnimatePresence>
      {!exiting && (
        <motion.div
          key="intro-overlay"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[100] bg-[#14181C] text-white overflow-hidden flex flex-col justify-between select-none"
          role="dialog"
          aria-label="Fleet Sarthi AI Loading and Intro"
        >
          {/* Night-to-dawn flat tonal sky bands (strictly charcoal, warm amber, zero purple) */}
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
            <div className="h-[34%] bg-[#14181C]" />
            <div className="h-[18%] bg-[#1B2127]" />
            <div className="h-[12%] bg-[#2C2419]" />
            <div className="h-[8%] bg-[#473114]" />
            <div className="h-[28%] bg-[#181D22]" />
          </div>

          {/* Skip button always visible */}
          <div className="relative z-20 flex items-center justify-between p-4 sm:p-6">
            <span className="font-mono text-xs uppercase tracking-widest text-amber-400/90">
              {phase === 'loading' ? 'Initializing Corridor Sync' : 'Fleet Sarthi AI'}
            </span>
            <button
              type="button"
              onClick={finishIntro}
              className="min-h-[44px] px-5 py-2 rounded-xl border border-zinc-600/80 bg-[#14181C]/85 hover:bg-zinc-800 text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-amber-500"
            >
              Skip
            </button>
          </div>

          {phase === 'loading' ? (
            <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-6 text-center">
              <div className="w-16 h-16 rounded-2xl border border-amber-500/40 bg-[#1C2228] flex items-center justify-center mb-6 shadow-lg">
                <svg
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="2" y="5" width="13" height="10" rx="2" fill="#F59E0B" />
                  <path d="M15 8H19L22 11.5V15H15V8Z" fill="#0F766E" />
                  <circle cx="7" cy="17.5" r="2" fill="#F6F4EF" />
                  <circle cx="18" cy="17.5" r="2" fill="#F6F4EF" />
                </svg>
              </div>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Loading <span className="text-amber-400">Fleet Sarthi AI</span>
              </p>
              <p className="mt-2 text-xs sm:text-sm text-zinc-400 font-mono tabular-nums">
                Connecting 24 corridor trucks &amp; multilingual voice agents ({loadPct}%)
              </p>
              <div className="mt-5 w-64 sm:w-80 h-2 rounded-full bg-zinc-800 overflow-hidden border border-zinc-700/70">
                <div
                  className="h-full bg-amber-500 transition-all duration-150 ease-out"
                  style={{ width: `${loadPct}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Center Brand Reveal */}
              <div className="relative z-20 flex flex-col items-center justify-center px-4 -mt-8 sm:-mt-12 text-center">
                <div className="relative overflow-hidden py-2 px-4">
                  <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white flex flex-wrap justify-center">
                    {BRAND_LETTERS.map((char, idx) =>
                      prefersReduced ? (
                        <span
                          key={idx}
                          className={
                            char === ' '
                              ? 'w-3 sm:w-4'
                              : idx >= 13
                                ? 'text-amber-400'
                                : ''
                          }
                        >
                          {char}
                        </span>
                      ) : (
                        <motion.span
                          key={idx}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            delay: 0.45 + idx * 0.055,
                            duration: 0.32,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className={
                            char === ' '
                              ? 'w-3 sm:w-4'
                              : idx >= 13
                                ? 'text-amber-400'
                                : ''
                          }
                        >
                          {char}
                        </motion.span>
                      )
                    )}
                  </h1>

                  {/* Saffron light sweep across text */}
                  {!prefersReduced && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-transparent via-amber-400/55 to-transparent animate-saffron-sweep"
                      style={{ animationDelay: '1.2s' }}
                    />
                  )}
                </div>

                {prefersReduced ? (
                  <p className="mt-3 text-base sm:text-xl font-medium text-amber-300">
                    Your 24/7 voice fleet manager
                  </p>
                ) : (
                  <motion.p
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 1.55, duration: 0.5 }}
                    className="mt-3 text-base sm:text-xl font-medium text-amber-300"
                  >
                    Your 24/7 voice fleet manager
                  </motion.p>
                )}
              </div>

              {/* Highway Perspective Scene + Animated SVG Truck */}
              <div className="relative z-10 w-full h-[44vh] min-h-[240px] max-h-[420px]">
                <svg
                  viewBox="0 0 1200 420"
                  preserveAspectRatio="xMidYMax slice"
                  className="w-full h-full block"
                  aria-hidden="true"
                >
                  {/* Warm horizon sun disc */}
                  <circle cx="600" cy="145" r="56" fill="#F59E0B" fillOpacity="0.22" />
                  <circle cx="600" cy="145" r="34" fill="#F59E0B" fillOpacity="0.45" />

                  {/* Silhouette hills & city skyline */}
                  <path
                    d="M0 165 L120 125 L260 155 L410 112 L560 150 L740 118 L920 148 L1080 120 L1200 152 L1200 185 L0 185 Z"
                    fill="#192026"
                  />
              {/* Simple warehouse / city blocks along horizon */}
              <rect x="190" y="132" width="38" height="36" fill="#14181C" />
              <rect x="234" y="120" width="26" height="48" fill="#14181C" />
              <rect x="880" y="128" width="44" height="40" fill="#14181C" />
              <rect x="932" y="114" width="24" height="54" fill="#14181C" />

              {/* Ground plane */}
              <rect x="0" y="165" width="1200" height="255" fill="#151A1F" />

              {/* Perspective highway road */}
              <polygon
                points="525,165 675,165 1090,420 110,420"
                fill="#222930"
              />
              {/* Road shoulder lines */}
              <line
                x1="533"
                y1="165"
                x2="138"
                y2="420"
                stroke="#F59E0B"
                strokeWidth="3"
                strokeOpacity="0.55"
              />
              <line
                x1="667"
                y1="165"
                x2="1062"
                y2="420"
                stroke="#F59E0B"
                strokeWidth="3"
                strokeOpacity="0.55"
              />

              {/* Scrolling dashed center line */}
              <line
                x1="600"
                y1="165"
                x2="600"
                y2="420"
                stroke="#F6F4EF"
                strokeWidth="5"
                strokeDasharray="24 24"
                className={prefersReduced ? '' : 'animate-road-dash'}
              />

              {/* Detailed SVG Truck driving in & forward */}
              <motion.g
                initial={
                  prefersReduced
                    ? { x: 465, y: 215, scale: 1 }
                    : { x: -240, y: 218, scale: 0.72 }
                }
                animate={
                  prefersReduced
                    ? { x: 465, y: 215, scale: 1 }
                    : { x: [ -240, 445, 520 ], y: [218, 224, 228], scale: [0.72, 1.0, 1.08] }
                }
                transition={{ duration: 3.9, ease: [0.16, 1, 0.3, 1] }}
              >
                {/* Headlight beams */}
                <polygon
                  points="248,74 430,36 430,118 248,90"
                  fill="#F59E0B"
                  fillOpacity="0.16"
                />
                <polygon
                  points="248,77 380,52 380,106 248,87"
                  fill="#FDE68A"
                  fillOpacity="0.22"
                />

                {/* Dust trail puffs */}
                {!prefersReduced && (
                  <g fill="#A8A29E" fillOpacity="0.24">
                    <motion.circle
                      cx="12"
                      cy="104"
                      r="9"
                      animate={{ cx: [-10, -52], opacity: [0.35, 0], r: [7, 18] }}
                      transition={{ duration: 0.7, repeat: Infinity }}
                    />
                    <motion.circle
                      cx="24"
                      cy="107"
                      r="7"
                      animate={{ cx: [10, -35], opacity: [0.3, 0], r: [5, 14] }}
                      transition={{ duration: 0.7, delay: 0.25, repeat: Infinity }}
                    />
                  </g>
                )}

                {/* Truck shadow */}
                <ellipse
                  cx="132"
                  cy="112"
                  rx="112"
                  ry="9"
                  fill="#000000"
                  fillOpacity="0.45"
                />

                {/* Truck body with subtle suspension bounce */}
                <g className={prefersReduced ? '' : 'animate-truck-bounce'}>
                  {/* Cargo container */}
                  <rect
                    x="14"
                    y="16"
                    width="156"
                    height="72"
                    rx="6"
                    fill="#0F766E"
                    stroke="#134E4A"
                    strokeWidth="2"
                  />
                  {/* Saffron accent stripe on container */}
                  <rect x="14" y="58" width="156" height="10" fill="#F59E0B" />
                  <text
                    x="92"
                    y="44"
                    fill="#F6F4EF"
                    fontSize="13"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                    textAnchor="middle"
                  >
                    FLEET SARTHI
                  </text>

                  {/* Cab */}
                  <path
                    d="M174 30 L224 30 L246 58 L246 88 L174 88 Z"
                    fill="#F59E0B"
                    stroke="#B45309"
                    strokeWidth="2"
                  />
                  {/* Windshield */}
                  <path
                    d="M196 36 L220 36 L237 56 L196 56 Z"
                    fill="#14181C"
                  />
                  {/* Bumper & Headlight */}
                  <rect x="236" y="72" width="14" height="14" rx="2" fill="#27272A" />
                  <circle cx="245" cy="79" r="4" fill="#FEF3C7" />
                </g>

                {/* Spinning wheels */}
                {[56, 134, 214].map((wx) => (
                  <g key={wx} transform={`translate(${wx}, 96)`}>
                    <circle r="15" fill="#111417" stroke="#52525B" strokeWidth="2.5" />
                    <g className={prefersReduced ? '' : 'animate-wheel-spin'}>
                      <circle r="6.5" fill="#D4D4D8" />
                      <line x1="-6" y1="0" x2="6" y2="0" stroke="#27272A" strokeWidth="2" />
                      <line x1="0" y1="-6" x2="0" y2="6" stroke="#27272A" strokeWidth="2" />
                    </g>
                  </g>
                ))}
              </motion.g>
            </svg>
          </div>
          </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
