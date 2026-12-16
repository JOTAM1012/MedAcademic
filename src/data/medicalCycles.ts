// Ciclos e semestres do curso (usado no cadastro e na troca de semestre)
export interface SemesterOption {
  number: number;
  label: string;
  yearLabel: string;
  semCode: string;
}

export interface MedicalCycleConfig {
  id: 'ciclo_basico' | 'ciclo_clinico' | 'internato';
  title: string;
  semesters: SemesterOption[];
}

export const MEDICAL_CYCLES: MedicalCycleConfig[] = [
  {
    id: 'ciclo_basico',
    title: 'Ciclo Básico',
    semesters: [
      { number: 1, label: '1º Semestre', yearLabel: '1º Ano', semCode: 'SEM1' },
      { number: 2, label: '2º Semestre', yearLabel: '1º Ano', semCode: 'SEM2' },
      { number: 3, label: '3º Semestre', yearLabel: '2º Ano', semCode: 'SEM3' },
      { number: 4, label: '4º Semestre', yearLabel: '2º Ano', semCode: 'SEM4' },
    ],
  },
  {
    id: 'ciclo_clinico',
    title: 'Ciclo Clínico',
    semesters: [
      { number: 5, label: '5º Semestre', yearLabel: '3º Ano', semCode: 'SEM5' },
      { number: 6, label: '6º Semestre', yearLabel: '3º Ano', semCode: 'SEM6' },
      { number: 7, label: '7º Semestre', yearLabel: '4º Ano', semCode: 'SEM7' },
      { number: 8, label: '8º Semestre', yearLabel: '4º Ano', semCode: 'SEM8' },
    ],
  },
  {
    id: 'internato',
    title: 'Internato',
    semesters: [
      { number: 9, label: '9º Semestre', yearLabel: '5º Ano (Internato I)', semCode: 'SEM9' },
      { number: 10, label: '10º Semestre', yearLabel: '5º Ano (Internato II)', semCode: 'SEM10' },
      { number: 11, label: '11º Semestre', yearLabel: '6º Ano (Internato III)', semCode: 'SEM11' },
      { number: 12, label: '12º Semestre', yearLabel: '6º Ano (Internato IV)', semCode: 'SEM12' },
    ],
  },
];
