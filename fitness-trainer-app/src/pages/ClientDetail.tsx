import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { db, getSettings } from "../db";
import type { AppSettings, Client, Cycle, Measurement, Payment, SessionRecord } from "../types";
import { getActiveCycle, getCyclePaymentStatus, getCycleUsage } from "../utils/cycle";
import { getBaseline, getLatest } from "../utils/measurementStats";
import { GOAL_LABELS, MEASUREMENT_FIELDS } from "../types";
import ScheduleTab from "../components/ScheduleTab";
import TrainingsTab from "../components/TrainingsTab";
import PackagesTab from "../components/PackagesTab";
import ProgressTab from "../components/ProgressTab";
import ProfileEditForm from "../components/ProfileEditForm";
import AttendanceMeter from "../components/AttendanceMeter";

const TABS = ["profil", "raspored", "treninzi", "paketi", "napredak"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  profil: "Profil",
  raspored: "Raspored",
  treninzi: "Treninzi",
  paketi: "Paketi i uplate",
  napredak: "Mjere i fotografije",
};

export default function ClientDetail() {
  const { id } = useParams();
  const clientId = Number(id);
  const [client, setClient] = useState<Client | null>(null);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<Tab>("profil");
  const [editing, setEditing] = useState(false);

  async function load() {
    const [c, cy, pm, ss, ms, st] = await Promise.all([
      db.clients.get(clientId),
      db.cycles.where("clientId").equals(clientId).toArray(),
      db.payments.where("clientId").equals(clientId).toArray(),
      db.sessions.where("clientId").equals(clientId).toArray(),
      db.measurements.where("clientId").equals(clientId).toArray(),
      getSettings(),
    ]);
    setClient(c ?? null);
    setCycles(cy);
    setPayments(pm);
    setSessions(ss);
    setMeasurements(ms);
    setSettings(st);
  }

  useEffect(() => {
    load();
  }, [clientId]);

  if (!client || !settings) {
    return (
      <div>
        <Link to="/klijenti">← Natrag na klijente</Link>
        {!client && <div className="card empty-state">Klijent nije pronađen.</div>}
      </div>
    );
  }

  const activeCycle = getActiveCycle(client.id as number, cycles);
  const usage = activeCycle ? getCycleUsage(activeCycle, sessions) : null;
  const payStatus = activeCycle ? getCyclePaymentStatus(activeCycle, payments) : null;

  return (
    <div>
      <Link to="/klijenti" className="text-muted">← Natrag na klijente</Link>

      <div className="flex-between" style={{ marginTop: "0.5rem", marginBottom: "1rem" }}>
        <h1 style={{ marginBottom: 0 }}>{client.name}</h1>
        <div className="flex gap-2">
          {usage && (
            <span className={"badge " + (usage.remaining <= settings.packageEndingThreshold ? "badge-amber" : "badge-green")}>
              Preostalo: {usage.remaining}/{activeCycle!.sessionsTotal}
            </span>
          )}
          {payStatus && payStatus.owed > 0 && <span className="badge badge-red">Dug: {payStatus.owed.toFixed(2)} €</span>}
        </div>
      </div>

      <div className="card">
        {editing ? (
          <ProfileEditForm client={client} onDone={() => { setEditing(false); load(); }} />
        ) : (
          <div className="flex-between">
            <div style={{ fontSize: "0.9rem" }}>
              <div className="text-muted">
                {client.phone && <span>📞 {client.phone} &nbsp;</span>}
                {client.email && <span>✉️ {client.email}</span>}
                {!client.phone && !client.email && <span>Nema kontakt podataka.</span>}
              </div>
              <div style={{ marginTop: "0.3rem" }}>
                {client.goalType && <span className="badge badge-gray">{GOAL_LABELS[client.goalType]}</span>}{" "}
                {client.targetDate && <span className="text-muted">do {formatDate(client.targetDate)}</span>}
              </div>
              {client.goalNote && <div className="text-muted" style={{ marginTop: "0.2rem" }}>{client.goalNote}</div>}
            </div>
            <button className="btn btn-sm" onClick={() => setEditing(true)}>Uredi profil</button>
          </div>
        )}
      </div>

      <div className="tabs">
        {TABS.map((t) => (
          <a
            key={t}
            className={"tab" + (tab === t ? " active" : "")}
            onClick={(e) => { e.preventDefault(); setTab(t); }}
            href={`#${t}`}
          >
            {TAB_LABELS[t]}
          </a>
        ))}
      </div>

      {tab === "profil" && (
        <ProfileOverview
          client={client}
          activeCycle={activeCycle}
          usage={usage}
          payStatus={payStatus}
          sessions={sessions}
          measurements={measurements}
          settings={settings}
        />
      )}
      {tab === "raspored" && <ScheduleTab clientId={clientId} />}
      {tab === "treninzi" && <TrainingsTab clientId={clientId} sessions={sessions} onChange={load} />}
      {tab === "paketi" && <PackagesTab clientId={clientId} cycles={cycles} payments={payments} sessions={sessions} onChange={load} />}
      {tab === "napredak" && <ProgressTab clientId={clientId} />}
    </div>
  );
}

function ProfileOverview({
  client,
  activeCycle,
  usage,
  payStatus,
  sessions,
  measurements,
  settings,
}: {
  client: Client;
  activeCycle: Cycle | undefined;
  usage: { consumed: number; remaining: number } | null;
  payStatus: { paid: number; owed: number } | null;
  sessions: SessionRecord[];
  measurements: Measurement[];
  settings: AppSettings;
}) {
  const upcoming = sessions
    .filter((s) => s.date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];

  const scopedSessions = activeCycle ? sessions.filter((s) => s.cycleId === activeCycle.id) : sessions;
  const measurementTiles = MEASUREMENT_FIELDS.map((f) => {
    const explicitStart = f.key === "weightKg" ? client.startWeightKg : undefined;
    const baseline = getBaseline(measurements, f.key, explicitStart);
    const latest = getLatest(measurements, f.key);
    const target = client[f.targetKey] as number | undefined;
    return { f, baseline, latest, target };
  }).filter((t) => t.baseline != null || t.latest != null || t.target != null);

  return (
    <div>
      <div className="card">
        <h3>Cilj i mjere</h3>
        {(client.goalNote || client.targetDate) && (
          <p className="text-muted" style={{ marginTop: "0.3rem" }}>
            {client.goalNote}
            {client.targetDate ? `${client.goalNote ? " — " : ""}do ${formatDate(client.targetDate)}` : ""}
          </p>
        )}
        {measurementTiles.length === 0 ? (
          <div className="empty-state">Još nema unesenih mjera. Dodajte ih na kartici "Mjere i fotografije".</div>
        ) : (
          <div className="stat-grid">
            {measurementTiles.map(({ f, baseline, latest, target }) => {
              const value = latest ?? baseline;
              return (
                <div className="stat-tile" key={f.key as string}>
                  <div className="lbl">{f.label}</div>
                  <div className="num">{value != null ? `${value} ${f.unit}` : "—"}</div>
                  <div className="sub">
                    {baseline != null ? `početno ${baseline} ${f.unit}` : ""}
                    {target != null ? `${baseline != null ? " · " : ""}cilj ${target} ${f.unit}` : ""}
                  </div>
                  <TrendChip baseline={baseline} current={value} target={target} unit={f.unit} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Trenutno stanje paketa</h3>
        {!activeCycle ? (
          <div className="empty-state">
            Klijent još nema otvoren paket. Otvorite ga na kartici <strong>Paketi i uplate</strong>.
          </div>
        ) : (
          <div className="stat-grid">
            <Stat label="Aktivni paket" value={`${activeCycle.sessionsTotal} treninga`} />
            <Stat label="Odrađeno/potrošeno" value={`${usage?.consumed ?? 0}`} />
            <Stat label="Preostalo" value={`${usage?.remaining ?? 0}`} warn={(usage?.remaining ?? 0) <= settings.packageEndingThreshold} />
            <Stat label="Uplaćeno" value={`${(payStatus?.paid ?? 0).toFixed(2)} €`} />
            <Stat label="Dug" value={`${Math.max(0, payStatus?.owed ?? 0).toFixed(2)} €`} warn={(payStatus?.owed ?? 0) > 0} />
          </div>
        )}
        {upcoming && (
          <p style={{ marginTop: "1rem" }}>
            Sljedeći termin: <strong>{formatDate(upcoming.date)} u {upcoming.time}</strong>
          </p>
        )}
      </div>

      <AttendanceMeter sessions={scopedSessions} scopeLabel={activeCycle ? "aktivni paket" : undefined} />
    </div>
  );
}

function TrendChip({ baseline, current, target, unit }: { baseline?: number; current?: number; target?: number; unit: string }) {
  if (baseline == null || target == null || current == null || baseline === target) return null;
  const remaining = Math.abs(target - current);
  if (remaining < 0.05) return <span className="trend-chip ok">cilj dosegnut</span>;
  const movedToward = (target - baseline) * (current - baseline) >= 0;
  return (
    <span className={"trend-chip " + (movedToward ? "ok" : "bad")}>
      {movedToward ? `još ${Math.round(remaining * 10) / 10} ${unit} do cilja` : "udaljava se od cilja"}
    </span>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="stat-tile">
      <div className="lbl">{label}</div>
      <div className={"num" + (warn ? " warn" : "")}>{value}</div>
    </div>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}
