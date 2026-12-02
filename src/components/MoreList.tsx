"use client";
import type { ReactNode } from "react";
import { useCardMore } from "./Section";
/**
 * A list for a card that shows its first few items. "Show more (n)" on the card opens the rest. `wideClassName` lays the
 * full list out in columns. Nothing is removed: the items that are held back are simply not drawn until the card opens.
 */
export function MoreList<T>({
  items,
  first,
  keyOf,
  render,
  ordered = false,
  className = "",
  wideClassName = "",
}: {
  items: readonly T[];
  first: number;
  keyOf: (item: T) => string;
  render: (item: T, wide: boolean) => ReactNode;
  ordered?: boolean;
  className?: string;
  wideClassName?: string;
}) {
  const wide = useCardMore(items.length > first ? items.length - first : null);
  const shown = wide ? items : items.slice(0, first);
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={`${className} ${wide ? wideClassName : ""}`}>
      {shown.map((item) => (
        <li key={keyOf(item)}>{render(item, wide)}</li>
      ))}
    </Tag>
  );
}
