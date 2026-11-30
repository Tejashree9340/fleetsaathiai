import { MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { DemoOrchestrator } from './components/DemoOrchestrator';
import { DriverView } from './components/DriverView';
import { IntroAnimation, shouldShowIntroOnBoot } from './components/IntroAnimation';
import { LandingView } from './components/LandingView';
import { LoginView } from './components/LoginView';
import { ManagerView } from './components/ManagerView';
import { OnboardingView } from './components/OnboardingView';
import { TopBar } from './components/TopBar';
import { isManagerRole, useFleetStore } from './store/useFleetStore';

export default function App() {
  const view = useFleetStore((s) => s.view);
  const theme = useFleetStore((s) => s.theme);
  const toast = useFleetStore((s) => s.toast);
  const session = useFleetStore((s) => s.session);
  const demoActive = useFleetStore((s) => s.demo.active);
  const clearToast = useFleetStore((s) => s.clearToast);
  const bootstrap = useFleetStore((s) => s.bootstrap);
  const connectStream = useFleetStore((s) => s.connectStream);
  const setDemoState = useFleetStore((s) => s.setDemoState);
  const startBackendDemo = useFleetStore((s) => s.startBackendDemo);
  const setDriverLang = useFleetStore((s) => s.setDriverLang);
  const setView = useFleetStore((s) => s.setView);

  const [showIntro, setShowIntro] = useState<boolean>(() =>
    shouldShowIntroOnBoot()
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    void bootstrap();
    const disconnect = connectStream();
    return () => disconnect();
  }, [bootstrap, connectStream]);

  const handleStartDemo = async () => {
    setShowIntro(false);
    await startBackendDemo();
    setDriverLang('hi');
    setDemoState({
      active: true,
      step: 0,
      paused: false,
      showComparison: false,
      caption:
        'Step 1/6 · Driver speaks in Hindi: "मेरी गाड़ी KA01AB1234 तुमकुर के पास NH48 पर खराब हो गई है"',
    });
    setView('driver');
  };

  const canViewDriver = demoActive || session?.user.role === 'driver';
  const canViewManager = demoActive || isManagerRole(session?.user.role);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#14181C] text-zinc-900 dark:text-zinc-100 transition-colors">
        {showIntro && (
          <IntroAnimation
            onComplete={() => {
              setShowIntro(false);
              if (!session) setView('login');
            }}
          />
        )}

        <TopBar onStartDemo={handleStartDemo} />

        {view === 'login' && <LoginView onStartDemo={handleStartDemo} />}
        {view === 'landing' && <LandingView onStartDemo={handleStartDemo} />}
        {view === 'onboarding' && <OnboardingView />}
        {view === 'driver' &&
          (canViewDriver ? <DriverView /> : <LoginView onStartDemo={handleStartDemo} />)}
        {view === 'manager' &&
          (canViewManager ? <ManagerView /> : <LoginView onStartDemo={handleStartDemo} />)}

        <DemoOrchestrator />

        {/* Toast Notifications */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-20 right-4 z-50 max-w-sm rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#1C2228] px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-sm"
          >
            <span
              className={`font-medium ${
                toast.type === 'critical'
                  ? 'text-red-600 dark:text-red-400'
                  : toast.type === 'success'
                    ? 'text-green-600 dark:text-green-400'
                    : toast.type === 'warning'
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-zinc-800 dark:text-zinc-200'
              }`}
            >
              {toast.message}
            </span>
            <button
              type="button"
              onClick={clearToast}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
