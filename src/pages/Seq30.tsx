import { useState } from "react";
import { Card, PageHead, Segmented } from "../ui";
import Chart from "../Chart";
import { axis, base, num, PALETTE } from "../theme";
import type { Props } from "../App";
import "./models-look-at.css";

/* The 30-day sequential forecast study (acuity_predict/seq30.py -> insights.json "seq30"): every model predicts each of
   the next 30 days (one of five nurse ratios, or left the unit), trained three ways (synthetic only, real only, both)
   and tested on the last 30 days of the real boards and of the synthetic unit, which no model has seen. Training,
   validation and test scores side by side; the deep-learning training curves; why deep learning does not win here. */

type Ev = { n: number; babies: number; ibs: number; ibs_ci?: number[]; c_index: number; brier_7d: number; median_abs_error_days: number;
  coverage_80: number; state?: Record<string, { n: number; log_loss: number; accuracy: number }>; state_log_loss_1_30?: number | null };
type M = { kind: string; train: Ev; validation: Ev; test_real: Ev; test_synthetic: Ev; curve?: { epoch: number; train_loss: number; validation_loss: number }[];
  epochs?: number; best_epoch?: number; parameters?: number; seconds?: number };
type Arm = { arm: string; n: Record<string, number>; train_origins: number; train_babies: number; models: Record<string, M> };

const NAMES: Record<string, string> = {
  km: "Average stay curve (Kaplan–Meier)", logit_hazard: "Logistic hazard", gbm_hazard: "Boosted-tree hazard", markov: "Markov chain",
  gbm_direct: "Boosted-tree classifier (day as input)", tcn_direct: "TCN", grud_direct: "GRU-D", seq_gru: "Sequential GRU", seq_transformer: "Sequential Transformer",
};
const KIND: Record<string, [string, string]> = {
  reference: ["Reference", "o"], traditional: ["Traditional ML", "p"], traditional_sequential: ["Traditional, sequential", "p"],
  deep_direct: ["Deep learning, all days at once", "s"], deep_sequential: ["Deep learning, sequential", "s"],
};
const ARMS = [{ key: "S", label: "Trained on synthetic only" }, { key: "R", label: "Trained on real only" }, { key: "SR", label: "Trained on both" }];
const METRICS = [
  { key: "ibs", label: "Stay: remaining-stay error", lower: true, d: 3 },
  { key: "state", label: "Daily state: log loss, days 1–30", lower: true, d: 3 },
  { key: "c_index", label: "Stay: ranking (C-index)", lower: false, d: 3 },
];
const val = (e: Ev | undefined, k: string) => (!e ? null : k === "state" ? e.state_log_loss_1_30 ?? null : (e as any)[k] as number);

export default function Seq30({ data, mode }: Props) {
  const s = data.seq30;
  const [arm, setArm] = useState("S");
  const [metric, setMetric] = useState("ibs");
  const p = PALETTE[mode];
  if (!s) return <div className="page"><PageHead eyebrow="Models" title="30-day sequential test" lead="Not built yet." /></div>;
  const A: Arm = s.arms[arm] ?? Object.values(s.arms)[0];
  const met = METRICS.find((x) => x.key === metric)!;
  const keys = Object.keys(A.models).filter((k) => metric === "ibs" || metric === "c_index" || A.models[k].test_real.state_log_loss_1_30 != null);
  const best = keys.reduce((b, k) => { const v = val(A.models[k].test_real, metric); const bv = b ? val(A.models[b].test_real, metric) : null;
    return v != null && (bv == null || (met.lower ? v < bv : v > bv)) ? k : b; }, "" as string);
  const w = s.windows ?? {};

  const ks = [...keys].reverse();
  const bars = {
      ...base(mode), tooltip: { ...base(mode).tooltip, trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 210, right: 24, top: 34, bottom: 44 },
    legend: { ...base(mode).legend, top: 0, bottom: undefined },
      xAxis: { type: "value", ...axis(mode), name: met.label, nameLocation: "middle", nameGap: 26, min: metric === "c_index" ? 0.5 : 0 },
      yAxis: { type: "category", data: ks.map((k) => NAMES[k] ?? k), ...axis(mode), axisLabel: { color: p.soft, fontSize: 11 } },
      series: [
        { name: "Test: real (last 30 days)", type: "bar", barGap: "10%", data: ks.map((k) => val(A.models[k].test_real, metric)), itemStyle: { color: p.series[0], borderRadius: [0, 4, 4, 0] } },
        { name: "Test: synthetic (last 30 days)", type: "bar", data: ks.map((k) => val(A.models[k].test_synthetic, metric)), itemStyle: { color: p.muted, borderRadius: [0, 4, 4, 0] } },
      ],
  };

  const dlKeys = Object.keys(A.models).filter((k) => A.models[k].curve);
  const curve = (k: string) => ({
    ...base(mode), grid: { left: 44, right: 10, top: 24, bottom: 36 },
    title: { text: NAMES[k], left: 0, top: 0, textStyle: { color: p.ink, fontSize: 12, fontWeight: 600 } },
    xAxis: { type: "category", data: A.models[k].curve!.map((c) => c.epoch), ...axis(mode), name: "epoch", nameLocation: "middle", nameGap: 22 },
    yAxis: { type: "value", ...axis(mode), scale: true },
    legend: { show: false },
    series: [
      { name: "Training loss", type: "line", data: A.models[k].curve!.map((c) => c.train_loss), lineStyle: { width: 2, color: p.series[2] }, itemStyle: { color: p.series[2] }, symbolSize: 4 },
      { name: "Validation loss", type: "line", data: A.models[k].curve!.map((c) => c.validation_loss), lineStyle: { width: 2, color: p.series[1], type: "dashed" }, itemStyle: { color: p.series[1] }, symbolSize: 4 },
    ],
  });

  const f = (v: number | null | undefined) => (v == null ? "–" : v.toFixed(met.d));
  return (
    <div className="page">
      <PageHead eyebrow="Models" title="30-day sequential test on unseen days"
        lead="Every model predicts each of a baby's next 30 days: one of the five nurse ratios, or left the unit. From that come the stay curve and the ratio on days 1, 3, 7 and 30. Each model was trained three ways and tested on the last 30 days of the real boards and of the synthetic unit, which no model had seen." />

      <Card wide title="How the test was set up">
        <div className="mla-facts">
          <div><b>Held out for testing:</b> the last 30 days of each dataset, never used for training or for choosing settings. Real boards: {w.real ?? "the last 30 days"} ({A.n.test_real} baby-days); synthetic unit: its last 30 simulated days ({A.n.test_synthetic} baby-days). The synthetic unit comes from a generator fitted on real boards before 18 July 2026, so it has not seen the real test days either.</div>
          <div><b>Training:</b> the boards before the test window (a stay still running at the cut-off counts as still on the unit there); its last 30 days are the validation window (early stopping, recalibration). Three ways: synthetic only ({s.synthetic_stays.toLocaleString()} synthetic stays), real only, and both. This arm: {A.train_origins.toLocaleString()} baby-days from {A.train_babies.toLocaleString()} babies.</div>
          <div><b>Sequential models</b> predict day by day: the day-1 outcome is an input to day 2, and so on to day 30. The deep sequential models were trained with the true previous day (teacher forcing) and tested with {s.paths} simulated paths per baby, each day's simulated state fed to the next day. The Markov chain does the same with a table of day-to-day changes.</div>
        </div>
      </Card>

      <Card wide title="Training, validation and test scores" sub="Lower is better for the remaining-stay error and the log loss; higher is better for the C-index. The best score on the real test is in bold."
        right={<Segmented options={ARMS} value={arm} onChange={setArm} />}>
        <div style={{ marginBottom: 10 }}><Segmented options={METRICS.map((m) => ({ key: m.key, label: m.label }))} value={metric} onChange={setMetric} /></div>
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Model</th><th>Type</th><th className="mla-num">Training</th><th className="mla-num">Validation</th><th className="mla-num">Test: real</th><th className="mla-num">Test: synthetic</th><th>Deep learning</th></tr></thead>
            <tbody>{keys.map((k) => {
              const m = A.models[k], [kl, kc] = KIND[m.kind] ?? [m.kind, "o"];
              const ci = metric === "ibs" && m.test_real.ibs_ci ? ` (${m.test_real.ibs_ci[0].toFixed(3)}–${m.test_real.ibs_ci[1].toFixed(3)})` : "";
              return (
                <tr key={k}><td><b>{NAMES[k] ?? k}</b></td><td><span className={`mla-chip ${kc}`}>{kl}</span></td>
                  <td className="mla-num">{f(val(m.train, metric))}</td><td className="mla-num">{f(val(m.validation, metric))}</td>
                  <td className="mla-num">{k === best ? <b>{f(val(m.test_real, metric))}</b> : f(val(m.test_real, metric))}<small>{ci}</small></td>
                  <td className="mla-num">{f(val(m.test_synthetic, metric))}</td>
                  <td className="mla-muted">{m.epochs ? `${m.epochs} epochs (best ${m.best_epoch}), ${num(m.parameters, 0)} numbers, ${Math.round(m.seconds ?? 0)} s` : ""}</td></tr>);
            })}</tbody>
          </table>
        </div>
        <p className="mla-muted" style={{ fontSize: 12 }}>Training = a sample of 3,000 training baby-days (or all, if fewer); a big gap between training and test means the model learned the training babies rather than general patterns. Real-test intervals: 95%, resampling whole babies. The real test has only {A.n.test_real} baby-days from about {A.models.km?.test_real.babies} babies, so differences under about 0.01 are within chance.</p>
        <Chart option={bars} height={Math.max(260, keys.length * 44)} label={`${met.label} on the real and synthetic test, by model`} />
      </Card>

      <Card wide title="The daily state on days 1, 3, 7 and 30 (real test)" sub="Log loss (lower is better) and how often the most likely state was right; state = one of the five ratios or left the unit."
        right={<Segmented options={ARMS} value={arm} onChange={setArm} />}>
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Model</th>{s.eval_days.map((d: number) => <th key={d} className="mla-num">Day {d}</th>)}</tr></thead>
            <tbody>{Object.keys(A.models).filter((k) => A.models[k].test_real.state).map((k) => (
              <tr key={k}><td><b>{NAMES[k] ?? k}</b></td>{s.eval_days.map((d: number) => {
                const e = A.models[k].test_real.state?.[String(d)];
                return <td key={d} className="mla-num">{e ? `${e.log_loss.toFixed(3)} · ${Math.round(e.accuracy * 100)}% right` : "–"}<small>{e ? `${e.n} baby-days` : ""}</small></td>;
              })}</tr>))}</tbody>
          </table>
        </div>
      </Card>

      {dlKeys.length > 0 && (
        <Card wide title="How the deep-learning models trained" sub="Loss per epoch on the training baby-days (solid violet) and the validation days (dashed orange); training stops when validation stops improving, and the best epoch is kept. The validation loss is lower than the training loss because validation babies are followed for at most 30 days before the cut-off, so fewer days enter their loss, and because dropout is switched off for validation."
          right={<Segmented options={ARMS} value={arm} onChange={setArm} />}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
            {dlKeys.map((k) => <Chart key={k + arm + mode} option={curve(k)} height={200} label={`${NAMES[k]}: training and validation loss by epoch`} />)}
          </div>
        </Card>)}

      {s.review && (
        <Card wide title="Why deep learning does not win here, and training on synthetic data only">
          <div className="mla-facts">{s.review.map((t: string, i: number) => <div key={i} dangerouslySetInnerHTML={{ __html: t }} />)}</div>
        </Card>)}
    </div>
  );
}
