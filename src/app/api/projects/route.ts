import { connection } from "next/server";
import { z } from "zod";
import { databaseError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { listProjects } from "@/lib/data";

const CreateProjectSchema = z.object({
  name: z.string().trim().min(1, "Name your project.").max(120, "Keep the name under 120 characters."),
  description: z.string().trim().max(1000).nullish(),
});

export async function GET() {
  await connection();
  try {
    const { supabase } = await requireUser();
    return Response.json({ projects: await listProjects(supabase) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireUser();
    const body = await parseJson(request, CreateProjectSchema);
    const { data, error } = await supabase
      .from("projects")
      .insert({ name: body.name, description: body.description || null, user_id: user.id })
      .select("id,name,description,created_at")
      .single();
    if (error) throw databaseError(error, "create the project");
    return Response.json({ project: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
