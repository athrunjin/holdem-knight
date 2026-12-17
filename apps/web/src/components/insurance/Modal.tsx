import { type ReactNode, useId } from "react";
import { useDialog } from "@/lib/dialog";

interface ModalProps {
  /** Text, or a line of its own making such as a name with buttons beside it */
  title: ReactNode;
  /** The dialog's name for a reader, where the title line holds more than the title */
  name?: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ title, name, onClose, children }: ModalProps) {
  const dialog = useDialog(onClose);
  const titleId = useId();

  return (
    <dialog
      {...dialog}
      {...(name === undefined ? { "aria-labelledby": titleId } : { "aria-label": name })}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-sm rounded-2xl border border-line bg-surface p-3 text-text backdrop:bg-black/60"
    >
      <h2 id={titleId} className="mb-2 font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
