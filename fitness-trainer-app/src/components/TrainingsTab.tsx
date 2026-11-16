import { useEffect, useMemo, useState } from "react";
import { db } from "../db";
import type { SessionExercise, SessionRecord } from "../types";
import { STATUS_LABELS } from "../types";

export default function TrainingsTab({
  clientId,
  sessions,
  onChange,
}: {
  clientId: number;
  sessions: SessionRecord[];
  onChange: () => void;
}) {
  const [exercises, setExercises] = useState<SessionExercise[]>([]);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [exerciseFilter, setExerciseFilter] = useState<string>("");

  async function loadExercises() {
    const ex = await db.sessionExercises.where("clientId").equals(clientId).toArray();
    setExercises(ex);
  }

  useEffect(() => {
    loadExercises();
  }, [clientId, sessions.length]);

  const sorted = [...sessions].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const attended = sorted.filter((s) => s.status === "attended").length;
  const counted = sorted.filter((s) => s.countsAgainstPackage).length;

  const exerciseNames = useMemo(() => {
    const names = new Set(exercises.map((e) => e.exerciseName));
    return Array.from(names).sort((a, b) => a.localeCompare(b, "hr"));
  }, [exercises]);

  const exerciseHistory = useMemo(() => {
    if (!exerciseFilter) return [];
    const bySession = new Map(sessions.map((s) => [s.id, s]));
    return exercises
      .filter((e) => e.exerciseName === exerciseFilter)
      .map((e) => ({ exercise: e, session: bySession.get(e.sessionId) }))
      .filter((x) => x.session)
      .sort((a, b) => (b.session!.date + b.session!.time).localeCompare(a.session!.date + a.session!.time));
  }, [exercises, exerciseFilter, sessions]);

  async function removeExercise(id: number) {
    await db.sessionExercises.delete(id);
    loadExercises();
  }

  async function addExercise(sessionId: number, entry: Omit<SessionExercise, "id" | "sessionId" | "clientId">) {
    await db.sessionExercises.add({ ...entry, sessionId, clientId });
    loadExercises();
  }

  return (
    <div>
      <div className="card">
        <div className="flex-between">
          <h3>Evidencija treninga</h3>
          <div className="text-muted" style={{ fontSize: "0.85rem" }}>
            Odrađeno: {attended} · Ide na paket: {counted}
          </div>
        </div>

        {sorted.length === 0 ? (
          <div className="empty-state">Još nema evidentiranih treninga.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Datum</th>
                <th>Vrijeme</th>
                <th>Status</th>
                <th>Ide na paket</th>
                <th>Vježbe</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => {
                const sessionExercises = exercises.filter((e) => e.sessionId === s.id);
                return (
                  <SessionRow
                    key={s.id}
                    session={s}
                    exercises={sessionExercises}
                    expanded={expanded === s.id}
                    onToggle={() => setExpanded(expanded === s.id ? null : (s.id as number))}
                    onRemoveExercise={removeExercise}
                    onAddExercise={(entry) => addExercise(s.id as number, entry)}
                    onRemoveSession={async () => {
                      await db.sessions.delete(s.id!);
                      onChange();
                    }}
                  />
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>Napredak po vježbi</h3>
        {exerciseNames.length === 0 ? (
          <div className="empty-state">Još nema unesenih vježbi. Dodajte ih uz odrađene treninge iznad.</div>
        ) : (
          <>
            <div className="form-row" style={{ maxWidth: 280 }}>
              <label>Vježba</label>
              <select value={exerciseFilter} onChange={(e) => setExerciseFilter(e.target.value)}>
                <option value="">Odaberi vježbu…</option>
                {exerciseNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            {exerciseFilter && (
              exerciseHistory.length === 0 ? (
                <div className="empty-state">Nema povijesti za ovu vježbu.</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Datum</th>
                      <th>Serije</th>
                      <th>Ponavljanja</th>
                      <th>Opterećenje</th>
                      <th>Trajanje</th>
                      <th>Napomena</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exerciseHistory.map(({ exercise, session }) => (
                      <tr key={exercise.id}>
                        <td>{formatDate(session!.date)}</td>
                        <td>{exercise.sets ?? "—"}</td>
                        <td>{exercise.reps ?? "—"}</td>
                        <td>{exercise.loadKg != null ? `${exercise.loadKg} kg` : "—"}</td>
                        <td>{exercise.durationMin != null ? `${exercise.durationMin} min` : "—"}</td>
                        <td className="text-muted">{exercise.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SessionRow({
  session,
  exercises,
  expanded,
  onToggle,
  onRemoveExercise,
  onAddExercise,
  onRemoveSession,
}: {
  session: SessionRecord;
  exercises: SessionExercise[];
  expanded: boolean;
  onToggle: () => void;
  onRemoveExercise: (id: number) => void;
  onAddExercise: (entry: Omit<SessionExercise, "id" | "sessionId" | "clientId">) => void;
  onRemoveSession: () => void;
}) {
  return (
    <>
      <tr>
        <td>{formatDate(session.date)}</td>
        <td>{session.time}</td>
        <td>
          <span className={"badge " + statusBadge(session.status)}>{STATUS_LABELS[session.status]}</span>
        </td>
        <td>{session.countsAgainstPackage ? "da" : "ne"}</td>
        <td>
          <button className="btn btn-sm" onClick={onToggle}>
            {exercises.length > 0 ? `${exercises.length} ${exercises.length === 1 ? "vježba" : "vježbi"}` : "+ dodaj"}
          </button>
        </td>
        <td>
          <button className="btn btn-sm btn-red" onClick={onRemoveSession}>Obriši</button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={6}>
            <ExercisePanel exercises={exercises} onRemove={onRemoveExercise} onAdd={onAddExercise} />
          </td>
        </tr>
      )}
    </>
  );
}

function ExercisePanel({
  exercises,
  onRemove,
  onAdd,
}: {
  exercises: SessionExercise[];
  onRemove: (id: number) => void;
  onAdd: (entry: Omit<SessionExercise, "id" | "sessionId" | "clientId">) => void;
}) {
  const [name, setName] = useState("");
  const [sets, setSets] = useState("");
  const [reps, setReps] = useState("");
  const [loadKg, setLoadKg] = useState("");
  const [durationMin, setDurationMin] = useState("");
  const [note, setNote] = useState("");

  function submit() {
    if (!name.trim()) return;
    onAdd({
      exerciseName: name.trim(),
      sets: sets ? Number(sets) : undefined,
      reps: reps ? Number(reps) : undefined,
      loadKg: loadKg ? Number(loadKg) : undefined,
      durationMin: durationMin ? Number(durationMin) : undefined,
      note: note || undefined,
    });
    setName(""); setSets(""); setReps(""); setLoadKg(""); setDurationMin(""); setNote("");
  }

  return (
    <div className="card card-sunken" style={{ margin: 0 }}>
      {exercises.length > 0 && (
        <table style={{ marginBottom: "0.75rem" }}>
          <thead>
            <tr><th>Vježba</th><th>Serije</th><th>Ponavljanja</th><th>Opterećenje</th><th>Trajanje</th><th></th></tr>
          </thead>
          <tbody>
            {exercises.map((e) => (
              <tr key={e.id}>
                <td>{e.exerciseName}</td>
                <td>{e.sets ?? "—"}</td>
                <td>{e.reps ?? "—"}</td>
                <td>{e.loadKg != null ? `${e.loadKg} kg` : "—"}</td>
                <td>{e.durationMin != null ? `${e.durationMin} min` : "—"}</td>
                <td><button className="btn btn-sm btn-red" onClick={() => onRemove(e.id!)}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="form-grid" style={{ gridTemplateColumns: "repeat(6, 1fr)" }}>
        <div className="form-row"><label>Vježba</label><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="npr. čučanj" /></div>
        <div className="form-row"><label>Serije</label><input type="number" value={sets} onChange={(e) => setSets(e.target.value)} /></div>
        <div className="form-row"><label>Ponavljanja</label><input type="number" value={reps} onChange={(e) => setReps(e.target.value)} /></div>
        <div className="form-row"><label>Opterećenje (kg)</label><input type="number" step="0.5" value={loadKg} onChange={(e) => setLoadKg(e.target.value)} /></div>
        <div className="form-row"><label>Trajanje (min)</label><input type="number" value={durationMin} onChange={(e) => setDurationMin(e.target.value)} /></div>
        <div className="form-row"><label>Napomena</label><input type="text" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      <button className="btn btn-primary btn-sm" onClick={submit} disabled={!name.trim()}>+ Dodaj vježbu</button>
    </div>
  );
}

function statusBadge(status: SessionRecord["status"]) {
  switch (status) {
    case "attended":
      return "badge-green";
    case "cancelled_ontime":
    case "cancelled_by_trainer":
      return "badge-gray";
    case "cancelled_late":
      return "badge-amber";
    case "no_show":
      return "badge-red";
  }
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}
