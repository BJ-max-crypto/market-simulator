import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const migrationsDir = join(root, "supabase", "migrations");
const setup = readFileSync(join(root, "supabase", "production-setup.sql"), "utf8");

describe("supabase/production-setup.sql", () => {
  it("contains every migration, in order (rebuild with `npm run setup-sql:build`)", () => {
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    let from = 0;
    for (const f of files) {
      const at = setup.indexOf(readFileSync(join(migrationsDir, f), "utf8").trim(), from);
      expect(at, f).toBeGreaterThanOrEqual(from);
      from = at;
    }
  });

  it("runs in one transaction that refuses to change the imported customers", () => {
    expect(setup.match(/^begin;$/gm)).toHaveLength(1);
    expect(setup.trimEnd().endsWith("commit;")).toBe(true);
    expect(setup).toContain("public.populations changed during setup; rolling back.");
    // Only the local-development branch, which runs when the table doesn't exist, may create or alter it.
    const outsideLocalCreate = setup.replace(/if to_regclass\('public\.populations'\) is null then[\s\S]*?end if;/g, "");
    expect(outsideLocalCreate).not.toMatch(/\b(create table|insert into|update|delete from|truncate|drop table|alter table|grant|revoke|create policy)\s+(\w+\s+on\s+)?public\.populations\b/i);
  });
});
