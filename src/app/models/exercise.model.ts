import type { ListParams, PageInfo } from './page.model';

// Los mismos valores que acepta el modelo Exercise del backend
export const EXERCISE_CATEGORIES = [
  'CHEST',
  'BACK',
  'LEGS',
  'SHOULDERS',
  'ARMS',
  'CORE',
  'CARDIO',
] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export const EXERCISE_CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  CHEST: 'Pecho',
  BACK: 'Espalda',
  LEGS: 'Piernas',
  SHOULDERS: 'Hombros',
  ARMS: 'Brazos',
  CORE: 'Core',
  CARDIO: 'Cardio',
};

// Un ejercicio del catálogo tiene nombre y categoría: el backend rechaza sets y reps.
// name es el español y el único obligatorio; nameEn y nameCa son opcionales y, si se envían,
// no pueden ir vacíos (el backend responde 422)
export interface ExerciseInput {
  name: string;
  nameEn?: string;
  nameCa?: string;
  category: ExerciseCategory;
}

export type ExerciseMediaType = 'IMAGE' | 'GIF';
export type ExerciseSource = 'manual' | 'gymgifsdb';

export interface Exercise extends Omit<ExerciseInput, 'nameEn' | 'nameCa'> {
  _id: string;
  // Los ejercicios antiguos los traen null
  nameEn?: string | null;
  nameCa?: string | null;
  // Solo lectura: 'gymgifsdb' viene del catálogo importado (se actualiza solo) y 'manual' no.
  // mediaCustom es true si la imagen se puso a mano. Nunca se envían al backend (422)
  source?: ExerciseSource;
  mediaCustom?: boolean;
  // Foto o GIF del ejercicio; null o ausente si no tiene
  mediaUrl?: string | null;
  mediaType?: ExerciseMediaType | null;
  // Los ADMIN reciben también los borrados lógicamente (isDeleted: true)
  isDeleted?: boolean;
  deletedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExercisesPage {
  exercises: Exercise[];
  pagination: PageInfo;
}

export interface ExerciseListParams extends ListParams {
  category?: ExerciseCategory | '';
}
