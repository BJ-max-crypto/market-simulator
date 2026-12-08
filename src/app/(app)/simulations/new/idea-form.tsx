"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Alert, Button, Card, Field, Input, Textarea } from "@/components/ui";
import { IdeaInputSchema } from "@/lib/analysis/schema";
import { apiFetch, ClientApiError } from "@/lib/client-api";

type FormState = {
  productName: string;
  description: string;
  problem: string;
  targetCustomer: string;
  proposedPricing: string;
  additionalContext: string;
};

const EMPTY: FormState = { productName: "", description: "", problem: "", targetCustomer: "", proposedPricing: "", additionalContext: "" };

const REQUIRED: { key: keyof FormState; message: string }[] = [
  { key: "productName", message: "Give your idea a name." },
  { key: "problem", message: "Describe the problem it solves." },
  { key: "targetCustomer", message: "Describe who it's for." },
  { key: "proposedPricing", message: "Enter a proposed price, e.g. $9.99/month." },
];

export function IdeaForm({ projectId }: { projectId?: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  // One key per form: a double click or a retry after a lost response can't create a second simulation.
  const submissionKey = useRef<string | null>(null);
  const inFlight = useRef(false);

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (fieldErrors[key]) {
      setFieldErrors((errors) => {
        const next = { ...errors };
        delete next[key];
        return next;
      });
    }
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    setError(null);
    const errors: Record<string, string> = {};
    const parsed = IdeaInputSchema.safeParse(form);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    }
    for (const { key, message } of REQUIRED) if (!form[key].trim()) errors[key] ??= message;
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      document.getElementById(Object.keys(errors)[0])?.focus();
      return;
    }
    setFieldErrors({});
    setLoading(true);
    inFlight.current = true;
    submissionKey.current ??= crypto.randomUUID();
    try {
      const { simulationId } = await apiFetch<{ simulationId: string }>("/api/analyses", {
        method: "POST",
        json: { projectId, submissionKey: submissionKey.current, input: form },
      });
      router.push(`/simulations/${simulationId}/analysis`);
    } catch (e) {
      inFlight.current = false;
      setLoading(false);
      if (e instanceof ClientApiError) {
        const fe = e.fieldErrors();
        const mapped = Object.fromEntries(Object.entries(fe).map(([k, v]) => [k.replace(/^input\./, ""), v]));
        if (Object.keys(mapped).length) setFieldErrors(mapped);
        setError({
          title: e.body.code.startsWith("ai_") ? "Analysis failed" : "Couldn't submit your idea",
          message: e.message,
        });
      } else {
        setError({ title: "Analysis failed", message: "Something went wrong. Please try again." });
      }
    }
  }

  const descriptionLength = form.description.trim().length;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <Card className="space-y-6 p-6 sm:p-8">
        <Field label="Business name" htmlFor="productName" error={fieldErrors.productName}>
          <Input
            id="productName"
            value={form.productName}
            onChange={set("productName")}
            disabled={loading}
            maxLength={120}
            invalid={!!fieldErrors.productName}
            placeholder="e.g. FridgeChef"
          />
        </Field>
        <Field
          label="Business description"
          htmlFor="description"
          error={fieldErrors.description}
          hint={`What it is and how it works. ${descriptionLength}/5000`}
        >
          <Textarea
            id="description"
            rows={5}
            invalid={!!fieldErrors.description}
            placeholder="e.g. A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients."
            value={form.description}
            onChange={set("description")}
            disabled={loading}
          />
        </Field>
        <Field label="Problem being solved" htmlFor="problem" error={fieldErrors.problem}>
          <Textarea
            id="problem"
            rows={3}
            invalid={!!fieldErrors.problem}
            placeholder="e.g. Deciding what to cook every night takes time, and half the groceries go to waste."
            value={form.problem}
            onChange={set("problem")}
            disabled={loading}
          />
        </Field>
        <div className="grid gap-6 sm:grid-cols-[1.4fr_1fr]">
          <Field label="Target customer" htmlFor="targetCustomer" error={fieldErrors.targetCustomer}>
            <Textarea
              id="targetCustomer"
              rows={2}
              invalid={!!fieldErrors.targetCustomer}
              placeholder="e.g. Busy parents in US suburbs who cook most nights"
              value={form.targetCustomer}
              onChange={set("targetCustomer")}
              disabled={loading}
            />
          </Field>
          <Field label="Proposed price" htmlFor="proposedPricing" error={fieldErrors.proposedPricing}>
            <Input
              id="proposedPricing"
              invalid={!!fieldErrors.proposedPricing}
              placeholder="e.g. $9.99/month"
              value={form.proposedPricing}
              onChange={set("proposedPricing")}
              disabled={loading}
            />
          </Field>
        </div>
        <Field label="Additional context" htmlFor="additionalContext" optional error={fieldErrors.additionalContext}>
          <Textarea
            id="additionalContext"
            rows={3}
            placeholder="Stage, traction, competitors you know about, constraints"
            value={form.additionalContext}
            onChange={set("additionalContext")}
            disabled={loading}
          />
        </Field>
      </Card>

      {error && (
        <Alert title={error.title} action={<Button type="submit" variant="secondary">Try again</Button>}>
          {error.message} Your input has been kept.
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {loading && (
          <p className="text-sm text-muted" role="status">
            Claude is analyzing your idea. This usually takes 15–40 seconds.
          </p>
        )}
        <Button type="submit" loading={loading}>
          {loading ? "Analyzing" : "Analyze idea"}
        </Button>
      </div>
    </form>
  );
}
