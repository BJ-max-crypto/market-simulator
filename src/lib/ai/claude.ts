import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { ApiError } from "@/lib/api";

const DEFAULT_MODEL = "claude-sonnet-5-5";

export function getClaudeModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

/** What the settings page may show about the AI configuration. Never includes the key itself. */
export function getClaudeConfigStatus() {
  const baseUrl = process.env.ANTHROPIC_BASE_URL;
  let endpoint: string | null = null;
  if (baseUrl) {
    try {
      endpoint = new URL(baseUrl).host;
    } catch {
      endpoint = "invalid URL";
    }
  }
  return { configured: !!process.env.ANTHROPIC_API_KEY, model: getClaudeModel(), customEndpoint: endpoint };
}

function getClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      503,
      "ai_not_configured",
      "The AI service is not configured. Set ANTHROPIC_API_KEY on the server.",
    );
  }
  return new Anthropic({ apiKey, maxRetries: 1, timeout: 90_000 });
}

export type StructuredResult<T> = {
  data: T;
  model: string;
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; calls: number };
};

type StructuredRequest<T extends z.ZodType> = {
  /** Text blocks may carry `cache_control` so a shared prefix is cached across calls. */
  system: string | Anthropic.TextBlockParam[];
  prompt: string;
  toolName: string;
  toolDescription: string;
  schema: T;
  maxTokens?: number;
};

/**
 * Asks Claude for output matching `schema` by forcing a single tool call whose
 * input schema is the Zod schema. The tool input is validated with Zod; one
 * corrective retry is made if validation fails.
 */
export async function generateStructured<T extends z.ZodType>(
  request: StructuredRequest<T>,
): Promise<StructuredResult<z.infer<T>>> {
  const client = getClient();
  const model = getClaudeModel();
  const inputSchema = z.toJSONSchema(request.schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  delete inputSchema.$schema;

  const tool: Anthropic.Tool = {
    name: request.toolName,
    description: request.toolDescription,
    input_schema: inputSchema as Anthropic.Tool.InputSchema,
  };

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: request.prompt }];
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, calls: 0 };

  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Anthropic.Message;
    try {
      response = await client.messages.create({
        model,
        max_tokens: request.maxTokens ?? 4096,
        system: request.system,
        tools: [tool],
        tool_choice: { type: "tool", name: tool.name },
        messages,
      });
    } catch (error) {
      throw toApiError(error);
    }

    usage.calls += 1;
    usage.input_tokens += response.usage?.input_tokens ?? 0;
    usage.output_tokens += response.usage?.output_tokens ?? 0;
    usage.cache_read_input_tokens += response.usage?.cache_read_input_tokens ?? 0;

    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use" && block.name === tool.name,
    );
    if (!toolUse) {
      if (attempt === 0) {
        messages.push(
          { role: "assistant", content: response.content },
          { role: "user", content: `Respond only by calling the ${tool.name} tool.` },
        );
        continue;
      }
      break;
    }

    const parsed = request.schema.safeParse(toolUse.input);
    if (parsed.success) return { data: parsed.data, model: response.model ?? model, usage };

    console.warn(`[claude] ${tool.name} output failed validation (attempt ${attempt + 1})`, parsed.error.issues);
    if (response.stop_reason === "max_tokens" || attempt === 1) break;

    messages.push(
      { role: "assistant", content: response.content },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: toolUse.id,
            is_error: true,
            content: `The input did not match the schema. Fix these issues and call ${tool.name} again:\n${parsed.error.issues
              .map((issue) => `- ${issue.path.join(".") || "(root)"}: ${issue.message}`)
              .join("\n")}`,
          },
        ],
      },
    );
  }

  throw new ApiError(
    502,
    "ai_invalid_output",
    "The AI returned a response we couldn't use. Please try again.",
  );
}

function toApiError(error: unknown): ApiError {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    console.error("[claude] authentication failed", error.status);
    return new ApiError(503, "ai_not_configured", "The AI service rejected the server's API key.");
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ApiError(429, "ai_rate_limited", "The AI service is busy. Wait a moment and try again.");
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new ApiError(504, "ai_unavailable", "The AI service timed out. Please try again.");
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ApiError(502, "ai_unavailable", "Couldn't reach the AI service. Please try again.");
  }
  if (error instanceof Anthropic.APIError) {
    console.error("[claude] API error", error.status, error.message);
    return new ApiError(502, "ai_unavailable", "The AI service returned an error. Please try again.");
  }
  console.error("[claude] unexpected error", error);
  return new ApiError(502, "ai_unavailable", "The AI service returned an error. Please try again.");
}
