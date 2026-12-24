import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MusicPicker, type MusicPick } from "@/components/MusicPicker";
import { GifPicker } from "@/components/GifPicker";
import { supabase } from "@/integrations/supabase/client";
import { ensureProfile, currentUserId, uploadMedia, type Profile, getChatBubbleFromStorage, saveChatBubbleToStorage, unblockUser, getBlockedUsers } from "@/lib/postly";
import { applyTheme, getTheme, setTheme, type Theme } from "@/lib/theme";
import {
  LOVE_POINTS_PER_POST,
  CELEBRATION_OPTIONS,
  CUSTOM_GIF_ID,
  DEFAULT_CELEBRATION,
  getCelebration,
  getLovePoints,
  setCelebration,
  setCustomGif,
  celebrationById,
  triggerCelebration,
  type CelebrationOption,
} from "@/lib/love-points";
import { createPartnerAccount } from "@/lib/accounts";
import {
  SINGLE_RELATIONSHIP,
  getLocalRelationship,
  relationshipFromProfile,
  saveRelationship,
  type RelationshipInfo,
} from "@/lib/relationship";
import { toast } from "sonner";

type RelationshipPartner = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Love Continuation" },
      { name: "description", content: "Edit your Love Continuation profile, switch theme and donate a file." },
      { property: "og:title", content: "Settings — Love Continuation" },
      { property: "og:description", content: "Edit your profile, switch theme and donate a file." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [theme, setThemeState] = useState<Theme>("light");
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [chatBubbleText, setChatBubbleText] = useState("");
  const [chatBubbleEnabled, setChatBubbleEnabled] = useState(false);
  const [chatBubbleMusicVideoId, setChatBubbleMusicVideoId] = useState<string | "">("");
  const [chatBubbleMusicTitle, setChatBubbleMusicTitle] = useState<string | "">("");
  const [chatBubbleMusicClipStart, setChatBubbleMusicClipStart] = useState<number | null>(null);
  const [chatBubbleMusicClipEnd, setChatBubbleMusicClipEnd] = useState<number | null>(null);
  const [profileViewHistoryEnabled, setProfileViewHistoryEnabled] = useState(true);
  const [lovePoints, setLovePoints] = useState(0);
  const [celebration, setCelebrationState] = useState<string>(DEFAULT_CELEBRATION);
  const [customGifUrl, setCustomGifUrl] = useState<string | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taps = useRef(0);
  const hasClipColumnsRef = useRef(true);

  // Relationship status
  const [relationshipStatus, setRelationshipStatus] = useState<"single" | "relationship">("single");
  const [partner, setPartner] = useState<RelationshipPartner | null>(null);
  const [partnerQuery, setPartnerQuery] = useState("");
  const [partnerResults, setPartnerResults] = useState<RelationshipPartner[]>([]);
  const [searchingPartner, setSearchingPartner] = useState(false);
  const [savingRelationship, setSavingRelationship] = useState(false);

  // Create partner account
  const [newPartnerUsername, setNewPartnerUsername] = useState("");
  const [newPartnerDisplayName, setNewPartnerDisplayName] = useState("");
  const [newPartnerEmail, setNewPartnerEmail] = useState("");
  const [newPartnerPassword, setNewPartnerPassword] = useState("");
  const [creatingPartner, setCreatingPartner] = useState(false);

  useEffect(() => {
    const theme = getTheme();
    setThemeState(theme);
    applyTheme(theme);
  }, []);

  const { data: me, error: queryError, isError } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        const uid = await ensureProfile();
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", uid)
          .maybeSingle();
        if (error) throw error;
        const p = data as Profile | null;
        // The music-clip columns are added by migration
        // 20260917_add_music_clip_to_profiles.sql; skip them in the update
        // payload until the migration has been applied to the database.
        hasClipColumnsRef.current = p ? "chat_bubble_music_clip_start" in p : false;
        setName(p?.display_name ?? "");
        setBio(p?.bio ?? "");
        
        // Try to load from database, fall back to localStorage
        const dbBubbleText = p?.chat_bubble_text;
        const dbBubbleEnabled = p?.chat_bubble_enabled;
        const localBubble = getChatBubbleFromStorage();
        
        setChatBubbleText(dbBubbleText ?? localBubble?.text ?? "");
        setChatBubbleEnabled(dbBubbleEnabled ?? localBubble?.enabled ?? false);
        setChatBubbleMusicVideoId(p?.chat_bubble_music_video_id ?? "");
        setChatBubbleMusicTitle(p?.chat_bubble_music_title ?? "");
        setChatBubbleMusicClipStart(p?.chat_bubble_music_clip_start ?? null);
        setChatBubbleMusicClipEnd(p?.chat_bubble_music_clip_end ?? null);
        setProfileViewHistoryEnabled(p?.profile_view_history_enabled ?? true);
        setLovePoints(getLovePoints(uid));
        const chosen = getCelebration(uid);
        setCelebrationState(chosen.id);
        setCustomGifUrl(chosen.id === CUSTOM_GIF_ID ? (chosen.url ?? null) : null);

        // Relationship status: read the profile column when available, else the
        // local cache so it keeps working before the migration is applied.
        const rel: RelationshipInfo =
          relationshipFromProfile(p) ?? getLocalRelationship(uid) ?? SINGLE_RELATIONSHIP;
        setRelationshipStatus(rel.status);
        if (rel.status === "relationship" && rel.partnerId) {
          const { data: partnerProfile } = await supabase
            .from("profiles")
            .select("id,username,display_name,avatar_url")
            .eq("id", rel.partnerId)
            .maybeSingle();
          setPartner(
            partnerProfile ?? {
              id: rel.partnerId,
              username: rel.partnerUsername ?? "",
              display_name: rel.partnerDisplayName,
              avatar_url: null,
            },
          );
        } else {
          setPartner(null);
        }
        return p;
      } catch (e) {
        setError(e instanceof Error ? e.message : ((e as { message?: string })?.message ?? String(e)));
        throw e;
      }
    },
  });

  const { data: blockedUsers } = useQuery({
    queryKey: ["blocked-users"],
    queryFn: async () => {
      const blockedIds = await getBlockedUsers();
      if (blockedIds.length === 0) return [];
      const { data } = await supabase
        .from("profiles")
        .select("id,username,display_name,avatar_url")
        .in("id", blockedIds);
      return data ?? [];
    },
  });

  const unblockMutation = useMutation({
    mutationFn: async (blockedUserId: string) => {
      await unblockUser(blockedUserId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["blocked-users"] });
    },
  });

  // Debounced search for the relationship partner (any account on the app).
  useEffect(() => {
    if (relationshipStatus !== "relationship" || partner) {
      setPartnerResults([]);
      return;
    }
    const query = partnerQuery.trim();
    if (!query) {
      setPartnerResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingPartner(true);
      try {
        const { data } = await supabase
          .from("profiles")
          .select("id,username,display_name,avatar_url")
          .ilike("username", `%${query}%`)
          .limit(10);
        if (!cancelled) setPartnerResults((data ?? []).filter((u) => u.id !== me?.id));
      } catch (e) {
        console.error("Partner search failed:", e);
        if (!cancelled) setPartnerResults([]);
      } finally {
        if (!cancelled) setSearchingPartner(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [partnerQuery, relationshipStatus, partner, me?.id]);

  async function save(avatar_url?: string, isBanner?: boolean) {
    if (!me) return;
    try {
      // Save to localStorage as fallback
      saveChatBubbleToStorage(chatBubbleText, chatBubbleEnabled);
      
      // Try to save to database
      const { error } = await supabase
        .from("profiles")
        .update({ 
          display_name: name, 
          bio, 
          chat_bubble_text: chatBubbleText,
          chat_bubble_enabled: chatBubbleEnabled,
          chat_bubble_music_video_id: chatBubbleMusicVideoId,
          chat_bubble_music_title: chatBubbleMusicTitle,
          profile_view_history_enabled: profileViewHistoryEnabled,
          ...(avatar_url && !isBanner ? { avatar_url } : {}),
          ...(avatar_url && isBanner ? { banner_url: avatar_url } : {}),
          // Music-clip columns are added by migration
          // 20260917_add_music_clip_to_profiles.sql; only send them once the
          // migration has been applied (detected at profile load).
          ...((hasClipColumnsRef.current
            ? {
                chat_bubble_music_clip_start: chatBubbleMusicClipStart,
                chat_bubble_music_clip_end: chatBubbleMusicClipEnd,
              }
            : {}) as Record<string, number | null>),
        })
        .eq("id", me.id);
      
      // If database update fails, still show success since localStorage saved
      if (error) {
        console.warn("Failed to save chat bubble to database, saved to localStorage instead:", error);
      }
      
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) {
      console.error("Failed to save profile:", e);
      alert("Failed to save profile. Please try again.");
    }
  }

  function secretTap() {
    taps.current += 1;
    if (taps.current >= 5) {
      taps.current = 0;
      void navigate({ to: "/love" });
    }
  }

  function chooseCelebration(id: string) {
    if (!me) return;
    setCelebration(me.id, id);
    setCelebrationState(id);
  }

  function chooseCustomGif(url: string) {
    if (!me) return;
    setCustomGif(me.id, url);
    setCelebration(me.id, CUSTOM_GIF_ID);
    setCelebrationState(CUSTOM_GIF_ID);
    setCustomGifUrl(url);
    setShowGifPicker(false);
  }

  async function saveRelationshipStatus() {
    if (!me) return;
    setSavingRelationship(true);
    try {
      if (relationshipStatus === "single") {
        await saveRelationship(me.id, { ...SINGLE_RELATIONSHIP });
      } else {
        if (!partner) {
          toast.error("Search and pick your partner first");
          return;
        }
        await saveRelationship(me.id, {
          status: "relationship",
          partnerId: partner.id,
          partnerUsername: partner.username,
          partnerDisplayName: partner.display_name,
        });
      }
      toast.success("Relationship updated");
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save relationship");
    } finally {
      setSavingRelationship(false);
    }
  }

  async function createPartner() {
    if (!newPartnerUsername.trim() || !newPartnerEmail.trim() || !newPartnerPassword) {
      toast.error("Fill in username, email and password");
      return;
    }
    setCreatingPartner(true);
    try {
      const res = await createPartnerAccount({
        email: newPartnerEmail.trim(),
        password: newPartnerPassword,
        username: newPartnerUsername,
        displayName: newPartnerDisplayName,
      });
      if (res.needsConfirmation) {
        toast.success("Account created — confirm the email, then add it from the account menu.");
        setNewPartnerUsername("");
        setNewPartnerDisplayName("");
        setNewPartnerEmail("");
        setNewPartnerPassword("");
      } else {
        toast.success("Partner account created. Switch to it from the account menu.");
        window.location.reload();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create account");
    } finally {
      setCreatingPartner(false);
    }
  }

  const errorText = (e: unknown) => e instanceof Error ? e.message : ((e as { message?: string })?.message ?? String(e));

  const previewOption: CelebrationOption =
    celebration === CUSTOM_GIF_ID
      ? { id: CUSTOM_GIF_ID, label: "My GIF", kind: "gif", url: customGifUrl ?? undefined }
      : celebrationById(celebration);

  return (
    <AppShell title="Settings">
      {(error || queryError) && (
        <div className="mb-4 rounded-lg border border-red-500 bg-red-50 p-4 dark:bg-red-950/20">
          <h3 className="font-semibold text-red-900 dark:text-red-100">Error loading settings</h3>
          <p className="mt-1 text-sm text-red-700 dark:text-red-300">{errorText(error || queryError)}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => {
              navigator.clipboard.writeText(errorText(error || queryError));
              alert("Error copied to clipboard");
            }}
          >
            Copy Error
          </Button>
        </div>
      )}
      <div className="space-y-6">
        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Profile</h2>
          <div className="space-y-1">
            <Label htmlFor="name">Display name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bio">Bio</Label>
            <Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="avatar">Profile photo</Label>
            <Input
              id="avatar"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await save(await uploadMedia(f));
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="banner">Banner image</Label>
            <Input
              id="banner"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await save(await uploadMedia(f), true);
              }}
            />
          </div>
          <Button onClick={() => void save()}>{saved ? "Saved" : "Save"}</Button>
          {me && (
            <Button asChild variant="outline" className="w-full">
              <Link to="/u/$username" params={{ username: me.username }}>
                View Profile
              </Link>
            </Button>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Relationship</h2>
          <p className="text-xs text-muted-foreground">This shows on your profile.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="relationshipStatus"
                className="h-4 w-4"
                checked={relationshipStatus === "single"}
                onChange={() => {
                  setRelationshipStatus("single");
                  setPartner(null);
                }}
              />
              Single
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="relationshipStatus"
                className="h-4 w-4"
                checked={relationshipStatus === "relationship"}
                onChange={() => setRelationshipStatus("relationship")}
              />
              In a relationship
            </label>
          </div>

          {relationshipStatus === "relationship" && (
            <div className="space-y-2">
              {partner ? (
                <div className="flex items-center gap-3 rounded-lg border p-2">
                  <Avatar url={partner.avatar_url} name={partner.display_name || partner.username} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{partner.display_name || partner.username}</p>
                    <p className="truncate text-xs text-muted-foreground">@{partner.username}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPartner(null);
                      setPartnerQuery("");
                    }}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <>
                  <Label htmlFor="partnerSearch">Search for your partner's account</Label>
                  <Input
                    id="partnerSearch"
                    value={partnerQuery}
                    onChange={(e) => setPartnerQuery(e.target.value)}
                    placeholder="Search username..."
                  />
                  {searchingPartner && <p className="text-xs text-muted-foreground">Searching...</p>}
                  {!searchingPartner && partnerQuery.trim() && partnerResults.length === 0 && (
                    <p className="text-xs text-muted-foreground">No accounts found.</p>
                  )}
                  {partnerResults.length > 0 && (
                    <div className="divide-y overflow-hidden rounded-lg border">
                      {partnerResults.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setPartner(u);
                            setPartnerResults([]);
                          }}
                          className="flex w-full items-center gap-3 p-2 text-left hover:bg-muted"
                        >
                          <Avatar url={u.avatar_url} name={u.display_name || u.username} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{u.display_name || u.username}</p>
                            <p className="truncate text-xs text-muted-foreground">@{u.username}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <Button onClick={() => void saveRelationshipStatus()} disabled={savingRelationship}>
            {savingRelationship ? "Saving..." : "Save relationship"}
          </Button>
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Create your girlfriend/boyfriend's account</h2>
          <p className="text-xs text-muted-foreground">
            Make an account for your partner. You'll stay signed in as yourself and can switch to
            control their account from the account menu (up to 5 accounts).
          </p>
          <div className="space-y-1">
            <Label htmlFor="newPartnerUsername">Username</Label>
            <Input
              id="newPartnerUsername"
              value={newPartnerUsername}
              onChange={(e) => setNewPartnerUsername(e.target.value)}
              placeholder="their_username"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="newPartnerDisplayName">Display name</Label>
            <Input
              id="newPartnerDisplayName"
              value={newPartnerDisplayName}
              onChange={(e) => setNewPartnerDisplayName(e.target.value)}
              placeholder="Their name"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="newPartnerEmail">Email</Label>
            <Input
              id="newPartnerEmail"
              type="email"
              value={newPartnerEmail}
              onChange={(e) => setNewPartnerEmail(e.target.value)}
              placeholder="partner@example.com"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="newPartnerPassword">Password</Label>
            <Input
              id="newPartnerPassword"
              type="password"
              value={newPartnerPassword}
              onChange={(e) => setNewPartnerPassword(e.target.value)}
              placeholder="At least 6 characters"
            />
          </div>
          <Button onClick={() => void createPartner()} disabled={creatingPartner}>
            {creatingPartner ? "Creating..." : "Create account"}
          </Button>
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Chat Bubble</h2>
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="chatBubbleEnabled"
              checked={chatBubbleEnabled}
              onChange={(e) => setChatBubbleEnabled(e.target.checked)}
              className="h-4 w-4"
            />
            <Label htmlFor="chatBubbleEnabled">Enable chat bubble on profile</Label>
          </div>
          <div className="space-y-1">
            <Label htmlFor="chatBubbleText">Bubble text</Label>
            <Input
              id="chatBubbleText"
              value={chatBubbleText}
              onChange={(e) => setChatBubbleText(e.target.value)}
              placeholder="Short text for your bubble..."
              maxLength={50}
            />
            <p className="text-xs text-muted-foreground">Max 50 characters</p>
          </div>
          <div className="space-y-1">
            <Label>Bubble Music</Label>
            {chatBubbleMusicVideoId ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{chatBubbleMusicTitle}</p>
                <Button variant="outline" size="sm" onClick={() => {
                  setChatBubbleMusicVideoId("");
                  setChatBubbleMusicTitle("");
                  setChatBubbleMusicClipStart(null);
                  setChatBubbleMusicClipEnd(null);
                  void save();
                }}>
                  Remove Music
                </Button>
              </div>
            ) : (
              <MusicPicker onPick={(m: MusicPick) => {
                setChatBubbleMusicVideoId(m.videoId);
                setChatBubbleMusicTitle(m.title);
                void save();
              }} />
            )}
          </div>
                    <Button onClick={() => void save()}>{saved ? "Saved" : "Save"}</Button>
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Privacy</h2>
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="profileViewHistoryEnabled"
              checked={profileViewHistoryEnabled}
              onChange={(e) => setProfileViewHistoryEnabled(e.target.checked)}
              className="h-4 w-4"
            />
            <Label htmlFor="profileViewHistoryEnabled">Profile View History</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            When ON, your profile visits are recorded and you can see who viewed your profile. When OFF, your visits are not recorded and you cannot see who viewed your profile.
          </p>
          <Button onClick={() => void save()}>{saved ? "Saved" : "Save"}</Button>
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Blocked Accounts</h2>
          {blockedUsers && blockedUsers.length > 0 ? (
            <div className="space-y-3">
              {blockedUsers.map((user) => (
                <div key={user.id} className="flex items-center gap-3 p-2 rounded-lg border">
                  <Avatar url={user.avatar_url} name={user.display_name} size={40} />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{user.display_name || user.username}</p>
                    <p className="text-sm text-muted-foreground">@{user.username}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => unblockMutation.mutate(user.id)}
                  >
                    Unblock
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No blocked accounts</p>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Appearance</h2>
          <Button
            variant="outline"
            onClick={() => {
              const next: Theme = theme === "dark" ? "light" : "dark";
              setTheme(next);
              setThemeState(next);
            }}
          >
            {theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          </Button>
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Love Points &amp; Celebration</h2>
          <p className="text-sm text-muted-foreground">
            You have <span className="font-bold text-primary">{lovePoints}</span> love points. You earn{" "}
            {LOVE_POINTS_PER_POST} love points every time you post.
          </p>
          <p className="text-xs text-muted-foreground">
            Pick what plays on screen when you make a new post.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {CELEBRATION_OPTIONS.map((option) => {
              const selected = celebration === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => chooseCelebration(option.id)}
                  aria-pressed={selected}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition ${
                    selected ? "border-primary ring-2 ring-primary" : "border-border"
                  }`}
                >
                  {option.kind === "gif" && option.url ? (
                    <img
                      src={option.url}
                      alt={option.label}
                      loading="lazy"
                      className="h-16 w-full rounded-lg object-cover"
                    />
                  ) : (
                    <span className="flex h-16 items-center justify-center text-3xl">
                      {option.id === "confetti" ? "🎉" : option.id === "sparkles" ? "✨" : option.id === "love-rain" ? "💞" : "❤️"}
                    </span>
                  )}
                  <span className="text-xs">{option.label}</span>
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            <Button
              variant={celebration === CUSTOM_GIF_ID ? "default" : "outline"}
              size="sm"
              onClick={() => setShowGifPicker((v) => !v)}
            >
              {customGifUrl ? "Change my GIF" : "Pick my own GIF"}
            </Button>
            {celebration === CUSTOM_GIF_ID && customGifUrl && (
              <img src={customGifUrl} alt="My celebration GIF" className="w-40 rounded-lg object-cover" />
            )}
          </div>
          <Button
            variant="outline"
            onClick={() => triggerCelebration({ option: previewOption, points: LOVE_POINTS_PER_POST })}
          >
            Preview
          </Button>
          {showGifPicker && me && <GifPicker customerId={me.id} onPick={(gif) => chooseCustomGif(gif.url)} />}
        </section>

        <section className="space-y-3 rounded-2xl border p-4">
          <h2 className="font-semibold">Support</h2>
          <Button onClick={() => void navigate({ to: "/donate" })}>Donate a File</Button>
        </section>

        <section className="rounded-2xl border p-4">
          <Button variant="outline" onClick={async () => {
            await supabase.auth.signOut();
            void navigate({ to: "/auth" });
          }}>
            Log out
          </Button>
        </section>

        <section className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
          <h2 className="font-semibold text-red-900 dark:text-red-100">Danger Zone</h2>
          <p className="mt-2 text-sm text-red-700 dark:text-red-300">
            Deleting your account is permanent and cannot be undone.
          </p>
          <Button
            variant="destructive"
            className="mt-3"
            onClick={async () => {
              if (confirm("Are you sure you want to delete your account? This action cannot be undone.")) {
                const uid = await currentUserId();
                await supabase.from("stories").delete().eq("user_id", uid);
                await supabase.from("posts").delete().eq("user_id", uid);
                await supabase.from("messages").delete().or(`sender_id.eq.${uid},recipient_id.eq.${uid}`);
                await supabase.from("follows").delete().or(`follower_id.eq.${uid},following_id.eq.${uid}`);
                await supabase.from("love_answers").delete().eq("user_id", uid);
                await supabase.from("profiles").delete().eq("id", uid);
                await supabase.auth.signOut();
                void navigate({ to: "/auth" });
              }
            }}
          >
            Delete Account
          </Button>
        </section>
      </div>
    </AppShell>
  );
}
