// Status label. Green = confirmed, amber = unsure, red = blocked, grey = neutral (DESIGN.md:
// the Status Means One Thing Rule); the text always says what the color means.
export default function Badge({
  tone,
  children,
  className,
}: {
  tone: "ok" | "med" | "bad" | "neutral";
  children: React.ReactNode;
  className?: string;
}) {
  const styles =
    tone === "ok"
      ? "bg-success-light text-success-dark"
      : tone === "med"
        ? "bg-amber-light text-amber-dark"
        : tone === "bad"
          ? "bg-danger-light text-danger-ink"
          : "bg-muted text-text-2";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold ${styles} ${className || ""}`}
    >
      {children}
    </span>
  );
}
