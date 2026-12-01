"use client";
import { useSyncExternalStore } from "react";
/** A phone-sized screen: narrower than the 768px width at which the cards go two to a row. */
const QUERY = "(max-width: 767px)";
function subscribe(onChange: () => void): () => void {
  const mql = typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null;
  mql?.addEventListener("change", onChange);
  return () => mql?.removeEventListener("change", onChange);
}
function getSnapshot(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches;
}
/** True on a phone-sized screen. False on the server, so the server renders every card open, and where matchMedia is missing. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}