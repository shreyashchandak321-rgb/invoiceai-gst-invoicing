import "@fontsource-variable/inter";
import "@fontsource/mukta/latin-400.css";
import "@fontsource/mukta/latin-500.css";
import "@fontsource/mukta/latin-700.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-700.css";
import "./index.css";
import { ClerkProvider } from "@clerk/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { BrowserRouter, useNavigate } from "react-router-dom";
import App from "./App";
import { ApiError } from "./lib/api";

const key: string | undefined = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: (n, err) => n < 2 && !(err instanceof ApiError && err.status < 500) } },
});

function Root() {
  const navigate = useNavigate();
  return (
    <ClerkProvider
      publishableKey={key!}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/sign-in"
      appearance={{
        variables: { colorPrimary: "#635bff", borderRadius: "0.375rem", fontFamily: '"Inter Variable", "Mukta", system-ui, sans-serif' },
        elements: { card: { boxShadow: "0 12px 28px rgb(10 37 64 / 0.12), 0 2px 6px rgb(10 37 64 / 0.08)", border: "1px solid #e3e8ee" }, formButtonPrimary: { backgroundColor: "#635bff", fontWeight: 600 } },
      }}
    >
      <QueryClientProvider client={queries}>
        <App />
        <Toaster position="top-center" />
      </QueryClientProvider>
    </ClerkProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {key ? (
      <BrowserRouter><Root /></BrowserRouter>
    ) : (
      <p className="p-8">Setup needed: add <code>VITE_CLERK_PUBLISHABLE_KEY</code> to your environment variables, then rebuild.</p>
    )}
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}
