import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db } from "../db";
import type { Client, Cycle, Payment, SessionRecord } from "../types";
import { getCyclePaymentStatus, getCycleUsage } from "../utils/cycle";
import { isoDate } from "../utils/week";

export default function Finance() {
  const [clients, setClients] = useState<Client[]>([]);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [payFormCycle, setPayFormCycle] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    (async () => {
      const [cl, cy, pm, ss] = await Promise.all([
        db.clients.toArray(),
        db.cycles.toArray(),
        db.payments.toArray(),
        db.sessions.toArray(),
      ]);
      setClients(cl);
      setCycles(cy);
      setPayments(pm);
      setSessions(ss);
    })();
  }, [tick]);

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const filteredCycles = useMemo(() => {
    return cycles
      .filter((c) => (!from || c.startDate >= from) && (!to || c.startDate <= to))
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [cycles, from, to]);

  const totals = filteredCycles.reduce(
    (acc, c) => {
      const { paid, owed } = getCyclePaymentStatus(c, payments);
      acc.price += c.price;
      acc.paid += paid;
      acc.owed += Math.max(0, owed);
      return acc;
    },
    { price: 0, paid: 0, owed: 0 }
  );

  function refresh() {
    setTick((t) => t + 1);
  }

  return (
    <div>
      <h1 style={{ marginBottom: "1.25rem" }}>Financije</h1>

      <div className="card">
        <div className="form-grid" style={{ maxWidth: 420 }}>
          <div className="form-row">
            <label>Od datuma</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Do datuma</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-2" style={{ fontSize: "0.9rem" }}>
          <span className="badge badge-gray">Ukupno paketa: {totals.price.toFixed(2)} €</span>
          <span className="badge badge-green">Uplaćeno: {totals.paid.toFixed(2)} €</span>
          <span className={"badge " + (totals.owed > 0 ? "badge-amber" : "badge-green")}>Dug: {totals.owed.toFixed(2)} €</span>
        </div>
      </div>

      <div className="card">
        {filteredCycles.length === 0 ? (
          <div className="empty-state">Nema paketa u odabranom razdoblju.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Klijent</th>
                <th>Početak</th>
                <th>Paket</th>
                <th>Cijena</th>
                <th>Uplaćeno</th>
                <th>Dug</th>
                <th>Treninzi</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredCycles.map((c) => {
                const client = clientById.get(c.clientId);
                const { paid, owed } = getCyclePaymentStatus(c, payments);
                const usage = getCycleUsage(c, sessions);
                const statusLabel = owed <= 0 ? "plaćeno" : paid > 0 ? "djelomično" : "nije plaćeno";
                const statusCls = owed <= 0 ? "badge-green" : paid > 0 ? "badge-amber" : "badge-red";
                return (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/klijenti/${c.clientId}`}>{client?.name ?? "?"}</Link>
                    </td>
                    <td className="text-muted">{formatDate(c.startDate)}</td>
                    <td>{c.sessionsTotal} treninga</td>
                    <td>{c.price.toFixed(2)} €</td>
                    <td>{paid.toFixed(2)} €</td>
                    <td>{owed > 0 ? `${owed.toFixed(2)} €` : "—"}</td>
                    <td>{usage.remaining}/{c.sessionsTotal}</td>
                    <td>
                      <span className={"badge " + statusCls}>{statusLabel}</span>
                    </td>
                    <td>
                      {payFormCycle === c.id ? (
                        <InlinePaymentForm
                          onCancel={() => setPayFormCycle(null)}
                          onSubmit={async (amount, date) => {
                            await db.payments.add({ cycleId: c.id as number, clientId: c.clientId, date, amount });
                            setPayFormCycle(null);
                            refresh();
                          }}
                        />
                      ) : (
                        <button className="btn btn-sm" onClick={() => setPayFormCycle(c.id as number)}>
                          + Uplata
                        </button>
                      )}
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

function InlinePaymentForm({ onSubmit, onCancel }: { onSubmit: (amount: number, date: string) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(isoDate(new Date()));
  return (
    <div className="flex gap-2" style={{ alignItems: "center" }}>
      <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 90 }} placeholder="€" />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 150 }} />
      <button className="btn btn-sm btn-primary" disabled={!amount} onClick={() => onSubmit(Number(amount), date)}>
        OK
      </button>
      <button className="btn btn-sm" onClick={onCancel}>
        ✕
      </button>
    </div>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}
