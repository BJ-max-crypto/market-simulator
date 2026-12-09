/**
 * Generates supabase/seed.sql: a deterministic synthetic customer database for
 * local development. Run with `npm run seed:generate`.
 *
 * Rows go into public.populations with the same 24 text-heavy columns as the
 * production CSV import (one row per customer), so local development reads
 * customers through the same customer_profiles view as production.
 *
 * The same script always produces the same profiles and customer IDs, so a
 * fresh `supabase db reset` yields identical data on every machine.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261207);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));
function weighted<T>(entries: readonly (readonly [T, number])[]): T {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rand() * total;
  for (const [value, w] of entries) {
    roll -= w;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}
function sample<T>(items: readonly T[], count: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
type Occupation = {
  title: string;
  industry: string;
  income: [number, number];
  education: string[];
  minAge: number;
};

const OCCUPATIONS: Occupation[] = [
  { title: "Software Engineer", industry: "Technology", income: [85000, 210000], education: ["Bachelor's degree", "Master's degree"], minAge: 21 },
  { title: "Product Manager", industry: "Technology", income: [90000, 190000], education: ["Bachelor's degree", "Master's degree"], minAge: 24 },
  { title: "Data Analyst", industry: "Technology", income: [60000, 120000], education: ["Bachelor's degree", "Master's degree"], minAge: 21 },
  { title: "IT Support Specialist", industry: "Technology", income: [40000, 75000], education: ["Associate degree", "Some college", "Bachelor's degree"], minAge: 19 },
  { title: "Registered Nurse", industry: "Healthcare", income: [60000, 115000], education: ["Associate degree", "Bachelor's degree"], minAge: 21 },
  { title: "Physician", industry: "Healthcare", income: [180000, 400000], education: ["Doctorate"], minAge: 28 },
  { title: "Medical Assistant", industry: "Healthcare", income: [32000, 48000], education: ["High school", "Some college", "Associate degree"], minAge: 18 },
  { title: "Pharmacist", industry: "Healthcare", income: [110000, 160000], education: ["Doctorate"], minAge: 25 },
  { title: "Teacher", industry: "Education", income: [42000, 85000], education: ["Bachelor's degree", "Master's degree"], minAge: 22 },
  { title: "University Lecturer", industry: "Education", income: [60000, 130000], education: ["Master's degree", "Doctorate"], minAge: 27 },
  { title: "Teaching Assistant", industry: "Education", income: [24000, 38000], education: ["High school", "Some college", "Bachelor's degree"], minAge: 18 },
  { title: "Accountant", industry: "Finance", income: [55000, 120000], education: ["Bachelor's degree", "Master's degree"], minAge: 22 },
  { title: "Financial Advisor", industry: "Finance", income: [60000, 180000], education: ["Bachelor's degree", "Master's degree"], minAge: 23 },
  { title: "Bank Teller", industry: "Finance", income: [30000, 42000], education: ["High school", "Some college"], minAge: 18 },
  { title: "Retail Sales Associate", industry: "Retail", income: [22000, 36000], education: ["High school", "Some college"], minAge: 16 },
  { title: "Store Manager", industry: "Retail", income: [45000, 80000], education: ["High school", "Some college", "Bachelor's degree"], minAge: 23 },
  { title: "E-commerce Specialist", industry: "Retail", income: [45000, 85000], education: ["Bachelor's degree", "Some college"], minAge: 21 },
  { title: "Chef", industry: "Hospitality", income: [32000, 70000], education: ["High school", "Some college", "Associate degree"], minAge: 19 },
  { title: "Server", industry: "Hospitality", income: [20000, 38000], education: ["High school", "Some college"], minAge: 16 },
  { title: "Hotel Manager", industry: "Hospitality", income: [50000, 95000], education: ["Bachelor's degree", "Associate degree"], minAge: 25 },
  { title: "Electrician", industry: "Construction", income: [48000, 98000], education: ["High school", "Trade certificate"], minAge: 19 },
  { title: "Construction Worker", industry: "Construction", income: [34000, 62000], education: ["High school", "Trade certificate"], minAge: 18 },
  { title: "Architect", industry: "Construction", income: [70000, 140000], education: ["Master's degree", "Bachelor's degree"], minAge: 25 },
  { title: "Warehouse Associate", industry: "Logistics", income: [28000, 45000], education: ["High school"], minAge: 18 },
  { title: "Truck Driver", industry: "Logistics", income: [45000, 80000], education: ["High school", "Trade certificate"], minAge: 21 },
  { title: "Supply Chain Manager", industry: "Logistics", income: [75000, 140000], education: ["Bachelor's degree", "Master's degree"], minAge: 26 },
  { title: "Graphic Designer", industry: "Media & Creative", income: [40000, 85000], education: ["Bachelor's degree", "Associate degree"], minAge: 20 },
  { title: "Content Creator", industry: "Media & Creative", income: [18000, 120000], education: ["Some college", "Bachelor's degree", "High school"], minAge: 17 },
  { title: "Marketing Manager", industry: "Media & Creative", income: [70000, 150000], education: ["Bachelor's degree", "Master's degree"], minAge: 25 },
  { title: "Lawyer", industry: "Legal", income: [90000, 260000], education: ["Doctorate"], minAge: 26 },
  { title: "Paralegal", industry: "Legal", income: [42000, 70000], education: ["Associate degree", "Bachelor's degree"], minAge: 21 },
  { title: "Small Business Owner", industry: "Small Business", income: [30000, 220000], education: ["High school", "Some college", "Bachelor's degree", "Master's degree"], minAge: 22 },
  { title: "Real Estate Agent", industry: "Real Estate", income: [35000, 150000], education: ["High school", "Some college", "Bachelor's degree"], minAge: 21 },
  { title: "Farmer", industry: "Agriculture", income: [25000, 110000], education: ["High school", "Trade certificate", "Bachelor's degree"], minAge: 18 },
  { title: "Civil Servant", industry: "Government", income: [45000, 105000], education: ["Bachelor's degree", "Master's degree", "Some college"], minAge: 21 },
  { title: "Police Officer", industry: "Government", income: [50000, 95000], education: ["High school", "Some college", "Bachelor's degree"], minAge: 21 },
  { title: "Mechanical Engineer", industry: "Manufacturing", income: [70000, 135000], education: ["Bachelor's degree", "Master's degree"], minAge: 22 },
  { title: "Factory Technician", industry: "Manufacturing", income: [32000, 60000], education: ["High school", "Trade certificate"], minAge: 18 },
  { title: "Freelance Consultant", industry: "Professional Services", income: [40000, 180000], education: ["Bachelor's degree", "Master's degree"], minAge: 25 },
  { title: "HR Specialist", industry: "Professional Services", income: [50000, 95000], education: ["Bachelor's degree"], minAge: 22 },
];

const INTERESTS = [
  "fitness", "running", "yoga", "cooking", "baking", "gardening", "travel", "camping", "hiking",
  "video games", "board games", "reading", "podcasts", "music", "live concerts", "film", "photography",
  "fashion", "beauty", "home decor", "DIY", "personal finance", "investing", "cryptocurrency",
  "entrepreneurship", "technology", "gadgets", "AI tools", "productivity", "sustainability",
  "pets", "parenting", "education", "languages", "volunteering", "sports", "football", "basketball",
  "cycling", "wellness", "meditation", "nutrition", "coffee", "wine", "craft beer", "cars",
  "real estate", "art", "theatre", "social media", "online shopping", "luxury goods",
] as const;

const VALUES = [
  "convenience", "value for money", "quality", "sustainability", "family", "health", "career growth",
  "independence", "community", "status", "security", "innovation", "tradition", "privacy", "creativity",
  "simplicity", "adventure",
] as const;

type Place = { region: string; code: string; cities: [string, "urban" | "suburban" | "rural"][]; weight: number };
type PopulationDef = {
  name: string;
  count: number;
  incomeScale: number;
  places: Place[];
};

const POPULATIONS: PopulationDef[] = [
  {
    name: "United States adults",
    count: 1200,
    incomeScale: 1,
    places: [
      { region: "California", code: "CA", weight: 12, cities: [["Los Angeles", "urban"], ["San Francisco", "urban"], ["San Diego", "urban"], ["Irvine", "suburban"], ["Fresno", "suburban"], ["Redding", "rural"]] },
      { region: "Texas", code: "TX", weight: 9, cities: [["Houston", "urban"], ["Austin", "urban"], ["Dallas", "urban"], ["Plano", "suburban"], ["Amarillo", "rural"]] },
      { region: "New York", code: "NY", weight: 7, cities: [["New York City", "urban"], ["Buffalo", "urban"], ["Yonkers", "suburban"], ["Ithaca", "rural"]] },
      { region: "Florida", code: "FL", weight: 7, cities: [["Miami", "urban"], ["Orlando", "urban"], ["Tampa", "urban"], ["Naples", "suburban"], ["Ocala", "rural"]] },
      { region: "Illinois", code: "IL", weight: 4, cities: [["Chicago", "urban"], ["Naperville", "suburban"], ["Peoria", "rural"]] },
      { region: "Washington", code: "WA", weight: 3, cities: [["Seattle", "urban"], ["Bellevue", "suburban"], ["Yakima", "rural"]] },
      { region: "Georgia", code: "GA", weight: 3, cities: [["Atlanta", "urban"], ["Marietta", "suburban"], ["Valdosta", "rural"]] },
      { region: "Ohio", code: "OH", weight: 3, cities: [["Columbus", "urban"], ["Dublin", "suburban"], ["Athens", "rural"]] },
      { region: "Colorado", code: "CO", weight: 2, cities: [["Denver", "urban"], ["Boulder", "suburban"], ["Durango", "rural"]] },
      { region: "Iowa", code: "IA", weight: 1, cities: [["Des Moines", "urban"], ["Ames", "suburban"], ["Decorah", "rural"]] },
    ],
  },
];

function techAdoption(age: number) {
  if (age < 30) return weighted([["innovator", 3], ["early_adopter", 4], ["early_majority", 2], ["late_majority", 1], ["laggard", 0.3]] as const);
  if (age < 50) return weighted([["innovator", 1], ["early_adopter", 3], ["early_majority", 4], ["late_majority", 2], ["laggard", 0.5]] as const);
  if (age < 65) return weighted([["innovator", 0.3], ["early_adopter", 1], ["early_majority", 3], ["late_majority", 4], ["laggard", 2]] as const);
  return weighted([["innovator", 0.1], ["early_adopter", 0.5], ["early_majority", 2], ["late_majority", 4], ["laggard", 4]] as const);
}

function interestsFor(age: number, occupation: Occupation, hasChildren: boolean): string[] {
  const boosted: string[] = [];
  if (age < 30) boosted.push("video games", "social media", "music", "fitness", "fashion", "online shopping");
  if (age >= 55) boosted.push("gardening", "reading", "travel", "wellness", "volunteering");
  if (hasChildren) boosted.push("parenting", "education", "cooking");
  if (occupation.industry === "Technology") boosted.push("technology", "gadgets", "AI tools", "productivity");
  if (occupation.industry === "Finance") boosted.push("investing", "personal finance");
  if (occupation.title === "Small Business Owner" || occupation.title === "Freelance Consultant") boosted.push("entrepreneurship", "productivity");
  const chosen = new Set<string>(sample(boosted, Math.min(boosted.length, between(1, 3))));
  for (const interest of sample(INTERESTS, between(2, 4))) chosen.add(interest);
  return [...chosen].sort();
}

const PERSONALITIES = [
  "Analytical and methodical", "Outgoing and spontaneous", "Practical and cautious", "Curious and open-minded",
  "Organized and goal-driven", "Easygoing and social", "Skeptical and detail-oriented", "Creative and expressive",
] as const;
const PURCHASE_FREQUENCY = ["Weekly", "Monthly", "Quarterly", "Rarely"] as const;
const RESEARCH_HABITS = [
  "Reads reviews and compares options before buying", "Asks friends and family for recommendations",
  "Buys on impulse when something looks useful", "Researches extensively and waits for deals",
] as const;
const BRAND_LOYALTY = ["Low", "Medium", "High"] as const;
const CHANNELS = ["Online", "Mobile app", "In store", "Social media", "Email"] as const;
const DECISION_SPEED = ["Fast", "Moderate", "Slow"] as const;

const sql = (value: string | null) => (value === null ? "null" : `'${value.replace(/'/g, "''")}'`);
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const dollars = (amount: number) => `$${amount.toLocaleString("en-US")}`;

const lines: string[] = [
  "-- Generated by scripts/generate-customer-seed.ts. Do not edit by hand.",
  "-- Deterministic synthetic customer database for local development, in the",
  "-- same shape as the production CSV import in public.populations.",
  "",
];

const COLUMNS =
  'customer_id, population_id, age, gender, location, occupation, education, annual_income, personality, "values", motivations, interests, lifestyle, price_sensitivity, purchase_frequency, research_habits, pain_points, objections, brand_loyalty, preferred_channel, decision_speed, customer_summary, purchase_likelihood, product_interest';

let total = 0;
for (const population of POPULATIONS) {
  const rows: string[] = [];
  for (let i = 0; i < population.count; i++) {
    const age = weighted([[between(16, 24), 14], [between(25, 34), 18], [between(35, 44), 17], [between(45, 54), 16], [between(55, 64), 15], [between(65, 85), 20]] as const);
    const gender = weighted([["female", 50], ["male", 48], ["non-binary", 2]] as const);
    const place = weighted(population.places.map((p) => [p, p.weight] as const));
    const [city, urbanicity] = pick(place.cities);

    let employment: string;
    if (age >= 67) employment = weighted([["retired", 85], ["part-time", 10], ["self-employed", 5]] as const);
    else if (age < 22) employment = weighted([["student", 60], ["part-time", 30], ["full-time", 10]] as const);
    else employment = weighted([["full-time", 68], ["part-time", 10], ["self-employed", 11], ["unemployed", 5], ["student", 3], ["homemaker", 3]] as const);

    const eligible = OCCUPATIONS.filter((o) => o.minAge <= age);
    const occupation = pick(eligible.length ? eligible : OCCUPATIONS);
    let occupationTitle = occupation.title;
    let education = pick(occupation.education);
    let income = between(occupation.income[0], occupation.income[1]);

    if (employment === "student") {
      occupationTitle = "Student";
      education = age < 19 ? "High school" : "Some college";
      income = between(0, 18000);
    } else if (employment === "retired") {
      occupationTitle = `Retired ${occupation.title}`;
      income = Math.round(income * (0.35 + rand() * 0.3));
    } else if (employment === "unemployed") {
      occupationTitle = "Job seeker";
      income = between(0, 22000);
    } else if (employment === "homemaker") {
      occupationTitle = "Homemaker";
      income = between(0, 15000);
    } else if (employment === "part-time") {
      income = Math.round(income * (0.4 + rand() * 0.2));
    } else if (employment === "self-employed" && occupation.title !== "Small Business Owner") {
      occupationTitle = rand() < 0.5 ? "Small Business Owner" : "Freelance Consultant";
    }
    income = Math.round((income * population.incomeScale) / 500) * 500;

    const hasChildren = age >= 24 && age <= 60 ? rand() < 0.55 : age > 60 ? rand() < 0.1 : false;
    const householdSize = hasChildren ? between(3, 6) : age >= 22 ? between(1, 3) : between(2, 5);
    const priceSensitivity = income < 40000 ? weighted([["high", 7], ["medium", 3], ["low", 0.5]] as const)
      : income < 100000 ? weighted([["high", 3], ["medium", 6], ["low", 2]] as const)
      : weighted([["high", 1], ["medium", 4], ["low", 6]] as const);
    const tech = techAdoption(age);
    const interests = interestsFor(age, occupation, hasChildren);
    const values = sample(VALUES, between(2, 4)).sort();
    const bio = `${age}-year-old ${occupationTitle.toLowerCase()} in ${city}, ${place.region}. Cares about ${values.slice(0, 2).join(" and ")}; enjoys ${interests.slice(0, 2).join(" and ")}.`;

    const n = total + rows.length + 1;
    const motivations = hasChildren
      ? "Saving time for family and keeping the household running smoothly"
      : employment === "retired"
        ? "Comfort, routine and products that are easy to use"
        : income >= 100000
          ? "Quality and convenience that justify a premium"
          : "Getting good value and avoiding waste";
    const lifestyle = [
      employment === "full-time" ? "Works full time" : employment === "retired" ? "Retired" : capitalize(employment),
      hasChildren ? `lives with ${householdSize - 1} family members including children` : householdSize === 1 ? "lives alone" : `household of ${householdSize}`,
      urbanicity === "rural" ? "in a rural area" : urbanicity === "suburban" ? "in the suburbs" : "in the city",
    ].join(", ");
    const painPoints = [
      ...(priceSensitivity === "high" ? ["Tight monthly budget"] : []),
      ...(hasChildren ? ["Not enough time in the week"] : []),
      ...(tech === "late_majority" || tech === "laggard" ? ["Finds new apps confusing"] : []),
    ];
    const objections = [
      ...(priceSensitivity !== "low" ? ["Doesn't want another subscription"] : []),
      ...(tech === "late_majority" || tech === "laggard" ? ["Prefers familiar ways of doing things"] : []),
      "Needs proof it works before paying",
    ];
    const summary = `${bio.replace(/\.$/, "")}. Customer ${n}.`;

    rows.push(
      `(${[
        sql(`CUST-${String(n).padStart(6, "0")}`),
        sql(`POP-${String(n).padStart(4, "0")}`),
        age,
        sql(capitalize(gender)),
        sql(`${city} ${place.code}`),
        sql(occupationTitle),
        sql(education),
        sql(dollars(income)),
        sql(pick(PERSONALITIES)),
        sql(`Values ${values.join(", ")}`),
        sql(motivations),
        sql(interests.join(", ")),
        sql(lifestyle),
        sql(capitalize(priceSensitivity)),
        sql(pick(PURCHASE_FREQUENCY)),
        sql(pick(RESEARCH_HABITS)),
        sql(painPoints.join("; ") || "None in particular"),
        sql(objections.join("; ")),
        sql(pick(BRAND_LOYALTY)),
        sql(pick(CHANNELS)),
        sql(pick(DECISION_SPEED)),
        sql(summary),
        between(5, 95),
        between(5, 95),
      ].join(", ")})`,
    );
  }
  for (let i = 0; i < rows.length; i += 250) {
    lines.push(`insert into public.populations (${COLUMNS}) values`, rows.slice(i, i + 250).join(",\n") + ";", "");
  }
  total += rows.length;
}

const outPath = join(process.cwd(), "supabase", "seed.sql");
writeFileSync(outPath, lines.join("\n"));
console.log(`Wrote ${total} customer rows to ${outPath}`);
