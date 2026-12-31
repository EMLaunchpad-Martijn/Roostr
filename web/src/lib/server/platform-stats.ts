import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { countPerWeek, type WeekCount } from "@/lib/platform-admin";

// Cijfers over heel Roostr voor het admin center. Alleen tellingen en namen van scholen en accounts: geen roosters,
// wensen, leerlingen of andere inhoud van een school.

export type PlatformTotals = {
  accounts: number;
  verified: number;
  twoFactor: number;
  schools: number;
  published: number;
  active7: number;
  active30: number;
  newAccounts7: number;
  newSchools7: number;
};

export type SchoolRow = {
  id: string;
  name: string;
  createdAt: Date;
  members: number;
  invitations: number;
  classes: number;
  teachers: number;
  versions: number;
  status: "gepubliceerd" | "concept" | "geen rooster";
  lastActivity: Date | null;
};

export type AccountRow = { id: string; name: string; email: string; createdAt: Date; verified: boolean; schools: number };

export type PlatformStats = {
  totals: PlatformTotals;
  accountWeeks: WeekCount[];
  schoolWeeks: WeekCount[];
  schools: SchoolRow[];
  newestAccounts: AccountRow[];
};

const num = (v: unknown) => Number(v ?? 0);
const date = (v: unknown) => (v ? new Date(v as string) : null);

export async function platformStats(now = new Date()): Promise<PlatformStats> {
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const weeks = 12;
  const from = new Date(now.getTime() - (weeks + 1) * 7 * 86_400_000);

  const [totals] = (
    await db.execute(sql`
      select
        (select count(*) from "user") as accounts,
        (select count(*) from "user" where email_verified) as verified,
        (select count(*) from "user" where two_factor_enabled) as two_factor,
        (select count(*) from organization) as schools,
        (select count(distinct organization_id) from schedule where status = 'gepubliceerd') as published,
        (select count(distinct user_id) from session where updated_at >= ${since(7)}) as active7,
        (select count(distinct user_id) from session where updated_at >= ${since(30)}) as active30,
        (select count(*) from "user" where created_at >= ${since(7)}) as new_accounts7,
        (select count(*) from organization where created_at >= ${since(7)}) as new_schools7
    `)
  ).rows as Record<string, unknown>[];

  const accountDates = (await db.execute(sql`select created_at from "user" where created_at >= ${from}`)).rows as { created_at: string }[];
  const schoolDates = (await db.execute(sql`select created_at from organization where created_at >= ${from}`)).rows as { created_at: string }[];

  // Per school alleen aantallen: jsonb_array_length telt klassen en leerkrachten zonder ze te lezen.
  const schools = (
    await db.execute(sql`
      select o.id, o.name, o.created_at,
        (select count(*) from member m where m.organization_id = o.id) as members,
        (select count(*) from invitation i where i.organization_id = o.id and i.status = 'pending' and i.expires_at > now()) as invitations,
        coalesce(jsonb_array_length(d.data->'classes'), 0) as classes,
        coalesce(jsonb_array_length(d.data->'teachers'), 0) as teachers,
        (select count(*) from schedule s where s.organization_id = o.id) as versions,
        exists(select 1 from schedule s where s.organization_id = o.id and s.status = 'gepubliceerd') as published,
        greatest(
          d.updated_at,
          (select max(s.created_at) from schedule s where s.organization_id = o.id),
          (select max(se.updated_at) from session se join member m on m.user_id = se.user_id where m.organization_id = o.id)
        ) as last_activity
      from organization o
      left join school_data d on d.organization_id = o.id
      order by last_activity desc nulls last, o.created_at desc
    `)
  ).rows as Record<string, unknown>[];

  const newest = (
    await db.execute(sql`
      select u.id, u.name, u.email, u.created_at, u.email_verified,
        (select count(*) from member m where m.user_id = u.id) as schools
      from "user" u
      order by u.created_at desc
      limit 15
    `)
  ).rows as Record<string, unknown>[];

  return {
    totals: {
      accounts: num(totals.accounts),
      verified: num(totals.verified),
      twoFactor: num(totals.two_factor),
      schools: num(totals.schools),
      published: num(totals.published),
      active7: num(totals.active7),
      active30: num(totals.active30),
      newAccounts7: num(totals.new_accounts7),
      newSchools7: num(totals.new_schools7),
    },
    accountWeeks: countPerWeek(accountDates.map((r) => new Date(r.created_at)), now, weeks),
    schoolWeeks: countPerWeek(schoolDates.map((r) => new Date(r.created_at)), now, weeks),
    schools: schools.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      createdAt: new Date(r.created_at as string),
      members: num(r.members),
      invitations: num(r.invitations),
      classes: num(r.classes),
      teachers: num(r.teachers),
      versions: num(r.versions),
      status: r.published ? "gepubliceerd" : num(r.versions) > 0 ? "concept" : "geen rooster",
      lastActivity: date(r.last_activity),
    })),
    newestAccounts: newest.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      email: String(r.email),
      createdAt: new Date(r.created_at as string),
      verified: Boolean(r.email_verified),
      schools: num(r.schools),
    })),
  };
}

/** Antwoorden de database en de rekendienst? Voor het blok Systeem. */
export async function systemHealth() {
  let database = false;
  try {
    await db.execute(sql`select 1`);
    database = true;
  } catch {
    database = false;
  }
  let solver = false;
  try {
    const res = await fetch(`${process.env.SOLVER_URL ?? "http://localhost:8000"}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    solver = res.ok;
  } catch {
    solver = false;
  }
  return { database, solver };
}
