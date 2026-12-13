"use client";

import { EmptyState } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      title="This page could not be loaded"
      description={error.message || "Something went wrong. Please try again."}
      action={
        <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => reset()}>
          Try again
        </button>
      }
    />
  );
}
