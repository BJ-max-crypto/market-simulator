"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Field, Input, Textarea } from "@/components/ui";
import { IdeaInputSchema } from "@/lib/analysis/schema";
import { apiFetch, ClientApiError } from "@/lib/client-api";

type FormState = {
  productName: string;
  description: string;
  targetCustomer: string;
  proposedPricing: string;
  additionalContext: string;
};

const EMPTY: FormState = { productName: "", description: "", targetCustomer: "", proposedPricing: "", additionalContext: "" };

export function IdeaForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);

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
    setError(null);
    const parsed = IdeaInputSchema.safeParse(form);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const { simulationId } = await apiFetch<{ simulationId: string }>("/api/analyses", {
        method: "POST",
        json: { projectId, input: form },
      });
      router.push(`/simulations/${simulationId}/analysis`);
    } catch (e) {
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
      <Card className="space-y-5 p-6">
        <Field
          label="Business idea"
          htmlFor="description"
          error={fieldErrors.description}
          hint={`What it is, who it helps, and how. ${descriptionLength}/5000`}
        >
          <Textarea
            id="description"
            rows={6}
            invalid={!!fieldErrors.description}
            placeholder="e.g. A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients."
            value={form.description}
            onChange={set("description")}
            disabled={loading}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Product name" htmlFor="productName" optional error={fieldErrors.productName}>
            <Input id="productName" value={form.productName} onChange={set("productName")} disabled={loading} maxLength={120} />
          </Field>
          <Field
            label="Proposed pricing"
            htmlFor="proposedPricing"
            optional
            error={fieldErrors.proposedPricing}
            hint="Left blank, pricing is marked unknown."
          >
            <Input
              id="proposedPricing"
              placeholder="e.g. $9.99/month"
              value={form.proposedPricing}
              onChange={set("proposedPricing")}
              disabled={loading}
            />
          </Field>
        </div>
        <Field
          label="Target customer"
          htmlFor="targetCustomer"
          optional
          error={fieldErrors.targetCustomer}
          hint="Left blank, any target market is labelled as inferred."
        >
          <Textarea
            id="targetCustomer"
            rows={2}
            placeholder="e.g. Busy parents in US suburbs who cook most nights"
            value={form.targetCustomer}
            onChange={set("targetCustomer")}
            disabled={loading}
          />
        </Field>
        <Field label="Additional context" htmlFor="additionalContext" optional error={fieldErrors.additionalContext}>
          <Textarea
            id="additionalContext"
            rows={3}
            placeholder="Stage, traction, constraints, anything else that matters"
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

      <div className="flex items-center justify-end gap-3">
        {loading && <p className="text-sm text-muted">Analyzing your idea. This usually takes 15–40 seconds.</p>}
        <Button type="submit" loading={loading}>
          {loading ? "Analyzing" : "Analyze idea"}
        </Button>
      </div>
    </form>
  );
}
