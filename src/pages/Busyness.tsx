import { useState } from "react";
import { Card, Kpi, PageHead, Segmented } from "../ui";
import Chart from "../Chart";
import { axis, base, num, PALETTE, pct } from "../theme";
import type { Props } from "../App";
import "./models-look-at.css";

/* How busy is the unit? (acuity_insights/busyness.py -> insights.json "busyness"): every shift scored on up to six
   parameters (0-4 points each), a level from 1 Calm to 4 Stretched and a plain sentence, for every centre. Shows the
   latest shift as NeoStay would, the levels over time, what each parameter means and where its cut-offs come from,
   the busiest shifts and what can be checked so far. */

type Row = { date: string; shift: string; level: number; mean: number; busier_than: number; points: Record<string, number | null>;
  census: number; beds: number; needed: number | null; on_duty: number | null; intensive: number; moves: number | null; p_full: number | null };
type P = { name: string; ask: string; points: string[]; source: string };
type C = { source: string; params: string[]; shifts: number; from: string; to: string; shown_from: string; level_share: Record<string, number>;
  high_share: Record<string, number>; series: Row[]; busiest: { date: string; shift: string; level: number; mean: number; sentence: string; drivers: string[] }[];
  check: { available: boolean; why?: string; by_level?: { level: number; word: string; shifts: number; share_unmet_care_next_3d: number | null; share_redirect_next_3d: number | null }[];
    events?: { unmet_care_shifts: number; redirected_admissions: number } } };

const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const shiftWord = (s: string) => (s === "AM" ? "day" : "night");

const babies = (k: number) => `${k} ${k === 1 ? "baby" : "babies"}`;

function sentence(r: Row): string {
  const parts = [`${r.census} of ${r.beds} beds in use`, `${babies(r.intensive)} at 1:2 or 1:1`];
  if (r.needed != null) parts.push(`the babies' ratios need ${r.needed} bedside nurses${r.on_duty != null ? ` (${r.on_duty} on duty)` : ""}`);
  if (r.moves != null) parts.push(`${babies(r.moves)} arrived or left`);
  if (r.p_full != null) parts.push(`chance full in 3 days ${r.p_full < 0.005 ? "under 1%" : `${Math.round(r.p_full * 100)}%`}`);
  return parts.join("; ") + ".";
}

export default function Busyness({ data, mode, center }: Props) {
  const b = data.busyness;
  const p = PALETTE[mode];
  const ids: string[] = b ? Object.keys(b.centers) : [];
  const start = center?.id && ids.includes(center.id) ? center.id : ids.includes("center-6") ? "center-6" : ids[0];
  const [cid, setCid] = useState<string>(start);
  if (!b || !ids.length)
    return <div className="page"><PageHead eyebrow="Unit" title="How busy is the unit?" lead="Not built yet: run make insights-data in acuity-models." /></div>;
  const c: C = b.centers[cid] ?? b.centers[ids[0]];
  const P: Record<string, P> = b.params;
  const L: string[] = b.levels;
  // Status colours for the four levels (each always shown with its word).
  const COL = [p.good, p.warn, "#e8771e", p.bad];
  const real = cid === "center-6";
  const cSeg = <Segmented options={ids.map((k) => ({ key: k, label: `Center ${k.split("-")[1]}` }))} value={cid} onChange={setCid} />;
  const last = c.series[c.series.length - 1];
  const drivers = (r: Row) => Object.entries(r.points).filter(([, v]) => v).sort((a, z) => (z[1] as number) - (a[1] as number)).slice(0, 2)
    .map(([k, v]) => `${P[k].name}: ${P[k].points[v as number]}`);

  const timeChart = {
    ...base(mode), grid: { left: 44, right: 18, top: 26, bottom: 48 },
    tooltip: { ...base(mode).tooltip, trigger: "item", formatter: (x: any) => {
      const r: Row = c.series[x.dataIndex];
      return `<b>${dayName(r.date)}, ${shiftWord(r.shift)}</b><br/>${L[r.level - 1]} (level ${r.level}) · busier than ${Math.round(r.busier_than * 100)} in 100<br/>${sentence(r)}`;
    } },
    xAxis: { type: "category", data: c.series.map((r) => `${r.date} ${r.shift}`), ...axis(mode, { axisLabel: { color: p.muted, fontSize: 11, formatter: (v: string) => v.slice(5, 10) } }) },
    yAxis: { type: "value", min: 0, max: 4, interval: 1, name: "score (0–4)", ...axis(mode) },
    series: [{ type: "bar", barCategoryGap: "10%", data: c.series.map((r) => ({ value: r.mean, itemStyle: { color: COL[r.level - 1] } })) }],
  };

  return (
    <div className="page">
      <PageHead eyebrow={real ? "Unit · Center 6 (real boards)" : `Unit · Center ${cid.split("-")[1]} (synthetic scenario)`} title="How busy is the unit?"
        lead="One level for every shift, from 1 Calm to 4 Stretched, with a sentence saying why. Each parameter scores 0 (usual or quieter) to 4 (extreme); the level is the average of the three highest, with two safety rules first. A prototype to check here before it goes into NeoStay." />
      <div style={{ marginBottom: 14 }}>{cSeg}</div>

      <div className="grid">
        <Card wide title="The latest shift, as NeoStay would show it" sub={`${dayName(last.date)}, ${shiftWord(last.shift)} shift`}>
          <div className="bz-now" style={{ borderColor: COL[last.level - 1] }}>
            <div className="bz-level"><span className="bz-dot" style={{ background: COL[last.level - 1] }} /><b>{L[last.level - 1]}</b><small>level {last.level} of 4</small></div>
            <p className="bz-say">{sentence(last)}</p>
            <p className="bz-meta">Busier than <b>{Math.round(last.busier_than * 100)} in 100</b> of this centre's shifts{drivers(last).length ? ` · main reasons: ${drivers(last).join("; ")}` : ""}.</p>
          </div>
        </Card>

        <div className="kpis" style={{ gridColumn: "1 / -1" }}>
          {L.map((w, i) => <Kpi key={w} label={`Level ${i + 1} · ${w}`} value={pct(c.level_share[w])} sub={`of ${num(c.shifts, 0)} shifts`} accent={COL[i]} />)}
        </div>

        <Card wide title="Every shift" sub={`${real ? "All the real boards" : "The last simulated year"} (${c.shown_from} to ${c.to}): the score (average of the three highest parameters), coloured by level. Hover a bar for the shift's sentence.`}>
          <Chart option={timeChart} height={260} label="Busyness score of every shift, coloured by level" />
          <div className="bz-key">{L.map((w, i) => <span key={w}><i style={{ background: COL[i] }} />{i + 1} {w}</span>)}</div>
        </Card>

        <Card wide title="The parameters, their points and where the cut-offs come from" sub="The same meaning everywhere: 0 usual or quieter, 1 above usual, 2 high, 3 very high, 4 extreme.">
          <div className="mm-scroll">
            <table className="mla-table mm-arch-table">
              <thead><tr><th>Parameter</th><th>0</th><th>1</th><th>2</th><th>3</th><th>4</th><th className="mla-num">Shifts at 2 or more</th></tr></thead>
              <tbody>{Object.keys(P).map((k) => {
                const on = c.params.includes(k);
                return (
                  <tr key={k} style={on ? undefined : { opacity: 0.55 }}><td><b>{P[k].name}</b><small>{P[k].ask} {P[k].source}</small></td>
                    {P[k].points.map((x, i) => <td key={i}><small>{x}</small></td>)}
                    <td className="mla-num">{on ? pct(c.high_share[k]) : <small>not recorded</small>}</td></tr>);
              })}</tbody>
            </table>
          </div>
          <ul className="fl-list">
            <li><b>Level.</b> Average of the three highest points: under 1 Calm, under 2 Busy, under 3 Very busy, 3 or more Stretched.</li>
            <li><b>Safety rules first.</b> Three or more nurses short, or a baby without a nurse, makes the shift Stretched; a full unit makes it at least Very busy.</li>
            <li><b>Busier than N in 100.</b> The share of this centre's shifts with a lower score, so each unit is read against its own history.</li>
            {real && <li><b>Nurse gap</b> is not on the real boards (nurses on duty are not recorded); in NeoStay it would come from the staff workbook or the roster.</li>}
          </ul>
        </Card>

        <Card wide title="The ten busiest shifts" sub="Do these match the shifts the team remembers as hard? That is the first check.">
          <div className="mm-scroll">
            <table className="mla-table mm-arch-table">
              <thead><tr><th>Shift</th><th>Level</th><th>What was happening</th><th>Main reasons</th></tr></thead>
              <tbody>{c.busiest.map((r, i) => (
                <tr key={i}><td><b>{dayName(r.date)}</b><small>{shiftWord(r.shift)} shift</small></td>
                  <td><span className="bz-chip" style={{ background: COL[r.level - 1], color: r.level === 2 ? "#3b2b00" : "#fff" }}>{L[r.level - 1]}</span></td>
                  <td><small>{r.sentence}</small></td><td><small>{r.drivers.join("; ")}</small></td></tr>))}</tbody>
            </table>
          </div>
        </Card>

        <Card wide title="Does the level mean something?" sub={c.check.available ? "The simulation records what happened next: babies left without a competent nurse, and admissions redirected because no bed was free." : ""}>
          {c.check.available && c.check.by_level ? (<>
            <div className="mm-scroll">
              <table className="mla-table mm-arch-table">
                <thead><tr><th>Level</th><th className="mla-num">Shifts</th><th className="mla-num">A baby left without a nurse in the next 3 days</th><th className="mla-num">An admission redirected in the next 3 days</th></tr></thead>
                <tbody>{c.check.by_level.map((x) => (
                  <tr key={x.level}><td><span className="bz-chip" style={{ background: COL[x.level - 1], color: x.level === 2 ? "#3b2b00" : "#fff" }}>{x.word}</span></td><td className="mla-num">{num(x.shifts, 0)}</td>
                    <td className="mla-num">{x.share_unmet_care_next_3d == null ? "–" : pct(x.share_unmet_care_next_3d, 1)}</td>
                    <td className="mla-num">{x.share_redirect_next_3d == null ? "–" : pct(x.share_redirect_next_3d, 1)}</td></tr>))}</tbody>
              </table>
            </div>
            <p className="mla-muted" style={{ fontSize: 12 }}>From the shift after to 3 days later, so the shift's own events are not counted. A scenario centre built from Center 6, not a real hospital: it shows the score orders shifts sensibly, not that it is right for a real unit. Part of the link is the nurse-gap rule itself, because a short shift is often followed by another.</p>
          </>) : (
            <ul className="fl-list">
              <li>{c.check.why}</li>
              <li><b>Proposed check.</b> At the end of each shift, the charge nurse taps <i>How hard was this shift? 1–5</i> (a 2025 study of NICU shifts found this rating, more than babies' acuity scores, went with missed care). After a few months, the level should rise with the ratings before it is used for decisions.</li>
            </ul>)}
        </Card>
      </div>
    </div>
  );
}
