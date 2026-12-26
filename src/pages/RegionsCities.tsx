import React, { Fragment, useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";
import StatusBadge from "../components/StatusBadge";

type Position = { city: string; latitude: number; longitude: number };
type Region = {
  _id: string; province: string; cities: string[]; status: string; donorBase: number;
  /** Positions the team set itself; the other known ones come from the standard list. */
  positions?: Position[];
  /** city -> [latitude, longitude], for every city whose position is known. */
  cityCoords?: Record<string, number[]>;
};

/** "31.1234, 73.4567", as copied from Google Maps. */
const readPosition = (text: string) => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : null;
};

/** Where a city is on the map. The app's live location picks the nearest city by it. */
function CityPositions({ region, onSaved }: { region: Region; onSaved: () => void }) {
  const known = region.cityCoords ?? {};
  const missing = region.cities.filter((c) => !known[c]);
  const [city, setCity] = useState(missing[0] ?? "");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const own = region.positions ?? [];

  const save = async (positions: Position[]) => {
    setSaving(true);
    setError("");
    try {
      await adminApi.updateRegion(region._id, { positions });
      onSaved();
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Couldn't save the position. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const add = () => {
    const at = readPosition(text);
    if (!city) return setError("Choose a city.");
    if (!at) return setError("Enter latitude and longitude, for example 30.8788, 73.5986.");
    save([...own.filter((p) => p.city !== city), { city, ...at }]);
  };

  return (
    <div style={{ display: "grid", gap: 10, padding: "4px 0" }}>
      <div style={{ fontSize: 13 }}>
        {missing.length
          ? <><b>Without a position:</b> {missing.join(", ")}. People can choose these by hand, but live location never picks them.</>
          : "Every city has a position. You can correct one here."}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <select className="input" aria-label={`City of ${region.province}`} value={city} onChange={(e) => { setCity(e.target.value); setError(""); }} style={{ maxWidth: 220 }}>
          <option value="">Choose a city</option>
          {[...missing, ...region.cities.filter((c) => known[c])].map((c) => <option key={c} value={c}>{c}{known[c] ? "" : " (no position)"}</option>)}
        </select>
        <input className="input" aria-label="Latitude and longitude" placeholder={known[city] ? `${known[city][0]}, ${known[city][1]}` : "Latitude, longitude"} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} style={{ maxWidth: 240 }} />
        <button className="btn btn-primary" onClick={add} disabled={saving}>{saving ? "Saving…" : "Save position"}</button>
        {own.some((p) => p.city === city) && <button className="btn btn-ghost" disabled={saving} onClick={() => save(own.filter((p) => p.city !== city))}>Remove our position</button>}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>In Google Maps, right-click the city centre and click the numbers to copy them.</div>
      {error && <div role="alert" style={{ fontSize: 13, color: "var(--danger, #c0392b)" }}>{error}</div>}
    </div>
  );
}

export default function RegionsCities() {
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [province, setProvince] = useState("");
  const [cities, setCities] = useState("");
  const [placing, setPlacing] = useState<string | null>(null);

  const load = (quiet = false) => {
    if (!quiet) setLoading(true);
    adminApi.listRegions().then((res) => setRegions(res.data.regions)).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const addRegion = async () => {
    if (!province.trim()) return;
    await adminApi.createRegion({ province: province.trim(), cities: cities.split(",").map((c) => c.trim()).filter(Boolean), status: "active" });
    setProvince(""); setCities(""); setAdding(false);
    load();
  };

  const toggleStatus = async (r: Region) => {
    await adminApi.updateRegion(r._id, { status: r.status === "active" ? "coming_soon" : "active" });
    load();
  };

  const remove = async (r: Region) => {
    if (!window.confirm(`Remove ${r.province}? This removes it from the mobile app's guided search immediately.`)) return;
    await adminApi.deleteRegion(r._id);
    load();
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>Regions & Cities</h1>
        <button className="btn btn-primary" onClick={() => setAdding((a) => !a)}>{adding ? "Cancel" : "Add region"}</button>
      </div>

      {adding && (
        <div className="card" style={{ marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}>
          <input className="input" placeholder="Province name" value={province} onChange={(e) => setProvince(e.target.value)} style={{ maxWidth: 220 }} />
          <input className="input" placeholder="Cities, comma-separated" value={cities} onChange={(e) => setCities(e.target.value)} />
          <button className="btn btn-primary" onClick={addRegion}>Save</button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16, fontSize: 12, color: "var(--text-secondary)" }}>
        Powers the app's Province → City → Blood Group guided search. Adding a region here makes it
        immediately selectable in the mobile app — no app release required.
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        {loading ? (
          <div style={{ padding: 24 }}><PageLoading /></div>
        ) : (
          <table>
            <thead><tr><th>Province</th><th>Cities covered</th><th>Donor base</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {regions.map((r) => (
                <Fragment key={r._id}>
                <tr>
                  <td style={{ fontWeight: 700 }}>{r.province}</td>
                  <td>{r.cities.slice(0, 3).join(", ")}{r.cities.length > 3 ? ` +${r.cities.length - 3}` : ""}
                    {r.cityCoords && r.cities.some((c) => !r.cityCoords![c]) && (
                      <div style={{ fontSize: 12, color: "var(--warning, #9a6207)" }}>{r.cities.filter((c) => !r.cityCoords![c]).length} without a map position</div>
                    )}
                  </td>
                  <td>{(r.donorBase ?? 0).toLocaleString()} donors</td>
                  <td onClick={() => toggleStatus(r)} style={{ cursor: "pointer" }}><StatusBadge status={r.status} /></td>
                  <td>
                    {r.cityCoords && <button className="btn btn-ghost" aria-expanded={placing === r._id} onClick={() => setPlacing((id) => (id === r._id ? null : r._id))}>Map positions</button>}
                    <button className="btn btn-ghost" onClick={() => remove(r)}>Remove</button>
                  </td>
                </tr>
                {placing === r._id && <tr><td colSpan={5}><CityPositions key={JSON.stringify(r.positions)} region={r} onSaved={() => load(true)} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
