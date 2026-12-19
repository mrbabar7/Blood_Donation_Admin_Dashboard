import React from "react";
import { API_URL } from "../api/client";

export default function TechnicalSeo() {
  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Technical SEO</h1>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>XML Sitemap</strong>
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8, marginBottom: 14 }}>
          Real, generated live from every page in the Page Meta Editor marked "Include in sitemap" — not a static file.
        </div>
        <a className="btn btn-outline" href={`${API_URL}/sitemap.xml`} target="_blank" rel="noreferrer">View sitemap.xml</a>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>robots.txt</strong>
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8, marginBottom: 14 }}>
          Real, served live — references the sitemap above automatically.
        </div>
        <a className="btn btn-outline" href={`${API_URL}/robots.txt`} target="_blank" rel="noreferrer">View robots.txt</a>
      </div>

      <div className="card" style={{ background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)" }}>
        <strong>Not built this pass</strong>
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8 }}>
          Structured data (schema.org) injection and Core Web Vitals both need a real rendered web frontend to
          measure or inject into — this backend serves an API and a mobile app, not server-rendered HTML pages
          yet. Once you have a public web frontend, structured data can be generated from the same PageMeta
          records already stored here, and Core Web Vitals would come from a real Search Console/CrUX integration.
        </div>
      </div>
    </div>
  );
}
