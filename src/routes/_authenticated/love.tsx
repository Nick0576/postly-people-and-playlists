import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Media";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { LOVE_QUESTIONS, currentUserId, type Profile } from "@/lib/postly";
import { applyTheme, getTheme } from "@/lib/theme";

export const Route = createFileRoute("/_authenticated/love")({
  head: () => ({
    meta: [
      { title: "Love Mode — Postly" },
      { name: "description", content: "A hidden Postly game: answer 20 questions and see your match." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Love Mode — Postly" },
      { property: "og:description", content: "A hidden Postly matching game." },
    ],
  }),
  component: Love,
});

function Love() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<number[] | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    applyTheme(getTheme());
  }, []);

  const { data } = useQuery({
    queryKey: ["love"],
    queryFn: async () => {
      const me = await currentUserId();
      const [{ data: rows }, { data: iFollow }, { data: followMe }, { data: myProfile }] = await Promise.all([
        supabase.from("love_answers").select("user_id,answers,started_at"),
        supabase.from("follows").select("following_id").eq("follower_id", me),
        supabase.from("follows").select("follower_id").eq("following_id", me),
        supabase.from("profiles").select("id,username,display_name,avatar_url").eq("id", me).single()
      ]);
      const back = new Set((followMe ?? []).map((r) => r.follower_id));
      const mutuals = new Set((iFollow ?? []).map((r) => r.following_id).filter((id) => back.has(id)));
      const mine = rows?.find((r) => r.user_id === me);
      // Include all mutual followers, not just those with love_answers
      const others = (rows ?? []).filter((r) => r.user_id !== me && mutuals.has(r.user_id));
      const mutualsWithoutAnswers = Array.from(mutuals).filter(id => !others.find(o => o.user_id === id));
      
      let matches: { profile: Profile; score: number; started_at: string | null }[] = [];
      
      // Get profiles for all mutual followers (with and without answers)
      const allMutualIds = [...others.map(o => o.user_id), ...mutualsWithoutAnswers];
      if (allMutualIds.length > 0) {
        const { data: people } = await supabase
          .from("profiles")
          .select("id,username,display_name,bio,avatar_url")
          .in("id", allMutualIds);
        
        matches = (people ?? []).map((p) => {
          const theirs = others.find((o) => o.user_id === p.id);
          if (mine && theirs) {
            const same = (mine.answers as number[]).filter((a, i) => a !== -1 && a === (theirs.answers as number[])[i]).length;
            const score = Math.round((same / LOVE_QUESTIONS.length) * 100);
            return { 
              profile: p as Profile, 
              score,
              started_at: theirs.started_at
            };
          } else {
            return { 
              profile: p as Profile, 
              score: 0,
              started_at: theirs?.started_at || null
            };
          }
        }).sort((a, b) => b.score - a.score);
      }
      
      return { me, myProfile: myProfile as Profile, mine: mine, matches, mutuals: mutuals.size };
    },
    refetchInterval: 1000,
  });

  const locked = !!data && data.mutuals === 0;
  const answers = draft ?? data?.mine?.answers ?? null;
  const started = answers !== null && !locked;
  
  // Show profile pictures when BOTH current user AND mutual follower have love_answers entries
  const currentUserStarted = data?.mine !== null; // Has any love_answers entry
  const mutualStarted = (data?.matches?.length ?? 0) > 0; // Has any mutual followers
  const showProfilePictures = currentUserStarted && mutualStarted;
  const firstMatch = data?.matches?.[0]; // Just use first match regardless of started_at
  
  console.log('Love Mode debug:', {
    currentUserStarted,
    mutualStarted,
    showProfilePictures,
    mine: data?.mine,
    matches: data?.matches,
    firstMatch
  });

  async function startLoveMode() {
    if (!data) return;
    setDraft(Array(LOVE_QUESTIONS.length).fill(-1));
    
    // Record that user started Love Mode
    await supabase.from("love_answers").upsert({ 
      user_id: data.me, 
      answers: Array(LOVE_QUESTIONS.length).fill(-1),
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });
  }

  async function saveAll(list: number[]) {
    if (!data) return;
    await supabase.from("love_answers").upsert({ user_id: data.me, answers: list, updated_at: new Date().toISOString() });
    setDraft(null);
    setSaved(true);
    void qc.invalidateQueries({ queryKey: ["love"] });
    
    // Send waiting message and check for mutual submissions
    if (data.matches.length > 0) {
      for (const match of data.matches) {
        // Check if the other user has already submitted their answers
        const { data: otherAnswers } = await supabase
          .from("love_answers")
          .select("answers")
          .eq("user_id", match.profile.id)
          .single();
        
        if (otherAnswers) {
          // Both have submitted - compute compatibility and notify both sides
          const theirAnswers = otherAnswers.answers as number[];
          const same = list.filter((a, i) => a !== -1 && a === theirAnswers[i]).length;
          const score = Math.round((same / LOVE_QUESTIONS.length) * 100);

          const myName = data.myProfile?.display_name || data.myProfile?.username;
          const theirName = match.profile.display_name || match.profile.username;

          // Uses the SECURITY DEFINER RPC: verifies mutual-follow and writes
          // both sides of the conversation without allowing message forgery.
          await (supabase.rpc as unknown as (
            name: "send_love_match_notifications",
            args: { target_user_id: string; caller_content: string; target_content: string },
          ) => ReturnType<typeof supabase.rpc>)("send_love_match_notifications", {
            target_user_id: match.profile.id,
            caller_content: `Love Mode: You are ${score}% compatible with @${myName}! 💕`,
            target_content: `Love Mode: You are ${score}% compatible with @${theirName}! 💕`,
          });
        } else {
          // Only current user has submitted - send waiting message
          await supabase.from("messages").insert({
            sender_id: data.me,
            recipient_id: match.profile.id,
            content: "Waiting for you to submit your Love Mode answers... 💕",
            media_type: "love_waiting"
          });
        }
      }
    }
  }

  return (
    <AppShell 
      title={
        <div className="flex items-center gap-2">
          <span>Love Mode</span>
          {showProfilePictures && data?.myProfile && firstMatch && (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <Avatar url={data.myProfile.avatar_url} name={data.myProfile.display_name || data.myProfile.username} size={24} />
                <span className="text-xs">{data.myProfile.display_name || data.myProfile.username}</span>
              </div>
              <div className="flex items-center gap-1">
                <Avatar url={firstMatch.profile.avatar_url} name={firstMatch.profile.display_name || firstMatch.profile.username} size={24} />
                <span className="text-xs">{firstMatch.profile.display_name || firstMatch.profile.username}</span>
              </div>
            </div>
          )}
        </div>
      }
    >
      {locked && (
        <div className="rounded-2xl border p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Love Mode unlocks once you and another person follow each other.
          </p>
        </div>
      )}

      {!started && !locked && (
        <div className="rounded-2xl border p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Answer 20 quick questions. We only compare you with people you follow who follow you back.
          </p>
          <Button className="mt-4" onClick={() => void startLoveMode()}>
            Start
          </Button>
        </div>
      )}

      {started && !mutualStarted && (
        <div className="rounded-2xl border p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Waiting for other user to join Love Mode...
          </p>
        </div>
      )}

      {started && (
        <div className="space-y-3">
          {LOVE_QUESTIONS.map((q, i) => (
            <div key={q} className="rounded-xl border p-3">
              <p className="text-sm font-medium">{q}</p>
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  variant={answers[i] === 1 ? "default" : "outline"}
                  onClick={() => {
                    const next = [...answers];
                    next[i] = 1;
                    setDraft(next);
                  }}
                >
                  Yes
                </Button>
                <Button
                  size="sm"
                  variant={answers[i] === 0 ? "default" : "outline"}
                  onClick={() => {
                    const next = [...answers];
                    next[i] = 0;
                    setDraft(next);
                  }}
                >
                  No
                </Button>
              </div>
            </div>
          ))}
          <div className="space-y-2">
            <Button className="w-full" onClick={() => void saveAll(answers)}>
              Save answers
            </Button>
            {saved && data && data.matches.length > 0 && (
              <Button 
                className="w-full" 
                variant="outline"
                onClick={() => {
                  const match = data.matches[0];
                  if (match) navigate({ to: "/messages/$userId", params: { userId: match.profile.id } });
                }}
              >
                Go to chat to see results
              </Button>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
