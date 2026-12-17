import { cn } from "@/lib/cn";

interface MiniSwitchProps {
  label: string;
  /** Names the switch for a reader only, where its title stands beside it */
  hideLabel?: boolean;
  checked: boolean;
  /** Shown faded and not for switching, such as something not ready yet */
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

/** A small labeled switch for a section heading. The tap target stays 44px, also with no label. */
export function MiniSwitch({
  label,
  hideLabel = false,
  checked,
  disabled = false,
  onChange,
  className,
}: MiniSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex min-h-11 items-center gap-1.5 text-xs text-muted disabled:opacity-50",
        hideLabel && "relative after:absolute after:inset-y-0 after:-inset-x-1.5",
        className,
      )}
    >
      {hideLabel ? <span className="sr-only">{label}</span> : label}
      <span
        aria-hidden
        className={cn(
          "relative h-4.5 w-8 rounded-full transition-colors after:absolute after:top-0.5 after:size-3.5 after:rounded-full after:bg-white after:transition-[left]",
          checked ? "bg-accent after:left-4" : "bg-line after:left-0.5",
        )}
      />
    </button>
  );
}
