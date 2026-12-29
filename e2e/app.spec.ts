import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

/** One customer's whole journey, in a real browser, through the real API and database. */
test("from sign-up to paid", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await test.step("fill in the business profile", async () => {
    await page.goto("/invoices/new");
    await page.getByRole("link", { name: "Fill in business profile" }).click();
    await page.getByLabel("Business name").fill("Asha Design Studio");
    await page.getByLabel("GSTIN").fill("27aapfu0939f1zv");
    await expect(page.getByLabel("State")).toHaveValue("27");
    await page.getByLabel("UPI ID").fill("asha@examplebank");
    await page.getByLabel("Address").fill("12 MG Road, Pune 411001");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Business profile saved")).toBeVisible();
    await page.getByLabel("Upload logo").setInputFiles("frontend/public/icon-512.png");
    await expect(page.getByAltText("Your logo")).toBeVisible();
  });

  await test.step("draft with AI, correct it, save", async () => {
    await page.goto("/invoices/new");
    await page.getByLabel(/Describe the job/).fill("Acme Pvt Ltd ko Website design ka 45k, Hosting 6000, 15 din mein payment");
    await page.getByRole("button", { name: "Fill in the form" }).click();
    await expect(page.getByText("every amount matches your note")).toBeVisible();
    await page.getByLabel("WhatsApp number").fill("9876543210");
    await page.getByLabel("Price each").nth(1).fill("");
    await page.getByLabel("Price each").nth(1).pressSequentially("5999.50");
    await page.getByRole("button", { name: "Save draft" }).first().click();
    await expect(page.getByRole("heading", { name: "Draft invoice" })).toBeVisible();
  });

  await test.step("issue it", async () => {
    await page.getByRole("button", { name: "Issue invoice" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Issue invoice" }).click();
    await expect(page.getByRole("heading", { name: /^INV\/\d\d-\d\d\/0001$/, level: 1 }).first()).toBeVisible();
    await expect(page.getByText("₹60,179.42").first()).toBeVisible();
  });

  await test.step("download a real PDF", async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^INV-.*\.pdf$/);
    expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
    await download.saveAs("test-results/invoice.pdf");
  });

  let clientUrl = "";
  await test.step("share it on WhatsApp", async () => {
    await page.getByRole("button", { name: "Share" }).click();
    const href = await page.getByRole("link", { name: "Open in WhatsApp" }).getAttribute("href");
    clientUrl = /http:\/\/localhost:5173\/i\/[\w-]+/.exec(decodeURIComponent(href!))![0];
    await page.getByRole("button", { name: "Close" }).click();
  });

  await test.step("the client opens it and switches to Hindi", async () => {
    const client = await context.newPage();
    await client.goto(clientUrl);
    await expect(client.getByAltText(/UPI QR code/)).toBeVisible();
    await client.getByRole("button", { name: "हिन्दी" }).click();
    await expect(client.getByRole("heading", { name: "UPI से भुगतान करें" })).toBeVisible();
    await client.close();
  });

  await test.step("record money received and TDS", async () => {
    await page.getByRole("button", { name: "Record payment" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Amount/).fill("55079.47");
    await dialog.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("Part paid")).toBeVisible();
    await page.getByRole("button", { name: "Record payment" }).click();
    await dialog.getByLabel("How").selectOption("tds");
    await dialog.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  });

  await test.step("the numbers reach the dashboard and GST report", async () => {
    await page.getByRole("link", { name: "Overview" }).click();
    await expect(page.getByText("₹55,079.47").first()).toBeVisible();
    await page.getByRole("link", { name: "GST reports" }).click();
    await expect(page.getByText("₹50,999.50").first()).toBeVisible();
    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Sales register/ }).click()]);
    expect(await readFile(await csv.path(), "utf8")).toContain("Acme Pvt Ltd");
  });

  await test.step("set up a recurring invoice", async () => {
    await page.getByRole("link", { name: "Recurring" }).click();
    await page.getByRole("button", { name: "New schedule" }).click();
    await page.getByLabel("Name").first().fill("Monthly retainer");
    await page.getByLabel("Name").nth(1).fill("Beta LLP");
    await page.getByLabel("Description").fill("Retainer");
    await page.getByLabel("Price each").fill("10000");
    await page.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByText("Monthly retainer")).toBeVisible();
    await page.getByRole("link", { name: "Invoices" }).click();
    await expect(page.getByText("Beta LLP")).toBeVisible();
  });
  expect(errors).toEqual([]);
});

test("fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  for (const path of ["/", "/invoices", "/invoices/new", "/recurring", "/reports", "/profile"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
});
