import type { SimulationStatus } from "@/lib/data";
import { Badge } from "./ui";

const LABELS: Record<SimulationStatus, { label: string; tone: "neutral" | "accent" | "success" | "warning" }> = {
  draft: { label: "Analyzing", tone: "neutral" },
  analysis_ready: { label: "Review analysis", tone: "warning" },
  analysis_confirmed: { label: "Select population", tone: "accent" },
  population_selected: { label: "Ready to simulate", tone: "accent" },
  simulating: { label: "Simulating", tone: "warning" },
  simulation_completed: { label: "Simulation complete", tone: "accent" },
  report_ready: { label: "Report ready", tone: "success" },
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
      return `/simulations/${id}/simulation`;
    case "simulation_completed":
    case "report_ready":
      return `/simulations/${id}/report`;
    default:
      return `/simulations/${id}/analysis`;
  }
}
