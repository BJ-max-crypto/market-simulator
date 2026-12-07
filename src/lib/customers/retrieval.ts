import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { databaseError } from "@/lib/api";
import type { CustomerAttributeCatalog, CustomerFilter, CustomerProfile, CustomerRef } from "./types";

export const PROFILE_COLUMNS =
  "id,population_id,display_name,age,gender,country,region,city,urbanicity,occupation,industry,employment_status,annual_income,education,household_size,has_children,interests,personal_values,tech_adoption,price_sensitivity";

const PAGE_SIZE = 1000;

type FilterableQuery = {
  in(column: string, values: readonly unknown[]): FilterableQuery;
  gte(column: string, value: unknown): FilterableQuery;
  lte(column: string, value: unknown): FilterableQuery;
  eq(column: string, value: unknown): FilterableQuery;
  overlaps(column: string, value: readonly unknown[]): FilterableQuery;
};

/** Applies `filter` to any customer_profiles query builder returned by `.select()`. */
export function applyCustomerFilter<Q>(query: Q, filter: CustomerFilter): Q {
  // Typed loosely: Supabase's builder generics are too deep for a structural constraint.
  let q = query as unknown as FilterableQuery;
  const list = (column: string, values: readonly unknown[] | null | undefined) => {
    if (values && values.length) q = q.in(column, values);
  };
  list("population_id", filter.populationIds);
  list("gender", filter.genders);
  list("country", filter.countries);
  list("region", filter.regions);
  list("urbanicity", filter.urbanicity);
  list("occupation", filter.occupations);
  list("industry", filter.industries);
  list("employment_status", filter.employmentStatuses);
  list("education", filter.educationLevels);
  list("tech_adoption", filter.techAdoption);
  list("price_sensitivity", filter.priceSensitivity);
  if (filter.ageMin != null) q = q.gte("age", filter.ageMin);
  if (filter.ageMax != null) q = q.lte("age", filter.ageMax);
  if (filter.incomeMin != null) q = q.gte("annual_income", filter.incomeMin);
  if (filter.incomeMax != null) q = q.lte("annual_income", filter.incomeMax);
  if (filter.hasChildren != null) q = q.eq("has_children", filter.hasChildren);
  if (filter.interestsAny && filter.interestsAny.length) q = q.overlaps("interests", filter.interestsAny);
  return q as unknown as Q;
}

export async function countCustomers(supabase: SupabaseClient, filter: CustomerFilter): Promise<number> {
  const { count, error } = await applyCustomerFilter(
    supabase.from("customer_profiles").select("id", { count: "exact", head: true }),
    filter,
  );
  if (error) throw databaseError(error, "count customers");
  return count ?? 0;
}

/** A page of full profiles matching the filter, in permanent-ID order. */
export async function retrieveCustomers(
  supabase: SupabaseClient,
  filter: CustomerFilter,
  { limit = 50, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<CustomerProfile[]> {
  const { data, error } = await applyCustomerFilter(
    supabase.from("customer_profiles").select(PROFILE_COLUMNS),
    filter,
  )
    .order("id")
    .range(offset, offset + Math.min(limit, PAGE_SIZE) - 1);
  if (error) throw databaseError(error, "retrieve customers");
  return (data ?? []) as unknown as CustomerProfile[];
}

/** Every matching customer's permanent ID and population ID, in ID order. */
export async function retrieveMatchingCustomerRefs(
  supabase: SupabaseClient,
  filter: CustomerFilter,
  { cap = 20_000 }: { cap?: number } = {},
): Promise<CustomerRef[]> {
  const refs: CustomerRef[] = [];
  for (let offset = 0; offset < cap; offset += PAGE_SIZE) {
    const { data, error } = await applyCustomerFilter(
      supabase.from("customer_profiles").select("id,population_id"),
      filter,
    )
      .order("id")
      .range(offset, Math.min(offset + PAGE_SIZE, cap) - 1);
    if (error) throw databaseError(error, "retrieve customers");
    refs.push(...((data ?? []) as CustomerRef[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return refs;
}

export async function getCustomersByIds(
  supabase: SupabaseClient,
  ids: string[],
): Promise<CustomerProfile[]> {
  const profiles: CustomerProfile[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("customer_profiles")
      .select(PROFILE_COLUMNS)
      .in("id", ids.slice(i, i + 200));
    if (error) throw databaseError(error, "load customer profiles");
    profiles.push(...((data ?? []) as unknown as CustomerProfile[]));
  }
  return profiles;
}

/** Every column of each profile, for prompts that should see the whole person. Read-only. */
export async function getFullCustomerProfiles(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, Record<string, unknown>>> {
  const profiles = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("customer_profiles")
      .select("*")
      .in("id", ids.slice(i, i + 200));
    if (error) throw databaseError(error, "load customer profiles");
    for (const row of data ?? []) profiles.set(row.id as string, row as Record<string, unknown>);
  }
  return profiles;
}

export async function getCustomerAttributeCatalog(
  supabase: SupabaseClient,
): Promise<CustomerAttributeCatalog> {
  const { data, error } = await supabase.rpc("customer_attribute_catalog");
  if (error) throw databaseError(error, "load the customer attribute catalog");
  return data as CustomerAttributeCatalog;
}

/** Identifies the state of the customer pool so reproductions can detect changes. */
export async function getCustomerPoolFingerprint(supabase: SupabaseClient) {
  const [{ count, error: countError }, { data: latest, error: latestError }] = await Promise.all([
    supabase.from("customer_profiles").select("id", { count: "exact", head: true }),
    supabase.from("customer_profiles").select("created_at").order("created_at", { ascending: false }).limit(1),
  ]);
  if (countError) throw databaseError(countError, "read the customer pool");
  if (latestError) throw databaseError(latestError, "read the customer pool");
  return { total_customers: count ?? 0, latest_profile_at: latest?.[0]?.created_at ?? null };
}
