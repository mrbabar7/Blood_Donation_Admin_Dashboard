import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";
import StatusBadge from "../components/StatusBadge";

type Region = { _id: string; province: string; cities: string[]; status: string; donorBase: number };

export default function RegionsCities() {
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [province, setProvince] = useState("");
  const [cities, setCities] = useState("");

  const load = () => {
    setLoading(true);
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
                <tr key={r._id}>
                  <td style={{ fontWeight: 700 }}>{r.province}</td>
                  <td>{r.cities.slice(0, 3).join(", ")}{r.cities.length > 3 ? ` +${r.cities.length - 3}` : ""}</td>
                  <td>{(r.donorBase ?? 0).toLocaleString()} donors</td>
                  <td onClick={() => toggleStatus(r)} style={{ cursor: "pointer" }}><StatusBadge status={r.status} /></td>
                  <td><button className="btn btn-ghost" onClick={() => remove(r)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
