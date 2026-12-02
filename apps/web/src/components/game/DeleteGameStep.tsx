import type { Game } from "@holdem-knight/core";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { StepBack } from "@/components/account/StepBack";
import { useDeleteGame } from "@/data/games";
import { t } from "@/i18n";

const text = t.gamePages.deleteGame;

/** What deleting a game means, for one still under way and for a settled one. */
export const deleteNote = (game: Pick<Game, "status">) =>
  game.status === "settled" ? text.settledNote : text.liveNote;

/**
 * Deleting a game, confirmed in place: whether the step is open, the write, and its one failure
 * line. Opened, focus goes to 返回; a failed write keeps the game and says so.
 */
export function useDeleteStep(stepId: string) {
  const remove = useDeleteGame();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);

  // Focus on 返回 once the step is open and can take it
  useEffect(() => {
    if (asking) document.getElementById(stepId)?.querySelector("button")?.focus();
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
 * confirmation under it. Deleted, `onDeleted` takes the organizer away from the game.
 */
export function DeleteGameFoot({ game, onDeleted }: { game: Game; onDeleted: () => void }) {
  const stepId = `delete-${game.id}`;
  const step = useDeleteStep(stepId);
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
      <div className="px-1">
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
          onConfirm={async () => {
            if (await step.write(game)) onDeleted();
          }}
        />
      </div>
    </div>
  );
}
