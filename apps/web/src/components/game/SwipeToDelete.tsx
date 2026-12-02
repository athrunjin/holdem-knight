import type { Game } from "@holdem-knight/core";
import { Trash2 } from "lucide-react";
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Leaving, StepBack } from "@/components/account/StepBack";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { deleteNote, deleteStepFrame, useDeleteStep } from "./DeleteGameStep";
import { type GameDeletion, useGameDeletion } from "./game-deletion";

const text = t.gamePages.deleteGame;

/** How far the row moves to show its delete button, in px: the red panel's width */
export const PANEL_WIDTH = 64;
/** Let go past this far, the row stays open; short of it, it closes */
const OPEN_PAST = PANEL_WIDTH / 2;
/** How far a pointer moves before the drag is known to be across or along the page */
const SLOP = 8;

/** Where a drag started, and which way it goes once that is known. */
interface Drag {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  /** Where the row stood when it started: closed or open */
  readonly from: number;
  axis?: "across" | "along";
}

const clampOffset = (offset: number) => Math.min(0, Math.max(-PANEL_WIDTH, offset));

/**
 * The next place for focus once a row is deleted: the next row staying, else the section's
 * heading, else `main` where the section goes with its last row.
 */
function focusAfter(item: HTMLElement | null) {
  if (!item) return;
  let next = item.nextElementSibling;
  while (next?.hasAttribute("data-leaving")) next = next.nextElementSibling;
  const link = next?.querySelector<HTMLElement>("a[href]");
  if (link) {
    link.focus();
    return;
  }
  const others = [...(item.parentElement?.children ?? [])].filter(
    (row) => row !== item && !row.hasAttribute("data-leaving"),
  );
  const section = item.closest("section");
  const heading = section?.querySelector<HTMLElement>("h2 button");
  if (heading && (others.length > 0 || !section?.hasAttribute("data-leaves-empty"))) {
    heading.focus();
    return;
  }
  document.querySelector<HTMLElement>("main")?.focus();
}

/**
 * A game's row on 牌局's Host face that can be deleted. Dragged left, it moves aside to show a red
 * panel at its right with one button, 删除牌局; let go past half the panel it stays open, else it
 * closes. One row is open at a time; a tap elsewhere, a swipe back, a scroll or Escape closes it,
 * and a tap on the open row only closes it. The button opens the confirmation under the row;
 * deleted, the row leaves as a line leaves a list. Given outside a list that deletes games, the row
 * is as it always is.
 */
export function SwipeToDelete({
  game,
  className,
  children,
}: {
  game: Game;
  className?: string;
  /** The row itself, which moves */
  children: ReactNode;
}) {
  const deletion = useGameDeletion();
  if (!deletion) return <li className={className}>{children}</li>;
  return (
    <SwipeRow game={game} deletion={deletion} className={className}>
      {children}
    </SwipeRow>
  );
}

function SwipeRow({
  game,
  deletion,
  className,
  children,
}: {
  game: Game;
  deletion: GameDeletion;
  className: string | undefined;
  children: ReactNode;
}) {
  const stepId = `delete-${game.id}`;
  const step = useDeleteStep(stepId);
  const swiped = deletion.openId === game.id;
  const leaving = deletion.leaving.has(game.id);
  // The row's place while it is dragged, else where its state puts it
  const [dragged, setDragged] = useState<number>();
  // The panel is drawn only while it can be seen: dragged, open, or closing
  const [revealed, setRevealed] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  // A drag ends in no click on what it started on. Only the click that follows its pointerup:
  // a touch drag fires none, so the flag is cleared once that click has had its chance
  const swallowClick = useRef(false);
  const swallowTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopSwallowing = () => {
    clearTimeout(swallowTimer.current);
    swallowClick.current = false;
  };
  useEffect(() => () => clearTimeout(swallowTimer.current), []);
  // While a drag lasts, its pointer let go anywhere ends it, on the row or off it
  const stopFollowing = useRef<() => void>(undefined);
  useEffect(() => () => stopFollowing.current?.(), []);
  const offset = dragged ?? (swiped ? -PANEL_WIDTH : 0);
  const { open, close } = deletion;

  // Open, a tap elsewhere, a scroll or Escape closes it
  useEffect(() => {
    if (!swiped) return;
    const shut = () => close(game.id);
    const down = (event: globalThis.PointerEvent) => {
      if (!itemRef.current?.contains(event.target as Node)) shut();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") shut();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    document.addEventListener("scroll", shut, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
      document.removeEventListener("scroll", shut, { capture: true });
    };
  }, [swiped, close, game.id]);

  // Closed by another row or from outside, with nothing to move back: the panel goes at once
  useEffect(() => {
    if (!swiped && dragged === undefined && revealed) {
      const layer = layerRef.current;
      if (
        !layer ||
        layer.getBoundingClientRect().left === layer.parentElement?.getBoundingClientRect().left
      ) {
        setRevealed(false);
      }
    }
  }, [swiped, dragged, revealed]);

  /** Ends the drag of a pointer, wherever it is let go: the row snaps to where its state puts it. */
  const endDrag = (pointerId: number) => {
    stopFollowing.current?.();
    const now = drag.current;
    if (now?.pointerId !== pointerId) return undefined;
    drag.current = undefined;
    return now;
  };

  /**
   * Follows a drag's pointer on the whole page until it is let go. Let go off the row before the
   * drag went across, the row hears nothing (only a drag across takes the pointer), and a drag left
   * behind would move the row under a hovering mouse or turn the next swipe away.
   */
  const followDrag = (pointerId: number) => {
    stopFollowing.current?.();
    const end = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      // The row's own handlers come first, so a drag still here was let go off the row
      if (endDrag(pointerId)?.axis === "across") {
        setDragged(undefined);
        if (!swiped) setRevealed(false);
      }
    };
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
    stopFollowing.current = () => {
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      stopFollowing.current = undefined;
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    stopSwallowing();
    // One pointer at a time, by its main button. The same pointer down again means its last drag
    // ended where nothing heard it, so that one goes
    const now = drag.current;
    if (now && now.pointerId !== event.pointerId) return;
    if (event.button !== 0 || leaving) return;
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: swiped ? -PANEL_WIDTH : 0,
    };
    followDrag(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    if (!now || now.pointerId !== event.pointerId) return;
    // A mouse moving with no button down is not dragging: its drag ended where nothing heard it
    if (event.pointerType === "mouse" && event.buttons === 0) {
      endDrag(event.pointerId);
      setDragged(undefined);
      return;
    }
    const dx = event.clientX - now.x;
    const dy = event.clientY - now.y;
    if (now.axis === undefined) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // Mostly along the page, it is the page's to scroll, and never opens the row
      now.axis = Math.abs(dx) > Math.abs(dy) ? "across" : "along";
      if (now.axis === "along") return;
      const layer = event.currentTarget;
      if (typeof layer.setPointerCapture === "function") {
        try {
          layer.setPointerCapture(event.pointerId);
        } catch {
          // Already let go: the drag ends with the pointer
        }
      }
      setRevealed(true);
    }
    if (now.axis === "across") setDragged(clampOffset(now.from + dx));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    // Only the pointer that started the drag ends it: a second finger lets go of nothing
    if (drag.current?.pointerId !== event.pointerId) return;
    const now = endDrag(event.pointerId);
    if (now?.axis !== "across") return;
    swallowClick.current = true;
    clearTimeout(swallowTimer.current);
    // The click a mouse drag ends in comes in this task, before the timer runs
    swallowTimer.current = setTimeout(stopSwallowing, 0);
    const at = clampOffset(now.from + (event.clientX - now.x));
    setDragged(undefined);
    if (at <= -OPEN_PAST) {
      open(game.id);
    } else {
      close(game.id);
      // Already where it closes to, so nothing moves back and no transition ends
      if (at === 0) setRevealed(false);
    }
  };

  const onPointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    const now = endDrag(event.pointerId);
    // The page took the pointer over to scroll: the row goes back to where it stood
    if (now?.axis === "across") {
      setDragged(undefined);
      if (!swiped) setRevealed(false);
    }
  };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (swallowClick.current) {
      stopSwallowing();
      event.preventDefault();
      event.stopPropagation();
    } else if (swiped) {
      // A tap on the open row closes it and opens nothing
      event.preventDefault();
      event.stopPropagation();
      close(game.id);
    }
  };

  return (
    <li ref={itemRef} data-leaving={leaving || undefined} className={className}>
      <Leaving leaving={leaving}>
        {/* Clips what moves, so a row swiped open never widens the page */}
        <div className="relative overflow-hidden rounded-xl">
          {(revealed || swiped) && (
            <div
              inert={!swiped}
              className="absolute inset-y-0 right-0 flex rounded-r-xl bg-loss"
              style={{ width: `${PANEL_WIDTH}px` }}
            >
              <button
                type="button"
                aria-label={text.deleteGame}
                aria-controls={stepId}
                onClick={() => {
                  stopSwallowing();
                  close(game.id);
                  step.ask();
                }}
                // Its ring inside it, in bg: outside, the clipping wrapper and the row would hide it,
                // and gold on bg-loss falls short of 3:1
                className="flex min-h-11 w-full min-w-11 items-center justify-center text-bg focus-visible:outline-bg focus-visible:-outline-offset-4"
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            </div>
          )}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer's drag of the row, whose link and button stay what they were for every other way in */}
          <div
            ref={layerRef}
            style={offset === 0 ? undefined : { transform: `translateX(${offset}px)` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClickCapture={onClickCapture}
            // Never a native drag of the row's link
            onDragStart={(event) => event.preventDefault()}
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget && !swiped) setRevealed(false);
            }}
            className={cn(
              "relative touch-pan-y touch-pinch-zoom select-none",
              dragged === undefined &&
                (swiped
                  ? "transition-transform duration-250 ease-out"
                  : "transition-transform duration-200 ease-in"),
              "motion-reduce:transition-none",
            )}
          >
            {children}
          </div>
        </div>
        {/* The confirmation, opening under the row by its grid row; its frame keeps the focus
            rings of its buttons in view */}
        <div ref={step.frame} className={cn("px-1 *:*:*:pt-2", deleteStepFrame)}>
          <StepBack
            id={stepId}
            open={step.asking}
            note={deleteNote(game)}
            confirmLabel={text.confirm}
            working={step.working}
            failure={step.failure}
            onBack={() => {
              stopSwallowing();
              step.back();
              layerRef.current?.querySelector<HTMLElement>("a[href]")?.focus();
            }}
            onConfirm={async () => {
              // Kept listed while the books drop it, so it can leave as a line leaves a list
              deletion.hold(game);
              if (await step.write(game)) {
                focusAfter(itemRef.current);
                deletion.deleted(game.id);
              } else {
                deletion.release(game.id);
              }
            }}
          />
        </div>
      </Leaving>
    </li>
  );
}
