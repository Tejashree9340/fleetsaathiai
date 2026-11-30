import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  Mic,
  Play,
  ShieldCheck,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useFleetStore } from '../store/useFleetStore';

interface LandingViewProps {
  onStartDemo: () => void;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    icon: Mic,
    title: 'Driver speaks in their own language',
    desc: 'One tap on the mic in Hindi, Kannada, Tamil, Telugu, or 6 more Indian languages — no typing on a tiny form at 2 AM.',
  },
  {
    step: '02',
    icon: Volume2,
    title: 'AI understands and reads it back',
    desc: 'Extracts truck number, highway landmark, and issue type, then speaks a short confirmation aloud. Only "Yes" logs the incident.',
  },
  {
    step: '03',
    icon: MapPin,
    title: 'Manager sees a 20s summary on the live map',
    desc: 'The affected truck pulses on the South India corridor map with cargo at risk, trip ETA, and a crisp English briefing.',
  },
  {
    step: '04',
    icon: UserCheck,
    title: 'Manager approves and relief is dispatched',
    desc: 'Top 3 standby drivers are ranked by distance, hours driven, and shared language. One approval initiates outreach and routing.',
  },
];

export function LandingView({ onStartDemo }: LandingViewProps) {
  const setView = useFleetStore((s) => s.setView);
  const metrics = useFleetStore((s) => s.metrics);
  const trucksCount = useFleetStore((s) => s.trucks.length);
  const profile = useFleetStore((s) => s.profile);
  const session = useFleetStore((s) => s.session);

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-16">
      {/* Hero Section (English by default, zero language lock-in) */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-3xl"
      >
        {(session?.user.name || profile?.name) && (
          <p className="text-sm font-semibold text-teal-700 dark:text-teal-400 mb-2">
            Namaste, {session?.user.name ?? profile?.name}
          </p>
        )}
        <p className="text-sm font-medium text-amber-600 dark:text-amber-400 mb-3">
          Fleet Sarthi AI · Your 24/7 voice fleet manager
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12] [text-wrap:balance]">
          A driver speaks a breakdown in 10 seconds. Your fleet stays moving.
        </h1>
        <p className="mt-5 text-base sm:text-lg text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-2xl">
          Built for Indian transport fleets with 5–50 trucks. Turn late-night voice calls into live map alerts, English briefings, and manager-approved replacement drivers.
        </p>

        {/* Primary & Secondary CTAs */}
        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            onClick={() =>
              setView(
                session
                  ? session.user.role === 'driver'
                    ? 'driver'
                    : 'manager'
                  : 'login'
              )
            }
            className="min-h-[52px] px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-base flex items-center gap-2 transition-colors active:scale-[0.98]"
          >
            <span>{session ? 'Return to Workspace' : 'Sign in / Get started'}</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onStartDemo}
            className="min-h-[52px] px-6 py-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] hover:bg-stone-100 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold text-base flex items-center gap-2 transition-colors active:scale-[0.98]"
          >
            <Play className="w-4 h-4 text-amber-500 fill-current" aria-hidden="true" />
            <span>Watch demo</span>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span>{trucksCount || 24} trucks live</span>
          <span aria-hidden="true">·</span>
          <span>10 Indian speech languages</span>
          <span aria-hidden="true">·</span>
          <span>{metrics.managerMinutesSaved} manager minutes saved today</span>
        </div>

        {/* Role-scoped entry jump links */}
        {!session && (
          <div className="mt-6 flex flex-wrap items-center gap-5 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setView('login')}
              className="text-amber-600 dark:text-amber-400 hover:underline underline-offset-4 py-1"
            >
              Sign in as Driver, Fleet Manager, or Corporate →
            </button>
          </div>
        )}
      </motion.section>

      {/* How It Works — 4 Animated Steps */}
      <section aria-labelledby="how-it-works-heading" className="space-y-6">
        <div>
          <h2
            id="how-it-works-heading"
            className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50"
          >
            How it works
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
            From a highway voice note to a dispatched relief driver in under three minutes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {HOW_IT_WORKS_STEPS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  delay: idx * 0.08,
                  duration: 0.35,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="font-mono text-xs font-bold text-zinc-400 dark:text-zinc-500 tabular-nums">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Why Voice & Safety Blocks */}
      <section
        aria-label="Why voice and safety guarantees"
        className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch"
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.35 }}
          className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-6 sm:p-7 space-y-3"
        >
          <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400 font-semibold text-sm">
            <Mic className="w-5 h-5" aria-hidden="true" />
            <span>Why voice</span>
          </div>
          <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Drivers already know how to talk on the highway
          </h3>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
            Typing dropdowns in English doesn&apos;t work on the side of NH48 at midnight. Speaking in their home language takes 10 seconds, while spoken read-back guarantees zero misunderstood truck numbers or landmarks.
          </p>
          <ul className="pt-2 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Works across 10 Indian languages with native speech codes</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Includes a type-instead fallback if mic access is blocked</span>
            </li>
          </ul>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-6 sm:p-7 space-y-3"
        >
          <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-semibold text-sm">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <span>Safety first</span>
          </div>
          <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Accidents and low-confidence calls always go to a human
          </h3>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
            FleetSaathi never auto-processes an accident, critical cargo emergency, or unclear voice report (&lt; 70% confidence). It bridges the driver to their manager immediately and raises a persistent red alert.
          </p>
          <ul className="pt-2 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Manager approves every replacement dispatch decision</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" aria-hidden="true" />
              <span>Every voice parse and dispatch action is logged in the Audit Trail</span>
            </li>
          </ul>
        </motion.div>
      </section>
    </main>
  );
}
