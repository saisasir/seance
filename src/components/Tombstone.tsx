import type { ReactNode } from "react";

/** A tombstone-shaped card: a dome on top, a double border like an engraved frame. */
export function Tombstone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-t-[9rem] rounded-b-2xl border-4 border-double border-bone-dim bg-crypt-900 px-5 pb-8 pt-14 shadow-tomb sm:px-10 ${className}`}
    >
      {children}
    </div>
  );
}
