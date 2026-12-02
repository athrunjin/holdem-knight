import type { Game } from "@holdem-knight/core";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { StepBack } from "@/components/account/StepBack";
import { useDeleteGame } from "@/data/games";
import { t } from "@/i18n";
import { still } from "@/lib/motion";

const text = t.gamePages.deleteGame;

/** How long the confirmation takes to open by its grid row (`InPlace`), in milliseconds. */
const OPEN_MS = 350;

/** What deleting a game means, for one still under way and for a settled one. */
export const deleteNote = (game: Pick<Game, "status">) =>
  game.status === "settled" ? text.settledNote : text.liveNote;

/**
 * The frame the confirmation opens in: brought into view clear of the phone's bottom navigation
 * (its 4rem and the safe area, with 1rem to spare), and of nothing but the edge from tablet up.
 */
export const deleteStepFrame =
  "scroll-mt-4 scroll-mb-[calc(5rem+env(safe-area-inset-bottom))] md:scroll-mb-4";

/**
 * Deleting a game, confirmed in place: whether the step is open, the write, and its one failure
 * line. Opened, the step is brought into view in its frame (`frame`, styled `deleteStepFrame`)
 * once it has its height, and focus goes to 返回 then; a failed write keeps the game and says so.
 * `beforeRefresh` runs once the deletion is written, before the books are read again.
 */
export function useDeleteStep(
  stepId: string,
  { beforeRefresh }: { beforeRefresh?: (() => unknown) | undefined } = {},
) {
  const remove = useDeleteGame({ beforeRefresh });
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  // Once the step has opened by its grid row (at once with motion turned down), it is scrolled
  // clear of the navigation and 返回 takes focus without scrolling again, so the two do not fight
  useEffect(() => {
    if (!asking) return;
    const calm = still();
    const timer = window.setTimeout(
      () => {
        const shown = frame.current;
        if (shown && typeof shown.scrollIntoView === "function") {
          shown.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
        }
        document.getElementById(stepId)?.querySelector("button")?.focus({ preventScroll: true });
      },
      calm ? 0 : OPEN_MS,
    );
    return () => window.clearTimeout(timer);
  }, [asking, stepId]);

  /** Writes the deletion; true once it is written, false where it failed */
  const write = async (game: Game) => {
    setFailed(false);
    setWorking(true);
    try {
      await remove.mutateAsync(game);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setWorking(false);
    }
  };

  return {
    frame,
    asking,
    ask: () => {
      setFailed(false);
      setAsking(true);
    },
    back: () => setAsking(false),
    write,
    working,
    failure: failed ? text.failed : undefined,
  };
}

/**
 * The foot of a game's settings or settlement page: one row, 删除牌局 in red, which opens the
 * confirmation under it. Deleted, `onDeleted` takes the organizer away from the game, before the
 * books are read again: the page is left while it still shows the game, never blank.
 */
export function DeleteGameFoot({ game, onDeleted }: { game: Game; onDeleted: () => unknown }) {
  const stepId = `delete-${game.id}`;
  const step = useDeleteStep(stepId, { beforeRefresh: onDeleted });
  const rowRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="mt-4 border-t border-line pt-2 pb-4">
      <button
        ref={rowRef}
        type="button"
        aria-expanded={step.asking}
        aria-controls={stepId}
        disabled={step.working}
        onClick={() => (step.asking ? step.back() : step.ask())}
        className="flex min-h-12 w-full items-center gap-2 px-1 text-sm font-medium text-loss disabled:opacity-60"
      >
        <Trash2 className="size-4 shrink-0" aria-hidden />
        {text.deleteGame}
      </button>
      <div ref={step.frame} className={`px-1 ${deleteStepFrame}`}>
        <StepBack
          id={stepId}
          open={step.asking}
          note={deleteNote(game)}
          confirmLabel={text.confirm}
          working={step.working}
          failure={step.failure}
          onBack={() => {
            step.back();
            rowRef.current?.focus();
          }}
          // Written, the page is left by `onDeleted` before the books drop the game
          onConfirm={() => void step.write(game)}
        />
      </div>
    </div>
  );
}
