import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyTheme, getTheme } from "@/lib/theme";
import { ChristmasGreeting, ChristmasLights } from "@/components/ChristmasDecor";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Love Continuation — Merry Christmas 2026 🎄" },
      {
        name: "description",
        content:
          "Love Continuation is a simple social app: post with photos, follow friends, comment in threads and chat in real time. Merry Christmas! Keep Love Alive. ❤️🎄",
      },
      { property: "og:title", content: "Love Continuation — Merry Christmas 2026 🎄" },
      {
        property: "og:description",
        content:
          "Post with photos, follow friends, comment and chat in real time on Love Continuation. Merry Christmas! Keep Love Alive. ❤️🎄",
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
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden bg-gradient-brand px-6 text-center">
      {/* Christmas lights draped across the top of the hero */}
      <div className="pointer-events-none absolute inset-x-0 top-0">
        <ChristmasLights count={20} />
      </div>

      <img
        src="/favicon.png"
        alt="Love Continuation logo"
        className="h-24 w-24 rounded-3xl shadow-soft ring-4 ring-white/30"
      />

      <div>
        <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1 text-sm font-semibold text-amber-100 backdrop-blur">
          🎄 Christmas 2026
        </span>
        <h1 className="mt-4 text-4xl font-extrabold text-white drop-shadow-sm sm:text-5xl">
          Love Continuation
        </h1>
        <ChristmasGreeting className="lc-greeting-hero mt-3" />
        <p className="mx-auto mt-2 max-w-sm text-white/85">
          Share posts and photos, follow friends, comment in threads and chat in real time.
        </p>
      </div>

      <Link
        to="/auth"
        className="rounded-full bg-white px-8 py-3 font-semibold text-primary shadow-soft transition-transform hover:scale-105"
      >
        Get started
      </Link>

      <div className="pointer-events-none absolute bottom-6 text-3xl opacity-90">🎁</div>
    </div>
  );
}
