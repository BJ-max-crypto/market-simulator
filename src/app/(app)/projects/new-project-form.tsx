"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Input } from "@/components/ui";
import { apiFetch, ClientApiError } from "@/lib/client-api";

export function NewProjectForm({ autoFocus }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { project } = await apiFetch<{ project: { id: string } }>("/api/projects", {
        method: "POST",
        json: { name },
      });
      router.push(`/projects/${project.id}`);
    } catch (e) {
      setError(e instanceof ClientApiError ? (e.fieldErrors().name ?? e.message) : "Could not create the project.");
      setLoading(false);
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="project-name" className="sr-only">
          Project name
        </label>
        <Input
          id="project-name"
          placeholder="New project name, e.g. Consumer apps 2027"
          value={name}
          maxLength={120}
          autoFocus={autoFocus}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" loading={loading} disabled={!name.trim()} className="shrink-0">
          Create project
        </Button>
      </form>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Card>
  );
}
