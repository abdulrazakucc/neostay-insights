import { Fragment, useState } from "react";
import { Card, PageHead, Segmented } from "../ui";
import type { Props } from "../App";
import "./models-look-at.css";
import { Tex } from "./ModelMap";

/* Every algorithm and every variable, in full (acuity_predict/algorithms.py -> insights.json "algorithms"): what each
   algorithm does, its inputs and the inputs built for it, preprocessing, equations, every setting with how it was
   chosen, training, layers (deep learning), outputs, post-processing, software, code and results; then every input
   variable with where it comes from on the board and the exact rule (read, recoded, derived, or the unit on the same
   board), and what the models learn to predict. Written for clinicians, managers and technical readers. */

type Alg = { key: string; name: string; status: string; family: string; task: string; summary: string; inputs: string; built: string[];
  preprocessing: string[]; equations: string[]; symbols: [string, string][]; settings: [string, string | number, string][]; training: [string, string][];
  outputs: string; post: string; software: string; code: string; tested: string; svg?: string | null;
  layers?: { total: number; rows: { layer: string; kind: string; shape: string; activation: string; params: number }[] } };
type Var = { id: string; name: string; group: string; origin: string; from: string; rule: string; values: string; blank: string; help: string;
  core: boolean; admission: boolean; admission_core: boolean; tcn: boolean; trend: boolean };
type Built = { name: string; for: string; rule: string };

const STATUS = ["Final model", "Part of the final stay model", "Part of the final stay models", "Part of the condition model", "Reference", "Tested, not used", "30-day sequential test"];
const ORIGINS: [string, string, string][] = [
  ["Read from the board", "w", "Written on the board and only cleaned: units converted, impossible values removed, a baby's conflicting birth facts set to the value most boards carry."],
  ["Recoded from a board field", "s", "A board entry turned into a number or category by a fixed rule (a ratio label into 0-4, a bed into ICU or not, free text into keyword flags)."],
  ["Derived (calculated)", "p", "Calculated from other fields or from earlier boards of the same stay (corrected age, growth over a week, days at today's ratio, change over 2 days)."],
  ["Unit on the same board", "o", "Counted over every baby on the same board: what the charge nurse sees at the same time."],
];
const chip = (o: string) => ORIGINS.find(([k]) => k === o)?.[1] ?? "o";

export default function Algorithms({ data }: Props) {
  const A = data.algorithms;
  const [key, setKey] = useState("stay_daily");
  const [origin, setOrigin] = useState("all");
  const [q, setQ] = useState("");
  if (!A) return <div className="page"><PageHead eyebrow="Models" title="Algorithms and variables" lead="Not built yet." /></div>;
  const algs: Alg[] = A.algorithms;
  const vars: Var[] = A.variables;
  const built: Built[] = A.built;
  const a = algs.find((x) => x.key === key) ?? algs[0];
  const groups = STATUS.filter((s) => algs.some((x) => x.status === s));
  const counts = Object.fromEntries(ORIGINS.map(([o]) => [o, vars.filter((v) => v.origin === o).length]));
  const shown = vars.filter((v) => (origin === "all" || v.origin === origin) &&
    (!q || `${v.name} ${v.id} ${v.group} ${v.from} ${v.rule}`.toLowerCase().includes(q.toLowerCase())));
  const pick = (k: string) => { setKey(k); document.getElementById("alg-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  return (
    <div className="page">
      <PageHead eyebrow="Models" title="Algorithms and variables"
        lead={`Every algorithm used (${algs.length}) and every input variable (${vars.length}), in full: what each algorithm does, the variables it reads, the variables we derive from the board, every setting and how it was chosen, how it was trained and tested, and how it did.`} />

      <Card wide title="All algorithms at a glance" sub="Click an algorithm to see it in full below.">
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Algorithm</th><th>Status</th><th>Family</th><th>Predicts</th><th>Inputs</th></tr></thead>
            <tbody>{groups.map((g) => (
              <Fragment key={g}>
                <tr><td colSpan={5} className="mla-io-h" style={{ paddingTop: 10 }}>{g}</td></tr>
                {algs.filter((x) => x.status === g).map((x) => (
                  <tr key={x.key} className={`mla-row ${x.key === key ? "open" : ""}`} onClick={() => pick(x.key)}>
                    <td><b>{x.name}</b></td><td>{x.status}</td><td>{x.family}</td><td>{x.task}</td><td>{x.inputs}</td></tr>))}
              </Fragment>))}</tbody>
          </table>
        </div>
      </Card>

      <div id="alg-detail" />
      <Card wide title={a.name} sub={`${a.status} · ${a.family}`}
        right={<select value={a.key} onChange={(e) => setKey(e.target.value)} aria-label="Algorithm" className="mm-select">
          {groups.map((g) => <optgroup key={g} label={g}>{algs.filter((x) => x.status === g).map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</optgroup>)}
        </select>}>
        <div className="alg-grid">
          <div className="mm-train" style={{ marginTop: 0 }}>
            <span className="mla-io-h">What it does</span>
            <p>{a.summary}</p>
            <table className="mla-table"><tbody>
              <tr><td>Predicts</td><td>{a.task}</td></tr>
              <tr><td>Input variables</td><td>{a.inputs} (every variable is described in the table further down)</td></tr>
              <tr><td>Outputs</td><td>{a.outputs}</td></tr>
              <tr><td>After the model</td><td>{a.post}</td></tr>
              <tr><td>How it did</td><td>{a.tested || "—"}</td></tr>
            </tbody></table>
          </div>
        </div>
        {a.svg && (
          <figure className="mm-fig">
            <span className="mla-io-h">Diagram</span>
            <div className="mm-fig-svg" dangerouslySetInnerHTML={{ __html: a.svg }} />
            <figcaption>Teal: inputs; violet: learned in training; grey: fixed calculations; amber: fitted on the validation days; coral: outputs.</figcaption>
          </figure>)}

        <div className="mm-eq">
          <div className="mm-plain">
            <span className="mla-io-h">Inputs built for this algorithm</span>
            {a.built.length ? <table className="mla-table"><tbody>{a.built.map((b) => {
              const d = built.find((x) => x.name === b);
              return <tr key={b}><td>{b}</td><td>{d?.rule ?? ""}</td></tr>;
            })}</tbody></table> : <p>None: the variables are used as they are.</p>}
            <span className="mla-io-h" style={{ marginTop: 10 }}>Preprocessing, in order</span>
            <ol className="alg-list">{a.preprocessing.map((p) => <li key={p}>{p}</li>)}</ol>
          </div>
          <div className="mm-math">
            <span className="mla-io-h">Equations</span>
            {a.equations.map((l) => <Tex key={l} src={l} block />)}
            {a.symbols.length > 0 && <table className="mla-table mm-sym"><tbody>{a.symbols.map(([s, t]) => <tr key={s}><td><Tex src={s} /></td><td>{t}</td></tr>)}</tbody></table>}
          </div>
        </div>

        <div className="mm-eq">
          <div className="mm-plain">
            <span className="mla-io-h">Every setting and how it was chosen</span>
            <table className="mla-table"><thead><tr><th>Setting</th><th>Value</th><th>Chosen by</th></tr></thead>
              <tbody>{a.settings.map(([k, v, h]) => <tr key={k}><td>{k}</td><td><b>{String(v)}</b></td><td>{h}</td></tr>)}</tbody></table>
          </div>
          <div className="mm-plain">
            <span className="mla-io-h">Training and testing</span>
            <table className="mla-table"><tbody>{a.training.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
            <span className="mla-io-h" style={{ marginTop: 10 }}>Software and code</span>
            <p>{a.software}<br /><code>{a.code}</code></p>
          </div>
        </div>

        {a.layers && (
          <div className="mm-arch">
            <span className="mla-io-h">Layers ({a.layers.total.toLocaleString()} numbers learned)</span>
            <div className="mm-scroll">
              <table className="mla-table mm-arch-table">
                <thead><tr><th>#</th><th>Layer</th><th>Type</th><th>Size in → out</th><th>Activation</th><th className="mla-num">Learned</th></tr></thead>
                <tbody>{a.layers.rows.map((r, i) => <tr key={r.layer}><td className="mla-muted">{i + 1}</td><td><b>{r.layer}</b></td><td>{r.kind}</td>
                  <td className="mla-num">{r.shape}</td><td>{r.activation}</td><td className="mla-num">{r.params ? r.params.toLocaleString() : "—"}</td></tr>)}</tbody>
              </table>
            </div>
          </div>)}
      </Card>

      <Card wide title={`Every input variable (${vars.length})`}
        sub="Where each variable comes from on the board and the exact rule. Sets: C = core set, A = every variable (all feature models can use it), Ad = at admission, S = in the deep-learning board sequence.">
        <div className="mla-legend">
          {ORIGINS.map(([o, c, t]) => <div key={o}><span className={`mla-chip ${c}`}>{o} ({counts[o]})</span><span>{t}</span></div>)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", margin: "6px 0 10px" }}>
          <Segmented options={[{ key: "all", label: `All (${vars.length})` }, ...ORIGINS.map(([o]) => ({ key: o, label: o.split(" ")[0] }))]} value={origin} onChange={setOrigin} />
          <input className="alg-search" placeholder="Search variables…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search variables" />
        </div>
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Variable</th><th>Group</th><th>Origin</th><th>From the board</th><th>Rule</th><th>Values</th><th>If blank</th><th>Sets</th></tr></thead>
            <tbody>{shown.map((v) => (
              <tr key={v.id}><td><b>{v.name}</b><small>{v.id}</small></td><td>{v.group}</td><td><span className={`mla-chip ${chip(v.origin)}`}>{v.origin.split(" ")[0]}</span></td>
                <td>{v.from}</td><td>{v.rule}<small>{v.help}</small></td><td className="mla-num">{v.values}</td><td>{v.blank}</td>
                <td className="mla-num">{[v.core && "C", "A", v.admission && "Ad", v.tcn && "S"].filter(Boolean).join(" · ")}</td></tr>))}</tbody>
          </table>
        </div>
      </Card>

      <Card wide title="Inputs built from the variables for particular algorithms">
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Input</th><th>Used by</th><th>How it is built</th></tr></thead>
            <tbody>{built.map((b) => <tr key={b.name}><td><b>{b.name}</b></td><td>{b.for}</td><td>{b.rule}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>

      <Card wide title="What the algorithms learn to predict">
        <table className="mla-table mm-arch-table"><tbody>{A.outcomes.map((o: { name: string; rule: string }) => <tr key={o.name}><td><b>{o.name}</b></td><td>{o.rule}</td></tr>)}</tbody></table>
        <p className="mla-muted" style={{ fontSize: 12 }}>Every input is read from the board at the moment of the prediction and the boards before it, never later; an output is never one of the model's own inputs.</p>
      </Card>
    </div>
  );
}
