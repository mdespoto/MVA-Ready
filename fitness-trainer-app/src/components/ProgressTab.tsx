import { useEffect, useState } from "react";
import { db } from "../db";
import type { Measurement, Photo } from "../types";
import { isoDate } from "../utils/week";

export default function ProgressTab({ clientId }: { clientId: number }) {
  return (
    <div>
      <MeasurementsCard clientId={clientId} />
      <PhotosCard clientId={clientId} />
    </div>
  );
}

const MEASUREMENT_FIELDS: { key: keyof Measurement; label: string; unit: string }[] = [
  { key: "weightKg", label: "Težina", unit: "kg" },
  { key: "waistCm", label: "Struk", unit: "cm" },
  { key: "chestCm", label: "Grudi", unit: "cm" },
  { key: "hipsCm", label: "Bokovi", unit: "cm" },
  { key: "armCm", label: "Nadlaktica", unit: "cm" },
  { key: "thighCm", label: "Bedro", unit: "cm" },
  { key: "bodyFatPct", label: "% masti", unit: "%" },
];

function MeasurementsCard({ clientId }: { clientId: number }) {
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(isoDate(new Date()));
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");

  async function load() {
    const m = await db.measurements.where("clientId").equals(clientId).toArray();
    m.sort((a, b) => b.date.localeCompare(a.date));
    setMeasurements(m);
  }

  useEffect(() => {
    load();
  }, [clientId]);

  async function addMeasurement() {
    const entry: Measurement = { clientId, date, note };
    for (const f of MEASUREMENT_FIELDS) {
      const raw = values[f.key as string];
      if (raw) (entry as any)[f.key] = Number(raw);
    }
    await db.measurements.add(entry);
    setValues({});
    setNote("");
    setShowForm(false);
    load();
  }

  async function remove(m: Measurement) {
    await db.measurements.delete(m.id!);
    load();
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

      {measurements.length === 0 ? (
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
              {measurements.map((m) => (
                <tr key={m.id}>
                  <td>{formatDate(m.date)}</td>
                  {MEASUREMENT_FIELDS.map((f) => (
                    <td key={f.key as string}>{(m as any)[f.key] ?? "—"}</td>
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

  const compared = photos.filter((p) => compareIds.includes(p.id as number)).sort((a, b) => a.date.localeCompare(b.date));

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
