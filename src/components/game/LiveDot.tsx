/** The live action's mark: the pulsing dot of the panel's Live label. */
export function LiveDot() {
  return (
    <span
      aria-hidden
      className="bg-live animate-pulse-dot size-1.5 shrink-0 rounded-full"
    />
  );
}
