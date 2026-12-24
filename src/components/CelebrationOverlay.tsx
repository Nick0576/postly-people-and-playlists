import { useCallback, useEffect, useState } from "react";
import {
  celebrationDuration,
  clearPendingCelebration,
  consumePendingCelebration,
  onCelebration,
  type CelebrationEvent,
  type CelebrationOption,
} from "@/lib/love-points";

type Particle = {
  id: number;
  left: number;
  delay: number;
  duration: number;
  size: number;
  emoji?: string;
  color?: string;
};

const HEARTS = ["❤️", "💕", "💖", "💘", "💗"];
const SPARKLES = ["✨", "⭐", "🌟"];

function rand(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function buildParticles(option: CelebrationOption): Particle[] {
  const count = option.kind === "gif" ? 16 : 32;
  const particles: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const particle: Particle = {
      id: i,
      left: rand(2, 96),
      delay: rand(0, 1.2),
      duration: rand(2.2, 4),
      size: rand(16, 34),
    };
    if (option.id === "confetti") {
      particle.color = `hsl(${Math.floor(rand(0, 360))} 90% 60%)`;
    } else if (option.id === "sparkles") {
      particle.emoji = SPARKLES[i % SPARKLES.length];
    } else {
      particle.emoji = HEARTS[i % HEARTS.length];
    }
    particles.push(particle);
  }
  return particles;
}

export function CelebrationOverlay() {
  const [event, setEvent] = useState<CelebrationEvent | null>(null);
  const [particles, setParticles] = useState<Particle[]>([]);

  const start = useCallback((next: CelebrationEvent) => {
    setParticles(buildParticles(next.option));
    setEvent(next);
  }, []);

  useEffect(() => {
    const off = onCelebration((next) => {
      // A live overlay is handling this one, so it no longer needs replaying.
      clearPendingCelebration();
      start(next);
    });
    // Play a celebration that was triggered while the overlay was between
    // mounts (e.g. right before navigating to the feed after posting).
    const pendingEvent = consumePendingCelebration();
    if (pendingEvent) start(pendingEvent);
    return off;
  }, [start]);

  useEffect(() => {
    if (!event) return;
    const timer = setTimeout(() => setEvent(null), celebrationDuration(event.option));
    return () => clearTimeout(timer);
  }, [event]);

  if (!event) return null;

  const option = event.option;
  const falls = option.id === "love-rain";
  const duration = celebrationDuration(option);

  return (
    <div className="lc-overlay" aria-hidden="true" style={{ animationDuration: `${duration}ms` }}>
      {particles.map((p) => (
        <span
          key={p.id}
          className={`lc-particle ${falls ? "lc-fall" : "lc-rise"}`}
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            ...(falls ? { top: "-10vh" } : { bottom: "-10vh" }),
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        >
          {p.color ? (
            <span
              className="lc-confetti-bar"
              style={{ backgroundColor: p.color, width: `${p.size / 2}px`, height: `${p.size}px` }}
            />
          ) : (
            p.emoji
          )}
        </span>
      ))}

      {option.kind === "gif" && option.url && (
        <div className="lc-gif-wrap">
          <img src={option.url} alt="" className="lc-gif" />
        </div>
      )}

      <div className="lc-badge" style={{ animationDuration: `${duration}ms` }}>
        +{event.points} love points
      </div>
    </div>
  );
}
