import {
  Globe,
  LogIn,
  LogOut,
  Moon,
  Play,
  Sun,
  UserCircle2,
  WifiOff,
} from 'lucide-react';
import { Language } from '../../shared/types';
import { ALL_LANGUAGES } from '../i18n/driverStrings';
import { AppView, isManagerRole, useFleetStore } from '../store/useFleetStore';

interface TopBarProps {
  onStartDemo: () => void;
}

export function TopBar({ onStartDemo }: TopBarProps) {
  const view = useFleetStore((s) => s.view);
  const setView = useFleetStore((s) => s.setView);
  const theme = useFleetStore((s) => s.theme);
  const toggleTheme = useFleetStore((s) => s.toggleTheme);
  const offline = useFleetStore((s) => s.offline);
  const demoActive = useFleetStore((s) => s.demo.active);
  const profile = useFleetStore((s) => s.profile);
  const session = useFleetStore((s) => s.session);
  const logout = useFleetStore((s) => s.logout);
  const driverLang = useFleetStore((s) => s.driverLang);
  const setDriverLang = useFleetStore((s) => s.setDriverLang);

  const navItems: Array<{ id: AppView; label: string }> = session
    ? session.user.role === 'driver'
      ? [
          { id: 'driver', label: 'Driver Voice' },
          { id: 'landing', label: 'How it works' },
        ]
      : [
          {
            id: 'manager',
            label:
              session.user.role === 'corporate'
                ? 'Corporate Console'
                : 'Fleet Control Room',
          },
          { id: 'landing', label: 'How it works' },
        ]
    : [
        { id: 'login', label: 'Login' },
        { id: 'landing', label: 'How it works' },
      ];

  const handleBrandClick = () => {
    if (!session) {
      setView('login');
      return;
    }
    setView(session.user.role === 'driver' ? 'driver' : 'manager');
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-stone-200 dark:border-zinc-800 bg-[#F6F4EF]/95 dark:bg-[#14181C]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={handleBrandClick}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-500 rounded-md py-1"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="2" y="5" width="13" height="10" rx="2" fill="#F59E0B" />
              <path d="M15 8H19L22 11.5V15H15V8Z" fill="#0F766E" />
              <circle cx="7" cy="17.5" r="2" fill="currentColor" />
              <circle cx="18" cy="17.5" r="2" fill="currentColor" />
            </svg>
            <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Fleet Sarthi AI
            </span>
          </button>

          {/* Zone 2: Clean role-isolated single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors min-h-[40px] ${
                    active
                      ? 'border-amber-500 text-zinc-900 dark:text-zinc-100 font-semibold'
                      : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onStartDemo}
              disabled={demoActive}
              className="whitespace-nowrap shrink-0 py-1.5 border-b-2 border-transparent text-amber-600 dark:text-amber-400 hover:text-amber-500 transition-colors min-h-[40px] flex items-center gap-1.5 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Watch demo</span>
            </button>
          </nav>

          {/* Zone 3: Language selector, User Role/Auth, Theme toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="sr-only" htmlFor="header-lang-select">
              Voice language
            </label>
            <div className="relative flex items-center">
              <Globe
                className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="header-lang-select"
                value={driverLang}
                onChange={(e) => setDriverLang(e.target.value as Language)}
                aria-label="Select voice language"
                className="min-h-[40px] pl-7 pr-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-amber-500"
              >
                {ALL_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {session ? (
              <>
                <button
                  type="button"
                  onClick={() => setView('onboarding')}
                  title={
                    session.user.email
                      ? `${session.user.name} (${session.user.email})`
                      : `${session.user.name} (${session.user.authProvider === 'google' ? 'Google' : 'Guest'})`
                  }
                  aria-label="Edit profile and language preferences"
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    view === 'onboarding'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {session.user.avatar ? (
                    <img
                      src={session.user.avatar}
                      alt={session.user.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover shrink-0 border border-amber-500/60"
                    />
                  ) : (
                    <UserCircle2 className="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline max-w-[160px] truncate">
                    {session.user.name} ·{' '}
                    {isManagerRole(session.user.role)
                      ? session.user.role === 'corporate'
                        ? 'Corporate'
                        : session.user.role === 'other'
                          ? 'Ops'
                          : 'Manager'
                      : 'Driver'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  aria-label="Sign out"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setView('login')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  view === 'login'
                    ? 'border-amber-500 bg-amber-500 text-zinc-950'
                    : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{profile?.name ? `Sign in (${profile.name})` : 'Login'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-zinc-700" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {offline && (
        <div
          role="status"
          className="bg-orange-600 text-white text-xs sm:text-sm py-2 px-4 flex items-center justify-center gap-2 font-medium"
        >
          <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Live connection paused — attempting to reconnect to the fleet server.
          </span>
        </div>
      )}
    </>
  );
}
