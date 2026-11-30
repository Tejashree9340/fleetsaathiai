import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Mic,
  MicOff,
  Truck,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Language, UserProfile, UserRole } from '../../shared/types';
import { ALL_LANGUAGES } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import { SubtleRoadBackground } from './TruckAnimations';

interface SpeechRecognitionMinimal {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  onresult: ((ev: { results: ArrayLike<{ [i: number]: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const ROLE_OPTIONS: Array<{
  id: UserRole;
  title: string;
  desc: string;
}> = [
  { id: 'driver', title: 'Driver', desc: 'Report road issues quickly by speaking' },
  { id: 'fleet_owner', title: 'Fleet owner', desc: 'Oversee vehicles, costs, and escalations' },
  { id: 'transport_manager', title: 'Transport manager', desc: 'Coordinate trips, drivers, and ETAs' },
  { id: 'dispatcher', title: 'Dispatcher', desc: 'Assign relief drivers on live corridors' },
  { id: 'other', title: 'Other', desc: 'Operations, supervisor, or partner' },
];

const TRUCK_COUNTS: Array<NonNullable<UserProfile['truckCount']>> = [
  '1-5',
  '6-20',
  '21-50',
  '50+',
];

export function OnboardingView() {
  const existing = useFleetStore((s) => s.profile);
  const session = useFleetStore((s) => s.session);
  const saveProfile = useFleetStore((s) => s.saveProfile);
  const login = useFleetStore((s) => s.login);
  const setView = useFleetStore((s) => s.setView);
  const showToast = useFleetStore((s) => s.showToast);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(session?.user.name ?? existing?.name ?? '');
  const [role, setRole] = useState<UserRole>(existing?.role ?? 'driver');
  const [truckCount, setTruckCount] = useState<UserProfile['truckCount']>(
    existing?.truckCount ?? '6-20'
  );
  const [languages, setLanguages] = useState<Language[]>(
    existing?.languages?.length ? existing.languages : ['hi', 'en']
  );
  const [limitNotice, setLimitNotice] = useState(false);
  const [listeningName, setListeningName] = useState(false);

  const handleSpeakName = () => {
    const Ctor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionMinimal;
          webkitSpeechRecognition?: new () => SpeechRecognitionMinimal;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionMinimal;
        }
      ).webkitSpeechRecognition;

    if (!Ctor) {
      showToast('warning', 'Voice input needs Chrome; please type your name.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      setListeningName(true);
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          setName(spoken.replace(/^(my name is|i am|mera naam)\s+/i, '').trim());
        }
      };
      rec.onerror = () => setListeningName(false);
      rec.onend = () => setListeningName(false);
      rec.start();
    } catch {
      setListeningName(false);
    }
  };

  const toggleLanguage = (code: Language) => {
    setLimitNotice(false);
    if (languages.includes(code)) {
      if (languages.length === 1) return; // keep at least 1 if editing
      setLanguages(languages.filter((l) => l !== code));
      return;
    }
    if (languages.length >= 3) {
      setLimitNotice(true);
      return;
    }
    setLanguages([...languages, code]);
  };

  const makePrimary = (code: Language) => {
    setLanguages([code, ...languages.filter((l) => l !== code)]);
  };

  const finishOnboarding = (skipped: boolean) => {
    if (!skipped) {
      const profile: UserProfile = {
        name: name.trim(),
        role,
        truckCount: role === 'driver' ? undefined : truckCount,
        languages: languages.length > 0 ? languages : ['hi'],
        completed: true,
      };
      saveProfile(profile);
      if (session) {
        setView(session.user.role === 'driver' ? 'driver' : 'manager');
        return;
      }
      if (profile.name.length >= 2) {
        void login({
          name: profile.name,
          role:
            profile.role === 'driver'
              ? 'driver'
              : profile.role === 'fleet_owner'
                ? 'corporate'
                : profile.role === 'transport_manager'
                  ? 'fleet_manager'
                  : 'other',
          truckCount: profile.truckCount,
          languages: profile.languages,
        });
        return;
      }
    }

    if (session) {
      setView(session.user.role === 'driver' ? 'driver' : 'manager');
    } else {
      setView('login');
    }
  };

  return (
    <div className="relative">
      <SubtleRoadBackground />
      <main className="relative z-10 max-w-[720px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-6 sm:p-8 shadow-sm">
        {/* Progress Dots + Skip for now */}
        <div className="flex items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-zinc-800">
          <div className="flex items-center gap-2" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((dot) => (
              <span
                key={dot}
                className={`h-2.5 rounded-full transition-all ${
                  dot === step
                    ? 'w-8 bg-amber-500'
                    : dot < step
                      ? 'w-2.5 bg-teal-600'
                      : 'w-2.5 bg-stone-300 dark:bg-zinc-700'
                }`}
              />
            ))}
            <span className="ml-2 text-xs font-mono text-zinc-500 tabular-nums">
              {step} / 3
            </span>
          </div>

          <button
            type="button"
            onClick={() => finishOnboarding(true)}
            className="min-h-[44px] px-3 text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
          >
            Skip for now
          </button>
        </div>

        {/* STEP 1: Name */}
        {step === 1 && (
          <motion.section
            key="step-1"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            className="pt-6 space-y-6"
          >
            <div>
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4">
                <User className="w-6 h-6" aria-hidden="true" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                What&apos;s your name?
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                Optional — we use it to greet you and personalize your dispatch screen.
                {session?.user.email
                  ? ` Prefilled from ${session.user.email}.`
                  : ''}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className="flex-1 min-h-[52px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-4 text-base text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleSpeakName}
                className={`min-h-[52px] px-4 py-2 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                  listeningName
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
                }`}
              >
                {listeningName ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{listeningName ? 'Listening...' : 'Speak name'}</span>
              </button>
            </div>
          </motion.section>
        )}

        {/* STEP 2: Role + Optional Fleet Size */}
        {step === 2 && (
          <motion.section
            key="step-2"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            className="pt-6 space-y-6"
          >
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                What do you do?
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                We&apos;ll open the workspace tailored for your role.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ROLE_OPTIONS.map((opt) => {
                const selected = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    className={`min-h-[72px] p-4 rounded-xl border text-left transition-colors flex flex-col justify-center ${
                      selected
                        ? 'border-amber-500 bg-amber-500/12'
                        : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] hover:border-stone-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                      {opt.title}
                    </span>
                    <span className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>

            {role !== 'driver' && (
              <div className="pt-2">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mb-2.5 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-teal-600" aria-hidden="true" />
                  <span>How many trucks do you manage? (optional)</span>
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {TRUCK_COUNTS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setTruckCount(cnt)}
                      className={`min-h-[48px] rounded-xl border font-mono text-sm font-semibold transition-colors ${
                        truckCount === cnt
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* STEP 3: Languages (Up to 3, native script, reorderable primary) */}
        {step === 3 && (
          <motion.section
            key="step-3"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            className="pt-6 space-y-5"
          >
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                Which languages are you comfortable in?
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                Pick up to 3. Your first choice becomes the default voice language.
              </p>
            </div>

            {limitNotice && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/60 bg-amber-500/12 px-4 py-3 text-sm font-medium text-amber-700 dark:text-amber-300"
              >
                You can choose up to 3 languages. Deselect one below to swap.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ALL_LANGUAGES.map((lang) => {
                const idx = languages.indexOf(lang.code);
                const selected = idx !== -1;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => toggleLanguage(lang.code)}
                    className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-amber-500 bg-amber-500/12'
                        : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] hover:border-stone-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <span className="block text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {lang.nativeLabel}
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                        {lang.englishName}
                      </span>
                    </div>
                    {selected && (
                      <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                        {idx === 0 ? '1st' : `#${idx + 1}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Order & Primary Reorder Controls */}
            {languages.length > 0 && (
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-4 space-y-2.5">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 block">
                  Selected order (first is primary):
                </span>
                <div className="flex flex-wrap gap-2">
                  {languages.map((code, idx) => {
                    const meta = ALL_LANGUAGES.find((l) => l.code === code)!;
                    return (
                      <div
                        key={code}
                        className="flex items-center gap-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] px-3 py-1.5 text-xs font-semibold"
                      >
                        <span className="text-amber-600 dark:text-amber-400 font-mono">
                          {idx === 0 ? 'Primary' : `#${idx + 1}`}
                        </span>
                        <span>{meta.nativeLabel}</span>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => makePrimary(code)}
                            title="Make primary language"
                            className="ml-1 text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-0.5"
                          >
                            <ArrowUp className="w-3 h-3" aria-hidden="true" />
                            <span>Primary</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* Navigation Footer */}
        <div className="mt-8 pt-5 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[48px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 font-semibold text-sm flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('landing')}
              className="min-h-[48px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 font-semibold text-sm flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Home</span>
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm flex items-center gap-2"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finishOnboarding(false)}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center gap-2"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Finish &amp; Open App</span>
            </button>
          )}
        </div>
      </div>
      </main>
    </div>
  );
}
