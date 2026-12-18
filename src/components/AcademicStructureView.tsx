import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Plus, Trophy, FileClock, LayoutGrid, FolderTree } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Subject } from '../types';
import { CLINICA_MEDICA_SPECIALTIES, OTHER_AREA, getMedicalArea, isClinicaMedica } from '../data/areas';
import { CYCLE_INFO } from '../data/subjectFormats';
import { EditSubjectModal } from './modals/EditSubjectModal';
import { FOCUS_SUBJECT_KEY } from './TutoriaGradesSection';
import { ContestsModal } from './contests/ContestsModal';
import { PastExamsModal } from './contests/PastExamsModal';
import { Bar, Ring, hasArea, moduleOf, subjectColor, topicStats } from './structure/shared';
import { areaSlug, groupByArea } from './structure/AreaGrid';
import { StructureWorkspace, type Shelf } from './structure/StructureWorkspace';
import { ModuleGrid, ModuleList } from './structure/ModuleList';
import { ModuleLinks } from './structure/ModuleLinks';
import { Trash2 } from 'lucide-react';
import { SubjectSection } from './structure/SubjectSection';
import { SubjectGrid } from './structure/SubjectGrid';
import { ymd } from '../data/blockReview';
import Segmented from './shared/Segmented';

interface AcademicStructureViewProps {
  onOpenAddSubject: () => void;
  onOpenAddTopic?: (subjectId?: string) => void;
}

type ViewMode = 'area' | 'module';
type Detail = { kind: 'area'; id: string } | { kind: 'subject'; id: string; fromArea?: string } | null;

const VIEW_KEY = 'medacademic_struct_view';
/** disparado pelo AddSubjectModal ao criar (detail: { id, kind }) */
const SUBJECT_CREATED_EVENT = 'medacademic:subject-created';
/** pede ao AddSubjectModal o tipo inicial (detail: { kind }) */
const ADD_SUBJECT_PRESET_EVENT = 'medacademic:add-subject-preset';

const specialtyOrder = (s: Subject) => {
  const i = CLINICA_MEDICA_SPECIALTIES.findIndex((sp) => sp.id === s.specialty);
  return i < 0 ? CLINICA_MEDICA_SPECIALTIES.length : i;
};

// Disciplinas & assuntos (todos os ciclos): visão por grandes áreas ou por módulo da faculdade
export const AcademicStructureView: React.FC<AcademicStructureViewProps> = ({ onOpenAddSubject }) => {
  const { currentSemester, subjects: allSubjects, topics, topicBlocks, exams, studyPhase, contestsActive, deleteSubjects, addSubject, addTopicBlock } = useApp();
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  // Só as disciplinas do semestre atual (as anteriores ficam no Histórico)
  const subjects = useMemo(
    () => allSubjects.filter((s) => !s.semesterId || !currentSemester || s.semesterId === currentSemester.id),
    [allSubjects, currentSemester]
  );
  const isBasic = studyPhase === 'ciclo_basico';
  const cycleInfo = CYCLE_INFO[studyPhase];

  const [view, setView] = useState<ViewMode>(() => {
    if (isBasic) return 'module';
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === 'area' || saved === 'module') return saved;
    } catch {
      /* sem armazenamento */
    }
    return studyPhase === 'internato' || subjects.some(hasArea) ? 'area' : 'module';
  });
  const mode: ViewMode = isBasic ? 'module' : view;
  const changeView = (v: ViewMode) => {
    setView(v);
    setDetail(null);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* sem armazenamento */
    }
  };

  // vindo de Avaliações (seta do módulo): abre direto naquela disciplina
  const [detail, setDetail] = useState<Detail>(() => {
    try {
      const id = sessionStorage.getItem(FOCUS_SUBJECT_KEY);
      sessionStorage.removeItem(FOCUS_SUBJECT_KEY);
      return id ? { kind: 'subject', id } : null;
    } catch {
      return null;
    }
  });
  // vindo da busca do topo: abre a disciplina pedida (também se esta tela já estiver aberta)
  useEffect(() => {
    const OPEN_KEY = 'medacademic_open_subject';
    const openFrom = (d?: { subjectId?: string } | null) => {
      if (d?.subjectId) setDetail({ kind: 'subject', id: d.subjectId });
    };
    try {
      const raw = sessionStorage.getItem(OPEN_KEY);
      sessionStorage.removeItem(OPEN_KEY);
      if (raw) openFrom(JSON.parse(raw));
    } catch {
      /* sem armazenamento */
    }
    const onOpen = (e: Event) => {
      try {
        sessionStorage.removeItem(OPEN_KEY);
        sessionStorage.removeItem(FOCUS_SUBJECT_KEY);
      } catch {
        /* sem armazenamento */
      }
      openFrom((e as CustomEvent).detail);
    };
    window.addEventListener('medacademic:open-subject', onOpen);
    return () => window.removeEventListener('medacademic:open-subject', onOpen);
  }, []);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [contestsOpen, setContestsOpen] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);

  // disciplina recém-criada já abre na tela dela (só com o aviso explícito do AddSubjectModal)
  useEffect(() => {
    const onCreated = (e: Event) => {
      const { id, kind } = (e as CustomEvent<{ id?: string; kind?: 'subject' | 'module' }>).detail || {};
      if (!id) return;
      // Mostra na visão onde ela aparece: disciplina em Grandes áreas, módulo em Módulos
      // (antes a primeira disciplina era criada com a tela em Módulos e parecia que não tinha salvado)
      const target: ViewMode = kind === 'module' ? 'module' : 'area';
      setView(target);
      try {
        localStorage.setItem(VIEW_KEY, target);
      } catch {
        /* sem armazenamento */
      }
      setDetail({ kind: 'subject', id });
    };
    window.addEventListener(SUBJECT_CREATED_EVENT, onCreated);
    return () => window.removeEventListener(SUBJECT_CREATED_EVENT, onCreated);
  }, []);

  // volta ao topo ao entrar/sair do detalhe
  useEffect(() => {
    try {
      window.scrollTo({ top: 0 });
    } catch {
      /* ignore */
    }
  }, [detail?.kind, detail?.id]);

  // Disciplina com grande área sempre aparece no caderno da área (mesmo vinculada a um módulo);
  // só as sem área que estão num módulo ficam apenas em Módulos
  const moduleLinked = useMemo(() => new Set(subjects.filter((s) => s.kind === 'module').flatMap((m) => m.linkedSubjectIds || [])), [subjects]);
  const areaSubjects = useMemo(() => (isBasic ? subjects : subjects.filter((s) => hasArea(s) || !moduleLinked.has(s.id))), [subjects, moduleLinked, isBasic]);
  const areaGroups = useMemo(() => groupByArea(areaSubjects), [areaSubjects]);
  // No internato, fora da Clínica Médica, o caderno da área guarda assuntos (cada um com seus tópicos)
  const assuntoArea = (areaId: string) => studyPhase === 'internato' && areaId !== OTHER_AREA.id && !isClinicaMedica(areaId);
  // Cadernos da estante: grandes áreas ou módulos da faculdade (com as disciplinas vinculadas)
  const areaShelves: Shelf[] = useMemo(
    () =>
      areaGroups.map(({ area, items }) => ({
        id: area.id,
        title: area.id === OTHER_AREA.id ? 'Sem grande área' : area.id,
        code: area.id === OTHER_AREA.id ? '•••' : area.short,
        color: area.color,
        items: [...items].sort((a, b) => specialtyOrder(a) - specialtyOrder(b)),
        domId: `struct-area-${areaSlug(area.id)}`,
        noun: assuntoArea(area.id) ? { one: 'assunto', many: 'assuntos' } : isClinicaMedica(area.id) ? { one: 'especialidade', many: 'especialidades' } : undefined,
        quickAdd: assuntoArea(area.id),
      })),
    [areaGroups, studyPhase] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const moduleShelves: Shelf[] = useMemo(() => {
    const modules = subjects.filter((s) => s.kind === 'module');
    const plain = subjects.filter((s) => s.kind !== 'module');
    const linked = new Set(modules.flatMap((m) => m.linkedSubjectIds || []));
    const list: Shelf[] = modules.map((m) => ({
      id: m.id,
      title: m.name || m.universitySubject || 'Módulo',
      code: (m.name || 'MOD').replace(/[^A-Za-zÀ-ú0-9]/g, '').slice(0, 3).toUpperCase(),
      color: subjectColor(m),
      items: plain.filter((s) => (m.linkedSubjectIds || []).includes(s.id)),
      module: m,
      domId: `struct-module-${m.id}`,
    }));
    const free = plain.filter((s) => !linked.has(s.id));
    // Fora do ciclo básico, o que não está em módulo fica só em Grandes áreas (sem o caderno "Sem módulo")
    if (isBasic && (free.length || !list.length)) list.push({ id: '__free__', title: list.length ? 'Sem módulo' : 'Disciplinas', code: '•••', color: '#6c7380', items: free, domId: 'struct-module-free' });
    return list;
  }, [subjects, isBasic]);
  const stats = topicStats(topics.filter((t) => subjects.some((s) => s.id === t.subjectId)), topicBlocks.filter((b) => subjects.some((s) => s.id === b.subjectId)));

  const showContests = contestsActive;
  const showPastTop = isBasic;
  const showPastDiscreet = !isBasic && contestsActive;

  const modals = (
    <>
      <EditSubjectModal isOpen={!!editing} subject={editing} onClose={() => setEditing(null)} />
      <ContestsModal open={contestsOpen} onClose={() => setContestsOpen(false)} />
      <PastExamsModal open={pastOpen} onClose={() => setPastOpen(false)} />
    </>
  );

  const backBar = (label: string, to: Detail = null) => (
    <button
      type="button"
      id="struct-back"
      onClick={() => setDetail(to)}
      className="h-11 inline-flex items-center gap-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-black transition-colors"
    >
      <ArrowLeft className="h-5 w-5" /> {label}
    </button>
  );

  // ===== Detalhe: uma disciplina =====
  const detailSubject = detail?.kind === 'subject' ? subjects.find((s) => s.id === detail.id) : undefined;
  // Grandes áreas: a disciplina abre dentro da área de trabalho (estante + lista + disciplina)
  const workspaceFocus = detailSubject && detailSubject.kind !== 'module' ? detailSubject.id : null;
  if (detailSubject && !workspaceFocus) {
    const detailColor = subjectColor(detailSubject);
    return (
      <div className="space-y-4 pb-12 max-w-4xl">
        {detail?.kind === 'subject' && detail.fromArea
          ? backBar(detail.fromArea === OTHER_AREA.id ? 'Sem grande área' : detail.fromArea, { kind: 'area', id: detail.fromArea })
          : backBar('Disciplinas')}
        <div
          className="relative rounded-3xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4 sm:p-6"
          style={{ borderTopColor: `${detailColor}66` }}
        >
          {/* Brilho suave na cor da disciplina, atrás do cabeçalho (só decoração) */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-48 sm:h-56 overflow-hidden rounded-t-3xl">
            <div
              className="absolute inset-0 opacity-90 dark:opacity-100"
              style={{
                background: `radial-gradient(85% 100% at 12% 0%, ${detailColor}33 0%, ${detailColor}12 45%, transparent 75%), radial-gradient(60% 80% at 100% 0%, ${detailColor}14 0%, transparent 70%)`,
              }}
            />
            <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${detailColor}, ${detailColor}00 80%)` }} />
          </div>
          <div className="relative">
            <SubjectSection subject={detailSubject} standalone allowLinking={mode === 'module' && !isBasic} onEdit={setEditing} />
          </div>
        </div>
        {detailSubject.kind === 'module' && <ModuleLinks module={detailSubject} onOpenSubject={(id) => setDetail({ kind: 'subject', id })} />}
        {modals}
      </div>
    );
  }

  // ===== Detalhe: uma grande área =====
  const detailArea = detail?.kind === 'area' ? areaGroups.find((g) => g.area.id === detail.id) : undefined;
  if (detailArea) {
    const { area } = detailArea;
    const items = [...detailArea.items].sort((a, b) => specialtyOrder(a) - specialtyOrder(b));
    const ids = new Set(items.map((s) => s.id));
    const st = topicStats(topics.filter((t) => ids.has(t.subjectId)), topicBlocks.filter((b) => ids.has(b.subjectId)));
    const isOther = area.id === OTHER_AREA.id;
    return (
      <div className="space-y-4 pb-12">
        {backBar('Grandes áreas')}
        <div className="flex items-center gap-4">
          <span className="h-14 w-14 shrink-0 rounded-2xl grid place-items-center text-sm font-black" style={{ backgroundColor: `${area.color}1a`, color: area.color }}>
            {isOther ? '•••' : area.short}
          </span>
          <div className="min-w-0 flex-1">
            <h1 id="struct-area-title" className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white truncate">
              {isOther ? 'Sem grande área' : area.id}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {items.length} disciplina{items.length === 1 ? '' : 's'} · {st.seen}/{st.total} assuntos vistos · {st.pct}%
            </p>
            <Bar pct={st.pct} color={area.color} className="mt-2 max-w-xs" />
          </div>
        </div>
        {isOther && <p className="text-[11px] text-slate-500 dark:text-slate-400">Use “Editar disciplina” no menu ⋯ para escolher a grande área.</p>}
        <SubjectGrid
          subjects={items}
          topics={topics}
          topicBlocks={topicBlocks}
          today={ymd(new Date())}
          onOpen={(id) => setDetail({ kind: 'subject', id, fromArea: area.id })}
          onAdd={onOpenAddSubject}
        />
        {modals}
      </div>
    );
  }

  // ===== Visão geral =====
  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">Disciplinas & assuntos</h1>
            <span id="cycle-structure-badge" className="ink text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: `${cycleInfo.color}1a`, ['--ink' as string]: cycleInfo.color }}>
              {cycleInfo.label}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isBasic ? 'Seus módulos e disciplinas, com os assuntos de cada um.' : 'Organize por grande área ou pelo módulo da sua faculdade.'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:shrink-0">
          {showContests && (
            <button
              id="struct-contests-btn"
              type="button"
              onClick={() => setContestsOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Provas de concurso</span>
            </button>
          )}
          {showPastTop && (
            <button
              id="struct-past-exams-btn"
              type="button"
              onClick={() => setPastOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
            >
              <FileClock className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Provas anteriores</span>
            </button>
          )}
          {subjects.length > 0 && (
          <button
            id="academic-add-subject-btn"
            onClick={onOpenAddSubject}
            className={`btn-cta h-10 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl text-xs font-bold ${
              showContests || showPastTop ? '' : 'col-span-2'
            }`}
          >
            <Plus className="h-3.5 w-3.5 shrink-0" /> Nova disciplina
          </button>
          )}
        </div>
      </div>

      {subjects.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <BookOpen className="h-9 w-9 mx-auto text-slate-300 dark:text-slate-700" />
          <div>
            <p className="text-sm font-black text-slate-800 dark:text-slate-100">Monte o seu {cycleInfo.label}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Cadastre as disciplinas do semestre e coloque os assuntos dentro delas.</p>
          </div>
          <button onClick={onOpenAddSubject} className="h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">
            + Primeira disciplina
          </button>
        </div>
      ) : (
        <>
          {/* Resumo + seletor de visão */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Ring pct={stats.pct} color={cycleInfo.color} size={44} />
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-900 dark:text-white">
                  {stats.seen}/{stats.total} assuntos vistos
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {subjects.length} disciplina{subjects.length === 1 ? '' : 's'}
                  {stats.pending > 0 ? ` · ${stats.pending} para ver depois` : ' · tudo em dia'}
                </p>
              </div>
            </div>
            {!isBasic && (
              <div className="sm:w-80">
                <Segmented
                  ariaLabel="Organizar por"
                  stretch
                  options={[
                    { id: 'area', label: 'Grandes áreas', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
                    { id: 'module', label: 'Módulos', icon: <FolderTree className="h-3.5 w-3.5" /> },
                  ]}
                  value={mode}
                  onChange={(id) => changeView(id)}
                  idFor={(id) => `struct-view-${id}`}
                />
              </div>
            )}
          </div>

          <StructureWorkspace
            key={mode}
            shelves={mode === 'area' ? areaShelves : moduleShelves}
            allSubjects={subjects}
            topics={topics}
            topicBlocks={topicBlocks}
            exams={exams}
            storageKey={mode === 'area' ? 'medacademic_struct_shelf_area' : 'medacademic_struct_shelf_module'}
            addLabel={mode === 'area' ? 'Nova disciplina' : 'Novo módulo'}
            hideAddCard={mode === 'area'}
            onAdd={() => {
              // "Novo módulo" já abre o cadastro em "Módulo da faculdade"
              try {
                window.dispatchEvent(new CustomEvent(ADD_SUBJECT_PRESET_EVENT, { detail: { kind: mode === 'module' ? 'module' : 'subject' } }));
              } catch {
                /* sem CustomEvent */
              }
              onOpenAddSubject();
            }}
            onEdit={setEditing}
            onAddSubject={(shelf) => {
              // já entra no caderno escolhido (grande área); "Sem grande área" abre sem área marcada
              const area = mode === 'area' && shelf.id !== OTHER_AREA.id ? shelf.id : undefined;
              try {
                window.dispatchEvent(new CustomEvent(ADD_SUBJECT_PRESET_EVENT, { detail: { kind: 'subject', area } }));
              } catch {
                /* sem CustomEvent */
              }
              onOpenAddSubject();
            }}
            onQuickAdd={(shelf, rawName) => {
              // "+ Novo assunto": cria o assunto já com o bloco dele (os tópicos entram dentro)
              const name = rawName.trim();
              if (!name) return;
              const area = getMedicalArea(shelf.id);
              const id = addSubject({
                name,
                code: area.short,
                color: area.color,
                majorArea: area.id,
                targetGrade: 7,
                semesterId: currentSemester?.id,
                universitySubject: name,
              });
              addTopicBlock(id, name);
            }}
            allowLinking={mode === 'module' && !isBasic}
            focusSubjectId={workspaceFocus}
            onFocusConsumed={() => setDetail(null)}
          />
        </>
      )}

      {showPastDiscreet && (
        <div className="flex justify-end pt-6">
          <button
            id="struct-past-exams-btn"
            type="button"
            onClick={() => setPastOpen(true)}
            className="h-10 inline-flex items-center gap-1 px-2 rounded-lg text-[11px] font-semibold text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"
          >
            <FileClock className="h-3 w-3" /> Provas anteriores
          </button>
        </div>
      )}
      {modals}
    </div>
  );
};
