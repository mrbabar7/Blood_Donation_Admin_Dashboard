import React from "react";
import { useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Skeleton, Stat, useLoad } from "../ui/kit";
import Icon from "../ui/Icon";
import { fmtNum, timeAgo } from "../ui/format";

const KIND_ICON: Record<string, string> = { review: "star", hero: "heart", org: "building" };
const ORG_LABEL: Record<string, string> = { hospitals: "Hospitals", bloodbanks: "Blood banks", ambulances: "Ambulances" };
const ORG_PAGE: Record<string, string> = { hospitals: "/hospital-services", bloodbanks: "/blood-banks", ambulances: "/ambulance-services" };

// The "people and trust" side of the platform in one place: members, reviews, Our Heroes and
// organisation registrations, with shortcuts to act on each.
export default function Community() {
  const navigate = useNavigate();
  const load = useLoad<any>(() => adminApi.communityOverview().then((r) => r.data.overview), []);
  useLiveRefresh(["reviews", "heroes", "verification", "users", "donors"], load.reload, { debounceMs: 1500 });
  const o = load.data;

  if (load.loading && !o) return <div><PageHeader title="Community" subtitle="Members, reviews, heroes and organisations at a glance." /><div className="grid" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={92} r={14} />)}</div></div>;
  if (!o) return <div><PageHeader title="Community" /><div className="card"><Empty icon="alert" title="Couldn't load the community overview" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div></div>;

  const maxWeek = Math.max(1, ...o.members.weekly.map((w: any) => w.count));
  const orgs = Object.entries(o.organisations) as [string, { total: number; pending: number; verified: number }][];
  const pendingOrgs = orgs.reduce((a, [, v]) => a + v.pending, 0);
  const cats = Object.entries(o.heroes.categories) as [string, number][];

  return (
    <div>
      <PageHeader title="Community" subtitle="Members, reviews, Our Heroes and organisation registrations at a glance — updates live as things happen."
        actions={<><button className="btn btn-outline" onClick={() => navigate("/content?tab=heroes")}><Icon name="plus" size={15} />Add hero</button><button className="btn btn-primary" onClick={() => navigate("/content?tab=reviews")}><Icon name="star" size={15} />Review queue</button></>} />

      {(!o.controls.reviewsEnabled || !o.controls.heroesEnabled) && (
        <div className="card row" style={{ marginBottom: 14, gap: 10, background: "color-mix(in srgb, var(--amber) 12%, transparent)" }}>
          <Icon name="alert" size={16} />
          <span style={{ flex: 1, fontSize: 13.5 }}>{!o.controls.reviewsEnabled && "New reviews are switched off. "}{!o.controls.heroesEnabled && "Our Heroes is hidden from the app. "}</span>
          <button className="btn btn-outline btn-sm" onClick={() => navigate("/app-control?tab=community")}>Change</button>
        </div>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 14 }}>
        <Stat label="Members" value={fmtNum(o.members.users)} hint={`+${fmtNum(o.members.newUsers7)} this week · +${fmtNum(o.members.newUsers30)} this month`} />
        <Stat label="Registered donors" value={fmtNum(o.members.donors)} hint={`+${fmtNum(o.members.newDonors30)} in 30 days`} />
        <Stat label="Average rating" value={o.reviews.average !== null ? `${o.reviews.average} / 5` : "—"} hint={`${fmtNum(o.reviews.total)} reviews · ${fmtNum(o.reviews.new7)} new this week`} />
        <Stat label="Heroes in the app" value={`${o.heroes.active}`} hint={`${o.heroes.featured} featured · ${o.heroes.total - o.heroes.active} hidden`} />
      </div>

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr)", gap: 14, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 14 }}>
          <div className="card">
            <div className="row" style={{ marginBottom: 12 }}><h2 className="card-title" style={{ margin: 0 }}>New members, last 8 weeks</h2></div>
            {o.members.weekly.length === 0 ? <div className="muted">No sign-ups in this period.</div> : (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 130 }} role="img" aria-label="Weekly new members">
                {o.members.weekly.map((w: any) => (
                  <div key={w.week} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }} title={`${w.week}: ${w.count}`}>
                    <span className="num faint" style={{ fontSize: 11.5 }}>{w.count}</span>
                    <div style={{ width: "100%", maxWidth: 38, height: `${Math.max(4, (w.count / maxWeek) * 88)}px`, background: "var(--crimson)", borderRadius: 6, opacity: 0.85 }} />
                    <span className="faint" style={{ fontSize: 10.5 }}>{String(w.week).split("-W")[1] ? `W${String(w.week).split("-W")[1]}` : w.week}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card card-flush">
            <div className="row" style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h2 className="card-title" style={{ margin: 0 }}>Organisations</h2><div className="spacer" />{pendingOrgs > 0 && <button className="btn btn-sm btn-primary" onClick={() => navigate(o.organisations.bloodbanks?.pending ? "/blood-banks/applications" : "/organization-applications")}>{pendingOrgs} to verify</button>}</div>
            <div className="table-wrap"><table>
              <thead><tr><th>Type</th><th>Listed</th><th>Verified</th><th>Awaiting</th><th /></tr></thead>
              <tbody>{orgs.map(([k, v]) => (
                <tr key={k}><td style={{ fontWeight: 600 }}>{ORG_LABEL[k] || k}</td><td className="num">{v.total}</td><td className="num">{v.verified}</td>
                  <td>{v.pending > 0 ? <span className="badge badge-amber">{v.pending}</span> : <span className="faint">0</span>}</td>
                  <td style={{ textAlign: "right" }}><button className="btn btn-ghost btn-sm" onClick={() => navigate(ORG_PAGE[k])}>Open<Icon name="chevright" size={13} /></button></td></tr>
              ))}</tbody>
            </table></div>
          </div>
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 10 }}>Reviews</h2>
            <div style={{ display: "grid", gap: 8, fontSize: 13.5 }}>
              <Row label="Waiting for approval" value={o.reviews.pending} hot={o.reviews.pending > 0} onClick={() => navigate("/content?tab=reviews")} />
              <Row label="Low ratings (1–2 ★)" value={o.reviews.low} onClick={() => navigate("/content?tab=reviews")} />
              <Row label="Replied to" value={`${o.reviews.replied} / ${o.reviews.total}`} />
              <Row label="Approval required" value={o.controls.reviewsRequireApproval ? "On" : "Off"} onClick={() => navigate("/app-control?tab=community")} />
            </div>
          </div>
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}><h2 className="card-title" style={{ margin: 0 }}>Our Heroes</h2><div className="spacer" /><button className="btn btn-ghost btn-sm" onClick={() => navigate("/content?tab=heroes")}>Manage<Icon name="chevright" size={13} /></button></div>
            {cats.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No heroes yet.</div> : <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{cats.map(([k, n]) => <span key={k} className="badge badge-muted">{k === "uncategorised" ? "No category" : k} · {n}</span>)}</div>}
          </div>
          <div className="card card-flush">
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h2 className="card-title" style={{ margin: 0 }}>Recent activity</h2></div>
            {o.activity.length === 0 ? <Empty icon="activity" title="Nothing yet" /> : o.activity.map((a: any, i: number) => (
              <div key={i} className="row" style={{ padding: "11px 18px", gap: 10, alignItems: "flex-start", borderBottom: i < o.activity.length - 1 ? "1px solid var(--border)" : "none", cursor: "pointer" }} onClick={() => navigate(a.link)}>
                <span style={{ color: "var(--text-secondary)", marginTop: 2 }}><Icon name={KIND_ICON[a.kind] || "bell"} size={16} /></span>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }} className="truncate">{a.title}</div>{a.sub && <div className="muted truncate" style={{ fontSize: 12.5 }}>{a.sub}</div>}</div>
                <span className="faint" style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>{timeAgo(a.at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, hot, onClick }: { label: string; value: React.ReactNode; hot?: boolean; onClick?: () => void }) {
  return (
    <div className="row" style={{ cursor: onClick ? "pointer" : "default" }} onClick={onClick}>
      <span className="muted">{label}</span><div className="spacer" />
      <strong className="num" style={{ color: hot ? "var(--crimson)" : undefined }}>{value}</strong>
    </div>
  );
}
