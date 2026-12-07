import type { SimulationStatus } from "@/lib/data";
import { Badge } from "./ui";

const LABELS: Record<SimulationStatus, { label: string; tone: "neutral" | "accent" | "success" | "warning" }> = {
  draft: { label: "Draft", tone: "neutral" },
  analysis_ready: { label: "Review analysis", tone: "warning" },
  analysis_confirmed: { label: "Select population", tone: "accent" },
  population_selected: { label: "Population ready", tone: "success" },
};

export function SimulationStatusBadge({ status }: { status: SimulationStatus }) {
  const { label, tone } = LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function nextHrefForSimulation(id: string, status: SimulationStatus) {
  return status === "analysis_confirmed" || status === "population_selected"
    ? `/simulations/${id}/population`
    : `/simulations/${id}/analysis`;
}
