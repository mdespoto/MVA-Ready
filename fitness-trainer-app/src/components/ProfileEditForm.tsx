import { useState } from "react";
import { db } from "../db";
import type { Client, GoalType } from "../types";
import { GOAL_LABELS, MEASUREMENT_FIELDS } from "../types";

export default function ProfileEditForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone ?? "");
  const [email, setEmail] = useState(client.email ?? "");
  const [active, setActive] = useState(client.active);
  const [goalType, setGoalType] = useState<GoalType | "">(client.goalType ?? "");
  const [goalNote, setGoalNote] = useState(client.goalNote ?? "");
  const [targetDate, setTargetDate] = useState(client.targetDate ?? "");
  const [startWeightKg, setStartWeightKg] = useState(client.startWeightKg?.toString() ?? "");
  const [targets, setTargets] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    MEASUREMENT_FIELDS.forEach((f) => {
      const v = client[f.targetKey] as number | undefined;
      init[f.targetKey] = v != null ? String(v) : "";
    });
    return init;
  });

  async function save() {
    const patch: Partial<Client> = {
      name,
      phone,
      email,
      active,
      goalType: goalType || undefined,
      goalNote: goalNote || undefined,
      targetDate: targetDate || undefined,
      startWeightKg: startWeightKg ? Number(startWeightKg) : undefined,
    };
    MEASUREMENT_FIELDS.forEach((f) => {
      const raw = targets[f.targetKey];
      (patch as Record<string, unknown>)[f.targetKey] = raw ? Number(raw) : undefined;
    });
    await db.clients.update(client.id!, patch);
    onDone();
  }

  return (
    <div>
      <fieldset>
        <legend>Osnovno</legend>
        <div className="form-grid">
          <div className="form-row">
            <label>Ime i prezime</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Telefon</label>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="form-row">
            <label>E-mail</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Status</label>
            <select value={active ? "1" : "0"} onChange={(e) => setActive(e.target.value === "1")}>
              <option value="1">Aktivan</option>
              <option value="0">Neaktivan</option>
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Cilj</legend>
        <div className="form-grid">
          <div className="form-row">
            <label>Vrsta cilja</label>
            <select value={goalType} onChange={(e) => setGoalType(e.target.value as GoalType | "")}>
              <option value="">—</option>
              {Object.entries(GOAL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Ciljani datum</label>
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
        </div>
        <div className="form-row">
          <label>Opis cilja</label>
          <textarea
            rows={2}
            value={goalNote}
            onChange={(e) => setGoalNote(e.target.value)}
            placeholder="npr. priprema za natjecanje, fokus na gornji dio tijela..."
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Ciljane mjere (opcionalno, po potrebi)</legend>
        <div className="form-grid">
          <div className="form-row">
            <label>Početna težina (kg)</label>
            <input type="number" step="0.1" value={startWeightKg} onChange={(e) => setStartWeightKg(e.target.value)} />
          </div>
          {MEASUREMENT_FIELDS.map((f) => (
            <div className="form-row" key={f.targetKey}>
              <label>Cilj: {f.label} ({f.unit})</label>
              <input
                type="number"
                step="0.1"
                value={targets[f.targetKey] ?? ""}
                onChange={(e) => setTargets((t) => ({ ...t, [f.targetKey]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </fieldset>

      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={save}>Spremi</button>
        <button className="btn" onClick={onDone}>Odustani</button>
      </div>
    </div>
  );
}
