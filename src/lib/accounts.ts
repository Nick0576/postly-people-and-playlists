import { supabase } from "@/integrations/supabase/client";
import { ensureProfile } from "@/lib/postly";

const ACCOUNTS_KEY = "postly-accounts";
const ACTIVE_ACCOUNT_KEY = "postly-active-account";

export interface StoredAccount {
  id: string;
  email: string;
  access_token: string;
  refresh_token: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
}

export function getStoredAccounts(): StoredAccount[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const data = localStorage.getItem(ACCOUNTS_KEY);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveStoredAccounts(accounts: StoredAccount[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getActiveAccountId(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(ACTIVE_ACCOUNT_KEY);
}

export function setActiveAccountId(accountId: string): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, accountId);
}

export async function addAccount(email: string, password: string): Promise<StoredAccount> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  
  const session = data.session;
  if (!session) throw new Error("No session returned");

  // Get user profile
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name,username,avatar_url")
    .eq("id", session.user.id)
    .maybeSingle();

  const account: StoredAccount = {
    id: session.user.id,
    email: session.user.email || email,
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    display_name: profile?.display_name || "",
    username: profile?.username || "",
    avatar_url: profile?.avatar_url ?? null,
  };

  const accounts = getStoredAccounts();
  if (accounts.length >= 5) {
    throw new Error("Maximum 5 accounts allowed");
  }

  // Check if account already exists
  if (accounts.some(a => a.id === account.id)) {
    throw new Error("Account already added");
  }

  accounts.push(account);
  saveStoredAccounts(accounts);
  setActiveAccountId(account.id);
  
  return account;
}

export async function switchAccount(accountId: string): Promise<void> {
  const accounts = getStoredAccounts();
  const account = accounts.find(a => a.id === accountId);
  if (!account) throw new Error("Account not found");

  // Sign out current session
  await supabase.auth.signOut();

  // Restore the stored session. Passwords are never persisted, so an expired
  // refresh token requires removing and re-adding the account.
  const { data, error } = await supabase.auth.setSession({
    access_token: account.access_token,
    refresh_token: account.refresh_token,
  });

  if (error || !data.session) {
    console.error("Switch account error:", error);
    throw new Error(
      "Failed to switch account. Your saved session has expired; please remove and re-add this account.",
    );
  }

  // Verify the session is valid by checking the user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.id !== accountId) {
    throw new Error("Session verification failed");
  }

  // Update stored account with fresh tokens
  account.access_token = data.session.access_token;
  account.refresh_token = data.session.refresh_token;

  saveStoredAccounts(accounts.map(a => (a.id === accountId ? account : a)));
  setActiveAccountId(accountId);
}

export function removeAccount(accountId: string): void {
  const accounts = getStoredAccounts();
  const filtered = accounts.filter(a => a.id !== accountId);
  saveStoredAccounts(filtered);

  // If removing active account, clear active
  if (getActiveAccountId() === accountId) {
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  }
}

export function getActiveAccount(): StoredAccount | null {
  const activeId = getActiveAccountId();
  if (!activeId) return null;
  const accounts = getStoredAccounts();
  return accounts.find(a => a.id === activeId) || null;
}

export async function updateAccountProfile(accountId: string): Promise<void> {
  const accounts = getStoredAccounts();
  const index = accounts.findIndex(a => a.id === accountId);
  if (index === -1) return;

  // Temporarily switch to this account to get profile
  const account = accounts[index]!;
  const { error } = await supabase.auth.setSession({
    access_token: account.access_token,
    refresh_token: account.refresh_token,
  });

  if (!error) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name,username,avatar_url")
      .eq("id", accountId)
      .maybeSingle();

    if (profile) {
      accounts[index] = {
        ...account,
        display_name: profile.display_name,
        username: profile.username,
        avatar_url: profile.avatar_url,
      };
      saveStoredAccounts(accounts);
    }
  }
}

export interface CreatePartnerAccountResult {
  /** The newly created account, or null when email confirmation is required. */
  account: StoredAccount | null;
  /** True when Supabase needs the email to be confirmed before the account works. */
  needsConfirmation: boolean;
}

/**
 * Creates a brand-new account (e.g. for the user's girlfriend/boyfriend) and
 * saves it to the account switcher so the user can control it. The account that
 * was active before this call is restored afterwards, so creating a partner
 * account never signs the user out of their own account.
 */
export async function createPartnerAccount(params: {
  email: string;
  password: string;
  username: string;
  displayName: string;
}): Promise<CreatePartnerAccountResult> {
  const cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (cleanUsername.length < 3) {
    throw new Error("Username needs at least 3 letters or numbers.");
  }
  if (params.password.length < 6) {
    throw new Error("Password needs at least 6 characters.");
  }

  // Remember the current session so we can hand control back at the end.
  const { data: currentData } = await supabase.auth.getSession();
  const currentSession = currentData.session;

  const restore = async () => {
    if (!currentSession) return;
    await supabase.auth.setSession({
      access_token: currentSession.access_token,
      refresh_token: currentSession.refresh_token,
    });
    setActiveAccountId(currentSession.user.id);
  };

  const { data, error } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      emailRedirectTo: `${window.location.origin}/love-continuation-protests`,
      data: { username: cleanUsername, display_name: params.displayName || cleanUsername },
    },
  });
  if (error) {
    await restore();
    throw error;
  }

  const session = data.session;
  // Email confirmation is enabled: there is no session yet, so the account
  // cannot be controlled until the email is confirmed and it is added.
  if (!session) {
    await restore();
    return { account: null, needsConfirmation: true };
  }

  // Create the profile row while signed in as the new (partner) account.
  let displayName = params.displayName || cleanUsername;
  let avatarUrl: string | null = null;
  try {
    await ensureProfile();
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name,username,avatar_url")
      .eq("id", session.user.id)
      .maybeSingle();
    if (profile) {
      displayName = profile.display_name || displayName;
      avatarUrl = profile.avatar_url ?? null;
    }
  } catch (e) {
    console.error("Failed to create partner profile:", e);
  }

  const account: StoredAccount = {
    id: session.user.id,
    email: session.user.email || params.email,
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    display_name: displayName,
    username: cleanUsername,
    avatar_url: avatarUrl,
  };

  const accounts = getStoredAccounts();
  const existingIndex = accounts.findIndex(a => a.id === account.id);
  if (existingIndex === -1 && accounts.length >= 5) {
    await restore();
    throw new Error("Maximum 5 accounts allowed");
  }
  if (existingIndex >= 0) accounts[existingIndex] = account;
  else accounts.push(account);
  saveStoredAccounts(accounts);

  // Hand control back to whoever was signed in before.
  await restore();

  return { account, needsConfirmation: false };
}
