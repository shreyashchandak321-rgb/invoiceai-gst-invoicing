import { RedirectToSignIn, Show, SignIn, SignUp } from "@clerk/react";
import { lazy, Suspense, type ReactNode } from "react";
import { Link, Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import { Loading } from "./components/ui";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Invoices = lazy(() => import("./pages/Invoices"));
const InvoiceEditor = lazy(() => import("./pages/InvoiceEditor"));
const InvoiceView = lazy(() => import("./pages/InvoiceView"));
const Recurring = lazy(() => import("./pages/Recurring"));
const Reports = lazy(() => import("./pages/Reports"));
const Profile = lazy(() => import("./pages/Profile"));
const PublicInvoice = lazy(() => import("./pages/PublicInvoice"));

function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="stripe-gradient flex flex-col justify-center px-8 py-10 lg:px-16">
        <p className="mb-6 text-xl font-semibold tracking-tight text-ink">InvoiceAI</p>
        <h1 className="max-w-md text-[40px] leading-[1.12] font-light tracking-tight text-ink">Write a line. Send a GST invoice. Get paid on UPI.</h1>
      </div>
      <div className="flex items-center justify-center p-6">{children}</div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="mt-3 inline-block font-semibold text-brand-ink hover:underline">Go to overview</Link>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/i/:token" element={<PublicInvoice />} />
        <Route path="/sign-in/*" element={<AuthPage><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl="/" /></AuthPage>} />
        <Route path="/sign-up/*" element={<AuthPage><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/profile" /></AuthPage>} />
        <Route element={<><Show when="signed-in"><Shell /></Show><Show when="signed-out"><RedirectToSignIn /></Show></>}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/invoices/new" element={<InvoiceEditor />} />
          <Route path="/invoices/:id" element={<InvoiceView />} />
          <Route path="/invoices/:id/edit" element={<InvoiceEditor />} />
          <Route path="/recurring" element={<Recurring />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
