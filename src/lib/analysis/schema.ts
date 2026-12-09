import { z } from "zod";

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

export const IdeaInputSchema = z.object({
  productName: optionalText(120, "Product name"),
  description: z
    .string({ error: "Describe your business idea." })
    .trim()
    .min(30, "Describe your idea in at least 30 characters.")
    .max(5000, "Keep the description under 5,000 characters.")
    .refine((value) => value.split(/\s+/).filter(Boolean).length >= 5, {
      message: "Describe your idea in at least a full sentence.",
    }),
  problem: optionalText(2000, "Problem"),
  targetCustomer: optionalText(1000, "Target customer"),
  proposedPricing: optionalText(500, "Proposed pricing"),
  additionalContext: optionalText(3000, "Additional context"),
});

export type IdeaInput = z.output<typeof IdeaInputSchema>;

export const AnalyzeRequestSchema = z.object({
  /** Defaults to the user's default project. */
  projectId: z.uuid("Choose a project.").optional(),
  /** Client-generated per form submission; resubmitting the same key never starts a second analysis. */
  submissionKey: z.uuid().optional(),
  input: IdeaInputSchema,
});

const text = (max: number) => z.string().trim().min(1).max(max);

export const ANALYSIS_FIELDS = [
  "productName",
  "productDescription",
  "industry",
  "productCategory",
  "targetMarket",
  "customerProblem",
  "proposedSolution",
  "valueProposition",
  "proposedPricing",
  "features",
  "competitors",
] as const;

export const BusinessIdeaAnalysisSchema = z.object({
  productName: text(120)
    .nullable()
    .describe("The product or business name. Null unless the user supplied or explicitly mentioned one."),
  productDescription: text(1500).describe("A neutral, concise restatement of what the product is and does."),
  industry: text(120).nullable().describe("The industry. Null if it cannot be determined."),
  productCategory: text(120)
    .nullable()
    .describe("The kind of product, e.g. 'Mobile app', 'Subscription meal kit', 'B2B SaaS'. Null if unclear."),
  targetMarket: z.object({
    summary: text(800)
      .nullable()
      .describe("Who the product is for. Null if the user gave no information about customers."),
    basis: z
      .enum(["stated", "inferred", "unknown"])
      .describe("stated = the user described the customer; inferred = derived from the idea; unknown = no basis."),
    segments: z
      .array(
        z.object({
          name: text(120),
          description: text(500),
          basis: z.enum(["stated", "inferred"]),
        }),
      )
      .max(6)
      .describe("Customer segments. Do not invent ages, genders, incomes, or locations the user did not give."),
  }),
  customerProblem: text(1000).nullable().describe("The customer problem being solved. Null if unclear."),
  proposedSolution: text(1000).nullable().describe("How the product solves the problem. Null if unclear."),
  valueProposition: text(800).nullable().describe("Why a customer would choose this. Null if unclear."),
  proposedPricing: z
    .object({
      stated: z.boolean().describe("True only if the user supplied pricing."),
      summary: text(300).nullable(),
      amount: z.number().nonnegative().nullable(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/, "Use a 3-letter ISO currency code.")
        .nullable(),
      billingModel: z
        .enum(["one_time", "subscription", "usage_based", "freemium", "tiered", "other"])
        .nullable(),
      billingPeriod: z.enum(["weekly", "monthly", "annual", "per_use", "other"]).nullable(),
    })
    .describe("Pricing exactly as the user stated it. All fields null and stated=false if no pricing was given."),
  features: z
    .array(z.object({ name: text(120), description: text(400).nullable() }))
    .max(12)
    .describe("Main product features mentioned or clearly implied by the idea."),
  competitors: z
    .array(
      z.object({
        name: text(120),
        type: z.enum(["direct", "indirect", "alternative"]),
        rationale: text(300),
      }),
    )
    .max(8)
    .describe("Well-known competitors or alternatives only when reasonably identifiable. Empty if unsure."),
  researchQuestions: z
    .array(
      z.object({
        question: text(300),
        category: z.enum(["demand", "problem", "pricing", "features", "positioning", "channels", "other"]),
      }),
    )
    .max(12)
    .describe("Questions the customer simulation should answer."),
  assumptions: z
    .array(
      z.object({
        statement: text(400),
        category: z.enum(["customer", "problem", "solution", "pricing", "market", "competition", "other"]),
        risk: z.enum(["low", "medium", "high"]),
      }),
    )
    .max(15)
    .describe("Beliefs the idea depends on that need validation, including anything you had to infer."),
  weaknesses: z
    .array(
      z.object({
        statement: text(400),
        area: z.enum(["demand", "problem", "solution", "pricing", "competition", "execution", "other"]),
        severity: z.enum(["low", "medium", "high"]),
      }),
    )
    .max(10)
    .describe("Potential weaknesses or risks in the idea as described. Grounded in the idea itself; no invented facts or statistics."),
  missingInformation: z
    .array(z.object({ field: z.enum(ANALYSIS_FIELDS), note: text(300) }))
    .max(12)
    .describe("Fields the user did not provide enough information for."),
});

export type BusinessIdeaAnalysis = z.infer<typeof BusinessIdeaAnalysisSchema>;

export const UpdateAnalysisRequestSchema = z.object({
  analysis: BusinessIdeaAnalysisSchema,
  confirm: z.boolean().optional(),
});

export type AnalysisRecord = {
  id: string;
  project_id: string;
  simulation_id: string;
  input: IdeaInput;
  analysis: BusinessIdeaAnalysis;
  edited_analysis: BusinessIdeaAnalysis | null;
  status: "draft" | "confirmed";
  model: string;
  prompt_version: string;
  created_at: string;
  updated_at: string;
};

/** Analyses saved before productCategory and weaknesses existed get empty values. */
export function withAnalysisDefaults(analysis: BusinessIdeaAnalysis): BusinessIdeaAnalysis {
  return { ...analysis, productCategory: analysis.productCategory ?? null, weaknesses: analysis.weaknesses ?? [] };
}

export function currentAnalysis(record: Pick<AnalysisRecord, "analysis" | "edited_analysis">) {
  return withAnalysisDefaults(record.edited_analysis ?? record.analysis);
}
