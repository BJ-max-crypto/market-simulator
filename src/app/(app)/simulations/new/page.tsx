import { requirePageSession } from "@/lib/session";
import { Steps } from "@/components/steps";
import { PageHeader } from "@/components/ui";
import { IdeaForm } from "./idea-form";

export default async function NewSimulationPage() {
  await requirePageSession();
  return (
    <div className="space-y-8">
      <Steps current={1} />
      <PageHeader
        eyebrow="New Simulation"
        title="Describe your business idea"
        description="Claude will extract the key facts from your idea for you to review before any customers are simulated. Nothing you leave out is guessed."
      />
      <IdeaForm />
    </div>
  );
}
