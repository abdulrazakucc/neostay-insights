import { useState } from "react";
import { Card, PageHead, Segmented } from "../ui";
import Chart from "../Chart";
import { axis, base, num, PALETTE } from "../theme";
import type { Props } from "../App";
import "./models-look-at.css";

/* The 30-day condition forecast, fair comparison (acuity_predict/seq30.py -> insights.json "seq30", version 2): every
   algorithm is a one-step model rolled forward day by day the same way, on the same selected variables, trained on
   synthetic data only, tested on the last 30 days of the real boards and of the synthetic unit. Shows how the variables
   were chosen, training/validation/test scores, the day-by-day picture, which variables each algorithm relies on, the
   deep-learning training curves and what it means. */

type Ev = { n: number; babies: number; log_loss_1_30: number; log_loss_ci?: number[]; accuracy_1_30: number; brier_1_30: number;
  log_loss_by_day: (number | null)[]; accuracy_by_day: (number | null)[]; ibs: number; ibs_ci?: number[]; c_index: number };
type M = { name: string; family: string; settings: any; grid?: { settings: any; validation_log_loss: number }[]; train: Ev; validation: Ev; test_real: Ev;
  test_synthetic: Ev; importance?: number[]; curve?: { epoch: number; train_loss: number; validation_loss: number }[]; epochs?: number; best_epoch?: number;
  parameters?: number; seconds?: number };
type Sel = { candidates: string[]; importance: { gbm: number[]; logistic: number[] }; average_share: number[]; order: string[];
  curve: { k: number; gbm: number; logistic: number; mean: number }[]; best_k: number; se: number; selected_k: number; selected: string[] };
type Tgt = { target: string; name: string; labels: string[]; n: Record<string, number>; babies: Record<string, number>; step_inputs: string[]; selection: Sel; models: Record<string, M> };

const METRICS = [
  { key: "log_loss_1_30", label: "30-day log loss", lower: true, d: 3, pct: false, sub: "How surprised the forecast is by what happened, averaged over days 1–30 (lower is better)." },
  { key: "accuracy_1_30", label: "Right state", lower: false, d: 1, pct: true, sub: "How often the most likely state was the one that happened, days 1–30." },
  { key: "brier_1_30", label: "Brier score", lower: true, d: 3, pct: false, sub: "Squared error of the chances, days 1–30 (lower is better)." },
  { key: "ibs", label: "Stay error", lower: true, d: 3, pct: false, sub: "Remaining-stay error (integrated Brier score) of the chance of having left, from the same forecast." },
  { key: "c_index", label: "Stay ranking", lower: false, d: 3, pct: false, sub: "Who leaves first, ranked correctly (C-index, higher is better)." },
];
const fmtSet = (s: any) => (s && typeof s === "object" ? Object.entries(s).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ") : String(s ?? ""));

export default function Seq30({ data, mode }: Props) {
  const s = data.seq30;
  const p = PALETTE[mode];
  const keys0: string[] = s?.targets ? Object.keys(s.targets) : [];
  const [tk, setTk] = useState(keys0.includes("breathing") ? "breathing" : keys0[0]);
  const [metric, setMetric] = useState("log_loss_1_30");
  const [byDay, setByDay] = useState("log_loss_by_day");
  const [dSet, setDSet] = useState("test_real");
  const [dMet, setDMet] = useState("accuracy");
  if (!s || s.version !== 2 || !keys0.length)
    return <div className="page"><PageHead eyebrow="Models" title="30-day condition forecast" lead="Not built yet." /></div>;
  const T: Tgt = s.targets[tk] ?? s.targets[keys0[0]];
  const met = METRICS.find((m) => m.key === metric)!;
  const mk = Object.keys(T.models);
  const COL: Record<string, string> = { markov: p.muted, semi_markov: p.soft, ensemble: p.ink, logistic: p.series[0], forest: p.band[2], gbm: p.series[1], seq_gru: p.series[2], seq_transformer: p.band[1] };
  const v = (e: Ev | undefined) => (e ? ((e as any)[metric] as number) : null);
  const f = (x: number | null | undefined) => (x == null ? "–" : met.pct ? `${(x * 100).toFixed(1)}%` : x.toFixed(met.d));
  const best = mk.reduce((b, k) => { const x = v(T.models[k].test_real), bx = b ? v(T.models[b].test_real) : null;
    return x != null && (bx == null || (met.lower ? x < bx : x > bx)) ? k : b; }, "");
  const sel = T.selection;
  const names: Record<string, string> = data.feature_use?.names ?? {};
  const nm = (id: string) => names[id] ?? id;
  const tgtSeg = <Segmented options={keys0.map((k) => ({ key: k, label: s.targets[k].name }))} value={tk} onChange={setTk} />;

  const selChart = {
    ...base(mode), grid: { left: 54, right: 18, top: 34, bottom: 44 }, legend: { ...base(mode).legend, top: 0, bottom: undefined },
    xAxis: { type: "category", data: sel.curve.map((c) => c.k), name: "number of variables kept (top k by importance)", nameLocation: "middle", nameGap: 26, ...axis(mode) },
    yAxis: { type: "value", scale: true, name: "hold-out log loss", ...axis(mode) },
    series: [
      { name: "Gradient-boosted trees", type: "line", data: sel.curve.map((c) => c.gbm), lineStyle: { width: 2, color: p.series[1] }, itemStyle: { color: p.series[1] }, symbolSize: 7 },
      { name: "Logistic regression", type: "line", data: sel.curve.map((c) => c.logistic), lineStyle: { width: 2, color: p.series[0] }, itemStyle: { color: p.series[0] }, symbolSize: 7 },
      { name: "Average", type: "line", data: sel.curve.map((c) => c.mean), lineStyle: { width: 2, type: "dashed", color: p.soft }, itemStyle: { color: p.soft }, symbolSize: 7,
        markLine: { symbol: "none", label: { formatter: `kept: ${sel.selected_k}`, color: p.ink, position: "insideEndBottom" }, lineStyle: { color: p.ink, type: "solid" }, data: [{ xAxis: String(sel.selected_k) }] } },
    ],
  };
  const top = sel.order.slice(0, Math.max(20, sel.selected_k));
  const idx = (id: string) => sel.candidates.indexOf(id);
  const maxShare = Math.max(...sel.average_share);

  const rev = [...mk].reverse();
  const bars = {
    ...base(mode), tooltip: { ...base(mode).tooltip, axisPointer: { type: "shadow" } }, grid: { left: 210, right: 24, top: 34, bottom: 44 },
    legend: { ...base(mode).legend, top: 0, bottom: undefined },
    xAxis: { type: "value", ...axis(mode), name: met.label, nameLocation: "middle", nameGap: 26, scale: true },
    yAxis: { type: "category", data: rev.map((k) => T.models[k].name), ...axis(mode), axisLabel: { color: p.soft, fontSize: 11 } },
    series: [
      { name: "Test: real (last 30 days)", type: "bar", data: rev.map((k) => v(T.models[k].test_real)), itemStyle: { color: p.series[0], borderRadius: [0, 4, 4, 0] } },
      { name: "Test: synthetic (last 30 days)", type: "bar", data: rev.map((k) => v(T.models[k].test_synthetic)), itemStyle: { color: p.muted, borderRadius: [0, 4, 4, 0] } },
    ],
  };
  const days = Array.from({ length: 30 }, (_, i) => i + 1);
  const dayChart = {
    ...base(mode), grid: { left: 54, right: 18, top: 50, bottom: 44 }, legend: { ...base(mode).legend, top: 0, bottom: undefined },
    xAxis: { type: "category", data: days, name: "day ahead", nameLocation: "middle", nameGap: 26, ...axis(mode) },
    yAxis: { type: "value", scale: true, name: byDay === "log_loss_by_day" ? "log loss" : "right state", ...axis(mode),
      axisLabel: { ...axis(mode).axisLabel, formatter: byDay === "log_loss_by_day" ? undefined : (x: number) => `${Math.round(x * 100)}%` } },
    series: mk.map((k) => ({ name: T.models[k].name, type: "line", showSymbol: false, data: (T.models[k].test_real as any)[byDay],
      lineStyle: { width: k === "ensemble" ? 3 : 2, color: COL[k], type: k === "markov" || k === "semi_markov" ? "dashed" : "solid" }, itemStyle: { color: COL[k] } })),
  };
  const impKeys = mk.filter((k) => T.models[k].importance);
  const impMax = Math.max(1e-9, ...impKeys.flatMap((k) => T.models[k].importance!.map((x) => Math.max(x, 0))));
  const dlKeys = mk.filter((k) => T.models[k].curve);
  const curve = (k: string) => ({
    ...base(mode), grid: { left: 44, right: 10, top: 24, bottom: 36 }, legend: { show: false },
    title: { text: T.models[k].name, left: 0, top: 0, textStyle: { color: p.ink, fontSize: 12, fontWeight: 600 } },
    xAxis: { type: "category", data: T.models[k].curve!.map((c) => c.epoch), ...axis(mode), name: "epoch", nameLocation: "middle", nameGap: 22 },
    yAxis: { type: "value", ...axis(mode), scale: true },
    series: [
      { name: "Training loss", type: "line", data: T.models[k].curve!.map((c) => c.train_loss), lineStyle: { width: 2, color: p.series[2] }, itemStyle: { color: p.series[2] }, symbolSize: 4 },
      { name: "Validation loss", type: "line", data: T.models[k].curve!.map((c) => c.validation_loss), lineStyle: { width: 2, color: p.series[1], type: "dashed" }, itemStyle: { color: p.series[1] }, symbolSize: 4 },
    ],
  });
  const w = s.windows ?? {};

  return (
    <div className="page">
      <PageHead eyebrow="Models" title="30-day condition forecast: a fair comparison"
        lead="Every algorithm forecasts each baby's condition day by day for the next 30 days in exactly the same way, from the same selected variables, trained on synthetic data only, and is tested on the last 30 days of the real boards and of the synthetic unit, which no algorithm has seen." />

      <Card wide title="How the comparison is made" right={tgtSeg}>
        <div className="mla-facts">
          <div><b>What is forecast:</b> {T.name.toLowerCase()} on each of the next 30 days ({T.labels.join(", ")}). Days 1, 3, 7, 14 and 30 and the chance of still being on the unit come from the same forecast.</div>
          <div><b>One rule for every algorithm:</b> a one-step model of the state on day d given the state on day d−1, the selected variables and the same step inputs (state on day d−1; {T.step_inputs.slice(-4).join("; ")}); the 30 days are then simulated with {s.paths} paths per baby, each day's simulated state fed to the next day. Training uses the true previous day; "left" is final.</div>
          <div><b>Algorithms, one per family:</b> Markov chain (reference, counting) and semi-Markov chain (also how long the baby has been in today's state), multinomial logistic regression (statistics), random forest and gradient-boosted trees (machine learning), GRU and Transformer (deep learning, each the average of {s.dl?.seeds ?? 3} training runs, trained partly on their own simulated days), and the ensemble: the equal average of all of them. Every fitted algorithm's chances are softened by a temperature chosen on the validation days.</div>
          <div><b>Inputs, the same for every feature-based algorithm:</b> the selected variables with the baby's recent history (logistic regression and the trees: each variable today and 1, 3 and 7 days earlier; GRU and Transformer: each of the last 28 shifts), plus the step inputs. The Markov chain, the reference, uses only today's state, gestational-age band and time on the unit. <b>Outputs, the same for all six:</b> for every day 1–30, the chance of each state and of having left the unit.</div>
          <div><b>Data:</b> trained on {s.synthetic_stays.toLocaleString()} synthetic stays only ({T.n.train.toLocaleString()} baby-days); settings chosen on the last 30 days of the synthetic training period ({T.n.validation} baby-days). Tested on the real boards {w.real} ({T.n.test_real} baby-days, {T.babies.test_real} babies) and the synthetic unit {w.synthetic} ({T.n.test_synthetic} baby-days). The synthetic generator was fitted on real boards before 18 July 2026.</div>
        </div>
      </Card>

      <Card wide title="Which variables matter, and which were kept" right={tgtSeg}
        sub={`Done on synthetic data only, before any algorithm was compared: the training babies were split 80/20 by baby. Permutation importance: how much the one-step log loss on the 20% hold-out rises when a variable is shuffled across babies, for a boosted model and a logistic model fitted on the 80% with all ${sel.candidates.length} candidates; variables ranked by their average share; nested top-k sets fitted again; the smallest set no more than one standard error (paired, resampling babies) above the best set was kept: ${sel.selected_k} variables, used by every algorithm.`}>
        <Chart option={selChart} height={260} label="Validation log loss against the number of variables kept" />
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>#</th><th>Variable</th><th>Share of importance</th><th className="mla-num">Boosted trees</th><th className="mla-num">Logistic</th><th>Kept</th></tr></thead>
            <tbody>{top.map((id, i) => (
              <tr key={id}><td className="mla-muted">{i + 1}</td><td><b>{nm(id)}</b><small>{id}</small></td>
                <td className="mla-bar"><span className="mla-track"><i style={{ width: `${Math.min(100, (100 * sel.average_share[idx(id)]) / maxShare)}%`, background: p.series[0] }} /></span><b>{(sel.average_share[idx(id)] * 100).toFixed(1)}%</b></td>
                <td className="mla-num">{sel.importance.gbm[idx(id)].toFixed(4)}</td><td className="mla-num">{sel.importance.logistic[idx(id)].toFixed(4)}</td>
                <td>{sel.selected.includes(id) ? <span className="mla-chip w">kept</span> : ""}</td></tr>))}</tbody>
          </table>
        </div>
        <p className="mla-muted" style={{ fontSize: 12 }}>Importance columns: rise in hold-out log loss when the variable is shuffled (0 or below = not used). The other {sel.candidates.length - top.length} variables had lower importance.</p>
      </Card>

      <Card wide title="Results: training, validation and test" sub={met.sub} right={tgtSeg}>
        <div style={{ marginBottom: 10 }}><Segmented options={METRICS.map((m) => ({ key: m.key, label: m.label }))} value={metric} onChange={setMetric} /></div>
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Algorithm</th><th>Family</th><th className="mla-num">Training</th><th className="mla-num">Validation</th><th className="mla-num">Test: real</th><th className="mla-num">Test: synthetic</th><th>Settings chosen</th></tr></thead>
            <tbody>{mk.map((k) => {
              const m = T.models[k];
              const ci = metric === "log_loss_1_30" ? m.test_real.log_loss_ci : metric === "ibs" ? m.test_real.ibs_ci : undefined;
              return (
                <tr key={k}><td><span className="mla-dot" style={{ background: COL[k] }} /><b>{m.name}</b></td><td>{m.family}</td>
                  <td className="mla-num">{f(v(m.train))}</td><td className="mla-num">{f(v(m.validation))}</td>
                  <td className="mla-num">{k === best ? <b>{f(v(m.test_real))}</b> : f(v(m.test_real))}{ci && <small>({ci[0].toFixed(3)}–{ci[1].toFixed(3)})</small>}</td>
                  <td className="mla-num">{f(v(m.test_synthetic))}</td>
                  <td className="mla-muted">{fmtSet(m.settings)}{m.epochs ? ` · ${m.epochs} epochs (best ${m.best_epoch}), ${num(m.parameters, 0)} numbers` : ""}</td></tr>);
            })}</tbody>
          </table>
        </div>
        <p className="mla-muted" style={{ fontSize: 12 }}>Training = a sample of 3,000 training baby-days, forecast the same way; a large gap between training and test means the algorithm learned its training babies rather than general patterns. Real-test intervals: 95%, resampling whole babies; the best real-test score is in bold.</p>
        <Chart option={bars} height={Math.max(260, mk.length * 50)} label={`${met.label} on the real and synthetic test, by algorithm`} />
      </Card>

      <Card wide title="Days 1, 3, 7 and 14, and the 30-day average" right={tgtSeg}
        sub={dMet === "accuracy" ? "How often the most likely state was the one that happened (higher is better). Best in each column in bold." : "Log loss: how surprised the forecast is by what happened (lower is better). Best in each column in bold."}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <Segmented options={[{ key: "test_real", label: "Test: real" }, { key: "test_synthetic", label: "Test: synthetic" }, { key: "validation", label: "Validation" }, { key: "train", label: "Training" }]} value={dSet} onChange={setDSet} />
          <Segmented options={[{ key: "accuracy", label: "Right state" }, { key: "log_loss", label: "Log loss" }]} value={dMet} onChange={setDMet} />
        </div>
        {(() => {
          const tdays: number[] = s.table_days ?? [1, 3, 7, 14];
          const acc = dMet === "accuracy";
          const cell = (k: string, d: number | null) => {
            const e = (T.models[k] as any)[dSet] as Ev;
            return d == null ? (acc ? e.accuracy_1_30 : e.log_loss_1_30) : (acc ? e.accuracy_by_day : e.log_loss_by_day)[d - 1];
          };
          const cols: (number | null)[] = [...tdays, null];
          const bestOf = (d: number | null) => mk.reduce((b, k) => { const x = cell(k, d), bx = b ? cell(b, d) : null;
            return x != null && (bx == null || (acc ? x > bx : x < bx)) ? k : b; }, "");
          const bests = cols.map(bestOf);
          const show = (x: number | null | undefined) => (x == null ? "–" : acc ? `${(x * 100).toFixed(0)}%` : x.toFixed(3));
          const grade = (k: string) => (T as any).verdicts?.[k]?.split(": ")[0];
          return (
            <div className="mm-scroll">
              <table className="mla-table mm-arch-table">
                <thead><tr><th>Algorithm</th>{tdays.map((d) => <th key={d} className="mla-num">Day {d}</th>)}<th className="mla-num">Average, days 1–30</th><th>How good it is (real babies)</th></tr></thead>
                <tbody>{mk.map((k) => (
                  <tr key={k}><td><span className="mla-dot" style={{ background: COL[k] }} /><b>{T.models[k].name}</b></td>
                    {cols.map((d, i) => <td key={i} className="mla-num">{bests[i] === k ? <b>{show(cell(k, d))}</b> : show(cell(k, d))}</td>)}
                    <td style={{ minWidth: 320 }}>{grade(k) && <span className={`mla-chip ${{ Good: "w", Fair: "p", Weak: "o", Reference: "s" }[grade(k) as string] ?? "o"}`} style={{ marginRight: 6 }}>{grade(k)}</span>}
                      {(T as any).verdicts?.[k]?.split(": ").slice(1).join(": ")}</td></tr>))}</tbody>
              </table>
            </div>);
        })()}
        <p className="mla-muted" style={{ fontSize: 12 }}>Good = more often right than the Markov reference and not much less sure of itself; fair = about as often right; weak = less often right. Comments are about the real test, the one that matters.</p>
      </Card>

      <Card wide title="Day by day on the real test" sub="How each algorithm does on each of the 30 days ahead; the Markov chain (dashed) is the reference."
        right={<Segmented options={[{ key: "log_loss_by_day", label: "Log loss" }, { key: "accuracy_by_day", label: "Right state" }]} value={byDay} onChange={setByDay} />}>
        <Chart key={tk + byDay} option={dayChart} height={320} label="Log loss or accuracy by day ahead on the real test, by algorithm" />
      </Card>

      <Card wide title="Which variables each algorithm relies on" right={tgtSeg}
        sub="Permutation importance of each final algorithm on the selected variables: rise in the one-step validation log loss when the variable is shuffled across babies, together with its history (1, 3 and 7 days earlier for the tabular algorithms; the whole 28-shift history for the deep models). Darker = relied on more.">
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Variable</th>{impKeys.map((k) => <th key={k} className="mla-num">{T.models[k].name.replace(" (deep learning)", "")}</th>)}</tr></thead>
            <tbody>{sel.selected.map((id, j) => (
              <tr key={id}><td><b>{nm(id)}</b></td>{impKeys.map((k) => {
                const x = T.models[k].importance![j];
                return <td key={k} className="mla-num" style={{ background: x > 0 ? `color-mix(in srgb, ${p.series[2]} ${Math.round(8 + (60 * x) / impMax)}%, transparent)` : undefined }}>{x.toFixed(4)}</td>;
              })}</tr>))}</tbody>
          </table>
        </div>
      </Card>

      {dlKeys.length > 0 && (
        <Card wide title="How the deep-learning models trained" right={tgtSeg}
          sub="One-step log loss per epoch on the training baby-days (solid violet) and the validation days (dashed orange); training stops when validation stops improving, and the best epoch is kept.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12 }}>
            {dlKeys.map((k) => <Chart key={k + tk + mode} option={curve(k)} height={210} label={`${T.models[k].name}: training and validation loss by epoch`} />)}
          </div>
        </Card>)}

      {s.review && (
        <Card wide title="What it means">
          <div className="mla-facts">{s.review.map((t: string, i: number) => <div key={i} dangerouslySetInnerHTML={{ __html: t }} />)}</div>
        </Card>)}
    </div>
  );
}
