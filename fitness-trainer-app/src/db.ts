import Dexie, { type Table } from "dexie";
import type {
  Client,
  ScheduleSlot,
  Cycle,
  SessionRecord,
  SessionExercise,
  Payment,
  Measurement,
  Photo,
  AppSettings,
} from "./types";
import { DEFAULT_SETTINGS } from "./types";

class TrainerDB extends Dexie {
  clients!: Table<Client, number>;
  scheduleSlots!: Table<ScheduleSlot, number>;
  cycles!: Table<Cycle, number>;
  sessions!: Table<SessionRecord, number>;
  sessionExercises!: Table<SessionExercise, number>;
  payments!: Table<Payment, number>;
  measurements!: Table<Measurement, number>;
  photos!: Table<Photo, number>;
  settings!: Table<AppSettings, number>;

  constructor() {
    super("fitness-trainer-db");
    this.version(1).stores({
      clients: "++id, name, active",
      scheduleSlots: "++id, clientId, weekday, active",
      cycles: "++id, clientId, startDate",
      sessions: "++id, clientId, cycleId, date, [clientId+date], status",
      sessionExercises: "++id, sessionId, clientId, exerciseName",
      payments: "++id, cycleId, clientId, date",
      measurements: "++id, clientId, date",
      photos: "++id, clientId, date",
      settings: "id",
    });
  }
}

export const db = new TrainerDB();

export async function getSettings(): Promise<AppSettings> {
  const s = await db.settings.get(1);
  return s ?? DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put({ ...settings, id: 1 });
}
