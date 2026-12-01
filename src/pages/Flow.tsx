import { useState } from "react";
import { Card, Kpi, PageHead, Segmented } from "../ui";
import Chart from "../Chart";
import { axis, base, num, PALETTE, pct } from "../theme";
import type { Props } from "../App";
import "./models-look-at.css";

/* Babies joining and leaving each centre (acuity_predict/flow.py -> insights.json "flow"): how many new babies join
   and how many leave over the next 1, 3, 7, 14 and 30 days, and the babies in the unit then (babies now + joining -
   leaving), as NeoStay's Forecast, Home, Beds and Outlook pages show them. Every model compared, the one chosen and
   why, its test against simple rules, and what the deployed model uses (admissions by weekday and shift, each
   ratio's chance of leaving). */

type Met = { n: number; mean_actual: number; mean_forecast: number; mae: number; wape: number; bias: number; in_range_80: number };
type Res = { cv: Record<string, { deviance: number; mae: number; within_one_se?: boolean }>; cv_folds: number; chosen: string; chosen_label: string;
  dispersion_k: number; train_rows: number; test: Record<string, Met> };
type Cen = { n: number; mean_actual: number; mean_forecast: number; mae: number; bias: number; in_range_80: number; range_width: number;
  within_2: number; mae_census_now: number; mae_todays_babies_only: number; scale: number };
type C = { source: string; test_from: string; horizons: number[]; targets: { adm: Record<string, Res>; dis: Record<string, Res> };
  census: Record<string, Cen> | null; beds: number; admission_rates: number[][]; admissions_per_shift: number; discharges_per_shift: number;
  leave_by_ratio: number[][]; leave_new: number[]; short_stays: any; trained_on: string };

const RATIOS = ["1:3-4", "1:3", "1:2-3", "1:2", "1:1"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SIMPLE: Record<string, string> = {
  "long-run mean": "the unit's long-run average per day",
  "calendar (shift x weekday)": "the unit's usual admissions by weekday and shift (for leaving: each baby's chance of leaving given today's ratio, plus the babies still to come)",
  "recent 28 days": "the last 28 days' rate",
  "dynamic Bayesian rate": "the usual pattern, scaled by how busy the last weeks were",
  "Poisson regression": "the usual pattern adjusted by recent counts, occupancy and the ratio mix",
  "gradient-boosted trees": "boosted trees on every input (shown for comparison; not deployed)",
};

export default function Flow({ data, mode, center }: Props) {
  const fl = data.flow;
  const p = PALETTE[mode];
  const ids: string[] = fl ? Object.keys(fl.centers) : [];
  const start = center?.id && ids.includes(center.id) ? center.id : ids.includes("center-6") ? "center-6" : ids[0];
  const [cid, setCid] = useState<string>(start);
  const [tgt, setTgt] = useState<"adm" | "dis">("adm");
  if (!fl || !ids.length)
    return <div className="page"><PageHead eyebrow="Models" title="Babies joining and leaving" lead="Not built yet: run make flow and make insights-data in acuity-models." /></div>;
  const c: C = fl.centers[cid] ?? fl.centers[ids[0]];
  const real = cid === "center-6";
  const H = c.horizons.map(String);
  const cen = c.census;
  const word = tgt === "adm" ? "joining" : "leaving";
  const T = c.targets[tgt];
  const models = Object.keys(T[H[0]].test);
  const cSeg = <Segmented options={ids.map((k) => ({ key: k, label: `Center ${k.split("-")[1]}` }))} value={cid} onChange={setCid} />;
  const tSeg = <Segmented options={[{ key: "adm", label: "Joining" }, { key: "dis", label: "Leaving" }]} value={tgt} onChange={(k) => setTgt(k as "adm" | "dis")} />;
  const where = real ? `the last 75 days of Center 6's real boards (from ${c.test_from}), which the models never saw while learning`
    : `the last simulated year of Center ${cid.split("-")[1]}'s synthetic boards (a scenario, not a real hospital)`;

  // Babies in the unit: this forecast against the two simple rules, by horizon.
  const cenChart = cen && {
    ...base(mode), grid: { left: 54, right: 18, top: 30, bottom: 58 },
    xAxis: { type: "category", data: H.map((h) => `${h} day${h === "1" ? "" : "s"}`), ...axis(mode) },
    yAxis: { type: "value", ...axis(mode) },
    series: [
      { name: "Babies now + joining − leaving", type: "line", symbolSize: 8, lineStyle: { width: 2 }, color: p.series[0], data: H.map((h) => cen[h].mae) },
      { name: "Today's census carried forward", type: "line", symbolSize: 8, lineStyle: { width: 2 }, color: p.series[2], data: H.map((h) => cen[h].mae_census_now) },
      { name: "Today's babies only (no one joining)", type: "line", symbolSize: 8, lineStyle: { width: 2 }, color: p.series[1], data: H.map((h) => cen[h].mae_todays_babies_only) },
    ],
  };
  // Usual admissions by weekday and shift (what the calendar model expects on each board).
  const calChart = {
    ...base(mode), grid: { left: 48, right: 18, top: 26, bottom: 42 }, tooltip: { ...base(mode).tooltip, valueFormatter: (v: number) => v.toFixed(2) },
    xAxis: { type: "category", data: DAYS, ...axis(mode) },
    yAxis: { type: "value", ...axis(mode) },
    series: [
      { name: "Day shift", type: "bar", barGap: "10%", itemStyle: { borderRadius: [4, 4, 0, 0] }, color: p.ramp[1], data: c.admission_rates[0] },
      { name: "Night shift", type: "bar", itemStyle: { borderRadius: [4, 4, 0, 0] }, color: p.ramp[4], data: c.admission_rates[1] },
    ],
  };
  // Chance of having left within d days, by today's nurse ratio, and for a newly admitted baby.
  const leaveChart = {
    ...base(mode), grid: { left: 54, right: 18, top: 26, bottom: 78 },
    tooltip: { ...base(mode).tooltip, valueFormatter: (v: number) => `${Math.round(v * 100)}%` },
    xAxis: { type: "category", data: c.leave_new.map((_, d) => d), ...axis(mode) },
    yAxis: { type: "value", min: 0, max: 1, ...axis(mode, { axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%`, color: p.muted, fontSize: 11 } }) },
    series: [
      ...c.leave_by_ratio.map((row, i) => ({ name: `Today ${RATIOS[i]}`, type: "line", showSymbol: false, lineStyle: { width: 2 }, color: p.ratio[i], data: row })),
      { name: "A new baby, from admission", type: "line", showSymbol: false, lineStyle: { width: 2, type: "dashed" }, color: p.ink, data: c.leave_new },
    ],
  };
  const ss = c.short_stays?.value;
  const k7 = cen?.["7"], k30 = cen?.["30"];

  return (
    <div className="page">
      <PageHead eyebrow={real ? "Models · Center 6 (real boards)" : `Models · Center ${cid.split("-")[1]} (synthetic scenario)`} title="Babies joining and leaving"
        lead="How many new babies will join the unit and how many will leave over the next 1, 3, 7, 14 and 30 days, and so how many babies the unit will have: the babies now + those joining − those leaving. NeoStay shows these numbers on Forecast, Home, Beds and Outlook, from each centre's own boards." />
      <div style={{ marginBottom: 14 }}>{cSeg}</div>

      {k7 && k30 && (
        <div className="kpis">
          <Kpi label="Babies in the unit, 7 days" value={`± ${num(k7.mae, 1)}`} sub={`average error · today's babies only: ± ${num(k7.mae_todays_babies_only, 1)}`} accent={p.series[0]} />
          <Kpi label="Babies in the unit, 30 days" value={`± ${num(k30.mae, 1)}`} sub={`average error · today's babies only: ± ${num(k30.mae_todays_babies_only, 1)}`} accent={p.series[0]} />
          <Kpi label="Joining, 30 days" value={`± ${num(c.targets.adm["30"].test[c.targets.adm["30"].chosen].mae, 1)}`}
            sub={`of about ${num(c.targets.adm["30"].test[c.targets.adm["30"].chosen].mean_actual, 0)} babies`} accent={p.series[2]} />
          <Kpi label="Leaving, 30 days" value={`± ${num(c.targets.dis["30"].test[c.targets.dis["30"].chosen].mae, 1)}`}
            sub={`of about ${num(c.targets.dis["30"].test[c.targets.dis["30"].chosen].mean_actual, 0)} babies`} accent={p.series[1]} />
          <Kpi label="Inside the likely range" value={pct(k7.in_range_80)} sub="babies in the unit, 7 days (80% range: about 8 in 10 expected)" accent={p.good} />
        </div>)}

      <div className="grid">
      <Card wide title="In plain words">
        <ul className="fl-list">
          <li><b>Babies in the unit</b> = the babies on the latest board + the new babies expected to join − the babies expected to leave. Counting only today's babies (as NeoStay did before) leaves out every baby still to come, so its error grows with the days ahead.</li>
          <li><b>Joining.</b> New admissions arrive largely at random. The best guide was the unit's usual number for each weekday and shift; recent busy weeks, how full the unit is and boosted trees did not forecast new weeks better.</li>
          <li><b>Leaving.</b> Each baby's chance of leaving depends on its nurse ratio today (a 1:3-4 baby is close to going home, a 1:1 baby is not), plus the new babies who arrive and leave within the window.</li>
          <li><b>Likely range.</b> 8 times in 10 the true number should fall inside it (1 in 10 below, 1 in 10 above). One day ahead the counts are small (0 to 3 babies) and cannot be forecast much better than the daily average.</li>
          <li><b>Short-stay babies</b>{ss ? ` (${ss.hours[0]}–${ss.hours[1]} hours, nursed ${ss.ratio}, about ${ss.per_month[0]}–${ss.per_month[1]} a month)` : ""} are not written on the boards, so no model can learn them from the boards; NeoStay adds them from {real ? "the clinical lead's estimate" : "the scenario's setting"}.</li>
        </ul>
      </Card>

      {cen && (
        <Card wide title="Babies in the unit: tested" sub={`Tested on ${where}. Average error in babies (lower is better) of this forecast and of two simple rules, by days ahead.`}>
          <Chart option={cenChart!} height={290} label="Average error of the babies in the unit by days ahead, against two simple rules" />
          <div className="mm-scroll">
            <table className="mla-table mm-arch-table">
              <thead><tr><th>Days</th><th className="mla-num">Tested</th><th className="mla-num">Babies (average)</th><th className="mla-num">Error: now + joining − leaving</th>
                <th className="mla-num">Error: census carried</th><th className="mla-num">Error: today's babies only</th><th className="mla-num">Within 2</th>
                <th className="mla-num">In 80% range</th><th className="mla-num">Width</th></tr></thead>
              <tbody>{H.map((h) => (
                <tr key={h}><td><b>{h}</b></td><td className="mla-num">{cen[h].n}</td><td className="mla-num">{num(cen[h].mean_actual, 1)}</td>
                  <td className="mla-num"><b>{num(cen[h].mae, 2)}</b></td><td className="mla-num">{num(cen[h].mae_census_now, 2)}</td>
                  <td className="mla-num">{num(cen[h].mae_todays_babies_only, 2)}</td><td className="mla-num">{pct(cen[h].within_2)}</td>
                  <td className="mla-num">{pct(cen[h].in_range_80)}</td><td className="mla-num">{num(cen[h].range_width, 1)}</td></tr>))}</tbody>
            </table>
          </div>
          <p className="mla-muted" style={{ fontSize: 12 }}>The range's spread comes from the joining and leaving models' own spread, scaled to the errors of the learning period (cross-validated); it was not tuned on the test. Up to a week, carrying today's census forward is about as close (the unit's size changes slowly); from 14 days on, adding joining and leaving is closer, and it gives a range and the babies to expect.</p>
        </Card>)}

      <Card wide title={`Babies ${word}: every model compared`} right={tSeg}
        sub={`Average error in babies: cross-validated on the learning period / tested on ${where}. The chosen model is the simplest whose cross-validated error was within one standard error of the best; it is marked ●.`}>
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Model</th>{H.map((h) => <th key={h} className="mla-num">{h} day{h === "1" ? "" : "s"}</th>)}</tr></thead>
            <tbody>{models.map((m) => (
              <tr key={m}><td><b>{m}</b><small>{SIMPLE[m] ?? ""}</small></td>
                {H.map((h) => {
                  const r = T[h]; const chosen = r.chosen === m;
                  return <td key={h} className="mla-num">{chosen ? <b>● {num(r.cv[m].mae, 2)} / {num(r.test[m].mae, 2)}</b> : `${num(r.cv[m].mae, 2)} / ${num(r.test[m].mae, 2)}`}</td>;
                })}</tr>))}</tbody>
          </table>
        </div>
        <div className="mm-scroll" style={{ marginTop: 12 }}>
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Days</th><th>Chosen</th><th className="mla-num">Tested</th><th className="mla-num">Babies (average)</th><th className="mla-num">Forecast (average)</th>
              <th className="mla-num">Error</th><th className="mla-num">Error: long-run average</th><th className="mla-num">Error share</th><th className="mla-num">In 80% range</th></tr></thead>
            <tbody>{H.map((h) => {
              const r = T[h]; const m = r.test[r.chosen]; const b = r.test["long-run mean"];
              return (
                <tr key={h}><td><b>{h}</b></td><td style={{ minWidth: 200 }}>{r.chosen_label}</td><td className="mla-num">{m.n}</td><td className="mla-num">{num(m.mean_actual, 1)}</td>
                  <td className="mla-num">{num(m.mean_forecast, 1)}</td><td className="mla-num"><b>{num(m.mae, 2)}</b></td><td className="mla-num">{num(b.mae, 2)}</td>
                  <td className="mla-num">{pct(m.wape)}</td><td className="mla-num">{pct(m.in_range_80)}</td></tr>);
            })}</tbody>
          </table>
        </div>
        <p className="mla-muted" style={{ fontSize: 12 }}>Error share (WAPE) = total error ÷ total babies. Boosted trees are shown for comparison only: NeoStay runs models that are a few numbers each, in plain Python on the server.</p>
      </Card>

      <Card title="Usual admissions by weekday and shift" sub="Babies admitted per shift: what the joining model expects on each board (smoothed towards the unit's average, so a quiet weekday in the data is not over-read).">
        <Chart option={calChart} height={260} label="Babies admitted per shift by weekday, day and night shifts" />
      </Card>
      <Card title="Chance of having left, by today's nurse ratio" sub="Chance of having left within each day from today (0–30 days), from the learning period's boards (Kaplan–Meier). The dashed line is a newly admitted baby, used for babies still to come. A ratio seen on few babies gives a rougher curve.">
        <Chart option={leaveChart} height={260} label="Chance of having left the unit within each day, by nurse ratio today" />
      </Card>

      <Card wide title="How the models were built">
        <ul className="fl-list">
          <li><b>What is counted.</b> From a board: <i>joining</i> = babies whose first board comes after it; <i>leaving</i> = babies who are gone from the next board. A missing shift is covered by the next board on hand.</li>
          <li><b>Data.</b> {real ? "Center 6: the real boards, models fitted on the development boards and tested once on the untouched last 75 days (one forecast a day)." : "Centers 1–5 have no real data: each learns from its own synthetic boards (the last five simulated years: four to fit, the last to test, one forecast a week)."}</li>
          <li><b>Inputs.</b> The calendar (weekday and shift); recent admissions and departures per day over the last 7, 14 and 28 days; the unit now (babies by nurse ratio, census, free beds of {num(c.beds, 0)}); each baby's chance of leaving given today's ratio.</li>
          <li><b>Choice.</b> Rolling-origin cross-validation on the learning period (Poisson deviance); the simplest deployable model within one standard error of the best is kept. Likely ranges come from a negative binomial whose spread is fitted to the cross-validated errors.</li>
          <li><b>In NeoStay.</b> The same numbers run on each centre's stored boards, from the current shift: when the latest board is older, the forecast counts the babies expected to have joined and left since. Model version {fl.version}, built {fl.generated}.</li>
        </ul>
      </Card>
      </div>
    </div>
  );
}
