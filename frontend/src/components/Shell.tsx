import { UserButton } from "@clerk/react";
import { CalendarSync, FileText, Landmark, LayoutDashboard, Plus, Store } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

const nav = [
  { to: "/", label: "Overview", labelHi: "सारांश", icon: LayoutDashboard },
  { to: "/invoices", label: "Invoices", labelHi: "चालान", icon: FileText },
  { to: "/recurring", label: "Recurring", labelHi: "आवर्ती", icon: CalendarSync },
  { to: "/reports", label: "GST reports", labelHi: "GST रिपोर्ट", icon: Landmark },
  { to: "/profile", label: "Business", labelHi: "व्यवसाय", icon: Store },
];

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export default function Shell() {
  const [lang, setLang] = useState<"en" | "hi">(() => (localStorage.getItem("ui-lang") === "hi" ? "hi" : "en"));
  const toggleLang = () => { const next = lang === "en" ? "hi" : "en"; setLang(next); localStorage.setItem("ui-lang", next); };
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  return (
    <div className="min-h-dvh lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-white focus:p-3">Skip to content</a>
      <header className="no-print bg-navy text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between px-4 py-3 lg:py-6">
          <Link to="/" className="text-xl font-semibold tracking-tight">InvoiceAI</Link>
          <div className="lg:hidden"><UserButton /></div>
        </div>
        <nav aria-label="Main" className="flex overflow-x-auto lg:flex-1 lg:flex-col lg:gap-1 lg:px-2">
          {nav.map(({ to, label, labelHi, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `flex min-h-11 shrink-0 items-center gap-3 px-4 py-2 focus-visible:outline-white lg:rounded-md ${isActive ? "bg-navy-raised font-semibold text-white" : "text-navy-text hover:bg-white/5 hover:text-white"}`}>
              <Icon size={18} aria-hidden /> {lang === "hi" ? labelHi : label}
            </NavLink>
          ))}
        </nav>
        <button type="button" onClick={toggleLang} aria-pressed={lang === "hi"} className="mx-4 mb-2 min-h-11 shrink-0 rounded-md border border-white/40 px-3 py-1 text-sm hover:bg-white/10 lg:mx-2">
          {lang === "en" ? "हिन्दी" : "English"}
        </button>
        <div className="hidden p-4 lg:block"><UserButton showName appearance={{ elements: { userButtonOuterIdentifier: { color: "white" } } }} /></div>
      </header>
      <div className="min-w-0 flex-1">
        {!online && <p role="status" className="no-print bg-amber-100 px-4 py-2 text-center">You're offline. You can look around, but nothing will save until you reconnect.</p>}
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8"><Outlet /></main>
      </div>
      <Link to="/invoices/new" className="no-print fixed right-4 bottom-4 flex h-14 items-center gap-2 rounded-full bg-brand px-5 font-semibold text-white shadow-float hover:bg-brand-hover lg:hidden">
        <Plus size={20} aria-hidden /> {lang === "hi" ? "नया चालान" : "New invoice"}
      </Link>
    </div>
  );
}
