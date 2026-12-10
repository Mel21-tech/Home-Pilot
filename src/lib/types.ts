import type { FileRef, CheckItem } from './model';
import type { Recurrence } from './dates';
import type { Split } from './money';

/* Structure des données de chaque type d'élément (`items.kind`). */

export interface EventData {
  title: string; start: string; end: string; all_day?: boolean;
  description?: string; location?: string; color?: string; category?: string;
  participants: string[]; rsvp?: Record<string, 'yes' | 'no' | 'maybe'>;
  recurrence?: Recurrence; reminders?: number[];
  photo?: FileRef; attachments?: FileRef[]; task_ids?: string[];
  reactions?: Record<string, string[]>;
}
export interface CommentData { body: string; reactions?: Record<string, string[]> }
export interface AvailabilityData { member: string; weekday: number; start: string; end: string; label: string }

export type TaskArea = 'ménage' | 'cuisine' | 'réparation' | 'entretien' | 'courses' | 'administratif' | 'autre';
export interface TaskData {
  title: string; notes?: string; area: TaskArea; assignee?: string | null;
  due?: string; priority?: 'basse' | 'normale' | 'haute'; recurrence?: Recurrence;
  done?: boolean; log?: { by: string; at: string }[]; cost?: number;
  /** tâche récurrente : passe automatiquement à l'autre membre à chaque fois */
  rotate?: boolean;
}
export interface ReminderData { title: string; at: string; for: string[]; done?: boolean; context?: string }

export interface ShoppingData { name: string; qty?: string; rayon?: string; checked?: boolean; by?: string }
export interface StockData { name: string; qty: number; unit?: string; min?: number; place?: string }

export interface HabitData {
  title: string; frequency: 'daily' | 'weekly' | 'monthly'; target: number;
  people: string[]; challenge?: boolean; ends?: string; color?: string;
  checks: Record<string, string[]>; // date (AAAA-MM-JJ) -> membres ayant validé
}
export interface GoalData {
  title: string; description?: string; deadline?: string; scope: 'personal' | 'common';
  metric: { type: 'steps' | 'number'; target?: number; current?: number; unit?: string };
  subgoals: CheckItem[]; log?: { at: string; value: number }[]; reminder?: string;
}

export interface TransactionData {
  type: 'expense' | 'income' | 'settlement';
  amount: number; category: string; date: string; description?: string;
  payer: string; scope: 'common' | 'personal'; participants: string[]; split?: Split;
  reimburse?: boolean; receipt?: FileRef;
  from?: string; to?: string; // remboursement
  recurring_id?: string; trip_id?: string; project_id?: string; vehicle_id?: string;
}
export interface RecurringData {
  label: string; kind: 'loyer' | 'facture' | 'abonnement' | 'revenu' | 'autre';
  amount: number; category: string; frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  next: string; payer: string; scope: 'common' | 'personal'; participants: string[]; split?: Split;
  reimburse?: boolean; active: boolean;
}
export interface BudgetData { category: string; amount: number; scope: 'common' | 'personal'; alert?: number }
export interface SavingData { name: string; target: number; deadline?: string; contributions: { amount: number; at: string; by: string }[] }

export interface DocumentData {
  title: string; category: string; folder_id?: string | null; favorite?: boolean;
  file: FileRef; versions: FileRef[]; expires?: string; remind_days?: number;
  notes?: string; tags?: string[];
  links?: { event?: string; project?: string; transaction?: string; vehicle?: string; trip?: string };
}
export interface FolderData { name: string; color?: string }
export interface ProcedureData { title: string; due?: string; steps: CheckItem[]; notes?: string; status: 'à faire' | 'en cours' | 'terminée' }

export interface VehicleData {
  name: string; brand?: string; model?: string; plate?: string; year?: number; energy?: string;
  mileage?: number; photo?: FileRef; ct_due?: string; insurance_due?: string; insurer?: string;
  service_due?: string; service_km?: number;
}
export interface VehicleEventData { type: string; date: string; mileage?: number; cost?: number; garage?: string; notes?: string; transaction_id?: string }

export interface ActivityData {
  name: string; sport: string; scope: 'personal' | 'common'; people: string[]; color?: string;
  goal?: { per_week?: number; total?: number; unit: 'séances' | 'km' | 'min' };
  schedule?: { days: number[]; time?: string };
}
export interface SessionData { date: string; duration?: number; distance?: number; intensity?: 'douce' | 'modérée' | 'intense'; notes?: string; by: string[] }

export interface TripData {
  destination: string; country?: string; status: 'idée' | 'envisagé' | 'planifié' | 'réservé' | 'terminé';
  start?: string; end?: string; flexible?: string; budget?: number;
  cover?: FileRef; photos: FileRef[]; places: CheckItem[]; packing?: CheckItem[];
  info: { stay?: string; transport?: string; contacts?: string; notes?: string };
}

export interface ProjectStep { id: string; label: string; due?: string; done: boolean; tasks: CheckItem[] }
export interface ProjectData {
  name: string; type: string; description?: string; status: 'idée' | 'en cours' | 'en pause' | 'terminé';
  start?: string; due?: string; budget?: number; scope: 'common' | 'personal';
  cover?: FileRef; photos: FileRef[]; steps: ProjectStep[]; goals?: CheckItem[];
  /** ajouts (optionnels, données existantes compatibles) */
  priority?: 'basse' | 'moyenne' | 'haute'; owner?: string; notes?: string;
}
