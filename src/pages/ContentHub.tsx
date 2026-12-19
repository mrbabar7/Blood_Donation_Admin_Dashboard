import React from "react";
import { useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { PageHeader, Tabs, useLoad } from "../ui/kit";
import PagesTab from "./content/PagesTab";
import PopupsTab from "./content/PopupsTab";
import HeroesTab from "./content/HeroesTab";
import ReviewsTab from "./content/ReviewsTab";

type TabKey = "pages" | "popups" | "heroes" | "reviews";

export default function ContentHub() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: TabKey = raw === "popups" || raw === "heroes" || raw === "reviews" ? raw : "pages";
  const overview = useLoad<any>(() => adminApi.contentOverview().then((r) => r.data.overview), []);
  const o = overview.data;

  return (
    <div>
      <PageHeader title="Content" subtitle="Everything the app shows that isn't user-generated: legal pages, launch popups, featured heroes and public reviews. Changes go live without an app update." />
      <Tabs<TabKey> value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={[
        { key: "pages", label: "Pages", icon: "file", count: o?.pages },
        { key: "popups", label: "Popups & banners", icon: "megaphone", count: o?.liveAnnouncements },
        { key: "heroes", label: "Our heroes", icon: "heart", count: o?.activeHeroes },
        { key: "reviews", label: "Reviews", icon: "star", count: o?.hiddenReviews, hot: true },
      ]} />
      {tab === "pages" && <PagesTab onChanged={overview.reload} />}
      {tab === "popups" && <PopupsTab onChanged={overview.reload} />}
      {tab === "heroes" && <HeroesTab onChanged={overview.reload} />}
      {tab === "reviews" && <ReviewsTab onChanged={overview.reload} />}
    </div>
  );
}
