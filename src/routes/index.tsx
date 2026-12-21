import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyTheme, getTheme } from "@/lib/theme";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Love Continuation — Share posts, chat, connect" },
      {
        name: "description",
        content:
          "Love Continuation is a simple social app: post with photos, follow friends, comment in threads and chat in real time.",
      },
      { property: "og:title", content: "Love Continuation — Share posts, chat, connect" },
      {
        property: "og:description",
        content: "Post with photos, follow friends, comment and chat in real time on Love Continuation.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  useEffect(() => {
    applyTheme(getTheme());
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) window.location.replace("/love-continuation-protests");
    });
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-gradient-brand px-6 text-center">
      <img src="/favicon.png" alt="Love Continuation logo" className="h-24 w-24 rounded-3xl shadow-soft" />
      <div>
        <h1 className="text-4xl font-extrabold text-white">Love Continuation</h1>
        <p className="mt-2 max-w-sm text-white/85">
          Share posts and photos, follow friends, comment in threads and chat in real time.
        </p>
      </div>
      <Link
        to="/auth"
        className="rounded-full bg-white px-8 py-3 font-semibold text-foreground shadow-soft"
      >
        Get started
      </Link>
    </div>
  );
}
