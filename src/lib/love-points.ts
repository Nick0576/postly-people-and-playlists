/**
 * Love Continuation — love points + post celebration.
 *
 * Love points are stored per user in localStorage (the app already uses this
 * pattern for chat bubble / chat list metadata, and we cannot add DB columns
 * from here). The celebration choice is stored the same way.
 */

export const LOVE_POINTS_PER_POST = 10;

const POINTS_KEY = "lc-love-points";
const CELEBRATION_KEY = "lc-celebration";
const CELEBRATION_GIF_KEY = "lc-celebration-gif";

export const CUSTOM_GIF_ID = "custom-gif";

export type CelebrationOption = {
  id: string;
  label: string;
  kind: "builtin" | "gif";
  url?: string;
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
  },
  {
    id: "gif-celebrate",
    label: "GIF Party",
    kind: "gif",
    url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif",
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

// A tiny global event bus so the overlay (mounted once in the app shell) can
// play the celebration even after the compose route navigates away.
export type CelebrationEvent = { option: CelebrationOption; points: number };

type Listener = (event: CelebrationEvent) => void;
const listeners = new Set<Listener>();

export function onCelebration(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function triggerCelebration(event: CelebrationEvent): void {
  listeners.forEach((fn) => fn(event));
}
