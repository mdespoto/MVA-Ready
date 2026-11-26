import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db, getSettings } from "../db";
import type { AppSettings, Client, Cycle, Payment, ScheduleSlot, SessionRecord, SessionStatus } from "../types";
import { STATUS_LABELS, WEEKDAY_LABELS } from "../types";
import { addDays, format } from "date-fns";
import { getWeekDates, getWeekStart, isoDate, isPast, isToday } from "../utils/week";
import { computeCountsAgainstPackage, getActiveCycle, getCyclePaymentStatus, getCycleUsage } from "../utils/cycle";

interface PlannedItem {
  clientId: number;
  time: string;
  slotId: number;
  iso: string;
  record?: SessionRecord;
}

const STATUS_BUTTONS: { status: SessionStatus; label: string; cls: string }[] = [
  { status: "attended", label: "Odrađano", cls: "btn-green" },
  { status: "cancelled_ontime", label: "Otkazano na vrijeme", cls: "btn-gray" },
  { status: "cancelled_late", label: "Otkazano kasno", cls: "btn-amber" },
  { status: "no_show", label: "Nije se pojavio/la", cls: "btn-red" },
  { status: "cancelled_by_trainer", label: "Otkazao trener", cls: "btn-gray" },
];

export default function Dashboard() {
  const [anchor, setAnchor] = useState(() => new Date());
  const [clients, setClients] = useState<Client[]>([]);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [addFormDay, setAddFormDay] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const weekStart = useMemo(() => getWeekStart(anchor), [anchor]);
  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const weekEndIso = isoDate(addDays(weekStart, 6));
  const weekStartIso = isoDate(weekStart);

  useEffect(() => {
    (async () => {
      const [cl, sl, cy, pm, st] = await Promise.all([
        db.clients.toArray(),
        db.scheduleSlots.toArray(),
        db.cycles.toArray(),
        db.payments.toArray(),
        getSettings(),
      ]);
      setClients(cl);
      setSlots(sl);
      setCycles(cy);
      setPayments(pm);
      setSettings(st);
    })();
  }, [refreshTick]);

  useEffect(() => {
    db.sessions.toArray().then(setSessions);
  }, [refreshTick]);

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const weekSessions = useMemo(
    () => sessions.filter((s) => s.date >= weekStartIso && s.date <= weekEndIso),
    [sessions, weekStartIso, weekEndIso]
  );

  function refresh() {
    setRefreshTick((t) => t + 1);
  }

  function plannedForDay(iso: string, weekday: number): PlannedItem[] {
    const daySlots = slots.filter((s) => s.active && s.weekday === weekday);
    return daySlots
      .map((slot) => {
        const record = weekSessions.find((s) => s.clientId === slot.clientId && s.date === iso && s.slotId === slot.id);
        return { clientId: slot.clientId, time: slot.time, slotId: slot.id as number, iso, record };
      })
      .sort((a, b) => a.time.localeCompare(b.time));
  }

  function extraForDay(iso: string): SessionRecord[] {
    return weekSessions.filter((s) => s.date === iso && !s.slotId);
  }

  async function markStatus(item: PlannedItem, status: SessionStatus) {
    if (!settings) return;
    const countsAgainstPackage = computeCountsAgainstPackage(status, settings);
    const activeCycle = getActiveCycle(item.clientId, cycles);
    if (item.record?.id) {
      await db.sessions.update(item.record.id, { status, countsAgainstPackage, cycleId: activeCycle?.id });
    } else {
      await db.sessions.add({
        clientId: item.clientId,
        date: item.iso,
        time: item.time,
        status,
        countsAgainstPackage,
        slotId: item.slotId,
        cycleId: activeCycle?.id,
      });
    }
    refresh();
  }

  async function markExtraStatus(record: SessionRecord, status: SessionStatus) {
    if (!settings) return;
    const countsAgainstPackage = computeCountsAgainstPackage(status, settings);
    await db.sessions.update(record.id!, { status, countsAgainstPackage });
    refresh();
  }

  async function unmark(record: SessionRecord) {
    await db.sessions.delete(record.id!);
    refresh();
  }

  async function addExtraSession(iso: string, clientId: number, time: string) {
    const activeCycle = getActiveCycle(clientId, cycles);
    await db.sessions.add({
      clientId,
      date: iso,
      time,
      status: "attended",
      countsAgainstPackage: true,
      cycleId: activeCycle?.id,
    });
    setAddFormDay(null);
    refresh();
  }

  const attentionNeeded = useMemo(() => {
    if (!settings) return { unmarked: 0, packageEnding: [] as { client: Client; remaining: number }[], debts: [] as { client: Client; owed: number }[] };

    // count past-due unmarked sessions within the last 14 days across all weekly slots
    let unmarked = 0;
    for (let i = 0; i < 14; i++) {
      const d = addDays(new Date(), -i);
      const iso = isoDate(d);
      const weekday = ((d.getDay() + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      const daySlots = slots.filter((s) => s.active && s.weekday === weekday);
      for (const slot of daySlots) {
        const has = sessions.some((s) => s.clientId === slot.clientId && s.date === iso && s.slotId === slot.id);
        if (!has && isPast(iso, slot.time)) unmarked++;
      }
    }

    const packageEnding: { client: Client; remaining: number }[] = [];
    const debts: { client: Client; owed: number }[] = [];
    for (const client of clients.filter((c) => c.active)) {
      const cycle = getActiveCycle(client.id as number, cycles);
      if (!cycle) continue;
      const usage = getCycleUsage(cycle, sessions);
      if (usage.remaining <= settings.packageEndingThreshold) {
        packageEnding.push({ client, remaining: usage.remaining });
      }
      const { owed } = getCyclePaymentStatus(cycle, payments);
      if (owed > 0) debts.push({ client, owed });
    }

    return { unmarked, packageEnding, debts };
  }, [settings, slots, sessions, clients, cycles, payments]);

  const kpis = useMemo(() => {
    const activeClients = clients.filter((c) => c.active).length;
    const todayIso = isoDate(new Date());
    const sessionsToday = sessions.filter((s) => s.date === todayIso).length;
    const monthPrefix = todayIso.slice(0, 7);
    const revenueThisMonth = payments.filter((p) => p.date.slice(0, 7) === monthPrefix).reduce((sum, p) => sum + p.amount, 0);
    const totalDebt = clients.reduce((sum, c) => {
      const cycle = getActiveCycle(c.id as number, cycles);
      if (!cycle) return sum;
      const { owed } = getCyclePaymentStatus(cycle, payments);
      return sum + Math.max(0, owed);
    }, 0);
    return { activeClients, sessionsToday, revenueThisMonth, totalDebt };
  }, [clients, sessions, payments, cycles]);

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: "1.25rem" }}>
        <h1>Danas i ovaj tjedan</h1>
        <div className="flex gap-2">
          <button className="btn btn-sm" onClick={() => setAnchor(addDays(weekStart, -7))}>← Prošli tjedan</button>
          <button className="btn btn-sm" onClick={() => setAnchor(new Date())}>Danas</button>
          <button className="btn btn-sm" onClick={() => setAnchor(addDays(weekStart, 7))}>Sljedeći tjedan →</button>
        </div>
      </div>

      <div className="kpi-row">
        <div className="kpi-card">
          <div className="kpi-label">Aktivni klijenti</div>
          <div className="kpi-value">{kpis.activeClients}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Treninzi danas</div>
          <div className="kpi-value">{kpis.sessionsToday}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Prihod ovaj mjesec</div>
          <div className="kpi-value">{kpis.revenueThisMonth.toFixed(0)} €</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Ukupni dug</div>
          <div className={"kpi-value" + (kpis.totalDebt > 0 ? " warn" : "")}>{kpis.totalDebt.toFixed(0)} €</div>
        </div>
      </div>

      {(attentionNeeded.unmarked > 0 || attentionNeeded.packageEnding.length > 0 || attentionNeeded.debts.length > 0) && (
        <div className="banner">
          <h3>⚠️ Zahtijeva pažnju</h3>
          <div style={{ fontSize: "0.9rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {attentionNeeded.unmarked > 0 && (
              <div>
                <strong>{attentionNeeded.unmarked}</strong> {attentionNeeded.unmarked === 1 ? "termin" : "termina"} u zadnja 2 tjedna još nije označeno (odrađeno/otkazano).
              </div>
            )}
            {attentionNeeded.packageEnding.length > 0 && (
              <div>
                Paket pri kraju:{" "}
                {attentionNeeded.packageEnding.map(({ client, remaining }, i) => (
                  <span key={client.id}>
                    <Link to={`/klijenti/${client.id}`} className="badge badge-amber">
                      {client.name}: {remaining <= 0 ? "iskorišteno" : `još ${remaining}`}
                    </Link>
                    {i < attentionNeeded.packageEnding.length - 1 ? " " : ""}
                  </span>
                ))}
              </div>
            )}
            {attentionNeeded.debts.length > 0 && (
              <div>
                Nepodmirene uplate:{" "}
                {attentionNeeded.debts.map(({ client, owed }, i) => (
                  <span key={client.id}>
                    <Link to={`/klijenti/${client.id}`} className="badge badge-red">
                      {client.name}: {owed.toFixed(2)} €
                    </Link>
                    {i < attentionNeeded.debts.length - 1 ? " " : ""}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {clients.length === 0 ? (
        <div className="card empty-state">
          Nema klijenata. <Link to="/klijenti">Dodaj prvog klijenta</Link> pa mu postavi tjedni raspored i paket.
        </div>
      ) : (
        <div className="week-grid">
          {weekDates.map(({ date, weekday, iso }) => {
            const planned = plannedForDay(iso, weekday);
            const extra = extraForDay(iso);
            return (
              <div className={"day-col" + (isToday(iso) ? " today" : "")} key={iso}>
                <div className="day-header">
                  <span>{WEEKDAY_LABELS[weekday].slice(0, 3)}</span>
                  <span className="date-num">{format(date, "d.M.")}</span>
                </div>

                {planned.length === 0 && extra.length === 0 && (
                  <div className="text-muted" style={{ fontSize: "0.78rem" }}>—</div>
                )}

                {planned.map((item) => {
                  const client = clientById.get(item.clientId);
                  return (
                    <div className="session-item" key={item.slotId + item.iso}>
                      <div>
                        <span className="time">{item.time}</span> · {client?.name ?? "?"}
                      </div>
                      {item.record ? (
                        <div style={{ marginTop: "0.25rem" }}>
                          <span className={"badge " + statusBadgeClass(item.record.status)}>
                            {STATUS_LABELS[item.record.status]}
                          </span>{" "}
                          <button className="btn btn-sm" style={{ marginLeft: "0.25rem" }} onClick={() => unmark(item.record!)}>
                            poništi
                          </button>
                        </div>
                      ) : (
                        <div className="session-actions">
                          {STATUS_BUTTONS.map((b) => (
                            <button key={b.status} className={"btn btn-sm " + b.cls} onClick={() => markStatus(item, b.status)}>
                              {b.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {!item.record && isPast(iso, item.time) && (
                        <div className="text-muted" style={{ fontSize: "0.72rem", marginTop: "0.2rem" }}>
                          nije označeno
                        </div>
                      )}
                    </div>
                  );
                })}

                {extra.map((record) => {
                  const client = clientById.get(record.clientId);
                  return (
                    <div className="session-item" key={"extra-" + record.id}>
                      <div>
                        <span className="time">{record.time}</span> · {client?.name ?? "?"} <span className="text-muted">(izvanredno)</span>
                      </div>
                      <div style={{ marginTop: "0.25rem" }}>
                        <span className={"badge " + statusBadgeClass(record.status)}>{STATUS_LABELS[record.status]}</span>{" "}
                        <button className="btn btn-sm" style={{ marginLeft: "0.25rem" }} onClick={() => unmark(record)}>
                          obriši
                        </button>
                      </div>
                      <div className="session-actions">
                        {STATUS_BUTTONS.filter((b) => b.status !== record.status).map((b) => (
                          <button key={b.status} className={"btn btn-sm " + b.cls} onClick={() => markExtraStatus(record, b.status)}>
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {addFormDay === iso ? (
                  <AddExtraForm clients={clients} onCancel={() => setAddFormDay(null)} onSubmit={(clientId, time) => addExtraSession(iso, clientId, time)} />
                ) : (
                  <button className="btn btn-sm btn-gray" onClick={() => setAddFormDay(iso)} style={{ width: "100%", marginTop: "0.25rem" }}>
                    + izvanredni termin
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function statusBadgeClass(status: SessionStatus): string {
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

function AddExtraForm({
  clients,
  onSubmit,
  onCancel,
}: {
  clients: Client[];
  onSubmit: (clientId: number, time: string) => void;
  onCancel: () => void;
}) {
  const [clientId, setClientId] = useState<number | "">("");
  const [time, setTime] = useState("18:00");
  return (
    <div style={{ marginTop: "0.4rem" }}>
      <select value={clientId} onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : "")} style={{ marginBottom: "0.3rem" }}>
        <option value="">Klijent…</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ marginBottom: "0.3rem" }} />
      <div className="flex gap-2">
        <button
          className="btn btn-sm btn-primary"
          disabled={!clientId}
          onClick={() => clientId && onSubmit(clientId, time)}
        >
          Dodaj
        </button>
        <button className="btn btn-sm" onClick={onCancel}>
          Odustani
        </button>
      </div>
    </div>
  );
}
