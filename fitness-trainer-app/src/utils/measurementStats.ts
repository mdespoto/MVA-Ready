import type { Measurement } from "../types";

export function measurementSeries(measurements: Measurement[], key: keyof Measurement) {
  return measurements.filter((m) => m[key] != null).sort((a, b) => a.date.localeCompare(b.date));
}

export function getBaseline(measurements: Measurement[], key: keyof Measurement, explicitStart?: number) {
  if (explicitStart != null) return explicitStart;
  const s = measurementSeries(measurements, key);
  return s.length ? (s[0][key] as number) : undefined;
}

export function getLatest(measurements: Measurement[], key: keyof Measurement) {
  const s = measurementSeries(measurements, key);
  return s.length ? (s[s.length - 1][key] as number) : undefined;
}
