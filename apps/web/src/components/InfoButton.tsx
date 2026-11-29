import { Info } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Modal } from "@/components/insurance/Modal";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";

interface InfoButtonProps {
  title: string;
  /** Plain text, with line breaks kept. */
  text?: string;
  /** Laid-out content, in place of `text`. */
  children?: ReactNode;
  /** Sized to sit beside small text. */
  small?: boolean;
  /** The size of the text it sits right before, with no gap after it */
  inline?: boolean;
  /** A whole 44px target of its own, for one that stands beside another target */
  target?: boolean;
  /** Classes for where one page places it, after its own */
  className?: string;
}

/** A small info icon that explains something when tapped. */
export function InfoButton({
  title,
  text,
  children,
  small = false,
  inline = false,
  target = false,
  className,
}: InfoButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={t.ui.infoButton.about(title)}
        onClick={() => setOpen(true)}
        className={cn(
          "grid shrink-0 place-items-center text-muted",
          target
            ? "size-11"
            : inline
              ? "-my-3 h-11 w-4 justify-items-start"
              : small
                ? "-mx-1 size-6"
                : "-my-2 size-9",
          className,
        )}
      >
        <Info
          className={inline ? "size-[1em]" : small || target ? "size-3.5" : "size-4"}
          aria-hidden
        />
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          {children ?? <p className="text-sm whitespace-pre-line text-muted">{text}</p>}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-3 min-h-11 w-full rounded-xl border border-line font-medium"
          >
            {t.ui.infoButton.gotIt}
          </button>
        </Modal>
      )}
    </>
  );
}
