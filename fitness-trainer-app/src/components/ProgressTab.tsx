import { useEffect, useMemo, useState } from "react";
import { db } from "../db";
import type { Measurement, Photo } from "../types";
import { MEASUREMENT_FIELDS } from "../types";
import { isoDate } from "../utils/week";
import TrendChart from "./TrendChart";

export default function ProgressTab({ clientId }: { clientId: number }) {
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [targets, setTargets] = useState<Partial<Record<string, number>>>({});

  async function load() {
    const [m, client] = await Promise.all([db.measurements.where("clientId").equals(clientId).toArray(), db.clients.get(clientId)]);
    m.sort((a, b) => a.date.localeCompare(b.date));
    setMeasurements(m);
    const t: Partial<Record<string, number>> = {};
    if (client) MEASUREMENT_FIELDS.forEach((f) => { t[f.key as string] = client[f.targetKey] as number | undefined; });
    setTargets(t);
  }

  useEffect(() => {
    load();
  }, [clientId]);

  return (
    <div>
      <TrendCard measurements={measurements} targets={targets} />
      <MeasurementsCard clientId={clientId} measurements={measurements} onChange={load} />
      <PhotosCard clientId={clientId} />
    </div>
  );
}

function TrendCard({ measurements, targets }: { measurements: Measurement[]; targets: Partial<Record<string, number>> }) {
  const [metric, setMetric] = useState<string>("weightKg");

  const field = MEASUREMENT_FIELDS.find((f) => f.key === metric)!;
  const points = measurements.filter((m) => m[field.key] != null).map((m) => ({ x: new Date(m.date + "T00:00:00").getTime(), y: m[field.key] as number }));
  const target = targets[metric];

  return (
    <div className="card">
      <div className="chart-head">
        <h3>Analiza napretka</h3>
        <select value={metric} onChange={(e) => setMetric(e.target.value)} style={{ maxWidth: 200 }}>
          {MEASUREMENT_FIELDS.map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </select>
      </div>
      {points.length < 2 ? (
        <div className="empty-state">Potrebna su barem dva mjerenja za {field.label.toLowerCase()} da bi se prikazao trend.</div>
      ) : (
        <TrendChart
          series={[{ label: field.label, color: "var(--primary)", points }]}
          unit={field.unit}
          targetValue={target}
          formatX={(x) => formatDate(isoDate(new Date(x)))}
        />
      )}
    </div>
  );
}

function MeasurementsCard({
  clientId,
  measurements,
  onChange,
}: {
  clientId: number;
  measurements: Measurement[];
  onChange: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(isoDate(new Date()));
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const sorted = [...measurements].sort((a, b) => b.date.localeCompare(a.date));

  async function addMeasurement() {
    const entry: Measurement = { clientId, date, note };
    for (const f of MEASUREMENT_FIELDS) {
      const raw = values[f.key as string];
      if (raw) (entry as unknown as Record<string, unknown>)[f.key] = Number(raw);
    }
    await db.measurements.add(entry);
    setValues({});
    setNote("");
    setShowForm(false);
    onChange();
  }

  async function remove(m: Measurement) {
    await db.measurements.delete(m.id!);
    onChange();
  }

  return (
    <div className="card">
      <div className="flex-between">
        <h3>Mjere</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Zatvori" : "+ Novo mjerenje"}
        </button>
      </div>
      <p className="text-muted" style={{ marginTop: 0, fontSize: "0.85rem" }}>
        Novi unos ne briše stari — svako mjerenje ostaje u povijesti kako bi se vidjela promjena kroz vrijeme.
      </p>

      {showForm && (
        <div className="card card-sunken">
          <div className="form-row">
            <label>Datum</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 200 }} />
          </div>
          <div className="form-grid">
            {MEASUREMENT_FIELDS.map((f) => (
              <div className="form-row" key={f.key as string}>
                <label>
                  {f.label} ({f.unit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={values[f.key as string] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key as string]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div className="form-row">
            <label>Napomena</label>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button className="btn btn-primary" onClick={addMeasurement}>
            Spremi mjerenje
          </button>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="empty-state">Još nema unesenih mjerenja.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Datum</th>
                {MEASUREMENT_FIELDS.map((f) => (
                  <th key={f.key as string}>{f.label}</th>
                ))}
                <th>Napomena</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => (
                <tr key={m.id}>
                  <td>{formatDate(m.date)}</td>
                  {MEASUREMENT_FIELDS.map((f) => (
                    <td key={f.key as string}>{(m[f.key] as number | undefined) ?? "—"}</td>
                  ))}
                  <td className="text-muted">{m.note || "—"}</td>
                  <td>
                    <button className="btn btn-sm btn-red" onClick={() => remove(m)}>
                      Obriši
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PhotosCard({ clientId }: { clientId: number }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [date, setDate] = useState(isoDate(new Date()));
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  async function load() {
    const p = await db.photos.where("clientId").equals(clientId).toArray();
    p.sort((a, b) => b.date.localeCompare(a.date));
    setPhotos(p);
  }

  useEffect(() => {
    load();
  }, [clientId]);

  useEffect(() => {
    const next: Record<number, string> = {};
    for (const p of photos) {
      if (p.id != null) next[p.id] = URL.createObjectURL(p.blob);
    }
    setUrls(next);
    return () => {
      Object.values(next).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  async function upload() {
    if (!file) return;
    await db.photos.add({ clientId, date, note: note || undefined, blob: file });
    setFile(null);
    setNote("");
    load();
  }

  async function remove(id: number) {
    await db.photos.delete(id);
    setCompareIds((ids) => ids.filter((x) => x !== id));
    load();
  }

  function toggleCompare(id: number) {
    setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  const compared = useMemo(
    () => photos.filter((p) => compareIds.includes(p.id as number)).sort((a, b) => a.date.localeCompare(b.date)),
    [photos, compareIds]
  );

  return (
    <div className="card">
      <h3>Fotografije napretka</h3>
      <div className="card card-sunken">
        <div className="form-grid">
          <div className="form-row">
            <label>Datum</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Fotografija</label>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="form-row">
            <label>Napomena</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-primary" disabled={!file} onClick={upload}>
          + Dodaj fotografiju
        </button>
      </div>

      {photos.length === 0 ? (
        <div className="empty-state">Još nema fotografija.</div>
      ) : (
        <>
          <p className="text-muted" style={{ fontSize: "0.85rem" }}>
            Označite fotografije za usporedni prikaz jedne pored druge.
          </p>
          <div className="photo-grid" style={{ marginBottom: "1.25rem" }}>
            {photos.map((p) => (
              <div className="photo-card" key={p.id}>
                <img src={urls[p.id as number]} alt={`Fotografija ${p.date}`} />
                <div className="photo-meta flex-between">
                  <label className="checkbox-row" style={{ marginBottom: 0, fontSize: "0.78rem" }}>
                    <input type="checkbox" checked={compareIds.includes(p.id as number)} onChange={() => toggleCompare(p.id as number)} />
                    {formatDate(p.date)}
                  </label>
                  <button className="btn btn-sm btn-red" onClick={() => remove(p.id as number)}>✕</button>
                </div>
              </div>
            ))}
          </div>

          {compared.length > 0 && (
            <div>
              <h3 style={{ fontSize: "1rem" }}>Usporedba</h3>
              <div className="photo-compare">
                {compared.map((p) => (
                  <figure key={p.id}>
                    <img src={urls[p.id as number]} alt={`Usporedba ${p.date}`} />
                    <figcaption>
                      {formatDate(p.date)}
                      {p.note ? ` · ${p.note}` : ""}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}
