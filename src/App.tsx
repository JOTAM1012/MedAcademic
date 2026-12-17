import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LogOut, Stethoscope, CloudOff, RefreshCw, X, ChevronDown, Trash2 } from 'lucide-react';
import { AuthProvider, useAuth, isLocalOnly } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MobileTabBar } from './components/MobileTabBar';
import { AccessProvider } from './context/AccessContext';
import { AccessGate } from './components/AccessGate';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { OwnerName } from './components/OwnerName';
import { CARTOON_AVATARS } from './data/avatars';
import { useAccess } from './context/AccessContext';
import { StudyTimeModal } from './components/modals/StudyTimeModal';
import { DashboardView } from './components/DashboardView';
import { GuidedTour } from './components/GuidedTour';
import { MethodGuideModal } from './components/guide/MethodGuideModal';
import { InstallAppModal } from './components/InstallAppGuide';
import { OPEN_INSTALL_EVENT } from './lib/pwaInstall';
import { loadChunk } from './lib/loadChunk';

// Modals
import { AddSubjectModal } from './components/modals/AddSubjectModal';
import { AddTopicModal } from './components/modals/AddTopicModal';
import { AddExamModal } from './components/modals/AddExamModal';
import { AddSemesterModal } from './components/modals/AddSemesterModal';
import { AddScheduleModal } from './components/modals/AddScheduleModal';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { StudyRoutineModal } from './components/plan/StudyRoutineModal';
import { ImportSharedGate } from './components/structure/ShareSubject';
import { TabHelpBar } from './components/TabHelp';
import { NotificationToast } from './components/shared/NotificationToast';
import { userLocalKey, writeLocal } from './components/plan/planShared';
import { AuthModal } from './components/modals/AuthModal';
import { TrialBanner } from './components/billing/TrialStatus';
import { useWideLayout } from './hooks/useWideLayout';
import { SetupWizard } from './components/onboarding/SetupWizard';
import { usePendingRoutine } from './components/onboarding/routineSetup';
import { PasswordRecoveryModal } from './components/auth/PasswordTools';


// Telas carregadas só quando abertas: o painel abre primeiro e o resto vem depois,
// em segundo plano (preloadViews), para a troca de aba continuar instantânea.
const VIEW_LOADERS = {
  AcademicStructureView: () => import('./components/AcademicStructureView'),
  SpacedRepetitionView: () => import('./components/SpacedRepetitionView'),
  StudyStopwatchView: () => import('./components/StudyStopwatchView'),
  SemesterView: () => import('./components/semester/SemesterView'),
  CalendarView: () => import('./components/CalendarView'),
  ProfileView: () => import('./components/ProfileView'),
  CustomizeView: () => import('./components/CustomizeView'),
  ChecklistView: () => import('./components/ChecklistView'),
  PersonalStudiesView: () => import('./components/PersonalStudiesView'),
  OwnerPanelView: () => import('./components/OwnerPanelView'),
  PlansView: () => import('./components/billing/PlansView'),
};
const AcademicStructureView = lazy(() => loadChunk(VIEW_LOADERS.AcademicStructureView).then((m) => ({ default: m.AcademicStructureView })));
const SpacedRepetitionView = lazy(() => loadChunk(VIEW_LOADERS.SpacedRepetitionView).then((m) => ({ default: m.SpacedRepetitionView })));
const StudyStopwatchView = lazy(() => loadChunk(VIEW_LOADERS.StudyStopwatchView).then((m) => ({ default: m.StudyStopwatchView })));
const SemesterView = lazy(() => loadChunk(VIEW_LOADERS.SemesterView).then((m) => ({ default: m.SemesterView })));
const CalendarView = lazy(() => loadChunk(VIEW_LOADERS.CalendarView).then((m) => ({ default: m.CalendarView })));
const ProfileView = lazy(() => loadChunk(VIEW_LOADERS.ProfileView).then((m) => ({ default: m.ProfileView })));
const CustomizeView = lazy(() => loadChunk(VIEW_LOADERS.CustomizeView).then((m) => ({ default: m.CustomizeView })));
const ChecklistView = lazy(() => loadChunk(VIEW_LOADERS.ChecklistView).then((m) => ({ default: m.ChecklistView })));
const PersonalStudiesView = lazy(() => loadChunk(VIEW_LOADERS.PersonalStudiesView).then((m) => ({ default: m.PersonalStudiesView })));
const OwnerPanelView = lazy(() => loadChunk(VIEW_LOADERS.OwnerPanelView).then((m) => ({ default: m.OwnerPanelView })));
const PlansView = lazy(() => loadChunk(VIEW_LOADERS.PlansView).then((m) => ({ default: m.PlansView })));
// Cadastro e montagem do perfil: só quem está criando conta precisa
const ProfileCreationPage = lazy(() => loadChunk(() => import('./components/ProfileCreationPage')).then((m) => ({ default: m.ProfileCreationPage })));
// Painel do Dono fica de fora: só o Dono usa
const preloadViews = () =>
  Object.entries(VIEW_LOADERS).forEach(([name, load]) => name !== 'OwnerPanelView' && load().catch(() => undefined));
const ViewFallback = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-live="polite">
    <span className="h-6 w-6 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-sky-600 animate-spin" aria-hidden />
    <span className="sr-only">Carregando…</span>
  </div>
);

const AppContent: React.FC = () => {
  const { activeUserId, activeUser, logout, isDeleting, isSigningUp } = useAuth();
  const { isOwner: isOwnerAccount } = useAccess();
  const {
    currentTab,
    setCurrentTab,
    isOnboardingOpen,
    setIsOnboardingOpen,
    isEditingProfileSetup,
    userProfile,
    subjects,
    isInitialLoadComplete,
    cloudSyncStatus,
    forceCloudSync,
    methodGuide,
    openMethodGuide,
    methodGuideSeen,
    tourRequestAt,
  } = useApp();
  const [wideLayout] = useWideLayout();

  // Mobile menu state
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Guided Tour State
  const [isTourOpen, setIsTourOpen] = useState(false);
  // Outras telas pedem o tour pelo contexto (requestTour)
  useEffect(() => {
    if (tourRequestAt) setIsTourOpen(true);
  }, [tourRequestAt]);

  // Depois que o painel aparece, baixa as outras telas sem pressa (quando o navegador estiver livre)
  useEffect(() => {
    if (!isInitialLoadComplete) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(preloadViews, { timeout: 4000 });
    else setTimeout(preloadViews, 2500);
  }, [isInitialLoadComplete]);

  // Janela "Instalar app" (aberta por openInstallGuide() de qualquer tela)
  const [isInstallOpen, setIsInstallOpen] = useState(false);
  useEffect(() => {
    const open = () => setIsInstallOpen(true);
    window.addEventListener(OPEN_INSTALL_EVENT, open);
    return () => window.removeEventListener(OPEN_INSTALL_EVENT, open);
  }, []);

  const tourSeenKey = `medacademic_tour_seen_${activeUserId || 'guest'}`;
  // The guided tour no longer opens by itself (returning users kept seeing it on every new
  // login/device). New accounts get the welcome guide once; the tour stays under "Ajuda & Tour".

  const markTourSeen = () => {
    try {
      localStorage.setItem(tourSeenKey, 'true');
    } catch (e) {}
  };

  // Conta nova: tour primeiro; ao terminar ou pular, o app "aperta" o botão "Como Usar a Plataforma"
  const newUserFlowRef = useRef(false);
  // Enquanto o fluxo de conta nova está entre uma janela e outra (tour → "Como usar"),
  // o guia rápido do método não pode abrir no meio
  const [isShellFlowBusy, setIsShellFlowBusy] = useState(false);
  const [isRoutineSurveyOpen, setIsRoutineSurveyOpen] = useState(false);
  // Assistente de configuração do site (depois da pesquisa de rotina, antes do tour)
  const [isSetupWizardOpen, setIsSetupWizardOpen] = useState(false);
  // Rotina respondida no cadastro: aplica nas preferências assim que o perfil novo carrega
  usePendingRoutine();
  useEffect(() => {
    const start = () => {
      let flag: string | null = null;
      try {
        flag = sessionStorage.getItem('medacademic_new_user_welcome');
        sessionStorage.removeItem('medacademic_new_user_welcome');
      } catch {}
      if (flag !== '1' && flag !== 'routine') return;
      // Conta nova: nenhuma janela abre sozinha. O painel mostra o cartão "Primeiros passos"
      // (rotina, se pulou no cadastro; disciplinas; tema de hoje; primeira tarefa) com links
      // para o método, o tour e a configuração do site.
      setCurrentTab('dashboard');
    };
    window.addEventListener('medacademic:new-user-welcome', start);
    start();
    return () => window.removeEventListener('medacademic:new-user-welcome', start);
  }, []);

  const pressHowToUse = () => {
    setIsShellFlowBusy(true);
    setCurrentTab('dashboard');
    setTimeout(() => {
      const btn = document.getElementById('dashboard-how-to-use-btn') || document.getElementById('dashboard-tutorial-btn');
      if (btn) {
        btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
        btn.classList.add('how-to-press');
        setTimeout(() => btn.classList.remove('how-to-press'), 1200);
      }
      setTimeout(() => {
        setIsOnboardingOpen(true);
        setIsShellFlowBusy(false);
      }, btn ? 700 : 0);
    }, 350);
  };

  // Pesquisa respondida: não abre de novo no Planner e segue para a configuração do site
  const handleCloseRoutineSurvey = () => {
    setIsRoutineSurveyOpen(false);
    writeLocal(userLocalKey('routine_setup_shown', userProfile.email), '1');
    setTimeout(() => setIsSetupWizardOpen(true), 350);
  };

  // Configuração do site concluída ou pulada: na conta nova, segue para o tour
  const handleCloseSetupWizard = () => {
    setIsSetupWizardOpen(false);
    if (newUserFlowRef.current) setTimeout(() => setIsTourOpen(true), 350);
    else setIsShellFlowBusy(false);
  };

  const handleCloseTour = () => {
    setIsTourOpen(false);
    markTourSeen();
    if (newUserFlowRef.current) {
      newUserFlowRef.current = false;
      pressHowToUse();
    } else {
      setIsShellFlowBusy(false);
    }
  };

  // O guia rápido do método não abre mais sozinho: fica no cartão "Primeiros passos" e no botão
  // "Como funciona o método?" do painel.

  // Modals state
  const [isAddSubjectOpen, setIsAddSubjectOpen] = useState(false);
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [isAddExamOpen, setIsAddExamOpen] = useState(false);
  const [isAddSemesterOpen, setIsAddSemesterOpen] = useState(false);
  const [isAddScheduleOpen, setIsAddScheduleOpen] = useState(false);
  const [selectedDayForScheduleModal, setSelectedDayForScheduleModal] = useState<number | undefined>();
  const [activeSubjectIdForModal, setActiveSubjectIdForModal] = useState<string | undefined>();
  const [dateForModal, setDateForModal] = useState<string | undefined>();

  // Offline status tracking for toast notification after 30 seconds & reconnection pop effect
  const [showOfflineToast, setShowOfflineToast] = useState(false);
  const [isOfflineToastDismissed, setIsOfflineToastDismissed] = useState(false);
  const [isReconnectedPop, setIsReconnectedPop] = useState(false);
  const prevSyncStatusRef = React.useRef(cloudSyncStatus);

  // Compact Dock Inactivity Management (collapses after 5 seconds)
  const [isDockCompact, setIsDockCompact] = useState(false);
  const dockInactivityTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  const resetDockTimer = React.useCallback(() => {
    setIsDockCompact(false);
    if (dockInactivityTimerRef.current) {
      clearTimeout(dockInactivityTimerRef.current);
    }
    dockInactivityTimerRef.current = setTimeout(() => {
      setIsDockCompact(true);
    }, 5000);
  }, []);

  useEffect(() => {
    resetDockTimer();
    return () => {
      if (dockInactivityTimerRef.current) {
        clearTimeout(dockInactivityTimerRef.current);
      }
    };
  }, [resetDockTimer]);

  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    let popTimer: NodeJS.Timeout | null = null;

    if (cloudSyncStatus === 'offline') {
      timer = setTimeout(() => {
        setShowOfflineToast(true);
      }, 30000); // 30 seconds
    } else {
      setShowOfflineToast(false);
      setIsOfflineToastDismissed(false);
    }

    // Detect reconnection transition to 'synced'
    if (
      cloudSyncStatus === 'synced' &&
      (prevSyncStatusRef.current === 'offline' || prevSyncStatusRef.current === 'syncing')
    ) {
      setIsReconnectedPop(true);
      popTimer = setTimeout(() => {
        setIsReconnectedPop(false);
      }, 1500);
    }

    prevSyncStatusRef.current = cloudSyncStatus;

    return () => {
      if (timer) clearTimeout(timer);
      if (popTimer) clearTimeout(popTimer);
    };
  }, [cloudSyncStatus]);

  // Show deletion progress indicator while clearing remote DB and local caches
  if (isDeleting) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center text-slate-100 p-6">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm animate-fade-in">
          <div className="h-14 w-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center animate-pulse shadow-xl shadow-rose-500/10 text-rose-400">
            <Trash2 className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white">Excluindo Conta...</h2>
            <p className="text-xs text-slate-400 mt-1">Limpando registros no banco de dados e encerrando sua sessão com segurança...</p>
          </div>
          <div className="w-32 h-1 bg-slate-800 rounded-full overflow-hidden mt-2">
            <div className="w-full h-full bg-rose-500 rounded-full animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // If user is not logged in / authenticated, show Login & Create Account as the mandatory entry screen
  if (!activeUserId) {
    // "Criar novo usuário": profile wizard first, e-mail & password on its last step
    return isSigningUp ? (
      <Suspense fallback={<ViewFallback />}>
        <ProfileCreationPage signupMode />
      </Suspense>
    ) : (
      <AuthModal isPage={true} />
    );
  }

  // Show loading indicator while fetching user profile and academic state from Firestore
  if (!isInitialLoadComplete) {
    return (
      <div id="app-loading" role="status" aria-label="Carregando MedAcademic" className="app-bg flex h-screen h-[100dvh] w-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
        {/* Esqueleto da tela: mostra o formato do site enquanto os dados chegam */}
        <div className="hidden lg:flex w-64 shrink-0 flex-col gap-3 bg-slate-900 p-4">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-600 to-sky-800 flex items-center justify-center">
              <Stethoscope className="h-5 w-5 text-white" />
            </div>
            <div className="skeleton h-4 w-28 rounded-md" />
          </div>
          {[70, 55, 62, 80, 50, 66, 58].map((w, i) => (
            <div key={i} className="skeleton h-8 rounded-xl" style={{ width: `${w}%` }} />
          ))}
          <div className="mt-auto skeleton h-16 rounded-xl" />
          <div className="skeleton h-12 rounded-xl" />
        </div>
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="h-16 shrink-0 flex items-center gap-3 px-4 sm:px-8 border-b border-slate-200/60 dark:border-slate-800/60">
            <div className="skeleton h-9 flex-1 max-w-sm rounded-xl" />
            <div className="skeleton h-9 w-9 rounded-xl ml-auto" />
            <div className="skeleton h-9 w-9 rounded-xl" />
          </div>
          <div className="flex-1 overflow-hidden px-4 sm:px-8 pt-6 max-w-7xl w-full mx-auto space-y-4">
            <div className="skeleton h-8 w-2/3 sm:w-1/3 rounded-xl" />
            <div className="skeleton h-4 w-1/2 sm:w-1/4 rounded-lg" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="skeleton h-56 rounded-3xl md:col-span-2" />
              <div className="skeleton h-56 rounded-3xl" />
              <div className="skeleton h-40 rounded-3xl" />
              <div className="skeleton h-40 rounded-3xl" />
              <div className="skeleton h-40 rounded-3xl" />
            </div>
            <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-2">Carregando suas matérias, revisões e números…</p>
          </div>
        </div>
      </div>
    );
  }

  // Only show onboarding page if user genuinely has no account profile, no active session, and no existing subjects
  const isAccountSetupComplete =
    userProfile.onboardingCompleted ||
    Boolean(activeUser && activeUser.onboardingCompleted) ||
    subjects.length > 0;

  if (!isAccountSetupComplete || isEditingProfileSetup) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <ProfileCreationPage />
      </Suspense>
    );
  }

  const handleOpenAddTopic = (subjectId?: string) => {
    setActiveSubjectIdForModal(subjectId);
    setIsAddTopicOpen(true);
  };

  const handleOpenAddExam = (date?: string) => {
    setDateForModal(date);
    setIsAddExamOpen(true);
  };

  const handleOpenAddSchedule = (dayNum?: number, date?: string) => {
    setSelectedDayForScheduleModal(dayNum);
    setDateForModal(date);
    setIsAddScheduleOpen(true);
  };

  const renderActiveView = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'structure':
        return (
          <AcademicStructureView
            onOpenAddSubject={() => setIsAddSubjectOpen(true)}
            onOpenAddTopic={handleOpenAddTopic}
            
          />
        );
      case 'spaced_repetition':
        return (
          <SpacedRepetitionView
            onOpenAddTopic={() => handleOpenAddTopic()}
          />
        );
      case 'stopwatch':
        return <StudyStopwatchView />;
      // Avaliações e Grade de horários viraram uma aba só (links antigos caem nela)
      case 'semester':
      case 'grades':
      case 'schedule':
        return <SemesterView />;
      case 'calendar':
        return (
          <CalendarView
            onOpenAddExam={handleOpenAddExam}
            onOpenAddSchedule={handleOpenAddSchedule}
            onOpenAddTopic={handleOpenAddTopic}
          />
        );
      case 'admin':
        return <OwnerPanelView />;
      case 'plans':
        return <PlansView />;
      // O Histórico agora fica dentro do Perfil
      case 'customize':
        return <CustomizeView />;
      case 'profile':
      case 'history':
        return <ProfileView />;
      case 'checklist':
        return <ChecklistView />;
      case 'personal':
        return <PersonalStudiesView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <AccessGate>
    <div id="app-shell" className="app-bg flex h-screen h-[100dvh] w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors">
      {/* Navigation Sidebar */}
      <Sidebar
        isMobileOpen={isMobileMenuOpen}
        setIsMobileOpen={setIsMobileMenuOpen}
      />

      {/* Main Content Area */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Top Header Bar */}
        <TopBar
          onToggleMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenTour={() => setIsTourOpen(true)}
        />

        {/* Dynamic Scrollable Page Content with Smooth Page Transitions */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 pt-6 pb-36 lg:pb-6 w-full">
          <div data-wide={wideLayout ? '' : undefined} className={`w-full mx-auto ${wideLayout ? 'max-w-[1760px]' : 'max-w-7xl'}`}>
          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab}
              initial={{ opacity: 0, y: 12, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.995 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              <TrialBanner />
              <AnnouncementBanner />
              <TabHelpBar tab={currentTab} />
              <Suspense fallback={<ViewFallback />}>{renderActiveView()}</Suspense>
            </motion.div>
          </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Abas fixas no rodapé (celular / app) */}
      <MobileTabBar />
      <StudyTimeModal />

      {/* Global Creation & Onboarding Modals */}
      <AddSubjectModal
        isOpen={isAddSubjectOpen}
        onClose={() => setIsAddSubjectOpen(false)}
      />

      <AddTopicModal
        isOpen={isAddTopicOpen}
        onClose={() => setIsAddTopicOpen(false)}
        defaultSubjectId={activeSubjectIdForModal}
      />

      <AddExamModal
        isOpen={isAddExamOpen}
        onClose={() => setIsAddExamOpen(false)}
        defaultDate={dateForModal}
      />

      <AddSemesterModal
        isOpen={isAddSemesterOpen}
        onClose={() => setIsAddSemesterOpen(false)}
      />

      <AddScheduleModal
        isOpen={isAddScheduleOpen}
        onClose={() => setIsAddScheduleOpen(false)}
        defaultDay={selectedDayForScheduleModal}
        defaultDate={dateForModal}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => {
          // The welcome guide already covers the tour; don't chain a second tutorial after it
          markTourSeen();
          setIsOnboardingOpen(false);
        }}
      />

      <AuthModal />
      <PasswordRecoveryModal />

      {/* Guia "Como funciona o Método MedAcademic" (completo ou modo rápido do 1º acesso) */}
      <MethodGuideModal />

      {/* Aviso de modo offline (o cartão do usuário fica na barra lateral) */}
      <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] lg:bottom-4 right-3 lg:right-4 z-40 flex flex-col items-end gap-2.5 max-w-[340px]">
        {/* Subtle Offline Toast above dock (shown when offline > 30s) */}
        {showOfflineToast && !isOfflineToastDismissed && !isLocalOnly && (
          <div
            id="dock-offline-toast"
            className="flex items-start gap-2.5 bg-slate-900/95 dark:bg-slate-900/95 backdrop-blur-md border border-amber-500/40 text-slate-100 rounded-2xl p-3 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-300 w-full"
          >
            <div className="p-1.5 rounded-xl bg-amber-500/15 text-amber-400 shrink-0 mt-0.5">
              <CloudOff className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-amber-300 truncate">Operando em Modo Local</span>
                <button
                  id="dock-offline-toast-close-btn"
                  onClick={() => setIsOfflineToastDismissed(true)}
                  className="text-slate-400 hover:text-slate-200 transition-colors p-0.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                  title="Dispensar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                Você está sem conexão há mais de 30s. Suas alterações continuam sendo salvas no dispositivo e serão sincronizadas com a nuvem ao reconectar.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  id="dock-offline-reconnect-btn"
                  onClick={() => forceCloudSync()}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-semibold transition-colors cursor-pointer border border-amber-500/30"
                >
                  <RefreshCw className="h-3 w-3" />
                  Tentar Reconectar
                </button>
              </div>
            </div>
          </div>
        )}

      </div>

      <InstallAppModal isOpen={isInstallOpen} onClose={() => setIsInstallOpen(false)} />

      {/* Avisos rápidos do app (com "Desfazer" quando existe) */}
      <NotificationToast />

      {/* Disciplina recebida por link (só depois da pesquisa da conta nova) */}
      {!isRoutineSurveyOpen && !isSetupWizardOpen && <ImportSharedGate />}

      {/* Conta nova: pesquisa de perfil e rotina (3 perguntas obrigatórias + opcionais) */}
      <StudyRoutineModal open={isRoutineSurveyOpen} required onClose={handleCloseRoutineSurvey} />

      {/* Conta nova: roteiro para deixar o site do seu jeito (painel, barras, método, aparência) */}
      <SetupWizard open={isSetupWizardOpen} mode="first" onClose={handleCloseSetupWizard} />

      {/* Guided Overlay Tour for New Users */}
      <GuidedTour
        isOpen={isTourOpen}
        onClose={handleCloseTour}
        onNavigateTab={(tab) => setCurrentTab(tab)}
        currentTab={currentTab}
      />
    </div>
    </AccessGate>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AccessProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
      </AccessProvider>
    </AuthProvider>
  );
}
