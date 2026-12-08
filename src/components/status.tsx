import type { SimulationStatus } from "@/lib/data";
import { Badge } from "./ui";

const LABELS: Record<SimulationStatus, { label: string; tone: "neutral" | "accent" | "success" | "warning" }> = {
  draft: { label: "Draft", tone: "neutral" },
  analysis_ready: { label: "Review analysis", tone: "warning" },
  analysis_confirmed: { label: "Select population", tone: "accent" },
  population_selected: { label: "Ready to simulate", tone: "accent" },
  simulating: { label: "Simulating", tone: "warning" },
  simulation_completed: { label: "Simulation complete", tone: "success" },
};

export function SimulationStatusBadge({ status }: { status: SimulationStatus }) {
  const { label, tone } = LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function nextHrefForSimulation(id: string, status: SimulationStatus) {
  switch (status) {
    case "analysis_confirmed":
      return `/simulations/${id}/population`;
    case "population_selected":
    case "simulating":
    case "simulation_completed":
      return `/simulations/${id}/simulation`;
    default:
      return `/simulations/${id}/analysis`;
  }
}
