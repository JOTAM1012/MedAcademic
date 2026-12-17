// Primeiros passos: cartão no painel da conta nova, no lugar das janelas que abriam sozinhas
// (rotina, configuração, tour, tutorial, método). Cada tarefa se marca sozinha quando o aluno
// faz a ação de verdade. Tour, método e "do seu jeito" só abrem quando ele clicar.
import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { readLocal, userLocalKey, writeLocal } from '../plan/planShared';
import { StudyRoutineModal } from '../plan/StudyRoutineModal';
import { SetupWizard } from './SetupWizard';
import type { DayPlanState } from '../../types';

/** Estado salvo no aparelho: 'active' (mostrando), 'pinned' (trazido de volta em Personalizar: não some sozinho),
 *  'hidden' (escondeu), 'done' (terminou) */
const STATE_KEY = 'first_steps';
/** Conta nova que não respondeu a rotina no cadastro: a rotina vira uma tarefa do cartão */
const ROUTINE_ROW_KEY = 'first_steps_routine';
const CHANGED_EVENT = 'medacademic:first-steps-changed';

/** Traz o cartão de volta (Personalizar) */
export const showFirstSteps = (email?: string) => {
  writeLocal(userLocalKey(STATE_KEY, email), 'pinned');
  try {
    window.dispatchEvent(new Event(CHANGED_EVENT));
  } catch {
    /* sem Event */
  }
};

interface Row {
  id: string;
  title: string;
  hint?: string;
  done: boolean;
  action?: { label: string; run: () => void };
}

export const useFirstStepsVisible = () => {
  const { userProfile, subjects, isInitialLoadComplete, studyMethod } = useApp();
  const email = userProfile.email;
  const [state, setState] = useState<string | null>(() => readLocal(userLocalKey(STATE_KEY, email)));
  useEffect(() => {
    const sync = () => setState(readLocal(userLocalKey(STATE_KEY, email)));
    sync();
    window.addEventListener(CHANGED_EVENT, sync);
    return () => window.removeEventListener(CHANGED_EVENT, sync);
  }, [email]);
  // Primeira vez sem nada salvo: só conta nova (sem disciplinas) ganha o cartão.
  // Quem já usa o site não vê.
  useEffect(() => {
    if (state !== null || !isInitialLoadComplete || !email) return;
    if (subjects.length > 0) {
      writeLocal(userLocalKey(STATE_KEY, email), 'done');
      setState('done');
      return;
    }
    if (Object.keys(studyMethod.prefs || {}).length === 0) writeLocal(userLocalKey(ROUTINE_ROW_KEY, email), '1');
    writeLocal(userLocalKey(STATE_KEY, email), 'active');
    setState('active');
  }, [state, isInitialLoadComplete, email, subjects.length]);
  return state === 'active' || state === 'pinned';
};

export const FirstStepsCard: React.FC = () => {
  const { userProfile, subjects, topicBlocks, topics, studyMethod, setCurrentTab, openMethodGuide, requestTour, showNotification } = useApp();
  const email = userProfile.email;
  const visible = useFirstStepsVisible();
  const [routineOpen, setRoutineOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  // Rotina respondida = preferências do plano salvas (no cadastro ou aqui)
  const routineAnswered = Object.keys(studyMethod.prefs || {}).length > 0;
  const showRoutineRow = readLocal(userLocalKey(ROUTINE_ROW_KEY, email)) === '1';

  const setState = (v: 'hidden' | 'done') => {
    writeLocal(userLocalKey(STATE_KEY, email), v);
    try {
      window.dispatchEvent(new Event(CHANGED_EVENT));
    } catch {
      /* sem Event */
    }
  };

  const dayPlans: DayPlanState[] = Object.values(studyMethod.dayPlans || {});
  // Tema escolhido: aceito no plano do dia, tarefa própria ou um tema/tópico com data marcada ("Estudar hoje")
  const choseTheme =
    dayPlans.some((d) => (d.accepted?.length || 0) > 0 || (d.custom?.length || 0) > 0) ||
    topicBlocks.some((b) => !!b.plannedDate) ||
    topics.some((t) => !!t.firstContactDate);
  const didTask = dayPlans.some((d) => (d.done?.length || 0) > 0);

  // "Escolher" e "Começar": o plano de hoje fica no painel; se o aluno tirou do painel, vai ao Planner
  const goToPlan = () => {
    const el = document.getElementById('today-plan-compact');
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else setCurrentTab('calendar');
  };

  const rows: Row[] = [
    { id: 'account', title: 'Criar sua conta', done: true },
    ...(showRoutineRow
      ? [
          {
            id: 'routine',
            title: 'Contar sua rotina',
            hint: '1 minuto. Com ela, o site sabe quanto cabe no seu dia.',
            done: routineAnswered,
            action: { label: 'Responder', run: () => setRoutineOpen(true) },
          },
        ]
      : []),
    {
      id: 'subjects',
      title: 'Cadastrar as disciplinas do semestre',
      hint: 'Com elas o site monta revisões, temas novos e questões.',
      done: subjects.length > 0,
      action: { label: 'Cadastrar', run: () => setCurrentTab('structure') },
    },
    {
      id: 'theme',
      title: 'Escolher o tema de hoje',
      hint: 'O site cuida das revisões depois: amanhã, em 7 e em 30 dias.',
      done: choseTheme || didTask,
      action: { label: 'Escolher', run: goToPlan },
    },
    {
      id: 'task',
      title: 'Concluir sua primeira tarefa',
      hint: 'Estudar o tema ou fazer uma revisão, com o Pomodoro se quiser.',
      done: didTask,
      action: { label: 'Começar', run: goToPlan },
    },
  ];
  const doneCount = rows.filter((r) => r.done).length;
  const allDone = doneCount === rows.length;
  const nextId = rows.find((r) => !r.done)?.id;

  // Tudo feito: mostra "Tudo pronto!" por um momento e o cartão some
  // (só na primeira vez; trazido de volta em Personalizar, fica até o aluno fechar)
  useEffect(() => {
    if (!visible || !allDone || readLocal(userLocalKey(STATE_KEY, email)) !== 'active') return;
    const t = setTimeout(() => setState('done'), 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, allDone]);

  if (!visible) return null;

  const hide = () => {
    setState('hidden');
    showNotification('Primeiros passos escondidos. Para trazer de volta: Personalizar.', 'info');
  };

  return (
    <section
      id="first-steps-card"
      aria-labelledby="first-steps-title"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="first-steps-title" className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-700 dark:text-sky-300">
            Primeiros passos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {allDone ? 'Tudo pronto! Seu plano já anda sozinho.' : `${doneCount} de ${rows.length} feito${doneCount === 1 ? '' : 's'} · uns 5 minutos`}
          </p>
        </div>
        <button
          type="button"
          id="first-steps-hide"
          onClick={hide}
          className="shrink-0 min-h-[40px] px-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 underline underline-offset-2 inline-flex items-center gap-1"
        >
          {allDone ? <X className="h-4 w-4" aria-hidden /> : null}
          {allDone ? 'Fechar' : 'Esconder'}
        </button>
      </div>

      <div
        className="mt-3 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        role="progressbar"
        aria-label="Primeiros passos feitos"
        aria-valuemin={0}
        aria-valuemax={rows.length}
        aria-valuenow={doneCount}
      >
        <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(doneCount / rows.length) * 100}%` }} />
      </div>

      <ol className="mt-2">
        {rows.map((r) => (
          <li key={r.id} id={`first-steps-${r.id}`} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 py-2.5 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
            <span
              aria-hidden
              className={`h-6 w-6 shrink-0 rounded-full flex items-center justify-center ${
                r.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 dark:border-slate-600'
              }`}
            >
              {r.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-bold ${r.done ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-900 dark:text-white'}`}>
                {r.title}
                <span className="sr-only">{r.done ? ' (feito)' : ' (falta)'}</span>
              </p>
              {r.hint && !r.done && <p className="text-xs text-slate-500 dark:text-slate-400">{r.hint}</p>}
            </div>
            {r.action && !r.done && (
              <button
                type="button"
                id={`first-steps-${r.id}-btn`}
                onClick={r.action.run}
                className={`ml-9 sm:ml-0 shrink-0 min-h-[40px] px-3.5 rounded-xl text-xs font-black transition-colors ${
                  r.id === nextId
                    ? 'bg-sky-600 hover:bg-sky-500 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {r.action.label}
              </button>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <span className="hidden sm:inline">Quer conhecer melhor?</span>
        <button type="button" id="first-steps-method" onClick={() => openMethodGuide(-1)} className="min-h-[36px] font-bold text-slate-700 dark:text-slate-200 underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-300">
          O método em 2 min
        </button>
        <button type="button" id="first-steps-tour" onClick={requestTour} className="min-h-[36px] font-bold text-slate-700 dark:text-slate-200 underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-300">
          Tour pelo site
        </button>
        <button type="button" id="first-steps-setup" onClick={() => setSetupOpen(true)} className="min-h-[36px] font-bold text-slate-700 dark:text-slate-200 underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-300">
          Deixar o site do seu jeito
        </button>
      </div>

      <StudyRoutineModal
        open={routineOpen}
        firstTime
        onClose={() => {
          setRoutineOpen(false);
          writeLocal(userLocalKey('routine_setup_shown', email), '1');
        }}
      />
      <SetupWizard open={setupOpen} onClose={() => setSetupOpen(false)} />
    </section>
  );
};
