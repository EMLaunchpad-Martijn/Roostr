"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveDutyPlan } from "@/app/scholen/duty-actions";
import {
  assignmentAt,
  breakName,
  breaksOf,
  breaksOfPost,
  END_OF_DAY,
  toggledBreaks,
  distributeDuties,
  dutiesOf,
  dutyCandidates,
  dutyCounts,
  dutyIssues,
  MAX_NEEDED,
  MAX_POSTS,
  sameBreak,
  setAssignment,
  teachingHours,
  totalNeeded,
  type BreakRef,
  type DutyPlan,
  type DutyPost,
} from "@/lib/duties";
import { dutySheets } from "@/lib/daily-sheets";
import { classGaps, coverCandidates, coverIssue, coversOf, currentCovers, distributeCovers, gapKey, sameGap, setCover, type ClassGap } from "@/lib/gap-cover";
import { ordinal } from "@/lib/schedule-check";
import { downloadBlob, downloadText, fetchLogo, fileSlug } from "@/lib/export";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import { dutyIcs } from "@/lib/ical";
import type { SchoolData } from "@/lib/school-schema";
import type { Placement } from "@/lib/types";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  placements: Placement[];
  published: { name: string } | null;
  initial: DutyPlan;
  canEdit: boolean;
  myTeacherId: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2 py-1 text-sm";
const suggestions = ["Speelplaats", "Refter", "Schoolpoort", "Gang", "Bus"];
const newId = () => `p${Math.random().toString(36).slice(2, 10)}`;

export function DutyPlanner(props: Props) {
  const { organizationId, school, placements, published, canEdit } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<DutyPlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [newName, setNewName] = useState("");

  const teacherName = useMemo(() => new Map(school.teachers.map((t) => [t.id, t.name])), [school.teachers]);
  const name = (id: string) => teacherName.get(id) ?? "?";
  const allBreaks = useMemo(() => breaksOf(school.grid), [school.grid]);
  const afters = [...new Set(allBreaks.map((b) => b.after))].sort((a, b) => a - b);
  const issues = useMemo(() => dutyIssues(school, placements, plan), [school, placements, plan]);
  const counts = dutyCounts(plan);
  const hours = useMemo(() => teachingHours(school, placements), [school, placements]);
  const needed = totalNeeded(school, plan);
  const totalHours = [...hours.values()].reduce((a, b) => a + b, 0) || 1;
  const dirty = JSON.stringify(plan) !== saved;
  const open = issues.filter((i) => i.text.startsWith("Nog ")).length;
  const gaps = useMemo(() => classGaps(school, placements), [school, placements]);
  const covers = useMemo(() => currentCovers(school, placements, plan.covers ?? []), [school, placements, plan.covers]);
  const openGaps = gaps.filter((g) => !covers.some((c) => sameGap(c, g))).length;
  const className = (id: string) => school.classes.find((c) => c.id === id)?.name ?? "?";
  const gapLabel = (g: ClassGap) => `${className(g.classId)}, ${school.grid.days[g.day]}, ${ordinal(g.period + 1)} lesuur${g.week ? `, week ${g.week}` : ""}`;
  const changeCovers = (next: typeof covers) => update({ ...plan, covers: next });

  const update = (next: DutyPlan) => {
    setPlan(next);
    setMessage(null);
  };
  // Toezicht na de laatste les van elke dag (bv. aan de bus).
  const endBreaks = allBreaks.filter((b) => b.after === END_OF_DAY);
  const onlyAtEnd = (post: DutyPost) => post.breaks.length > 0 && post.breaks.every((b) => b.after === END_OF_DAY) && post.breaks.length === endBreaks.length;
  const addPost = (label: string) => {
    const clean = label.trim();
    if (!clean || plan.posts.length >= MAX_POSTS) return;
    // "Bus" is er na de laatste les; de andere plaatsen op alle pauzes.
    const breaks = clean === "Bus" ? endBreaks : [];
    update({ ...plan, posts: [...plan.posts, { id: newId(), name: clean.slice(0, 60), needed: 1, breaks }] });
    setNewName("");
  };
  const breaksText = (post: DutyPost) => {
    const on = breaksOfPost(school.grid, post);
    const end = on.filter((b) => b.after === END_OF_DAY).length;
    const regular = on.length - end;
    const total = allBreaks.length - endBreaks.length;
    const head = post.breaks.length === 0 ? "op alle pauzes" : regular === 0 ? "alleen" : `op ${regular} van de ${total} pauzes`;
    if (end === 0) return head;
    const tail = end === endBreaks.length ? "elke dag na de laatste les" : `${end} ${end === 1 ? "dag" : "dagen"} na de laatste les`;
    return regular === 0 ? `${head} ${tail}` : `${head}, en ${tail}`;
  };
  const changePost = (id: string, change: Partial<DutyPost>) =>
    update({ ...plan, posts: plan.posts.map((p) => (p.id === id ? { ...p, ...change } : p)) });
  const removePost = (id: string) => update({ ...plan, posts: plan.posts.filter((p) => p.id !== id), assignments: plan.assignments.filter((a) => a.postId !== id) });
  const toggleBreak = (post: DutyPost, brk: BreakRef) => {
    // Precies de gewone pauzes is hetzelfde als "alle pauzes"; geen enkele laten we niet toe.
    const next = toggledBreaks(school.grid, post, brk);
    if (next) changePost(post.id, { breaks: next });
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveDutyPlan(organizationId, { ...plan, covers });
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "De toezichten zijn bewaard." });
      router.refresh();
    });

  const mine = props.myTeacherId ? dutiesOf(plan, props.myTeacherId) : [];
  const myCovers = props.myTeacherId ? coversOf(covers, props.myTeacherId) : [];
  const toCalendar = (teacherId: string) => {
    const result = dutyIcs(school, plan, teacherId);
    if (!result.ok) setMessage({ ok: false, text: result.error });
    else downloadText(`${fileSlug(`toezichten ${name(teacherId)}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
  };
  const postName = (id: string) => plan.posts.find((p) => p.id === id)?.name ?? "";

  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(dutySheets(school, plan, { title: `Toezichten ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-toezichten.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };

  return (
    <div data-duties>
      <h1 className="text-3xl font-semibold tracking-tight">Toezichten</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Wie houdt toezicht tijdens de pauzes, voor de eerste les en na de laatste les? Kies de plaatsen en hoeveel mensen er nodig zijn. Roostr
        verdeelt de toezichten over wie die dag op school is, naar verhouding van de lesuren in het gepubliceerde rooster. Onderaan kies je wie een klas opvangt op een springuur.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-duties" data-my-duties={mine.length} data-my-covers={myCovers.length}>
          <h2 id="my-duties" className="text-lg font-semibold">
            Jouw toezichten
          </h2>
          {myCovers.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {myCovers.map((c) => (
                <li key={gapKey(c)}>
                  <span className="font-medium">{school.grid.days[c.day]}</span>, {ordinal(c.period + 1)} lesuur{c.week ? ` (week ${c.week})` : ""}: opvang {className(c.classId)}
                </li>
              ))}
            </ul>
          )}
          {mine.length === 0 ? (
            myCovers.length === 0 && <p className="mt-2 text-sm text-ink-soft">Je hebt geen toezichten.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map((a) => (
                <li key={`${a.postId}-${a.day}-${a.after}`}>
                  <span className="font-medium">{school.grid.days[a.day]}</span>, {breakName(school.grid, a.after).toLowerCase()}: {postName(a.postId)}
                </li>
              ))}
            </ul>
          )}
          {mine.length > 0 && (
            <button type="button" onClick={() => toCalendar(props.myTeacherId!)} className="mt-3 rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Zet in je agenda
            </button>
          )}
        </section>
      )}

      {canEdit && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="posts-title">
          <h2 id="posts-title" className="text-lg font-semibold">
            Plaatsen
          </h2>
          {plan.posts.length === 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
              <span className="text-ink-soft">Nog geen plaatsen. Snel toevoegen:</span>
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => addPost(s)} className="font-medium underline underline-offset-2">
                  {s}
                </button>
              ))}
            </div>
          )}
          <ul className="mt-3 flex flex-col gap-4">
            {plan.posts.map((post) => (
              <li key={post.id} className="rounded-lg bg-mist p-3" data-post={post.name}>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <input
                    value={post.name}
                    maxLength={60}
                    onChange={(e) => changePost(post.id, { name: e.target.value })}
                    className={`${field} w-48 font-medium`}
                    aria-label="Naam van de plaats"
                  />
                  <label className="flex items-center gap-2">
                    <select
                      value={post.needed}
                      onChange={(e) => changePost(post.id, { needed: Number(e.target.value) })}
                      className={field}
                      aria-label={`Aantal mensen op ${post.name}`}
                    >
                      {Array.from({ length: MAX_NEEDED }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    {post.needed === 1 ? "persoon" : "personen"}
                  </label>
                  <span className="text-ink-soft" data-post-breaks>
                    {breaksText(post)}
                  </span>
                  {!onlyAtEnd(post) && (
                    <button type="button" onClick={() => changePost(post.id, { breaks: endBreaks })} className="font-medium underline underline-offset-2">
                      Alleen na de laatste les
                    </button>
                  )}
                  <button type="button" onClick={() => removePost(post.id)} className="ml-auto font-medium text-alarm underline underline-offset-2">
                    Verwijderen
                  </button>
                </div>
                <table className="mt-3 text-xs">
                  <thead>
                    <tr>
                      <th className="pr-3 text-left font-medium text-ink-soft">Toezicht nodig</th>
                      {school.grid.days.map((d) => (
                        <th key={d} className="px-1.5 font-medium text-ink-soft">
                          {d.slice(0, 2)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {afters.map((after) => (
                      <tr key={after}>
                        <td className="pr-3">{breakName(school.grid, after)}</td>
                        {school.grid.days.map((d, day) => {
                          const brk = { day, after };
                          const exists = allBreaks.some((b) => sameBreak(b, brk));
                          const on = breaksOfPost(school.grid, post).some((b) => sameBreak(b, brk));
                          return (
                            <td key={d} className="px-1.5 text-center">
                              {exists ? (
                                <input
                                  type="checkbox"
                                  checked={on}
                                  onChange={() => toggleBreak(post, brk)}
                                  className="accent-ink"
                                  aria-label={`${post.name}: ${d}, ${breakName(school.grid, after).toLowerCase()}`}
                                />
                              ) : (
                                <span className="text-ink-soft">-</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            ))}
          </ul>
          {plan.posts.length < MAX_POSTS && (
            <form
              className="mt-4 flex flex-wrap items-center gap-2 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                addPost(newName);
              }}
            >
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Bv. Fietsenstalling" maxLength={60} className={field} aria-label="Nieuwe plaats" />
              <button type="submit" disabled={!newName.trim()} className="rounded-md px-3 py-1 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-50">
                Plaats toevoegen
              </button>
            </form>
          )}
        </section>
      )}

      {!published ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Toezichten volgen wie op school is volgens het gepubliceerde rooster:{" "}
          <Link href={`/scholen/${organizationId}`} className="font-medium underline underline-offset-2">
            publiceer eerst een rooster
          </Link>
          .
        </p>
      ) : plan.posts.length === 0 ? (
        !canEdit && <p className="mt-6 rounded-xl bg-paper p-6">Er zijn nog geen toezichten gepland.</p>
      ) : (
        <section className="mt-6 rounded-xl bg-paper p-6 print:mt-4 print:p-0" aria-labelledby="duty-grid">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="duty-grid" className="text-lg font-semibold">
              Toezichtrooster
            </h2>
            <p className="text-sm text-ink-soft print:hidden" data-duty-open={open}>
              {open === 0 ? "Elke plaats is bezet." : open === 1 ? "Nog 1 plek zonder genoeg mensen." : `Nog ${open} plekken zonder genoeg mensen.`}
            </p>
          </div>
          {canEdit && (
            <div className="mt-3 flex flex-wrap gap-3 print:hidden">
              <button type="button" onClick={() => update(distributeDuties(school, placements, plan))} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                Verdeel eerlijk
              </button>
              {plan.assignments.length > 0 && (
                <button type="button" onClick={() => update({ ...plan, assignments: [] })} className="px-1 text-sm font-medium underline underline-offset-2">
                  Alles leegmaken
                </button>
              )}
            </div>
          )}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[56rem] table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule text-ink-soft">
                  <th className="w-36 py-2 pr-4 font-medium">Pauze</th>
                  {school.grid.days.map((d) => (
                    <th key={d} className="py-2 pr-3 font-medium">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {afters.map((after) => (
                  <tr key={after} className="border-b border-rule align-top">
                    <th scope="row" className="py-2.5 pr-4 font-medium">
                      {breakName(school.grid, after)}
                    </th>
                    {school.grid.days.map((d, day) => {
                      const brk = { day, after };
                      const posts = plan.posts.filter((p) => breaksOfPost(school.grid, p).some((b) => sameBreak(b, brk)));
                      return (
                        <td key={d} className="py-2.5 pr-3" data-break={`${day}-${after}`}>
                          {posts.length === 0 ? (
                            <span className="text-ink-soft">-</span>
                          ) : (
                            <div className="flex flex-col gap-2">
                              {posts.map((post) => (
                                <Cell
                                  key={post.id}
                                  post={post}
                                  brk={brk}
                                  label={`${post.name}, ${d}, ${breakName(school.grid, after).toLowerCase()}`}
                                  plan={plan}
                                  school={school}
                                  placements={placements}
                                  canEdit={canEdit}
                                  name={name}
                                  issues={issues.filter((i) => i.postId === post.id && sameBreak(i.brk, brk)).map((i) => i.text)}
                                  onChange={(ids) => update(setAssignment(plan, post.id, brk, ids))}
                                />
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="mt-6 print:hidden" data-duty-load>
            <summary className="cursor-pointer text-sm font-medium">Toezichten per leerkracht</summary>
            <table className="mt-3 text-sm">
              <thead>
                <tr className="text-left text-ink-soft">
                  <th className="pr-6 font-medium">Leerkracht</th>
                  <th className="pr-6 font-medium">Lesuren</th>
                  <th className="pr-6 font-medium">Toezichten</th>
                  <th className="pr-6 font-medium">Eerlijk deel</th>
                  <th className="font-medium">
                    <span className="sr-only">Agenda</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {school.teachers
                  .filter((t) => (hours.get(t.id) ?? 0) > 0 || counts.has(t.id))
                  .sort((a, b) => a.name.localeCompare(b.name, "nl"))
                  .map((t) => {
                    const share = ((hours.get(t.id) ?? 0) / totalHours) * needed;
                    const count = counts.get(t.id) ?? 0;
                    return (
                      <tr key={t.id} data-load={t.name}>
                        <td className="pr-6">{t.name}</td>
                        <td className="pr-6">{hours.get(t.id) ?? 0}</td>
                        <td className={`pr-6 ${count > Math.ceil(share) + 1 ? "font-semibold text-alarm" : ""}`}>{count}</td>
                        <td className="pr-6">ongeveer {Math.round(share)}</td>
                        <td>
                          {count > 0 && (
                            <button type="button" onClick={() => toCalendar(t.id)} className="underline underline-offset-2" aria-label={`Toezichten van ${t.name} naar agenda`}>
                              Naar agenda
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </details>
          <p className="mt-6 hidden text-xs print:block">
            {school.name}, toezichten volgens het rooster &ldquo;{published.name}&rdquo;.
          </p>
        </section>
      )}

      {published && (gaps.length > 0 || canEdit) && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:mt-4 print:p-0" aria-labelledby="gap-covers" data-gap-covers={gaps.length} data-gap-open={openGaps}>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="gap-covers" className="text-lg font-semibold">
              Opvang bij springuren
            </h2>
            {gaps.length > 0 && (
              <p className="text-sm text-ink-soft print:hidden">
                {openGaps === 0 ? "Elk springuur heeft opvang." : openGaps === 1 ? "Nog 1 springuur zonder opvang." : `Nog ${openGaps} springuren zonder opvang.`}
              </p>
            )}
          </div>
          {gaps.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Geen enkele klas heeft een springuur in het gepubliceerde rooster.</p>
          ) : (
            <>
              <p className="mt-2 max-w-prose text-sm text-ink-soft print:hidden">
                Een klas met een leeg lesuur tussen twee lessen blijft niet alleen. Roostr stelt eerst collega&apos;s voor die de klas les geven of net ervoor of erna lesgeven, en verdeelt de opvang eerlijk.
              </p>
              {canEdit && (
                <div className="mt-3 flex flex-wrap gap-3 print:hidden">
                  <button type="button" onClick={() => changeCovers(distributeCovers(school, placements, covers))} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                    Verdeel de opvang
                  </button>
                  {covers.length > 0 && (
                    <button type="button" onClick={() => changeCovers([])} className="px-1 text-sm font-medium underline underline-offset-2">
                      Opvang leegmaken
                    </button>
                  )}
                </div>
              )}
              <table className="mt-4 text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-ink-soft">
                    <th className="py-2 pr-4 font-medium">Dag</th>
                    <th className="py-2 pr-4 font-medium">Lesuur</th>
                    <th className="py-2 pr-4 font-medium">Klas</th>
                    <th className="py-2 font-medium">Opvang</th>
                  </tr>
                </thead>
                <tbody>
                  {gaps.map((g) => {
                    const cover = covers.find((c) => sameGap(c, g));
                    const issue = cover ? coverIssue(school, placements, covers, cover) : null;
                    const options = canEdit ? coverCandidates(school, placements, covers, g) : [];
                    return (
                      <tr key={gapKey(g)} className="border-b border-rule align-top" data-gap={gapKey(g)}>
                        <td className="py-2 pr-4">{school.grid.days[g.day]}</td>
                        <td className="py-2 pr-4">
                          {ordinal(g.period + 1)}
                          {g.week ? ` (week ${g.week})` : ""}
                        </td>
                        <td className="py-2 pr-4 font-medium">{className(g.classId)}</td>
                        <td className="py-2">
                          {canEdit ? (
                            <select
                              value={cover?.teacherId ?? ""}
                              onChange={(e) => changeCovers(setCover(covers, g, e.target.value || null))}
                              className={`${field} w-full max-w-[20rem] print:hidden`}
                              aria-label={`Opvang ${gapLabel(g)}`}
                            >
                              <option value="">Kies…</option>
                              {cover && !options.some((o) => o.teacher.id === cover.teacherId) && <option value={cover.teacherId}>{name(cover.teacherId)}</option>}
                              {options.map((o) => (
                                <option key={o.teacher.id} value={o.teacher.id}>
                                  {o.teacher.id === cover?.teacherId ? o.teacher.name : `${o.teacher.name}: ${o.reasons.join(", ")}`}
                                </option>
                              ))}
                            </select>
                          ) : null}
                          <span className={canEdit ? "hidden print:inline" : ""} data-cover-name>
                            {cover ? name(cover.teacherId) : <span className="text-ink-soft">niemand</span>}
                          </span>
                          {canEdit && issue && (
                            <p className="mt-1 text-xs font-medium text-alarm print:hidden" role="alert">
                              {issue}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}

      {(canEdit || plan.posts.length > 0 || covers.length > 0) && (
        <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
          {canEdit && (
            <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
              {pending ? "Bezig met bewaren…" : "Toezichten bewaren"}
            </button>
          )}
          {plan.posts.length > 0 && published && (
            <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Afdrukken
            </button>
          )}
          {(plan.posts.length > 0 || covers.length > 0) && published && (
            <button type="button" onClick={exportExcel} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Naar Excel
            </button>
          )}
          {canEdit && dirty && !pending && <span className="text-sm text-ink-soft">Nog niet bewaard.</span>}
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm print:hidden ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

function Cell(props: {
  post: DutyPost;
  brk: BreakRef;
  label: string;
  plan: DutyPlan;
  school: SchoolData;
  placements: Placement[];
  canEdit: boolean;
  name: (id: string) => string;
  issues: string[];
  onChange: (ids: string[]) => void;
}) {
  const { post, brk, plan, canEdit, name } = props;
  const ids = assignmentAt(plan, post.id, brk).teacherIds;
  const candidates = canEdit ? dutyCandidates(props.school, props.placements, plan, brk, post.id) : [];
  return (
    <div data-duty={post.name}>
      <div className="text-xs font-medium text-ink-soft">{post.name}</div>
      {canEdit ? (
        <div className="flex flex-col gap-1 print:hidden">
          {Array.from({ length: post.needed }, (_, i) => {
            const value = ids[i] ?? "";
            const others = ids.filter((_, n) => n !== i);
            const options = candidates.filter((c) => !others.includes(c.teacher.id));
            const missing = value && !options.some((c) => c.teacher.id === value);
            return (
              <select
                key={i}
                value={value}
                onChange={(e) => {
                  const next = [...ids];
                  next[i] = e.target.value;
                  props.onChange(next.filter(Boolean));
                }}
                className={`${field} w-full max-w-[12rem]`}
                aria-label={post.needed > 1 ? `${props.label}, persoon ${i + 1}` : props.label}
              >
                <option value="">Kies…</option>
                {missing && <option value={value}>{name(value)}</option>}
                {options.map((c) => (
                  <option key={c.teacher.id} value={c.teacher.id}>
                    {/* De gekozen naam staat zonder uitleg in het vak; de andere met de reden erbij. */}
                    {c.teacher.id === value ? c.teacher.name : `${c.teacher.name}: ${c.reasons.join(", ")}`}
                  </option>
                ))}
              </select>
            );
          })}
        </div>
      ) : null}
      <div className={canEdit ? "hidden print:block" : ""} data-duty-names>
        {ids.length ? ids.map(name).join(", ") : <span className="text-ink-soft">niemand</span>}
      </div>
      {canEdit &&
        props.issues
          .filter((t) => !t.startsWith("Nog "))
          .map((t) => (
            <p key={t} className="mt-1 text-xs font-medium text-alarm print:hidden" role="alert">
              {t}
            </p>
          ))}
    </div>
  );
}
