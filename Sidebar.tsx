"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function Sidebar() {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);
  const [openAlertCount, setOpenAlertCount] = useState(0);

  useEffect(() => {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("ga4fix-theme") : null;
    if (stored === "dark") {
      setDark(true);
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  useEffect(() => {
    if (pathname === "/login") return;
    fetch("/api/alerts")
      .then((r) => r.json())
      .then((json) => {
        const open = (json.alerts ?? []).filter((a: any) => a.status === "open").length;
        setOpenAlertCount(open);
      })
      .catch(() => {});
  }, [pathname]);

  if (pathname === "/login") return null;


  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.setAttribute("data-theme", next ? "dark" : "light");
    window.localStorage.setItem("ga4fix-theme", next ? "dark" : "light");
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <div className="mark" />
        <div className="name">GA4<span style={{ color: "var(--series-3)" }}>fix</span></div>
      </Link>

      <div className="nav-group-label">Monitor</div>
      <Link href="/" className={`nav-item ${isActive("/") ? "active" : ""}`}>
        <span className="ic">◆</span>Dashboard
      </Link>

      <div className="nav-group-label">Manage</div>
      <Link href="/alerts" className={`nav-item ${isActive("/alerts") ? "active" : ""}`}>
        <span className="ic">▲</span>Alerts
        {!!openAlertCount && openAlertCount > 0 && (
          <span className="badge-count" style={{ background: "var(--critical)" }}>{openAlertCount}</span>
        )}
      </Link>

      <div className="sidebar-foot">
        <button className="theme-toggle" onClick={toggleTheme}>
          🌓 {dark ? "Light mode" : "Dark mode"}
        </button>
      </div>
    </aside>
  );
}
