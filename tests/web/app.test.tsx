import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../frontend/src/App";
import type { InvoiceDto, ProfileDto } from "../../shared/types";

vi.mock("@clerk/react", async () => await import("../../e2e/clerk-stub"));

const profile: ProfileDto = {
  businessName: "Asha Design", email: "", phone: "", address: "", stateCode: "27", gstin: "27AAPFU0939F1ZV", upiId: "asha@bank",
  defaultGstRate: 18, defaultNotes: "", signatoryName: "", signatoryTitle: "", assets: {},
};
const invoice: InvoiceDto = {
  id: "64b000000000000000000001", number: "INV/26-27/0001", status: "overdue", clientName: "Acme", currency: "INR", totalMinor: 118_000, balanceMinor: 118_000,
  issueDate: "2026-04-01", dueDate: "2026-04-15", client: { name: "Acme", email: "", phone: "9876543210", address: "", gstin: "" }, placeOfSupply: "27", taxMode: "gst", notes: "",
  supplier: { name: "Asha Design", email: "", phone: "", address: "", gstin: profile.gstin, stateCode: "27", upiId: "asha@bank", signatoryName: "", signatoryTitle: "" },
  lines: [{ description: "Website", hsn: "998314", qtyMilli: 1000, unitPriceMinor: 100_000, gstRate: 18, taxableMinor: 100_000, cgstMinor: 9000, sgstMinor: 9000, igstMinor: 0, totalMinor: 118_000 }],
  taxableMinor: 100_000, cgstMinor: 9000, sgstMinor: 9000, igstMinor: 0, taxMinor: 18_000, paidMinor: 0, payments: [], shareToken: "t".repeat(32), history: [], assets: {},
};

let calls: { method: string; url: string; auth: string | null; body: unknown }[];
let routes: Record<string, [number, unknown]>;
beforeEach(() => {
  calls = [];
  routes = { "GET /api/profile": [200, profile] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, auth: new Headers(init.headers).get("authorization"), body: init.body ? JSON.parse(String(init.body)) : undefined });
    const [status, body] = routes[`${method} ${url.split("?")[0]}`] ?? [404, { error: { message: "Not found" } }];
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }));
});
const open = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("invoice editor", () => {
  it("lets you type decimals (99.50 used to become 9950) and posts to a route that exists", async () => {
    routes["POST /api/invoices"] = [201, { ...invoice, status: "draft", number: null }];
    const user = userEvent.setup();
    open("/invoices/new");
    await user.type(await screen.findByLabelText("Name"), "Acme");
    await user.type(screen.getByLabelText("Description"), "Website");
    await user.type(screen.getByLabelText("Price each"), "99.50");
    await user.clear(screen.getByLabelText("Qty"));
    await user.type(screen.getByLabelText("Qty"), "1.5");
    expect(screen.getByLabelText("Price each")).toHaveValue("99.50");
    expect(screen.getByText("₹176.11")).toBeInTheDocument(); // 149.25 + 13.43 CGST + 13.43 SGST = 176.11
    await user.click(screen.getAllByRole("button", { name: "Save draft" })[0]!);
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/api/invoices");
    expect(post.body).toMatchObject({ lines: [{ unitPriceMinor: 9950, qtyMilli: 1500, gstRate: 18 }], placeOfSupply: "27" });
  });
  it("shows what's wrong and sends nothing", async () => {
    const user = userEvent.setup();
    open("/invoices/new");
    await user.type(await screen.findByLabelText("Price each"), "abc");
    await user.click(screen.getAllByRole("button", { name: "Save draft" })[0]!);
    expect(await screen.findByText("Client name is required")).toBeInTheDocument();
    expect(screen.getByLabelText("Price each")).toBeInvalid();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
  it("fills the form from AI with one request, shows warnings, and doesn't save", async () => {
    routes["POST /api/ai/draft"] = [200, {
      draft: { client: { name: "Acme", email: "", phone: "", address: "", gstin: "" }, currency: "INR", issueDate: "2026-12-29", dueDate: "2027-01-13", notes: "", lines: [{ description: "Logo", hsn: "", qtyMilli: 1000, unitPriceMinor: 500_000, gstRate: 18 }] },
      warnings: ["The price for \"Logo\" isn't in your note. Check it."],
    }];
    const user = userEvent.setup();
    open("/invoices/new");
    await user.type(await screen.findByLabelText(/Describe the job/), "Bill Acme for a logo");
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));
    expect(await screen.findByText(/isn't in your note/)).toBeInTheDocument();
    expect(screen.getByLabelText("Price each")).toHaveValue("5000.00");
    expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([{ prompt: "Bill Acme for a logo" }]);
  });
});

describe("invoice page", () => {
  it("offers a Hindi WhatsApp reminder with the client's link", async () => {
    routes[`GET /api/invoices/${invoice.id}`] = [200, invoice];
    const user = userEvent.setup();
    open(`/invoices/${invoice.id}`);
    await user.click(await screen.findByRole("button", { name: "Share" }));
    await user.selectOptions(screen.getByLabelText("Language"), "hi");
    const href = screen.getByRole("link", { name: "Open in WhatsApp" }).getAttribute("href")!;
    expect(href).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(href)).toContain(`/i/${invoice.shareToken}`);
    expect(decodeURIComponent(href)).toContain("₹1,180.00 बाकी हैं");
  });
  it("sends the sign-in token on every request", async () => {
    routes[`GET /api/invoices/${invoice.id}`] = [200, invoice];
    open(`/invoices/${invoice.id}`);
    await screen.findByRole("button", { name: "Share" });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.auth?.startsWith("Bearer "))).toBe(true);
  });
});

describe("client page", () => {
  it("works signed out, in English and Hindi", async () => {
    const { id: _i, payments: _p, shareToken: _s, history: _h, ...pub } = invoice;
    routes["GET /api/public/invoices/abc"] = [200, pub];
    const user = userEvent.setup();
    open("/i/abc");
    expect(await screen.findByRole("heading", { name: "Pay with UPI" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByRole("heading", { name: "UPI से भुगतान करें" })).toBeInTheDocument();
    expect(calls.every((c) => c.auth === null)).toBe(true);
  });
  it("explains a link that was turned off", async () => {
    open("/i/gone");
    expect(await screen.findByText("This link doesn't work")).toBeInTheDocument();
  });
});
