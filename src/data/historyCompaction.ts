// Histórico antigo resumido: sessões de estudo e registros de questões com mais de 6 meses
// viram um registro por dia (mesma disciplina, tema, tipo...). Os totais não mudam: minutos,
// XP, questões feitas, acertos e erros por tipo são somados. Sessões com anotação ficam como estão.
// Assim o app e a nuvem não ficam mais pesados a cada mês de uso.
import type { QuestionLog, StudySession } from '../types';
import { ymd } from './blockReview';

/** Registros mais antigos que isso são resumidos */
export const HISTORY_KEEP_DAYS = 180;

const cutoffYmd = (now = new Date()) => {
  const d = new Date(now);
  d.setDate(d.getDate() - HISTORY_KEEP_DAYS);
  return ymd(d);
};

const sessionDay = (s: StudySession) => {
  const d = new Date(s.timestamp);
  return Number.isNaN(d.getTime()) ? null : ymd(d);
};

/** Devolve o MESMO array se não houver nada para resumir (evita gravação à toa) */
export function compactStudySessions(sessions: StudySession[], now = new Date()): StudySession[] {
  if (!Array.isArray(sessions) || sessions.length < 2) return sessions;
  const cutoff = cutoffYmd(now);
  const merged = new Map<string, StudySession>();
  const out: StudySession[] = [];
  let changed = false;
  for (const s of sessions) {
    const day = sessionDay(s);
    if (!day || day >= cutoff || (s.notes && s.notes.trim())) {
      out.push(s);
      continue;
    }
    const key = [day, s.type, s.subjectId || '', s.topicId || '', s.blockId || '', s.projectId || '', s.activity || ''].join('|');
    const prev = merged.get(key);
    if (!prev) {
      const copy = { ...s };
      merged.set(key, copy);
      out.push(copy);
      continue;
    }
    changed = true;
    prev.durationMinutes = (Number(prev.durationMinutes) || 0) + (Number(s.durationMinutes) || 0);
    prev.xpEarned = (Number(prev.xpEarned) || 0) + (Number(s.xpEarned) || 0);
    if (s.timestamp < prev.timestamp) prev.timestamp = s.timestamp;
  }
  return changed ? out : sessions;
}

export function compactQuestionLogs(logs: QuestionLog[], now = new Date()): QuestionLog[] {
  if (!Array.isArray(logs) || logs.length < 2) return logs;
  const cutoff = cutoffYmd(now);
  const merged = new Map<string, QuestionLog>();
  const out: QuestionLog[] = [];
  let changed = false;
  for (const l of logs) {
    if (!l.date || l.date >= cutoff) {
      out.push(l);
      continue;
    }
    const key = [l.date, l.semesterId || '', l.kind, l.subjectId || '', l.blockId || '', l.topicId || '', l.mode || ''].join('|');
    const prev = merged.get(key);
    if (!prev) {
      const copy: QuestionLog = { ...l, ...(l.errors ? { errors: { ...l.errors } } : {}) };
      merged.set(key, copy);
      out.push(copy);
      continue;
    }
    changed = true;
    prev.total = (Number(prev.total) || 0) + (Number(l.total) || 0);
    prev.correct = (Number(prev.correct) || 0) + (Number(l.correct) || 0);
    if (l.errors) {
      const errs = { ...(prev.errors || {}) } as Record<string, number>;
      for (const [k, v] of Object.entries(l.errors)) errs[k] = (errs[k] || 0) + (Number(v) || 0);
      prev.errors = errs as QuestionLog['errors'];
    }
  }
  return changed ? out : logs;
}
