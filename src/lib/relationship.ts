/**
 * Relationship status ("single" / "in a relationship with <account>").
 *
 * Stored on the `profiles` row so it can show on any profile, cached in
 * localStorage so it keeps working (per account) until the relationship
 * migration has been applied to the database.
 */
import { supabase } from "@/integrations/supabase/client";

export type RelationshipStatus = "single" | "relationship";

export interface RelationshipInfo {
  status: RelationshipStatus;
  partnerId: string | null;
  partnerUsername: string | null;
  partnerDisplayName: string | null;
}

const LS_KEY = "lc-relationships";

function readAll(): Record<string, RelationshipInfo> {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, RelationshipInfo>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota / privacy-mode errors.
  }
}

export function getLocalRelationship(userId: string): RelationshipInfo | null {
  return readAll()[userId] ?? null;
}

export function setLocalRelationship(userId: string, info: RelationshipInfo): void {
  const map = readAll();
  map[userId] = info;
  writeAll(map);
}

export const SINGLE_RELATIONSHIP: RelationshipInfo = {
  status: "single",
  partnerId: null,
  partnerUsername: null,
  partnerDisplayName: null,
};

/**
 * Reads the relationship stored on a profile row. Returns null when the columns
 * are missing (migration not applied) so callers can fall back to the cache.
 */
export function relationshipFromProfile(profile: unknown): RelationshipInfo | null {
  const p = profile as {
    relationship_status?: string | null;
    partner_id?: string | null;
  } | null;
  if (!p) return null;
  if (p.relationship_status === "single") return { ...SINGLE_RELATIONSHIP };
  if (p.relationship_status === "relationship" && p.partner_id) {
    return {
      status: "relationship",
      partnerId: p.partner_id,
      partnerUsername: null,
      partnerDisplayName: null,
    };
  }
  return null;
}

/** Persists the relationship to the profile row (best effort) and the cache. */
export async function saveRelationship(userId: string, info: RelationshipInfo): Promise<void> {
  setLocalRelationship(userId, info);
  try {
    await (supabase as unknown as { from: (t: string) => any })
      .from("profiles")
      .update({ relationship_status: info.status, partner_id: info.partnerId })
      .eq("id", userId);
  } catch {
    // The relationship columns may not exist yet; the cache keeps it working.
  }
}
