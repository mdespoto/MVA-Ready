import type { SessionRecord, SessionStatus } from "../types";
import { STATUS_LABELS } from "../types";

const STATUS_ORDER: SessionStatus[] = ["attended", "cancelled_ontime", "cancelled_late", "no_show", "cancelled_by_trainer"];
const BAR_COLOR: Record<SessionStatus, string> = {
  attended: "var(--green)",
  cancelled_ontime: "var(--text-faint)",
  cancelled_by_trainer: "var(--text-faint)",
  cancelled_late: "var(--amber)",
  no_show: "var(--red)",
};

export default function AttendanceMeter({ sessions, scopeLabel }: { sessions: SessionRecord[]; scopeLabel?: string }) {
  if (sessions.length === 0) return null;
  const total = sessions.length;

  return (
    <div className="card">
      <h3>Pregled dolazaka{scopeLabel ? ` (${scopeLabel})` : ""}</h3>
      <div className="meter-list">
        {STATUS_ORDER.map((s) => {
          const n = sessions.filter((x) => x.status === s).length;
          if (n === 0) return null;
          const pct = Math.round((n / total) * 100);
          return (
            <div className="meter-row" key={s}>
              <span>{STATUS_LABELS[s]}</span>
              <div className="meter-track">
                <div className="meter-fill" style={{ width: `${pct}%`, background: BAR_COLOR[s] }} />
              </div>
              <span className="meter-count">{n}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
