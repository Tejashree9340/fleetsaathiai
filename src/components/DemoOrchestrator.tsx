import {
  Clock,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useFleetStore } from '../store/useFleetStore';

interface DemoStepDef {
  caption: string;
  durationMs: number;
}

const DEMO_STEPS: DemoStepDef[] = [
  {
    caption:
      'Step 1/6 · Driver speaks in Hindi: "मेरी गाड़ी KA01AB1234 तुमकुर के पास NH48 पर खराब हो गई है"',
    durationMs: 7000,
  },
  {
    caption:
      'Step 2/6 · Multilingual parser structures truck KA01AB1234 + Tumakuru NH48 and confirms via Hindi read-back.',
    durationMs: 9000,
  },
  {
    caption:
      'Step 3/6 · Driver confirms Yes! KA01AB1234 pulses red on the live South India corridor map.',
    durationMs: 11000,
  },
  {
    caption:
      'Step 4/6 · Manager approves #1 ranked relief driver. Outreach completes and amber relief route animates.',
    durationMs: 14000,
  },
  {
    caption:
      'Step 5/6 · Accident escalation case: safety rules force needs_human=true and raise the red manager alert.',
    durationMs: 13000,
  },
  {
    caption:
      'Step 6/6 · Walkthrough complete — compare manual phone-chain dispatch vs FleetSaathi AI.',
    durationMs: 15000,
  },
];

export function DemoOrchestrator() {
  const demo = useFleetStore((s) => s.demo);
  const setDemoState = useFleetStore((s) => s.setDemoState);
  const startBackendDemo = useFleetStore((s) => s.startBackendDemo);
  const resetBackendDemo = useFleetStore((s) => s.resetBackendDemo);
  const setView = useFleetStore((s) => s.setView);
  const setDriverLang = useFleetStore((s) => s.setDriverLang);
  const setManagerTab = useFleetStore((s) => s.setManagerTab);
  const parseVoice = useFleetStore((s) => s.parseVoice);
  const submitIncident = useFleetStore((s) => s.submitIncident);
  const fetchReplacements = useFleetStore((s) => s.fetchReplacements);
  const approveReplacement = useFleetStore((s) => s.approveReplacement);
  const triggerFlyToTruck = useFleetStore((s) => s.triggerFlyToTruck);
  const setSelectedIncidentId = useFleetStore((s) => s.setSelectedIncidentId);

  const createdBreakdownIdRef = useRef<string | null>(null);
  const demoTokensRef = useRef<{ driverToken?: string; managerToken?: string }>({});
  const timerRef = useRef<number | null>(null);

  const executeStep = async (stepIndex: number) => {
    const def = DEMO_STEPS[stepIndex];
    if (!def) return;
    setDemoState({ step: stepIndex, caption: def.caption });

    try {
      if (stepIndex === 0) {
        demoTokensRef.current = await startBackendDemo();
        setDriverLang('hi');
        setView('driver');
      } else if (stepIndex === 1) {
        if (!demoTokensRef.current.driverToken) {
          demoTokensRef.current = useFleetStore.getState().demoTokens;
        }
        const transcript =
          'मेरी गाड़ी KA01AB1234 तुमकुर के पास NH48 पर खराब हो गई है, इंजन से धुआं आ रहा है।';
        const parsed = await parseVoice(
          transcript,
          'hi',
          undefined,
          demoTokensRef.current.driverToken
        );
        const inc = await submitIncident(
          parsed,
          transcript,
          'hi',
          demoTokensRef.current.driverToken
        );
        createdBreakdownIdRef.current = inc.id;
      } else if (stepIndex === 2) {
        setView('manager');
        setManagerTab('map');
        if (createdBreakdownIdRef.current) {
          setSelectedIncidentId(createdBreakdownIdRef.current);
          triggerFlyToTruck('trk-1');
        }
      } else if (stepIndex === 3) {
        const mgrToken =
          demoTokensRef.current.managerToken ??
          useFleetStore.getState().demoTokens.managerToken;
        const incId = createdBreakdownIdRef.current;
        if (incId) {
          const candidates = await fetchReplacements(incId, mgrToken);
          if (candidates[0]) {
            await approveReplacement(
              incId,
              candidates[0].driver.id,
              false,
              mgrToken
            );
          }
        }
      } else if (stepIndex === 4) {
        const drvToken =
          demoTokensRef.current.driverToken ??
          useFleetStore.getState().demoTokens.driverToken;
        const accidentText =
          'होसूर NH44 पर ट्रक TN24JK5582 का एक्सीडेंट हो गया है, कृपया तुरंत मदद भेजें।';
        const parsed = await parseVoice(accidentText, 'hi', undefined, drvToken);
        const inc = await submitIncident(parsed, accidentText, 'hi', drvToken);
        setSelectedIncidentId(inc.id);
        triggerFlyToTruck(inc.truckId);
      } else if (stepIndex === 5) {
        setDemoState({ showComparison: true });
      }
    } catch {
      // keep demo resilient
    }
  };

  useEffect(() => {
    if (!demo.active || demo.paused) {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      return;
    }

    const currentDef = DEMO_STEPS[demo.step];
    if (!currentDef) return;

    if (demo.step < DEMO_STEPS.length - 1) {
      timerRef.current = window.setTimeout(() => {
        void executeStep(demo.step + 1);
      }, currentDef.durationMs);
    }

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [demo.active, demo.step, demo.paused]);

  const handleNext = () => {
    if (demo.step < DEMO_STEPS.length - 1) {
      void executeStep(demo.step + 1);
    }
  };

  return (
    <>
      {/* Bottom Floating Demo Caption Bar */}
      <AnimatePresence>
        {demo.active && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            role="region"
            aria-label="Guided Demo Controls"
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-3xl rounded-2xl border border-amber-500/70 bg-[#14181C]/95 text-white p-4 shadow-xl backdrop-blur-md"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono text-amber-400">
                  GUIDED DEMO · {Math.round(((demo.step + 1) / DEMO_STEPS.length) * 100)}%
                </p>
                <p className="text-sm font-medium text-zinc-100 leading-snug">
                  {demo.caption}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDemoState({ paused: !demo.paused })}
                  aria-label={demo.paused ? 'Resume demo' : 'Pause demo'}
                  className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1.5"
                >
                  {demo.paused ? (
                    <Play className="w-3.5 h-3.5" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                  <span>{demo.paused ? 'Play' : 'Pause'}</span>
                </button>
                {demo.step < DEMO_STEPS.length - 1 && (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-bold flex items-center gap-1"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span>Next</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void resetBackendDemo()}
                  aria-label="Reset demo"
                  className="min-h-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDemoState({ active: false, showComparison: false })}
                  aria-label="Close demo bar"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-zinc-800 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Before vs After Time Comparison Modal */}
      <AnimatePresence>
        {demo.showComparison && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="demo-comparison-title"
              className="w-full max-w-2xl rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#1C2228] p-6 sm:p-8 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2
                    id="demo-comparison-title"
                    className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50"
                  >
                    Before vs After: 2:00 AM Breakdown Response
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                    Comparing manual phone-chain coordination against FleetSaathi AI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDemoState({ showComparison: false })}
                  aria-label="Close comparison"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-5">
                  <span className="text-xs font-semibold text-zinc-500">
                    Manual Phone Chain
                  </span>
                  <p className="mt-1 text-3xl font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400">
                    34 mins
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <li>1. Waking manager &amp; repeating location over poor audio</li>
                    <li>2. Checking WhatsApp groups for idle drivers</li>
                    <li>3. Calling 4–5 standby drivers manually</li>
                    <li>4. Zero audit trail or safety escalation guard</li>
                  </ul>
                </div>

                <div className="rounded-xl border border-teal-600/60 bg-teal-700/10 p-5">
                  <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    With FleetSaathi AI
                  </span>
                  <p className="mt-1 text-3xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                    2.5 mins
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                    <li>1. 10s voice report in Hindi/Kannada + spoken read-back</li>
                    <li>2. Live map pulse + 20s English summary</li>
                    <li>3. One-tap approval on top-3 ranked relief drivers</li>
                    <li>4. Automatic red escalation on accidents</li>
                  </ul>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-600 dark:text-amber-400">
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  <span>~31.5 manager minutes saved per incident</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void resetBackendDemo()}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-semibold"
                  >
                    Reset Fleet
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDemoState({ active: false, showComparison: false })
                    }
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-sm font-bold"
                  >
                    Explore Live App
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
