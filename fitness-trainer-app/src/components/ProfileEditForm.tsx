import { useState } from "react";
import { db } from "../db";
import type { Client, GoalType } from "../types";
import { GOAL_LABELS } from "../types";

export default function ProfileEditForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone ?? "");
  const [email, setEmail] = useState(client.email ?? "");
  const [active, setActive] = useState(client.active);
  const [goalType, setGoalType] = useState<GoalType | "">(client.goalType ?? "");
  const [goalNote, setGoalNote] = useState(client.goalNote ?? "");
  const [startWeightKg, setStartWeightKg] = useState(client.startWeightKg?.toString() ?? "");
  const [targetWeightKg, setTargetWeightKg] = useState(client.targetWeightKg?.toString() ?? "");

  async function save() {
    await db.clients.update(client.id!, {
      name,
      phone,
      email,
      active,
      goalType: goalType || undefined,
      goalNote: goalNote || undefined,
      startWeightKg: startWeightKg ? Number(startWeightKg) : undefined,
      targetWeightKg: targetWeightKg ? Number(targetWeightKg) : undefined,
    });
    onDone();
  }

  return (
    <div>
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
        <div className="form-row">
          <label>Cilj treniranja</label>
          <select value={goalType} onChange={(e) => setGoalType(e.target.value as GoalType | "")}>
            <option value="">—</option>
            {Object.entries(GOAL_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label>Početna težina (kg)</label>
          <input type="number" step="0.1" value={startWeightKg} onChange={(e) => setStartWeightKg(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Ciljana težina (kg)</label>
          <input type="number" step="0.1" value={targetWeightKg} onChange={(e) => setTargetWeightKg(e.target.value)} />
        </div>
      </div>
      <div className="form-row">
        <label>Napomena o cilju</label>
        <textarea rows={2} value={goalNote} onChange={(e) => setGoalNote(e.target.value)} placeholder="npr. detalji individualnog cilja" />
      </div>
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={save}>Spremi</button>
        <button className="btn" onClick={onDone}>Odustani</button>
      </div>
    </div>
  );
}
