export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = ponedjeljak ... 6 = nedjelja

export type GoalType = "mrsavljenje" | "masa" | "snaga" | "kondicija" | "drugo";

export const GOAL_LABELS: Record<GoalType, string> = {
  mrsavljenje: "Mršavljenje",
  masa: "Povećanje mase",
  snaga: "Snaga",
  kondicija: "Kondicija",
  drugo: "Individualni cilj",
};

export interface Client {
  id?: number;
  name: string;
  phone?: string;
  email?: string;
  note?: string;
  active: boolean;
  createdAt: string; // ISO date
  goalType?: GoalType;
  goalNote?: string; // detalji cilja, ili opis kad je goalType "drugo"
  targetDate?: string; // ISO date, opcionalni rok za cilj
  startWeightKg?: number;
  targetWeightKg?: number;
  targetWaistCm?: number;
  targetChestCm?: number;
  targetHipsCm?: number;
  targetArmCm?: number;
  targetThighCm?: number;
  targetBodyFatPct?: number;
}

export interface ScheduleSlot {
  id?: number;
  clientId: number;
  weekday: Weekday;
  time: string; // "HH:mm"
  active: boolean;
}

// Jedan paket treninga = jedan ciklus. Klijentov "aktivni" ciklus je
// najnoviji po datumu početka; stari ciklusi ostaju u povijesti.
export interface Cycle {
  id?: number;
  clientId: number;
  startDate: string; // ISO date
  sessionsTotal: number; // npr. 8 ili 12
  price: number;
  note?: string;
}

export interface Payment {
  id?: number;
  cycleId: number;
  clientId: number;
  date: string; // ISO date
  amount: number;
  note?: string;
}

export type SessionStatus =
  | "attended" // odrađano - uvijek troši trening
  | "cancelled_ontime" // otkazano na vrijeme - nikad ne troši trening
  | "cancelled_by_trainer" // otkazao trener - nikad ne troši trening
  | "cancelled_late" // otkazano kasno - prema dogovoru/postavci
  | "no_show"; // nije se pojavio/la - prema dogovoru/postavci

export interface SessionRecord {
  id?: number;
  clientId: number;
  cycleId?: number; // ciklus na čiji se paket trening knjiži
  date: string; // ISO date (yyyy-MM-dd)
  time: string; // "HH:mm"
  status: SessionStatus;
  countsAgainstPackage: boolean;
  note?: string;
  slotId?: number;
}

export interface SessionExercise {
  id?: number;
  sessionId: number;
  clientId: number;
  exerciseName: string;
  sets?: number;
  reps?: number;
  loadKg?: number;
  durationMin?: number;
  note?: string;
}

export interface Measurement {
  id?: number;
  clientId: number;
  date: string; // ISO date
  weightKg?: number;
  waistCm?: number;
  chestCm?: number;
  hipsCm?: number;
  armCm?: number;
  thighCm?: number;
  bodyFatPct?: number;
  note?: string;
}

export interface Photo {
  id?: number;
  clientId: number;
  date: string; // ISO date
  blob: Blob;
  note?: string;
}

export interface AppSettings {
  id?: number; // uvijek 1 (singleton)
  lateCancelConsumesSession: boolean;
  noShowConsumesSession: boolean;
  packageEndingThreshold: number; // upozorenje kad preostane ovoliko ili manje treninga
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 1,
  lateCancelConsumesSession: true,
  noShowConsumesSession: true,
  packageEndingThreshold: 2,
};

export const STATUS_LABELS: Record<SessionStatus, string> = {
  attended: "Odrađano",
  cancelled_ontime: "Otkazano na vrijeme",
  cancelled_by_trainer: "Otkazao trener",
  cancelled_late: "Otkazano kasno",
  no_show: "Nije se pojavio/la",
};

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: "Ponedjeljak",
  1: "Utorak",
  2: "Srijeda",
  3: "Četvrtak",
  4: "Petak",
  5: "Subota",
  6: "Nedjelja",
};

export const MEASUREMENT_FIELDS: { key: keyof Measurement; targetKey: keyof Client; label: string; unit: string }[] = [
  { key: "weightKg", targetKey: "targetWeightKg", label: "Težina", unit: "kg" },
  { key: "waistCm", targetKey: "targetWaistCm", label: "Struk", unit: "cm" },
  { key: "chestCm", targetKey: "targetChestCm", label: "Grudi", unit: "cm" },
  { key: "hipsCm", targetKey: "targetHipsCm", label: "Bokovi", unit: "cm" },
  { key: "armCm", targetKey: "targetArmCm", label: "Nadlaktica", unit: "cm" },
  { key: "thighCm", targetKey: "targetThighCm", label: "Bedro", unit: "cm" },
  { key: "bodyFatPct", targetKey: "targetBodyFatPct", label: "% masti", unit: "%" },
];

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  0: "Pon",
  1: "Uto",
  2: "Sri",
  3: "Čet",
  4: "Pet",
  5: "Sub",
  6: "Ned",
};
