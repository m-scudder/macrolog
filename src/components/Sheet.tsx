"use client";

/** Bottom sheet used for logging and editing. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        className="relative flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-2xl bg-surface"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-4">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="shrink-0 text-sm text-muted">
            Cancel
          </button>
        </div>
        {children}
        {footer && <div className="space-y-3 border-t border-line p-4">{footer}</div>}
      </div>
    </div>
  );
}
