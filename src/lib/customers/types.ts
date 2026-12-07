import { z } from "zod";

const values = (max = 40) => z.array(z.string().trim().min(1).max(120)).max(max).nullish();

/**
 * Attribute filter for the synthetic customer database. Every set field must
 * match (AND); values within a list match any (OR). `interestsAny` matches
 * profiles sharing at least one interest.
 */
export const CustomerFilterSchema = z.object({
  populationIds: z.array(z.uuid()).max(10).nullish(),
  ageMin: z.int().min(16).max(100).nullish(),
  ageMax: z.int().min(16).max(100).nullish(),
  genders: values(5),
  countries: values(),
  regions: values(),
  urbanicity: z.array(z.enum(["urban", "suburban", "rural"])).max(3).nullish(),
  occupations: values(),
  industries: values(),
  employmentStatuses: values(10),
  educationLevels: values(10),
  incomeMin: z.int().min(0).nullish(),
  incomeMax: z.int().min(0).nullish(),
  hasChildren: z.boolean().nullish(),
  interestsAny: values(),
  techAdoption: z
    .array(z.enum(["innovator", "early_adopter", "early_majority", "late_majority", "laggard"]))
    .max(5)
    .nullish(),
  priceSensitivity: z.array(z.enum(["low", "medium", "high"])).max(3).nullish(),
});

export type CustomerFilter = z.infer<typeof CustomerFilterSchema>;

export type CustomerProfile = {
  id: string;
  population_id: string;
  display_name: string;
  age: number;
  gender: string;
  country: string;
  region: string;
  city: string;
  urbanicity: "urban" | "suburban" | "rural";
  occupation: string;
  industry: string;
  employment_status: string;
  annual_income: number;
  education: string;
  household_size: number;
  has_children: boolean;
  interests: string[];
  personal_values: string[];
  tech_adoption: string;
  price_sensitivity: string;
};

export type CustomerRef = Pick<CustomerProfile, "id" | "population_id">;

export type CustomerAttributeCatalog = {
  total_customers: number;
  populations: { id: string; slug: string; name: string; customer_count: number }[];
  age: { min: number; max: number };
  annual_income: { min: number; max: number };
  genders: string[];
  countries: string[];
  regions: string[];
  urbanicity: string[];
  occupations: string[];
  industries: string[];
  employment_statuses: string[];
  education_levels: string[];
  interests: string[];
  tech_adoption: string[];
  price_sensitivity: string[];
};
