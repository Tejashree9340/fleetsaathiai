import {
  ArrowRight,
  Building2,
  Compass,
  Lock,
  Mic,
  Play,
  ShieldCheck,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthRole, Language, UserProfile } from '../../shared/types';
import { ALL_LANGUAGES } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import { SubtleRoadBackground, TruckProgressLoader } from './TruckAnimations';

interface LoginViewProps {
  onStartDemo: () => void;
}

interface GoogleIdentityApi {
  accounts?: {
    id?: {
      initialize: (cfg: {
        client_id: string;
        callback: (res: { credential?: string }) => void;
      }) => void;
      renderButton: (
        el: HTMLElement,
        opts: {
          theme?: 'outline' | 'filled_black' | 'filled_blue';
          size?: 'large' | 'medium' | 'small';
          text?: 'signin_with' | 'continue_with';
          width?: number;
        }
      ) => void;
    };
  };
}

const ROLE_CARDS: Array<{
  id: AuthRole;
  title: string;
  badge: string;
  desc: string;
  accessSummary: string;
  icon: typeof Truck;
}> = [
  {
    id: 'driver',
    title: 'Driver',
    badge: 'Mobile Voice App',
    desc: 'Speak breakdowns or delays in your language & talk to your Driver Voice AI Agent.',
    accessSummary: 'Access: Driver Voice Reporting + Driver AI Agent only',
    icon: Truck,
  },
  {
    id: 'fleet_manager',
    title: 'Fleet Manager',
    badge: 'Control Room',
    desc: 'Monitor 24 live trucks, approve replacement drivers & command via Saathi Voice AI.',
    accessSummary: 'Access: Fleet Control Room + Saathi Voice Assistant',
    icon: UserCheck,
  },
  {
    id: 'corporate',
    title: 'Company / Corporate',
    badge: 'Enterprise Fleet',
    desc: 'Oversee multi-corridor SLAs, audit logs, CSV exports & Saathi Executive Voice AI.',
    accessSummary: 'Access: Corporate Fleet Console + Saathi Voice Assistant',
    icon: Building2,
  },
  {
    id: 'other',
    title: 'Other (Dispatcher / Ops)',
    badge: 'Operations Desk',
    desc: 'Hub supervisors & dispatch coordinators managing live corridor relief assignments.',
    accessSummary: 'Access: Operations Dispatch Console + Saathi Voice Assistant',
    icon: Users,
  },
];

const QUICK_PRESETS: Array<{
  label: string;
  role: AuthRole;
  name: string;
  companyName?: string;
  truckCount?: UserProfile['truckCount'];
  languages: Language[];
}> = [
  {
    label: 'Driver · Ramesh Kumar',
    role: 'driver',
    name: 'Ramesh Kumar',
    languages: ['hi', 'kn', 'en'],
  },
  {
    label: 'Fleet Manager · Anitha Rao',
    role: 'fleet_manager',
    name: 'Anitha Rao',
    companyName: 'Cauvery Logistics',
    truckCount: '21-50',
    languages: ['en', 'kn', 'hi'],
  },
  {
    label: 'Corporate · Deccan Freight',
    role: 'corporate',
    name: 'Vikram Deshmukh',
    companyName: 'Deccan Freight Corp',
    truckCount: '50+',
    languages: ['en', 'hi'],
  },
  {
    label: 'Other · Kiran S (Dispatcher)',
    role: 'other',
    name: 'Kiran S',
    companyName: 'South Hub Ops',
    truckCount: '6-20',
    languages: ['en', 'ta'],
  },
];

const TRUCK_COUNTS: Array<NonNullable<UserProfile['truckCount']>> = [
  '1-5',
  '6-20',
  '21-50',
  '50+',
];

function defaultNameForRole(role: AuthRole): string {
  switch (role) {
    case 'driver':
      return 'Guest Driver';
    case 'corporate':
      return 'Corporate Guest';
    case 'other':
      return 'Ops Dispatcher';
    default:
      return 'Fleet Manager';
  }
}

export function LoginView({ onStartDemo }: LoginViewProps) {
  const login = useFleetStore((s) => s.login);
  const setView = useFleetStore((s) => s.setView);
  const showToast = useFleetStore((s) => s.showToast);
  const theme = useFleetStore((s) => s.theme);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

  const [role, setRole] = useState<AuthRole>('fleet_manager');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [truckCount, setTruckCount] =
    useState<NonNullable<UserProfile['truckCount']>>('21-50');
  const [languages, setLanguages] = useState<Language[]>(['hi', 'en']);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gisReady, setGisReady] = useState(false);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const latestFormRef = useRef({
    role,
    companyName,
    truckCount,
    languages,
  });

  useEffect(() => {
    latestFormRef.current = {
      role,
      companyName,
      truckCount,
      languages,
    };
  }, [role, companyName, truckCount, languages]);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      const form = latestFormRef.current;
      setErrorMsg(null);
      setSubmitting(true);
      try {
        await login({
          name: name.trim() || 'Google User',
          role: form.role,
          companyName: form.companyName.trim() || undefined,
          truckCount: form.role === 'driver' ? undefined : form.truckCount,
          languages: form.languages,
          authProvider: 'google',
          credential,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
      } finally {
        setSubmitting(false);
      }
    },
    [login, name]
  );

  // Load Google Identity Services script only when VITE_GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (!googleClientId) return;

    const initGis = () => {
      const g = (window as unknown as { google?: GoogleIdentityApi }).google;
      const btnContainer = googleBtnRef.current;
      if (!g?.accounts?.id || !btnContainer) return;

      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (response.credential) {
            void handleGoogleCredential(response.credential);
          }
        },
      });
      btnContainer.innerHTML = '';
      g.accounts.id.renderButton(btnContainer, {
        theme: theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text: 'signin_with',
        width: 300,
      });
      setGisReady(true);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-gis-client="true"]'
    );
    if (existingScript) {
      initGis();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gisClient = 'true';
    script.onload = initGis;
    script.onerror = () => setGisReady(false);
    document.head.appendChild(script);
  }, [googleClientId, theme, handleGoogleCredential]);

  const toggleLanguage = (code: Language) => {
    if (languages.includes(code)) {
      if (languages.length === 1) return;
      setLanguages(languages.filter((l) => l !== code));
      return;
    }
    if (languages.length >= 3) {
      showToast('info', 'Select up to 3 preferred speech languages.');
      return;
    }
    setLanguages([...languages, code]);
  };

  const handleContinueAsGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const resolvedName =
      name.trim().length >= 2 ? name.trim() : defaultNameForRole(role);
    const resolvedCompany =
      companyName.trim() ||
      (role === 'corporate' ? 'Guest Corporate Fleet' : undefined);

    setSubmitting(true);
    try {
      await login({
        name: resolvedName,
        role,
        companyName: resolvedCompany,
        phone: phone.trim() || undefined,
        truckCount: role === 'driver' ? undefined : truckCount,
        languages,
        authProvider: 'guest',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to continue as guest.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePresetLogin = async (preset: (typeof QUICK_PRESETS)[number]) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await login({
        name: preset.name,
        role: preset.role,
        companyName: preset.companyName,
        truckCount: preset.truckCount,
        languages: preset.languages,
        authProvider: 'guest',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Quick sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)]">
      <SubtleRoadBackground />

      <main className="relative z-10 max-w-[1140px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Role-Isolated Portal Intro + Hackathon Quick Sign-In */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5 space-y-6"
          >
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 font-semibold">
                Fleet Sarthi AI · Role-Secured Access
              </p>
              <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight">
                Sign in to your Fleet Voice Workspace
              </h1>
              <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Continue instantly as a guest or optionally sign in with Google. Drivers, Fleet Managers, Corporate Teams, and Operations Staff get strict role separation and dedicated Voice AI Agents.
              </p>
            </div>

            {/* Role Security Highlights */}
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-[#1C2228]/95 p-5 space-y-3">
              <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400 text-sm font-bold">
                <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Strict Role-Based Workspace Access</span>
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
                <li className="flex items-start gap-2">
                  <Mic className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Voice AI Agents for Every Role:</strong> Drivers speak emergencies &amp; track relief; Managers use <strong>Saathi</strong> to query trucks and approve dispatch by voice.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Compass className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Role Isolation:</strong> Fleet Managers &amp; Corporate accounts cannot open Driver reporting screens, and Drivers cannot access Manager dispatch controls.
                  </span>
                </li>
              </ul>
            </div>

            {/* One-Tap Quick Sign-In for Judges */}
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-[#1C2228]/95 p-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 font-semibold">
                Instant One-Tap Guest Presets (Hackathon Judges)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={submitting}
                    onClick={() => void handlePresetLogin(preset)}
                    className="min-h-[46px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-left text-xs font-semibold text-zinc-900 dark:text-zinc-100 transition-colors disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              <button
                type="button"
                onClick={onStartDemo}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-500/70 bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Watch 90s Guided Demo</span>
              </button>
              <button
                type="button"
                onClick={() => setView('landing')}
                className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4 py-2"
              >
                How Fleet Sarthi AI works
              </button>
            </div>
          </motion.section>

          {/* Right: Role Selection, Guest CTA & Optional Google Sign-In */}
          <motion.section
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-[#1C2228]/95 p-6 sm:p-8 shadow-sm"
          >
            <form onSubmit={handleContinueAsGuest} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  1. Choose your account type
                </h2>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ROLE_CARDS.map((card) => {
                    const Icon = card.icon;
                    const active = role === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setRole(card.id)}
                        className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                          active
                            ? 'border-amber-500 bg-amber-500/12'
                            : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] hover:border-stone-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Icon
                              className={`w-4 h-4 ${
                                active ? 'text-amber-500' : 'text-teal-600 dark:text-teal-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                              {card.title}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                            {card.badge}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-snug">
                          {card.desc}
                        </p>
                        <p className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                          {card.accessSummary}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="login-name"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Full Name (optional for guest)
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      role === 'driver'
                        ? 'e.g. Ramesh Kumar'
                        : role === 'corporate'
                          ? 'e.g. Vikram Deshmukh'
                          : 'e.g. Anitha Rao'
                    }
                    className="w-full min-h-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                {role !== 'driver' ? (
                  <div>
                    <label
                      htmlFor="login-company"
                      className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      {role === 'corporate'
                        ? 'Company / Corporate Name (optional for guest)'
                        : 'Fleet / Company Name (optional)'}
                    </label>
                    <input
                      id="login-company"
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Deccan Freight Corp"
                      className="w-full min-h-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="login-phone"
                      className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      Mobile Number (optional)
                    </label>
                    <input
                      id="login-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98450 11223"
                      className="w-full min-h-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}
              </div>

              {role !== 'driver' && (
                <div>
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                    Fleet Size
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {TRUCK_COUNTS.map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setTruckCount(cnt)}
                        className={`min-h-[44px] rounded-xl border font-mono text-xs sm:text-sm font-semibold transition-colors ${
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

              <div>
                <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                  Voice AI Agent Languages (pick up to 3)
                </span>
                <div className="flex flex-wrap gap-2">
                  {ALL_LANGUAGES.map((l) => {
                    const selected = languages.includes(l.code);
                    return (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => toggleLanguage(l.code)}
                        className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-amber-500 bg-amber-500 text-zinc-950'
                            : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {l.nativeLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/60 bg-red-600/10 px-4 py-3 text-sm font-medium text-red-600 dark:text-red-400"
                >
                  {errorMsg}
                </div>
              )}

              {submitting ? (
                <div className="flex justify-center py-2">
                  <TruckProgressLoader label="Opening your role workspace..." />
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Primary CTA: Always-available Guest Entry */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[52px] rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-zinc-950 font-bold text-base flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
                  >
                    <span>
                      Continue as guest ({
                        role === 'driver'
                          ? 'Driver'
                          : role === 'fleet_manager'
                            ? 'Fleet Manager'
                            : role === 'corporate'
                              ? 'Corporate Fleet'
                              : 'Operations'
                      })
                    </span>
                    <ArrowRight className="w-5 h-5" aria-hidden="true" />
                  </button>

                  {/* Secondary Optional Google Sign-In */}
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-4 space-y-2.5">
                    {googleClientId ? (
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                          Or sign in optionally with Google
                        </span>
                        <div
                          ref={googleBtnRef}
                          className="min-h-[42px] flex items-center justify-center"
                        />
                        {!gisReady && (
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Loading Google Sign-In button...
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 text-center">
                        Google sign-in is optional and not configured in this build.
                      </p>
                    )}

                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-1.5 text-center">
                      <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>
                        Privacy: Only your name, email, and avatar are stored in this session.
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </form>
          </motion.section>
        </div>
      </main>
    </div>
  );
}
