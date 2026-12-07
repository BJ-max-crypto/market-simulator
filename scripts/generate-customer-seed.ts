/**
 * Generates supabase/seed.sql: a deterministic synthetic customer database for
 * local development. Run with `npm run seed:generate`.
 *
 * The same script always produces the same profiles and permanent IDs, so a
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
function uuid(): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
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

const FIRST_NAMES = {
  female: ["Olivia", "Emma", "Ava", "Sophia", "Mia", "Amelia", "Harper", "Ella", "Grace", "Chloe", "Priya", "Aisha", "Mei", "Lucia", "Fatima", "Hannah", "Zoe", "Nora", "Isla", "Maya"],
  male: ["Liam", "Noah", "Oliver", "James", "Elijah", "Lucas", "Henry", "Mateo", "Ethan", "Jack", "Arjun", "Omar", "Wei", "Diego", "Kwame", "Samuel", "Leo", "Owen", "Ryan", "Daniel"],
  "non-binary": ["Alex", "Jordan", "Taylor", "Riley", "Casey", "Morgan", "Quinn", "Avery", "Rowan", "Sage"],
} as const;
const LAST_NAMES = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Martinez", "Lopez", "Wilson", "Anderson", "Taylor", "Thomas", "Moore", "Patel", "Nguyen", "Kim", "Chen", "Singh", "Okafor", "Murphy", "O'Brien", "Campbell", "Walker", "Roberts", "Evans", "Hughes", "Tremblay", "Roy", "Gagnon", "Wright"];

type Place = { region: string; cities: [string, "urban" | "suburban" | "rural"][]; weight: number };
type PopulationDef = {
  id: string;
  slug: string;
  name: string;
  description: string;
  country: string;
  count: number;
  incomeScale: number;
  places: Place[];
};

const POPULATIONS: PopulationDef[] = [
  {
    id: "7f6c1b0e-3d55-4a51-9f0a-1a2b3c4d5e01",
    slug: "us-adults",
    name: "United States adults",
    description: "Adults aged 16+ across US regions, urban and rural.",
    country: "United States",
    count: 1800,
    incomeScale: 1,
    places: [
      { region: "California", weight: 12, cities: [["Los Angeles", "urban"], ["San Francisco", "urban"], ["San Diego", "urban"], ["Irvine", "suburban"], ["Fresno", "suburban"], ["Redding", "rural"]] },
      { region: "Texas", weight: 9, cities: [["Houston", "urban"], ["Austin", "urban"], ["Dallas", "urban"], ["Plano", "suburban"], ["Amarillo", "rural"]] },
      { region: "New York", weight: 7, cities: [["New York City", "urban"], ["Buffalo", "urban"], ["Yonkers", "suburban"], ["Ithaca", "rural"]] },
      { region: "Florida", weight: 7, cities: [["Miami", "urban"], ["Orlando", "urban"], ["Tampa", "urban"], ["Naples", "suburban"], ["Ocala", "rural"]] },
      { region: "Illinois", weight: 4, cities: [["Chicago", "urban"], ["Naperville", "suburban"], ["Peoria", "rural"]] },
      { region: "Washington", weight: 3, cities: [["Seattle", "urban"], ["Bellevue", "suburban"], ["Yakima", "rural"]] },
      { region: "Georgia", weight: 3, cities: [["Atlanta", "urban"], ["Marietta", "suburban"], ["Valdosta", "rural"]] },
      { region: "Ohio", weight: 3, cities: [["Columbus", "urban"], ["Dublin", "suburban"], ["Athens", "rural"]] },
      { region: "Colorado", weight: 2, cities: [["Denver", "urban"], ["Boulder", "suburban"], ["Durango", "rural"]] },
      { region: "Iowa", weight: 1, cities: [["Des Moines", "urban"], ["Ames", "suburban"], ["Decorah", "rural"]] },
    ],
  },
  {
    id: "7f6c1b0e-3d55-4a51-9f0a-1a2b3c4d5e02",
    slug: "uk-adults",
    name: "United Kingdom adults",
    description: "Adults aged 16+ across the four UK nations.",
    country: "United Kingdom",
    count: 700,
    incomeScale: 0.62,
    places: [
      { region: "London", weight: 6, cities: [["London", "urban"]] },
      { region: "South East England", weight: 5, cities: [["Brighton", "urban"], ["Reading", "suburban"], ["Canterbury", "rural"]] },
      { region: "North West England", weight: 4, cities: [["Manchester", "urban"], ["Stockport", "suburban"], ["Kendal", "rural"]] },
      { region: "Scotland", weight: 3, cities: [["Glasgow", "urban"], ["Edinburgh", "urban"], ["Inverness", "rural"]] },
      { region: "Wales", weight: 2, cities: [["Cardiff", "urban"], ["Swansea", "suburban"], ["Aberystwyth", "rural"]] },
      { region: "Northern Ireland", weight: 1, cities: [["Belfast", "urban"], ["Newry", "rural"]] },
    ],
  },
  {
    id: "7f6c1b0e-3d55-4a51-9f0a-1a2b3c4d5e03",
    slug: "canada-adults",
    name: "Canada adults",
    description: "Adults aged 16+ across Canadian provinces.",
    country: "Canada",
    count: 500,
    incomeScale: 0.78,
    places: [
      { region: "Ontario", weight: 5, cities: [["Toronto", "urban"], ["Ottawa", "urban"], ["Mississauga", "suburban"], ["Kenora", "rural"]] },
      { region: "Quebec", weight: 3, cities: [["Montreal", "urban"], ["Laval", "suburban"], ["Rimouski", "rural"]] },
      { region: "British Columbia", weight: 2, cities: [["Vancouver", "urban"], ["Burnaby", "suburban"], ["Nelson", "rural"]] },
      { region: "Alberta", weight: 2, cities: [["Calgary", "urban"], ["Edmonton", "urban"], ["Red Deer", "rural"]] },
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

const sql = (value: string | null) => (value === null ? "null" : `'${value.replace(/'/g, "''")}'`);
const sqlArray = (values: string[]) => `array[${values.map(sql).join(", ")}]::text[]`;

const lines: string[] = [
  "-- Generated by scripts/generate-customer-seed.ts. Do not edit by hand.",
  "-- Deterministic synthetic customer database for local development.",
  "",
];

for (const population of POPULATIONS) {
  lines.push(
    `insert into public.populations (id, slug, name, description) values (${sql(population.id)}, ${sql(population.slug)}, ${sql(population.name)}, ${sql(population.description)});`,
  );
}
lines.push("");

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
    let industry = occupation.industry;
    let education = pick(occupation.education);
    let income = between(occupation.income[0], occupation.income[1]);

    if (employment === "student") {
      occupationTitle = "Student";
      industry = "Education";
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
      industry = "Household";
      income = between(0, 15000);
    } else if (employment === "part-time") {
      income = Math.round(income * (0.4 + rand() * 0.2));
    } else if (employment === "self-employed" && occupation.title !== "Small Business Owner") {
      occupationTitle = rand() < 0.5 ? "Small Business Owner" : "Freelance Consultant";
      industry = occupationTitle === "Small Business Owner" ? "Small Business" : "Professional Services";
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
    const firstName = pick(FIRST_NAMES[gender]);
    const name = `${firstName} ${pick(LAST_NAMES)}`;
    const bio = `${age}-year-old ${occupationTitle.toLowerCase()} in ${city}, ${place.region}. Cares about ${values.slice(0, 2).join(" and ")}; enjoys ${interests.slice(0, 2).join(" and ")}.`;

    rows.push(
      `(${sql(uuid())}, ${sql(population.id)}, ${sql(name)}, ${age}, ${sql(gender)}, ${sql(population.country)}, ${sql(place.region)}, ${sql(city)}, ${sql(urbanicity)}, ${sql(occupationTitle)}, ${sql(industry)}, ${sql(employment)}, ${income}, ${sql(education)}, ${householdSize}, ${hasChildren}, ${sqlArray(interests)}, ${sqlArray(values)}, ${sql(tech)}, ${sql(priceSensitivity)}, ${sql(bio)})`,
    );
  }
  for (let i = 0; i < rows.length; i += 250) {
    lines.push(
      "insert into public.customer_profiles (id, population_id, display_name, age, gender, country, region, city, urbanicity, occupation, industry, employment_status, annual_income, education, household_size, has_children, interests, personal_values, tech_adoption, price_sensitivity, bio) values",
      rows.slice(i, i + 250).join(",\n") + ";",
      "",
    );
  }
  total += rows.length;
}

const outPath = join(process.cwd(), "supabase", "seed.sql");
writeFileSync(outPath, lines.join("\n"));
console.log(`Wrote ${total} customer profiles across ${POPULATIONS.length} populations to ${outPath}`);
