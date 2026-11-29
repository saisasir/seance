"use client";

import { useRouter } from "next/navigation";
import { reportPath } from "@/lib/shareLink";
import { HomeForm } from "./HomeForm";
import { Tombstone } from "./Tombstone";

export function HomeScreen() {
  const router = useRouter();

  return (
    <div className="flex flex-col items-center gap-8 text-center">
      <header>
        <h1 className="font-serif text-5xl tracking-tight sm:text-6xl">Séance</h1>
        <p className="mx-auto mt-3 max-w-md text-lg text-bone-dim">
          Paste an abandoned GitHub project. Receive its death certificate.
        </p>
      </header>
      <Tombstone className="w-full max-w-md text-left">
        <HomeForm onSummon={(ref) => router.push(reportPath(ref))} />
      </Tombstone>
    </div>
  );
}
