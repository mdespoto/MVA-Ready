import type { AppSettings, Cycle, Payment, SessionRecord, SessionStatus } from "../types";

export function computeCountsAgainstPackage(status: SessionStatus, settings: AppSettings): boolean {
  switch (status) {
    case "attended":
      return true;
    case "cancelled_ontime":
    case "cancelled_by_trainer":
      return false;
    case "cancelled_late":
      return settings.lateCancelConsumesSession;
    case "no_show":
      return settings.noShowConsumesSession;
  }
}

export function getActiveCycle(clientId: number, cycles: Cycle[]): Cycle | undefined {
  return cycles
    .filter((c) => c.clientId === clientId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || (b.id ?? 0) - (a.id ?? 0))[0];
}

export interface CycleUsage {
  consumed: number;
  remaining: number;
}

export function getCycleUsage(cycle: Cycle, sessions: SessionRecord[]): CycleUsage {
  const consumed = sessions.filter((s) => s.cycleId === cycle.id && s.countsAgainstPackage).length;
  return { consumed, remaining: cycle.sessionsTotal - consumed };
}

export interface CyclePaymentStatus {
  paid: number;
  owed: number;
}

export function getCyclePaymentStatus(cycle: Cycle, payments: Payment[]): CyclePaymentStatus {
  const paid = payments.filter((p) => p.cycleId === cycle.id).reduce((sum, p) => sum + p.amount, 0);
  return { paid, owed: cycle.price - paid };
}
