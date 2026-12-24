/**
 * Love Continuation — love points + post celebration.
 *
 * Love points are stored per user in localStorage (the app already uses this
 * pattern for chat bubble / chat list metadata, and we cannot add DB columns
 * from here). The celebration choice is stored the same way.
 */

export const LOVE_POINTS_PER_POST = 10;

/** How long a celebration stays on screen. GIFs run longer than the built-in
 *  animations so the whole clip has time to play instead of being cut short. */
export const BUILTIN_CELEBRATION_MS = 3200;
export const GIF_CELEBRATION_MS = 9000;

/** Resolve how long a celebration should stay visible. */
export function celebrationDuration(option: CelebrationOption): number {
  if (option.duration) return option.duration;
  return option.kind === "gif" ? GIF_CELEBRATION_MS : BUILTIN_CELEBRATION_MS;
}

const POINTS_KEY = "lc-love-points";
const CELEBRATION_KEY = "lc-celebration";
const CELEBRATION_GIF_KEY = "lc-celebration-gif";

export const CUSTOM_GIF_ID = "custom-gif";

export type CelebrationOption = {
  id: string;
  label: string;
  kind: "builtin" | "gif";
  url?: string;
  /** Optional override for how long the celebration stays visible (ms). */
  duration?: number;
};

/** Built-in animations + a couple of ready-made GIFs to pick from. */
export const CELEBRATION_OPTIONS: CelebrationOption[] = [
  { id: "hearts", label: "Hearts", kind: "builtin" },
  { id: "confetti", label: "Confetti", kind: "builtin" },
  { id: "sparkles", label: "Sparkles", kind: "builtin" },
  { id: "love-rain", label: "Love Rain", kind: "builtin" },
  {
    id: "gif-hearts",
    label: "GIF Hearts",
    kind: "gif",
    url: "https://media.giphy.com/media/26tPplGWjN0xLybiU/giphy.gif",
    duration: GIF_CELEBRATION_MS,
  },
  {
    id: "gif-celebrate",
    label: "GIF Party",
    kind: "gif",
    url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif",
    duration: GIF_CELEBRATION_MS,
  },
];

export const DEFAULT_CELEBRATION = "hearts";

export function celebrationById(id: string | null | undefined): CelebrationOption {
  return CELEBRATION_OPTIONS.find((o) => o.id === id) ?? CELEBRATION_OPTIONS[0];
}

function readRecord(key: string): Record<string, unknown> {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") || {};
  } catch {
    return {};
  }
}

function writeRecord(key: string, value: Record<string, unknown>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy-mode errors.
  }
}

export function getLovePoints(userId: string): number {
  const map = readRecord(POINTS_KEY);
  const value = map[userId];
  return typeof value === "number" ? value : 0;
}

export function addLovePoints(userId: string, amount: number): number {
  const map = readRecord(POINTS_KEY);
  const current = typeof map[userId] === "number" ? (map[userId] as number) : 0;
  const next = current + amount;
  map[userId] = next;
  writeRecord(POINTS_KEY, map);
  return next;
}

export function getCustomGif(userId: string): string | null {
  const map = readRecord(CELEBRATION_GIF_KEY);
  const value = map[userId];
  return typeof value === "string" && value ? value : null;
}

export function setCustomGif(userId: string, url: string): void {
  const map = readRecord(CELEBRATION_GIF_KEY);
  map[userId] = url;
  writeRecord(CELEBRATION_GIF_KEY, map);
}

export function getCelebration(userId: string | null | undefined): CelebrationOption {
  if (!userId) return celebrationById(DEFAULT_CELEBRATION);
  const map = readRecord(CELEBRATION_KEY);
  const id = typeof map[userId] === "string" ? (map[userId] as string) : DEFAULT_CELEBRATION;
  if (id === CUSTOM_GIF_ID) {
    const url = getCustomGif(userId);
    if (url) return { id: CUSTOM_GIF_ID, label: "My GIF", kind: "gif", url };
    return celebrationById(DEFAULT_CELEBRATION);
  }
  return celebrationById(id);
}

export function setCelebration(userId: string, id: string): void {
  const map = readRecord(CELEBRATION_KEY);
  map[userId] = id;
  writeRecord(CELEBRATION_KEY, map);
}

// A tiny global event bus so the overlay (mounted once in the authenticated
// layout) can play the celebration even after the compose route navigates
// away. A pending event is also kept so a celebration triggered while the
// overlay is re-mounting is not lost.
export type CelebrationEvent = { option: CelebrationOption; points: number };

type Listener = (event: CelebrationEvent) => void;
const listeners = new Set<Listener>();
let pending: CelebrationEvent | null = null;

export function onCelebration(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function triggerCelebration(event: CelebrationEvent): void {
  pending = event;
  listeners.forEach((fn) => fn(event));
}

/** Returns and clears the last triggered celebration, if it hasn't been played yet. */
export function consumePendingCelebration(): CelebrationEvent | null {
  const event = pending;
  pending = null;
  return event;
}

/** Marks the current celebration as handled so it isn't replayed on remount. */
export function clearPendingCelebration(): void {
  pending = null;
}
