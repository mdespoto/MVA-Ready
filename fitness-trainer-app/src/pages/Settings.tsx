import { useEffect, useState } from "react";
import { getSettings, saveSettings } from "../db";
import type { AppSettings } from "../types";
import { DEFAULT_SETTINGS } from "../types";

export default function Settings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  async function save() {
    await saveSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <div>
      <h1 style={{ marginBottom: "1.25rem" }}>Postavke</h1>

      <div className="card">
        <h3>Pravilo otkazivanja</h3>
        <p className="text-muted" style={{ marginTop: 0 }}>
          Određuje troši li se trening iz paketa kod kasnog otkazivanja ili nedolaska. Otkazivanje na vrijeme i
          otkazivanje od strane trenera nikad ne troše trening.
        </p>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.lateCancelConsumesSession}
            onChange={(e) => setSettings((s) => ({ ...s, lateCancelConsumesSession: e.target.checked }))}
          />
          Kasno otkazivanje troši trening iz paketa
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.noShowConsumesSession}
            onChange={(e) => setSettings((s) => ({ ...s, noShowConsumesSession: e.target.checked }))}
          />
          Nedolazak (bez otkazivanja) troši trening iz paketa
        </label>
      </div>

      <div className="card">
        <h3>Podsjetnik za obnovu paketa</h3>
        <p className="text-muted" style={{ marginTop: 0 }}>
          Klijent se prikazuje na početnoj stranici kao "paket pri kraju" kad mu preostane ovoliko ili manje treninga.
        </p>
        <div className="form-row" style={{ maxWidth: 160 }}>
          <label>Broj preostalih treninga</label>
          <input
            type="number"
            min={0}
            value={settings.packageEndingThreshold}
            onChange={(e) => setSettings((s) => ({ ...s, packageEndingThreshold: Number(e.target.value) || 0 }))}
          />
        </div>
      </div>

      <button className="btn btn-primary" onClick={save}>
        {saved ? "Spremljeno ✓" : "Spremi postavke"}
      </button>
    </div>
  );
}
