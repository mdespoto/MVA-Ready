import { useState } from "react";
import { db } from "../db";
import type { Cycle, Payment, SessionRecord } from "../types";
import { getCyclePaymentStatus, getCycleUsage } from "../utils/cycle";
import { isoDate } from "../utils/week";
import TrendChart from "./TrendChart";

export default function PackagesTab({
  clientId,
  cycles,
  payments,
  sessions,
  onChange,
}: {
  clientId: number;
  cycles: Cycle[];
  payments: Payment[];
  sessions: SessionRecord[];
  onChange: () => void;
}) {
  const [showNewCycle, setShowNewCycle] = useState(false);
  const [payFormCycle, setPayFormCycle] = useState<number | null>(null);

  const sorted = [...cycles].sort((a, b) => b.startDate.localeCompare(a.startDate) || (b.id ?? 0) - (a.id ?? 0));

  async function addCycle(startDate: string, sessionsTotal: number, price: number, note: string) {
    await db.cycles.add({ clientId, startDate, sessionsTotal, price, note: note || undefined });
    setShowNewCycle(false);
    onChange();
  }

  async function addPayment(cycleId: number, amount: number, date: string) {
    await db.payments.add({ cycleId, clientId, date, amount });
    setPayFormCycle(null);
    onChange();
  }

  async function removeCycle(id: number) {
    await db.cycles.delete(id);
    await db.payments.where("cycleId").equals(id).delete();
    onChange();
  }

  return (
    <div>
      <FinanceTrendCard cycles={cycles} payments={payments} />
      <div className="card">
      <div className="flex-between">
        <h3>Paketi (ciklusi)</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setShowNewCycle((s) => !s)}>
          {showNewCycle ? "Zatvori" : "+ Novi ciklus"}
        </button>
      </div>

      {showNewCycle && <NewCycleForm onSubmit={addCycle} onCancel={() => setShowNewCycle(false)} />}

      {sorted.length === 0 ? (
        <div className="empty-state">Klijent još nema paket. Otvorite prvi ciklus.</div>
      ) : (
        sorted.map((cycle, i) => {
          const usage = getCycleUsage(cycle, sessions);
          const { paid, owed } = getCyclePaymentStatus(cycle, payments);
          const cyclePayments = payments.filter((p) => p.cycleId === cycle.id).sort((a, b) => b.date.localeCompare(a.date));
          const isActive = i === 0;
          return (
            <div key={cycle.id} className="card card-sunken" style={{ marginBottom: "0.9rem" }}>
              <div className="flex-between">
                <div>
                  <strong>{formatDate(cycle.startDate)}</strong> · {cycle.sessionsTotal} treninga · {cycle.price.toFixed(2)} €
                  {isActive && <span className="badge badge-green" style={{ marginLeft: "0.5rem" }}>aktivan</span>}
                </div>
                <button className="btn btn-sm btn-red" onClick={() => removeCycle(cycle.id!)}>Obriši ciklus</button>
              </div>
              {cycle.note && <div className="text-muted" style={{ fontSize: "0.85rem", marginTop: "0.2rem" }}>{cycle.note}</div>}

              <div className="flex gap-2" style={{ margin: "0.6rem 0" }}>
                <span className="badge badge-gray">Potrošeno: {usage.consumed}</span>
                <span className={"badge " + (usage.remaining <= 0 ? "badge-amber" : "badge-green")}>Preostalo: {usage.remaining}</span>
                <span className="badge badge-gray">Uplaćeno: {paid.toFixed(2)} €</span>
                <span className={"badge " + (owed > 0 ? "badge-red" : "badge-green")}>{owed > 0 ? `Dug: ${owed.toFixed(2)} €` : "Plaćeno u cijelosti"}</span>
              </div>

              {cyclePayments.length > 0 && (
                <table style={{ marginBottom: "0.5rem" }}>
                  <thead><tr><th>Datum uplate</th><th>Iznos</th></tr></thead>
                  <tbody>
                    {cyclePayments.map((p) => (
                      <tr key={p.id}><td>{formatDate(p.date)}</td><td>{p.amount.toFixed(2)} €</td></tr>
                    ))}
                  </tbody>
                </table>
              )}

              {payFormCycle === cycle.id ? (
                <InlinePaymentForm onCancel={() => setPayFormCycle(null)} onSubmit={(amount, date) => addPayment(cycle.id as number, amount, date)} />
              ) : (
                <button className="btn btn-sm" onClick={() => setPayFormCycle(cycle.id as number)}>+ Uplata</button>
              )}
            </div>
          );
        })
      )}
      </div>
    </div>
  );
}

function NewCycleForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (startDate: string, sessionsTotal: number, price: number, note: string) => void;
  onCancel: () => void;
}) {
  const [startDate, setStartDate] = useState(isoDate(new Date()));
  const [sessionsTotal, setSessionsTotal] = useState(8);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");

  return (
    <div className="card card-sunken">
      <div className="form-grid">
        <div className="form-row">
          <label>Datum početka</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Broj treninga</label>
          <select value={sessionsTotal} onChange={(e) => setSessionsTotal(Number(e.target.value))}>
            <option value={8}>8</option>
            <option value={12}>12</option>
            <option value={4}>4</option>
            <option value={1}>1 (pojedinačno)</option>
          </select>
        </div>
        <div className="form-row">
          <label>Cijena (€)</label>
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Napomena</label>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={!price} onClick={() => onSubmit(startDate, sessionsTotal, Number(price), note)}>
        Otvori ciklus
      </button>{" "}
      <button className="btn" onClick={onCancel}>Odustani</button>
    </div>
  );
}

function InlinePaymentForm({ onSubmit, onCancel }: { onSubmit: (amount: number, date: string) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(isoDate(new Date()));
  return (
    <div className="flex gap-2" style={{ alignItems: "center", marginTop: "0.4rem" }}>
      <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 100 }} placeholder="€" />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 160 }} />
      <button className="btn btn-sm btn-primary" disabled={!amount} onClick={() => onSubmit(Number(amount), date)}>Spremi</button>
      <button className="btn btn-sm" onClick={onCancel}>Odustani</button>
    </div>
  );
}

function FinanceTrendCard({ cycles, payments }: { cycles: Cycle[]; payments: Payment[] }) {
  if (cycles.length + payments.length < 2) return null;

  const dates = Array.from(new Set([...cycles.map((c) => c.startDate), ...payments.map((p) => p.date)])).sort();
  const sortedCycles = [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const sortedPayments = [...payments].sort((a, b) => a.date.localeCompare(b.date));

  const billedPoints: { x: number; y: number }[] = [];
  const paidPoints: { x: number; y: number }[] = [];
  let billed = 0;
  let paid = 0;
  let ci = 0;
  let pi = 0;
  for (const date of dates) {
    while (ci < sortedCycles.length && sortedCycles[ci].startDate <= date) {
      billed += sortedCycles[ci].price;
      ci++;
    }
    while (pi < sortedPayments.length && sortedPayments[pi].date <= date) {
      paid += sortedPayments[pi].amount;
      pi++;
    }
    const x = new Date(date + "T00:00:00").getTime();
    billedPoints.push({ x, y: Math.round(billed * 100) / 100 });
    paidPoints.push({ x, y: Math.round(paid * 100) / 100 });
  }

  return (
    <div className="card">
      <h3>Financije kroz vrijeme</h3>
      <p className="text-muted" style={{ marginTop: 0, fontSize: "0.85rem" }}>
        Kumulativno naplaćeno (cijena paketa) naspram stvarno uplaćenog, od prvog ciklusa do danas.
      </p>
      <TrendChart
        series={[
          { label: "Naplaćeno", color: "var(--text-faint)", points: billedPoints, area: true },
          { label: "Uplaćeno", color: "var(--primary)", points: paidPoints },
        ]}
        unit="€"
        formatX={(x) => formatDate(isoDate(new Date(x)))}
        formatY={(y) => y.toFixed(0)}
      />
    </div>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}
