import { useEffect, useState } from "react";
import { Heart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/** localStorage flag set when a visitor accepts and asks to skip the warning. */
export const VISIT_WARNING_KEY = "lc-visit-warning-accepted";

const REMEMBER_CHECKBOX_ID = "lc-warning-remember";

/** The first-visit notice, kept exactly as written. */
const WARNING_LEAD = "Welcome to LOVE CONTINUATION.";

const WARNING_BODY = [
  "Please be aware that not everyone may like, agree with, or feel comfortable with the content, ideas, or purpose of this website.",
  "This website may not be for everyone. We encourage you to respect different opinions and decide for yourself whether you want to continue.",
  "By proceeding, you acknowledge this notice and choose to access the website.",
];

const WARNING_QUESTION = "Do you wish to continue?";

function isWarningDismissed(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(VISIT_WARNING_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * First-visit warning gate.
 *
 * Blocks the whole app until the visitor chooses Proceed or Exit. Choosing
 * "Do not show again" plus Proceed remembers the choice in localStorage, so the
 * warning is skipped on later visits. Nothing is stored when unchecked.
 */
export function VisitWarningGate() {
  const [dismissed, setDismissed] = useState(false);
  const [remember, setRemember] = useState(false);

  // Skip immediately for visitors who already accepted on a previous visit.
  useEffect(() => {
    if (isWarningDismissed()) setDismissed(true);
  }, []);

  // Lock the page behind the modal while it is open.
  useEffect(() => {
    if (dismissed) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [dismissed]);

  if (dismissed) return null;

  const handleProceed = () => {
    if (remember) {
      try {
        localStorage.setItem(VISIT_WARNING_KEY, "1");
      } catch {
        // Ignore storage errors (private mode / quota exceeded).
      }
    }
    setDismissed(true);
  };

  const handleExit = () => {
    // Best effort only: browsers ignore window.close() for tabs the script
    // did not open, so we never claim the tab was closed.
    window.close();
    // If the browser refused to close it, try to leave the site safely.
    window.setTimeout(() => {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.replace("about:blank");
      }
    }, 150);
  };

  return (
    <div
      className="lc-warning-gate animate-in fade-in fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm duration-300"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lc-warning-title"
    >
      <div className="animate-in zoom-in-95 fade-in w-full max-w-lg overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl duration-300">
        <div className="bg-brand px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20">
              <Heart className="h-6 w-6" />
            </span>
            <h2 id="lc-warning-title" className="text-xl font-bold">
              Before You Continue
            </h2>
          </div>
        </div>

        <div className="max-h-[52vh] overflow-y-auto px-6 py-5">
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">{WARNING_LEAD}</p>
            {WARNING_BODY.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p className="font-medium text-foreground">{WARNING_QUESTION}</p>
          </div>

          <div className="mt-5 flex items-start gap-3 rounded-xl border bg-secondary/60 p-3">
            <Checkbox
              id={REMEMBER_CHECKBOX_ID}
              checked={remember}
              onCheckedChange={(value) => setRemember(value === true)}
              className="mt-0.5"
            />
            <label
              htmlFor={REMEMBER_CHECKBOX_ID}
              className="cursor-pointer text-sm font-medium text-foreground"
            >
              Do not show again
            </label>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t bg-card px-6 py-4 sm:flex-row sm:justify-end">
          <Button variant="outline" className="sm:w-28" onClick={handleExit}>
            Exit
          </Button>
          <Button
            className="bg-brand text-white shadow-soft hover:opacity-95 sm:w-36"
            onClick={handleProceed}
          >
            Proceed
          </Button>
        </div>
      </div>
    </div>
  );
}
