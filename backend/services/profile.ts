import type { ProfileInput } from "../../shared/schemas.js";
import type { AssetKind, ProfileDto } from "../../shared/types.js";
import { conflict } from "../lib/errors.js";
import { Profile, type ProfileFields } from "../models/index.js";
import { assetUrls, storeAsset } from "./assets.js";

async function toDto(p: ProfileFields): Promise<ProfileDto> {
  return {
    businessName: p.businessName, email: p.email, phone: p.phone, address: p.address, stateCode: p.stateCode,
    gstin: p.gstin, upiId: p.upiId, defaultGstRate: p.defaultGstRate as ProfileInput["defaultGstRate"],
    defaultNotes: p.defaultNotes, signatoryName: p.signatoryName, signatoryTitle: p.signatoryTitle,
    assets: await assetUrls(p.owner, p.assetIds),
  };
}

export async function getProfile(owner: string): Promise<ProfileDto | null> {
  const p = await Profile.findOne({ owner }).lean<ProfileFields>();
  return p ? toDto(p) : null;
}

export async function requireProfile(owner: string): Promise<ProfileFields> {
  const p = await Profile.findOne({ owner }).lean<ProfileFields>();
  if (!p?.businessName) throw conflict("Fill in your business profile first");
  return p;
}

export async function saveProfile(owner: string, input: ProfileInput): Promise<ProfileDto> {
  const p = await Profile.findOneAndUpdate({ owner }, { $set: input }, { upsert: true, returnDocument: "after", runValidators: true }).lean<ProfileFields>();
  return toDto(p!);
}

export async function setAsset(owner: string, kind: AssetKind, image: Buffer | null): Promise<ProfileDto> {
  await requireProfile(owner);
  const value = image ? await storeAsset(owner, image) : "";
  const p = await Profile.findOneAndUpdate({ owner }, { $set: { [`assetIds.${kind}`]: value } }, { returnDocument: "after" }).lean<ProfileFields>();
  return toDto(p!);
}
