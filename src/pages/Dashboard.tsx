import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { AreaChart, Donut, EcgLine } from "../ui/charts";
import Icon from "../ui/Icon";
import { Skeleton, useLoad } from "../ui/kit";
import { fmtDuration, fmtNum, timeAgo } from "../ui/format";

type DashboardData = {
  kpis: { verifiedDonors: number; activeRequests: number; criticalUnmatched: number; fulfilledThisMonth: number; avgResponseSeconds: number | null; pendingVerification: number };
  donationsChart: { date: string; count: number }[];
  requestOutcomes: { completed: number; pending: number; rejected: number };
  activity: { text: string; at: string }[];
};

function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values), w = 200, h = 38;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - (v / max) * (h - 10)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="spk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#spk)" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Kpi({ tone, icon, label, value, sub, spark, to }: { tone: "crimson" | "teal" | "indigo" | "amber" | "success"; icon: string; label: string; value: React.ReactNode; sub?: string; spark?: number[]; to?: string }) {
  const body = (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <span className="ico"><Icon name={icon} size={19} /></span>
        {to && <Icon name="chevright" size={15} style={{ color: "var(--text-faint)" }} />}
      </div>
      <div><div className="lbl">{label}</div><div className="val num" style={{ marginTop: 6 }}>{value}</div>{sub && <div className="sub" style={{ marginTop: 6 }}>{sub}</div>}</div>
      {spark && <Spark values={spark} color={`var(--${tone === "success" ? "success" : tone})`} />}
    </>
  );
  return to ? <Link to={to} className={`card kpi-card tone-${tone}`}>{body}</Link> : <div className={`card kpi-card tone-${tone}`}>{body}</div>;
}

type QA = { to: string; icon: string; title: string; sub: string; perm?: string };
const QUICK: QA[] = [
  { to: "/blood-banks/applications", icon: "drop", title: "Review blood banks", sub: "Check new registrations", perm: "approve_verification" },
  { to: "/support", icon: "chat", title: "Support inbox", sub: "Reply to customers", perm: "support_inbox" },
  { to: "/content?tab=reviews", icon: "star", title: "Moderate reviews", sub: "Approve, reply, edit", perm: "manage_content" },
  { to: "/content?tab=popups", icon: "megaphone", title: "New popup", sub: "Announce in the app", perm: "manage_content" },
  { to: "/broadcasts", icon: "send", title: "Send a broadcast", sub: "Push to donors", perm: "send_broadcasts" },
  { to: "/email", icon: "mail", title: "Email center", sub: "SMTP & templates", perm: "manage_content" },
];

function LiveTile({ to, icon, label, value, tone, hint }: { to: string; icon: string; label: string; value: React.ReactNode; tone?: "hot"; hint?: string }) {
  return (
    <Link to={to} className="card" style={{ display: "block", padding: 16, background: "var(--surface-alt)", boxShadow: "none" }}>
      <div className="row" style={{ color: tone === "hot" ? "var(--crimson)" : "var(--text-secondary)", fontSize: 12.5, fontWeight: 600, gap: 7 }}>
        <Icon name={icon} size={15} />{label}
      </div>
      <div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 32, fontWeight: 600, marginTop: 8, lineHeight: 1, color: tone === "hot" ? "var(--crimson)" : undefined }}>{value}</div>
      {hint && <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>{hint}</div>}
    </Link>
  );
}

export default function Dashboard() {
  const { admin, hasPermission } = useAdminAuth();
  const { live, connected } = useRealtime();
  const dash = useLoad<DashboardData>(() => adminApi.dashboard().then((r) => r.data), []);
  const navigate = useNavigate();
  const community = useLoad<any>(() => (hasPermission("manage_content") ? adminApi.communityOverview().then((r) => r.data.overview) : Promise.resolve(null)), []);
  const mail = useLoad<any>(() => (hasPermission("edit_settings") ? adminApi.getEmailSettings().then((r) => r.data) : Promise.resolve(null)), []);
  const support = useLoad<any>(() => (hasPermission("support_inbox") ? adminApi.supportStats().then((r) => r.data.stats) : Promise.resolve(null)), []);

  // The dashboard refreshes itself as people sign up, post requests and organisations register.
  useLiveRefresh(["requests", "users", "donors", "verification"], () => { dash.reload(); }, { debounceMs: 2500 });

  const data = dash.data;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const urgent = !!live && (live.staleRequests > 0 || live.unreadChats > 0);
  const attention = (live?.pendingVerification ?? data?.kpis.pendingVerification ?? 0) + (live?.staleRequests ?? 0) + (live?.unreadChats ?? 0) + (community.data?.reviews.pending ?? 0);

  const outcomes = data ? [
    { label: "Completed", value: data.requestOutcomes.completed, color: "var(--success)" },
    { label: "Pending", value: data.requestOutcomes.pending, color: "var(--amber)" },
    { label: "Declined", value: data.requestOutcomes.rejected, color: "var(--crimson)" },
  ] : [];
  const outcomeTotal = outcomes.reduce((a, o) => a + o.value, 0);

  return (
    <div>
      <section className="hero">
        <div className="row" style={{ alignItems: "flex-start", gap: 18, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 360px", minWidth: 0 }}>
            <span className="chip"><span className={`pulse-dot ${connected ? "" : "off"}`} style={{ background: connected ? "#7dffc1" : "#ccc" }} />{connected ? "Live — updating in real time" : "Reconnecting…"}</span>
            <h1 style={{ marginTop: 12 }}>{greeting}, {admin?.name?.split(" ")[0]}</h1>
            <p>{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {attention > 0 ? `${attention} item${attention === 1 ? "" : "s"} need your attention today.` : "everything is under control right now."}</p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-glass" onClick={() => navigate("/notifications")}><Icon name="bell" size={16} />Notifications</button>
            {hasPermission("approve_verification") && <button className="btn btn-glass" onClick={() => navigate(live?.pendingOthers && !live.pendingBloodBanks ? "/organization-applications" : "/blood-banks/applications")}><Icon name="shieldcheck" size={16} />Verification queue</button>}
          </div>
        </div>
      </section>

      {/* Quick actions */}
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", marginBottom: 18, gap: 12 }}>
        {QUICK.filter((q) => !q.perm || hasPermission(q.perm)).map((q) => (
          <button key={q.to} className="qa" onClick={() => navigate(q.to)}><span className="ico"><Icon name={q.icon} size={18} /></span><span><b>{q.title}</b><span className="s">{q.sub}</span></span></button>
        ))}
      </div>

      {/* Live operations board */}
      <section className="card" style={{ padding: 0, overflow: "hidden", marginBottom: 16 }}>
        <div className="row" style={{ padding: "16px 20px 0" }}>
          <span className={`pulse-dot ${connected ? "" : "off"}`} />
          <h2 className="card-title">Live operations</h2>
          <span className="faint" style={{ fontSize: 12.5 }}>{connected ? "updating in real time" : "reconnecting…"}</span>
        </div>
        <div style={{ padding: "0 8px" }}><EcgLine urgent={urgent} /></div>
        <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", padding: "0 20px 20px" }}>
          <LiveTile to="/requests" icon="heart" label="Requests waiting" value={live ? fmtNum(live.waitingRequests) : <Skeleton w={50} h={30} />} hint="pending, awaiting a donor reply" />
          <LiveTile to="/requests" icon="alert" label="Past alert window" tone={live && live.staleRequests > 0 ? "hot" : undefined} value={live ? fmtNum(live.staleRequests) : <Skeleton w={50} h={30} />} hint="no response in time" />
          <LiveTile to="/users" icon="users" label="Users online" value={live ? fmtNum(live.onlineUsers) : <Skeleton w={50} h={30} />} hint={live ? `${fmtNum(live.onlineDonors)} are donors` : undefined} />
          <LiveTile to="/support" icon="chat" label="Chats needing reply" tone={live && live.unreadChats > 0 ? "hot" : undefined} value={live ? fmtNum(live.unreadChats) : <Skeleton w={50} h={30} />} hint={live ? `${fmtNum(live.openChats)} open in total` : undefined} />
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Kpi tone="crimson" icon="heart" label="Verified donors" value={data ? fmtNum(data.kpis.verifiedDonors) : <Skeleton h={30} w={90} />} sub="ready to respond" to="/donors" />
        <Kpi tone="amber" icon="activity" label="Active requests" value={data ? fmtNum(data.kpis.activeRequests) : <Skeleton h={30} w={90} />} sub={data ? `${fmtNum(data.kpis.criticalUnmatched)} critical & unmatched` : undefined} to="/requests" />
        <Kpi tone="success" icon="drop" label="Donations this month" value={data ? fmtNum(data.kpis.fulfilledThisMonth) : <Skeleton h={30} w={90} />} sub="completed" spark={data?.donationsChart.map((d) => d.count)} />
        <Kpi tone="indigo" icon="clock" label="Avg. response time" value={data ? fmtDuration(data.kpis.avgResponseSeconds) : <Skeleton h={30} w={90} />} sub="from request to first reply" />
      </div>

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", marginBottom: 16 }}>
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h2 className="card-title">Donations completed</h2><span className="faint" style={{ fontSize: 12.5 }}>last 14 days</span>
          </div>
          {data ? <AreaChart labels={data.donationsChart.map((d) => d.date.slice(5))} values={data.donationsChart.map((d) => d.count)} emptyText="No completed donations in this period" /> : <Skeleton h={190} />}
        </div>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Request outcomes</h2>
          {data ? (
            <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
              <Donut parts={outcomes} center={<div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 600 }}>{outcomeTotal}</div><div className="faint" style={{ fontSize: 11.5 }}>requests</div></div>} />
              <div style={{ display: "grid", gap: 8, fontSize: 13 }}>
                {outcomes.map((o) => (
                  <div key={o.label} className="row" style={{ gap: 8 }}><span className="dot" style={{ color: o.color }} />{o.label}<span className="num muted">{o.value}</span></div>
                ))}
              </div>
            </div>
          ) : <Skeleton h={140} />}
        </div>
      </div>

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Needs your attention</h2>
          <div style={{ display: "grid", gap: 4 }}>
            {[
              { show: hasPermission("approve_verification"), to: "/blood-banks/applications", icon: "drop", text: "Blood bank applications to review", n: live?.pendingBloodBanks ?? 0 },
              { show: hasPermission("approve_verification"), to: "/organization-applications", icon: "shieldcheck", text: "Ambulance and hospital applications to review", n: live?.pendingOthers ?? 0 },
              { show: true, to: "/requests", icon: "alert", text: "Blood requests past the alert window", n: live?.staleRequests ?? 0, hot: true },
              { show: hasPermission("support_inbox"), to: "/support", icon: "chat", text: "Support chats waiting on a reply", n: live?.unreadChats ?? 0, hot: true },
              { show: true, to: "/users", icon: "users", text: "New sign-ups in the last 24 hours", n: live?.newUsersToday ?? 0 },
            ].filter((r) => r.show).map((r) => (
              <Link key={r.text} to={r.to} className="row" style={{ padding: "10px 8px", borderRadius: 10, gap: 12 }}>
                <span style={{ color: r.hot && r.n > 0 ? "var(--crimson)" : "var(--text-secondary)" }}><Icon name={r.icon} size={18} /></span>
                <span style={{ flex: 1 }}>{r.text}</span>
                <span className={`badge ${r.hot && r.n > 0 ? "badge-coral" : "badge-muted"} num`}>{r.n}</span>
                <Icon name="chevright" size={15} style={{ color: "var(--text-faint)" }} />
              </Link>
            ))}
          </div>
          {support.data && (
            <div className="row" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border)", gap: 22, flexWrap: "wrap" }}>
              <div><div className="faint" style={{ fontSize: 12 }}>First reply (30d avg)</div><strong className="num">{fmtDuration(support.data.avgFirstResponseSeconds)}</strong></div>
              <div><div className="faint" style={{ fontSize: 12 }}>Resolved today</div><strong className="num">{support.data.resolvedToday}</strong></div>
              <div><div className="faint" style={{ fontSize: 12 }}>Unassigned chats</div><strong className="num">{support.data.unassigned}</strong></div>
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Recent activity</h2>
          {!data ? <Skeleton h={120} /> : data.activity.length === 0 ? (
            <div className="muted">Nothing has happened yet.</div>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              {data.activity.slice(0, 7).map((a, i) => (
                <div key={i} className="row" style={{ alignItems: "flex-start", gap: 10 }}>
                  <span className="dot" style={{ color: "var(--crimson)", marginTop: 7 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>{a.text}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{timeAgo(a.at)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", marginTop: 16 }}>
        {hasPermission("manage_content") && (
          <div className="card">
            <div className="row" style={{ marginBottom: 12 }}><h2 className="card-title">Community pulse</h2><div className="spacer" /><Link to="/community" className="btn btn-ghost btn-sm">Open<Icon name="chevright" size={13} /></Link></div>
            {!community.data ? <Skeleton h={110} /> : (
              <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 12 }}>
                <Link to="/content?tab=reviews" className="card hover" style={{ boxShadow: "none", background: "var(--surface-alt)", padding: 14 }}><div className="faint" style={{ fontSize: 12 }}>Reviews waiting</div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 650, color: community.data.reviews.pending ? "var(--amber)" : undefined }}>{community.data.reviews.pending}</div></Link>
                <div className="card" style={{ boxShadow: "none", background: "var(--surface-alt)", padding: 14 }}><div className="faint" style={{ fontSize: 12 }}>Average rating</div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 650 }}>{community.data.reviews.average ?? "—"}<span className="faint" style={{ fontSize: 13 }}> / 5</span></div></div>
                <Link to="/content?tab=heroes" className="card hover" style={{ boxShadow: "none", background: "var(--surface-alt)", padding: 14 }}><div className="faint" style={{ fontSize: 12 }}>Heroes in the app</div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 650 }}>{community.data.heroes.active}<span className="faint" style={{ fontSize: 13 }}> · {community.data.heroes.featured} featured</span></div></Link>
                <div className="card" style={{ boxShadow: "none", background: "var(--surface-alt)", padding: 14 }}><div className="faint" style={{ fontSize: 12 }}>New members (7 days)</div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 650 }}>+{fmtNum(community.data.members.newUsers7)}</div></div>
              </div>
            )}
          </div>
        )}
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>System status</h2>
          <div style={{ display: "grid", gap: 2 }}>
            {[
              { ok: connected, label: "Real-time connection", detail: connected ? "Connected" : "Reconnecting…", to: undefined as string | undefined },
              ...(mail.data ? [{ ok: !!mail.data.active.configured, label: "Email delivery", detail: mail.data.active.configured ? `Sending via ${mail.data.active.host}` : "Not configured — emails can't be sent", to: "/email" }] : []),
              ...(live ? [{ ok: live.staleRequests === 0, label: "Request response times", detail: live.staleRequests === 0 ? "All requests answered in time" : `${live.staleRequests} past the alert window`, to: "/requests" }] : []),
            ].map((r) => (
              <div key={r.label} className="row" style={{ padding: "11px 4px", gap: 12, borderBottom: "1px solid var(--border)", cursor: r.to ? "pointer" : "default" }} onClick={() => r.to && navigate(r.to)}>
                <span style={{ width: 28, height: 28, borderRadius: 9, display: "inline-flex", alignItems: "center", justifyContent: "center", background: r.ok ? "color-mix(in srgb, var(--success) 14%, transparent)" : "var(--crimson-soft)", color: r.ok ? "var(--success)" : "var(--crimson)" }}><Icon name={r.ok ? "check" : "alert"} size={15} /></span>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: 13.5 }}>{r.label}</div><div className="faint" style={{ fontSize: 12.5 }}>{r.detail}</div></div>
                {r.to && <Icon name="chevright" size={14} style={{ color: "var(--text-faint)" }} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
