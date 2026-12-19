import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";
import { bloodGroups } from "../constants";
import { Empty, Field, PageHeader, Segmented, SkeletonRows, useDebounced, useLoad } from "../ui/kit";
import { useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtNum, timeAgo } from "../ui/format";

const AUDIENCE_LABEL: Record<string, string> = { all: "Everyone", donors: "Donors", seekers: "Seekers" };

export default function Broadcasts() {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("donors");
  const [bloodType, setBloodType] = useState("all");
  const [city, setCity] = useState("all");
  const [cityText, setCityText] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const dCity = useDebounced(cityText.trim(), 400);
  const history = useLoad<any[]>(() => adminApi.listBroadcasts().then((r) => r.data.broadcasts), []);

  useEffect(() => { setCity(dCity || "all"); }, [dCity]);
  useEffect(() => { if (audience !== "donors") { setBloodType("all"); setCityText(""); } }, [audience]);

  // Live "how many people will get this" number.
  useEffect(() => {
    let off = false;
    setCount(null);
    adminApi.previewBroadcast({ audience, bloodType, city }).then((r) => { if (!off) setCount(r.data.recipientCount); }).catch(() => { if (!off) setCount(null); });
    return () => { off = true; };
  }, [audience, bloodType, city]);

  // While a send is still fanning out in the background, keep the history fresh.
  const anySending = !!history.data?.some((b) => b.status === "sending");
  useEffect(() => {
    if (!anySending) return;
    const id = window.setInterval(history.reload, 4000);
    return () => window.clearInterval(id);
  }, [anySending]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const ok = await confirm({
      title: `Send to ${count !== null ? fmtNum(count) : "this audience"}?`,
      message: "This is a real push notification to real people and can't be recalled once it's out.",
      confirmLabel: "Send now",
    });
    if (!ok) return;
    setSending(true);
    try {
      const r = await adminApi.sendAnnouncement({ title: title.trim(), message: message.trim(), audience, bloodType, city });
      toast.success(`Sending to ${fmtNum(r.data.recipientCount)} people`);
      setTitle(""); setMessage(""); history.reload();
    } catch (e) { toast.error(errMsg(e)); } finally { setSending(false); }
  };

  return (
    <div>
      <PageHeader title="Push broadcasts" subtitle="Send a notification to a chosen slice of your users — an urgent blood appeal, a drive, or a product update." />
      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", marginBottom: 18 }}>
        <div className="card" style={{ display: "grid", gap: 14 }}>
          <h2 className="card-title">Compose</h2>
          <div className="field"><label>Audience</label>
            <Segmented value={audience} onChange={setAudience} items={[{ key: "donors", label: "Donors", icon: "drop" }, { key: "seekers", label: "Seekers", icon: "heart" }, { key: "all", label: "Everyone", icon: "users" }]} />
          </div>
          {audience === "donors" && (
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="Blood group"><select className="select" value={bloodType} onChange={(e) => setBloodType(e.target.value)}><option value="all">Any</option>{bloodGroups.map((g) => <option key={g}>{g}</option>)}</select></Field>
              <Field label="City / district"><input className="input" value={cityText} placeholder="Any" onChange={(e) => setCityText(e.target.value)} /></Field>
            </div>
          )}
          <Field label="Title"><input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Urgent: O- donors needed in Lahore" /></Field>
          <Field label="Message" hint={`${message.length}/500`}><textarea className="textarea" rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What should people do, and why does it matter?" /></Field>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <span className="muted">Reaches <strong className="num" style={{ color: "var(--text-primary)" }}>{count === null ? "…" : fmtNum(count)}</strong> {count === 1 ? "person" : "people"} <span className="faint">(banned accounts excluded)</span></span>
            <button className="btn btn-primary" disabled={sending || !title.trim() || !message.trim() || count === 0} onClick={send}><Icon name="send" size={16} />{sending ? "Sending…" : "Send broadcast"}</button>
          </div>
        </div>

        <div className="card" style={{ background: "var(--surface-alt)" }}>
          <h2 className="card-title" style={{ marginBottom: 14 }}>How it looks on a phone</h2>
          <div style={{ background: "var(--surface)", borderRadius: 18, padding: 14, boxShadow: "0 6px 24px rgba(0,0,0,.1)", maxWidth: 340 }}>
            <div className="row" style={{ gap: 8, marginBottom: 8 }}>
              <span style={{ width: 20, height: 20, borderRadius: 6, background: "var(--crimson)", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icon name="drop" size={12} stroke={2.2} /></span>
              <span className="faint" style={{ fontSize: 12 }}>BLOOD DONATION · now</span>
            </div>
            <div style={{ fontWeight: 700 }}>{title || "Notification title"}</div>
            <div className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>{message || "Your message appears here."}</div>
          </div>
          <p className="faint" style={{ fontSize: 12.5, marginTop: 14 }}>Everyone also gets it in the in-app Alerts tab, so people with push turned off still see it.</p>
        </div>
      </div>

      <div className="card card-flush">
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}><h2 className="card-title">Sent broadcasts</h2></div>
        {history.loading && !history.data ? <SkeletonRows rows={4} cols={4} /> : history.error ? <Empty icon="alert" title="Couldn't load history" hint={history.error} /> : !history.data || history.data.length === 0 ? (
          <Empty icon="megaphone" title="Nothing sent yet" hint="Broadcasts you send are listed here with how many people they reached." />
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Message</th><th>Audience</th><th>Reached</th><th>Sent by</th><th>When</th></tr></thead>
            <tbody>{history.data.map((b) => (
              <tr key={b._id}>
                <td style={{ maxWidth: 360 }}><div style={{ fontWeight: 600 }} className="truncate">{b.title}</div><div className="muted truncate" style={{ fontSize: 12.5 }}>{b.message}</div></td>
                <td><span className="badge badge-muted">{AUDIENCE_LABEL[b.audience] || b.audience}</span>{(b.bloodType !== "all" || b.city !== "all") && <span className="faint" style={{ fontSize: 12, marginLeft: 6 }}>{[b.bloodType !== "all" && b.bloodType, b.city !== "all" && b.city].filter(Boolean).join(" · ")}</span>}</td>
                <td>{b.status === "sending" ? <span className="badge badge-amber">Sending…</span> : <span className="num">{fmtNum(b.recipientCount - (b.failedCount || 0))}{b.failedCount > 0 && <span className="faint"> · {b.failedCount} failed</span>}</span>}</td>
                <td className="muted">{b.sentBy}</td>
                <td className="muted">{timeAgo(b.createdAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
