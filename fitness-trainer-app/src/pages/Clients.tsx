import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { db, getSettings } from "../db";
import type { AppSettings, Client, Cycle, Payment, SessionRecord } from "../types";
import { getActiveCycle, getCyclePaymentStatus, getCycleUsage } from "../utils/cycle";

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  async function load() {
    const [cl, cy, pm, ss, st] = await Promise.all([
      db.clients.orderBy("name").toArray(),
      db.cycles.toArray(),
      db.payments.toArray(),
      db.sessions.toArray(),
      getSettings(),
    ]);
    setClients(cl);
    setCycles(cy);
    setPayments(pm);
    setSessions(ss);
    setSettings(st);
  }

  useEffect(() => {
    load();
  }, []);

  async function addClient() {
    if (!name.trim()) return;
    await db.clients.add({ name: name.trim(), phone, email, active: true, createdAt: new Date().toISOString() });
    setName("");
    setPhone("");
    setEmail("");
    setShowForm(false);
    load();
  }

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: "1.25rem" }}>
        <h1>Klijenti</h1>
        <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Zatvori" : "+ Novi klijent"}
        </button>
      </div>

      {showForm && (
        <div className="card">
          <div className="form-grid">
            <div className="form-row">
              <label>Ime i prezime</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ana Anić" />
            </div>
            <div className="form-row">
              <label>Telefon</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="form-row">
              <label>E-mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <button className="btn btn-primary" onClick={addClient} disabled={!name.trim()}>
            Spremi klijenta
          </button>
        </div>
      )}

      <div className="card">
        {clients.length === 0 ? (
          <div className="empty-state">Još nema klijenata.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ime</th>
                <th>Telefon</th>
                <th>Preostalo treninga</th>
                <th>Dug</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => {
                const cycle = getActiveCycle(c.id as number, cycles);
                const usage = cycle ? getCycleUsage(cycle, sessions) : null;
                const pay = cycle ? getCyclePaymentStatus(cycle, payments) : null;
                const low = usage && settings && usage.remaining <= settings.packageEndingThreshold;
                return (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/klijenti/${c.id}`}>{c.name}</Link>
                    </td>
                    <td className="text-muted">{c.phone || "—"}</td>
                    <td>
                      {usage ? (
                        <span className={"badge " + (low ? "badge-amber" : "badge-green")}>{usage.remaining}</span>
                      ) : (
                        <span className="badge badge-gray">nema paket</span>
                      )}
                    </td>
                    <td>
                      {pay && pay.owed > 0 ? <span className="badge badge-red">{pay.owed.toFixed(2)} €</span> : "—"}
                    </td>
                    <td>
                      {c.active ? <span className="badge badge-green">aktivan</span> : <span className="badge badge-gray">neaktivan</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
