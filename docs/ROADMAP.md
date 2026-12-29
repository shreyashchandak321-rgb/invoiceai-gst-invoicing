# Roadmap

## Needs government or partner access

**Not built. Marked as stubs in `backend/services/compliance.ts`, which always answers 501.** An IRN or e-way bill number is only real if the government system returned it, so the app never makes one up.

| Feature | What it takes |
|---|---|
| e-Invoice (IRN and signed QR) | Sandbox access through a GST Suvidha Provider (GSP), a real GSTIN's credentials, and the current invoice schema. Also: structured addresses with PIN codes, a unit for each item, and storing the acknowledgement |
| E-way bill | The same access, plus transporter and vehicle details |
| Filing GSTR-1 | GSTN access through a GSP and the taxpayer's OTP |
| Payment links that confirm themselves | A payment company account with business KYC, and signed webhooks |
| Automatic WhatsApp messages | WhatsApp Business Platform account, approved templates, and client opt-in |

## Next, no permission needed

1. **Credit notes**, linked to the original invoice, included in the GST summary.
2. **Bank statement matching:** upload a CSV, suggest matches by amount and reference, confirm by hand.
3. **Team access** with Clerk Organizations: owner, staff, and a read-only accountant.
4. **Rupee value on export invoices**, with the exchange rate and its source stored.
5. **Discounts, reverse charge and composition scheme.**
6. **Offline drafts** saved on the device and synced later.
7. **The whole app in Hindi.** Today that covers the client page and WhatsApp messages.
