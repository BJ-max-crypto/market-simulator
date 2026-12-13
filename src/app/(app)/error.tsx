"use client";

import { useEffect } from "react";
import { EmptyState } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <EmptyState
      title="This page could not be loaded"
      description="Something went wrong while loading this page. Please try again."
      action={
        <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => reset()}>
          Try again
        </button>
      }
    />
  );
}
