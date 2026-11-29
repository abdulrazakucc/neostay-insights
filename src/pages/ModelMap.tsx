import { useMemo, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Card } from "../ui";
import { PALETTE, pct } from "../theme";

/* One model at a time (acuity_predict/io_spec.py -> insights.json "model_io"): a drop-down of every model; a graph with
   the input variables (x) on the left, the model in the middle and the output variables (y) on the right, line
   thickness = how much the input matters (feature_use.py); and how x and y are connected: in plain words, as
   equations (KaTeX), what each symbol means, and the values the last month of the test fitted. */

type Out = { name: string; symbol: string; values: string; meaning: string };
type Eq = { plain: string; latex: string[]; symbols: [string, string][]; params: [string, string | number | null][] };
type Layer = { layer: string; kind: string; plain: string; shape: string; activation: string; params: number; group: "input" | "network" | "output" };
type Arch = { summary: string; total: number; receptive_field?: number; rows: Layer[]; training: [string, string | number][]; latex: string[]; symbols: [string, string][] };
export type IO = { key: string; kind: "final" | "part" | "tested"; name: string; how: string; inputs_note: string; extra_inputs: string[]; inputs: string[];
  starting_point: string[]; outputs: Out[]; y?: { label: string; sub: string }[]; importance: Record<string, number>; odds: Record<string, number>; equation: Eq;
  architecture?: Arch | null; training?: Train | null; diagram?: string | null };
type Train = { plain: string; rows: [string, string][] };

const KINDS: [IO["kind"], string][] = [["final", "Final models (make the predictions in the app)"], ["part", "Their parts and the reference"], ["tested", "Tested, not used"]];
const W = 1080, LX = 0, LW = 300, MX = 430, MW = 220, RX = 780, RW = 300, ROW = 26, HEAD = 22, OUTH = 38, TOP = 30;

export function Tex({ src, block }: { src: string; block?: boolean }) {
  const html = useMemo(() => { try { return katex.renderToString(src, { displayMode: !!block, throwOnError: false }); } catch { return src; } }, [src, block]);
  return <span className={block ? "mm-tex-block" : "mm-tex"} dangerouslySetInnerHTML={{ __html: html }} />;
}

const cut = (s: string, px: number, size = 12) => { const n = Math.floor(px / (size * 0.56)); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

type Left = { kind: "head"; label: string; y: number } | { kind: "node"; id: string; label: string; tip: string; role: "w" | "s" | "x"; imp?: number; y: number; h: number };

export function ModelMap({ io, names, help, groups, mode }: { io: IO[]; names: Record<string, string>; help: Record<string, string>; groups: Record<string, string>; mode: "light" | "dark" }) {
  const [key, setKey] = useState(io.find((m) => m.key === "stay_daily")?.key ?? io[0]?.key);
  const [expand, setExpand] = useState(false);
  const m = io.find((x) => x.key === key) ?? io[0];
  if (!m) return null;
  const p = PALETTE[mode];
  const grouped = m.inputs.length > 24 && !expand;

  // Left column: board inputs (each, or one node per group), then inputs that are not board items.
  const left: Left[] = [];
  let y = TOP;
  const byGroup: [string, string[]][] = [];
  m.inputs.forEach((f) => { const g = groups[f] ?? "Other"; const e = byGroup.find(([k]) => k === g); if (e) e[1].push(f); else byGroup.push([g, [f]]); });
  if (grouped) {
    byGroup.forEach(([g, fs]) => {
      const imp = fs.reduce((a, f) => a + (m.importance[f] ?? 0), 0), sp = fs.some((f) => m.starting_point.includes(f));
      left.push({ kind: "node", id: g, label: `${g} (${fs.length})`, role: sp ? "s" : "w", imp: Object.keys(m.importance).length ? imp : undefined, y, h: ROW - 4,
        tip: `${g}: ${fs.map((f) => names[f] ?? f).join(", ")}${sp ? ". Includes the starting point." : ""}` });
      y += ROW;
    });
  } else {
    byGroup.forEach(([g, fs]) => {
      left.push({ kind: "head", label: g, y: y + 14 }); y += HEAD;
      fs.forEach((f) => {
        const sp = m.starting_point.includes(f), imp = m.importance[f], or = m.odds[f];
        left.push({ kind: "node", id: f, label: names[f] ?? f, role: sp ? "s" : "w", imp, y, h: ROW - 4,
          tip: `${names[f] ?? f}: ${help[f] ?? ""}${sp ? " Starting point: picks the row of the table." : ""}${imp != null ? ` How much it matters: ${pct(imp, 1)}.` : ""}${or != null ? ` Statistical part: odds ratio ${or} per standard deviation.` : ""}` });
        y += ROW;
      });
    });
  }
  if (m.extra_inputs.length) {
    left.push({ kind: "head", label: m.inputs.length ? "Not on the board" : "Inputs", y: y + 14 }); y += HEAD;
    m.extra_inputs.forEach((x, i) => { left.push({ kind: "node", id: `extra${i}`, label: x, tip: x, role: "x", y, h: ROW - 4 }); y += ROW; });
  }
  if (!m.inputs.length && !m.extra_inputs.length) { left.push({ kind: "node", id: "none", label: "No inputs: same for every baby", tip: m.inputs_note, role: "x", y, h: ROW - 4 }); y += ROW; }
  const nodes = left.filter((l): l is Extract<Left, { kind: "node" }> => l.kind === "node");
  const ys = m.y?.length ? m.y : m.outputs.map((o) => ({ label: o.name, sub: o.symbol }));
  const outH = ys.length * (OUTH + 8);
  const H = Math.max(y + 8, outH + TOP + 8, 220);
  const mid = TOP + (H - TOP) / 2;
  const boxH = Math.min(H - TOP - 8, Math.max(120, nodes.length * 6));
  const boxY = mid - boxH / 2;
  const outY0 = mid - outH / 2 + 4;
  const maxImp = Math.max(1e-9, ...nodes.map((n) => n.imp ?? 0));
  const color = { w: p.series[0], s: p.series[2], x: p.muted };
  const fill = { w: "rgba(0,144,150,0.10)", s: "rgba(98,80,214,0.12)", x: "var(--chip)" };
  const eq = m.equation;

  return (
    <Card wide title="Each model: inputs, outputs and the equation that connects them"
      sub="Choose a model. Inputs (x) are on the left, outputs (y) on the right; the thicker the line, the more the model relies on that input. Below the graph: how x becomes y, in plain words and as equations."
      right={
        <select value={m.key} onChange={(e) => { setKey(e.target.value); setExpand(false); }} aria-label="Model" className="mm-select">
          {KINDS.map(([k, label]) => (
            <optgroup key={k} label={label}>{io.filter((x) => x.kind === k).map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</optgroup>))}
        </select>}>
      <div className="mm-head">
        <div><b>{m.name}</b> · {m.how}</div>
        <div className="mla-muted">{m.inputs_note}</div>
        {m.inputs.length > 24 && <button className="mla-toggle" onClick={() => setExpand(!expand)}>{expand ? "Group the inputs" : `Show all ${m.inputs.length} inputs one by one`}</button>}
      </div>
      <div className="mm-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: 760, display: "block" }} role="img" aria-label={`${m.name}: ${m.inputs.length + m.extra_inputs.length} inputs, ${ys.length} outputs`}>
          <text x={LX} y={14} style={{ fill: "var(--ink)", fontSize: 12, fontWeight: 700 }}>INPUTS (x)</text>
          <text x={RX} y={14} style={{ fill: "var(--ink)", fontSize: 12, fontWeight: 700 }}>OUTPUTS (y)</text>
          {/* edges x -> model */}
          {nodes.map((n, i) => {
            const ym = boxY + 12 + (nodes.length > 1 ? (i / (nodes.length - 1)) * (boxH - 24) : (boxH - 24) / 2), y0 = n.y + n.h / 2;
            const sw = n.imp != null ? 1 + 8 * (n.imp / maxImp) : 1.5;
            return <path key={`e${n.id}`} d={`M${LX + LW},${y0} C${LX + LW + 70},${y0} ${MX - 70},${ym} ${MX},${ym}`} fill="none" stroke={color[n.role]}
              strokeOpacity={n.imp != null && n.imp / maxImp < 0.02 ? 0.35 : 0.7} strokeWidth={sw} strokeDasharray={n.role === "x" ? "4 3" : undefined} />;
          })}
          {/* edges model -> y */}
          {ys.map((o, i) => {
            const yo = outY0 + i * (OUTH + 8) + OUTH / 2, ym = mid + (i - (ys.length - 1) / 2) * Math.min(8, (boxH - 24) / Math.max(1, ys.length));
            return <path key={`o${i}`} d={`M${MX + MW},${ym} C${MX + MW + 60},${ym} ${RX - 60},${yo} ${RX},${yo}`} fill="none" stroke={p.series[1]} strokeOpacity={0.75} strokeWidth={2} />;
          })}
          {/* left: headers and input nodes */}
          {left.map((l, i) => l.kind === "head"
            ? <text key={`h${i}`} x={LX + 2} y={l.y} style={{ fill: "var(--muted)", fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase" }}>{l.label}</text>
            : (
              <g key={l.id}>
                <title>{l.tip}</title>
                <rect x={LX} y={l.y} width={LW} height={l.h} rx={6} style={{ fill: fill[l.role], stroke: color[l.role], strokeOpacity: 0.45 }} />
                <text x={LX + 8} y={l.y + l.h / 2 + 4} style={{ fill: "var(--ink)", fontSize: 12 }}>{cut(l.label, LW - (l.imp != null ? 64 : 16))}</text>
                {l.imp != null && <text x={LX + LW - 8} y={l.y + l.h / 2 + 4} textAnchor="end" style={{ fill: "var(--soft)", fontSize: 11, fontWeight: 600 }}>{pct(l.imp, l.imp < 0.01 ? 1 : 0)}</text>}
              </g>))}
          {/* model */}
          <g>
            <title>{m.how}</title>
            <rect x={MX} y={boxY} width={MW} height={boxH} rx={14} style={{ fill: "var(--card)", stroke: "var(--ink)", strokeOpacity: 0.35, strokeWidth: 1.5 }} />
            <text x={MX + MW / 2} y={boxY + 20} textAnchor="middle" style={{ fill: "var(--muted)", fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6 }}>MODEL</text>
            {wrap(m.name, 26).map((t, i, a) => (
              <text key={i} x={MX + MW / 2} y={mid + 4 + (i - (a.length - 1) / 2) * 16} textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 13, fontWeight: 700 }}>{t}</text>))}
          </g>
          {/* right: outputs */}
          {ys.map((o, i) => {
            const yy = outY0 + i * (OUTH + 8);
            return (
              <g key={`n${i}`}>
                <title>{`${o.label}: ${o.sub}`}</title>
                <rect x={RX} y={yy} width={RW} height={OUTH} rx={8} style={{ fill: "rgba(235,104,52,0.10)", stroke: p.series[1], strokeOpacity: 0.5 }} />
                <text x={RX + 8} y={yy + 16} style={{ fill: "var(--ink)", fontSize: 12, fontWeight: 600 }}>{cut(o.label, RW - 16)}</text>
                <text x={RX + 8} y={yy + 31} style={{ fill: "var(--soft)", fontSize: 11 }}>{cut(o.sub, RW - 16, 11)}</text>
              </g>);
          })}
          <text x={LX} y={H - 1} />
        </svg>
      </div>
      <div className="mm-legend">
        <span><i style={{ background: color.w }} />Input, weighed by the model (x)</span>
        <span><i style={{ background: color.s }} />Input, starting point of a table (x)</span>
        <span><i style={{ background: color.x }} />Input that is not a board item</span>
        <span><i style={{ background: p.series[1] }} />Output (y)</span>
        <span className="mla-muted">Line thickness and % = how much the model relies on the input. Hover a box for details.</span>
      </div>

      {m.diagram && (
        <figure className="mm-fig">
          <span className="mla-io-h">How the model is built (diagram)</span>
          <div className="mm-fig-svg" dangerouslySetInnerHTML={{ __html: m.diagram }} />
          <figcaption><b>{m.name}.</b> Teal: inputs; violet: learned in training; grey: fixed calculations; amber: fitted on the validation days;
            coral: outputs. Arrows show how the inputs flow to the outputs. The same figure is in the guide.</figcaption>
        </figure>)}

      {m.training && <Training t={m.training} all={io} />}

      <div className="mm-eq">
        <div className="mm-plain">
          <span className="mla-io-h">In plain words</span>
          <p>{eq.plain}</p>
          {eq.params.length > 0 && (
            <>
              <span className="mla-io-h" style={{ marginTop: 10 }}>Values fitted in the last test month</span>
              <table className="mla-table"><tbody>{eq.params.map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{v == null ? "—" : typeof v === "number" ? v.toLocaleString() : v}</b></td></tr>)}</tbody></table>
            </>)}
        </div>
        <div className="mm-math">
          <span className="mla-io-h">How the inputs become the outputs (equations)</span>
          {eq.latex.map((l) => <Tex key={l} src={l} block />)}
          {eq.symbols.length > 0 && (
            <table className="mla-table mm-sym"><tbody>{eq.symbols.map(([s, t]) => <tr key={s}><td><Tex src={s} /></td><td>{t}</td></tr>)}</tbody></table>)}
        </div>
      </div>
      {m.architecture && <Architecture a={m.architecture} name={m.name} />}
    </Card>
  );
}

/* What the selected model learned from (io_spec.training): plain words and a table; a toggle shows every model's
   training data side by side. */
function Training({ t, all }: { t: Train; all: IO[] }) {
  const [every, setEvery] = useState(false);
  const pick = (m: IO, k: string) => m.training?.rows.find(([a]) => a === k)?.[1] ?? "";
  return (
    <div className="mm-train">
      <span className="mla-io-h">Training data: what this model learned from</span>
      <p>{t.plain}</p>
      <table className="mla-table"><tbody>{t.rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
      <button className="mla-toggle" onClick={() => setEvery(!every)}>{every ? "Hide" : "Show"} the training data of every model</button>
      {every && (
        <div className="mm-scroll">
          <table className="mla-table mm-arch-table">
            <thead><tr><th>Model</th><th>Trained on</th><th>Rows it learned from</th><th>Tested on</th></tr></thead>
            <tbody>{all.filter((m) => m.training).map((m) => (
              <tr key={m.key}><td><b>{m.name}</b></td><td>{m.training!.plain}</td>
                <td>{pick(m, "Rows it learned from") || pick(m, "Rows") || pick(m, "Its parts")}</td>
                <td>{pick(m, "Tested on")}</td></tr>))}
            </tbody>
          </table>
        </div>)}
    </div>
  );
}

/* Deep-learning models only: every layer in order (acuity_predict/architecture.py reads the numbers from the PyTorch
   modules), as a strip for a quick look and as a table with shapes, activations and learned numbers; then the
   training settings and the building-block equations. */
function Architecture({ a }: { a: Arch; name?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mm-arch">
      <span className="mla-io-h">Network layers in detail</span>
      <p>{a.summary} <b>{a.total.toLocaleString()}</b> numbers are learned in training.</p>
      <button className="mla-toggle" onClick={() => setOpen(!open)}>{open ? "Hide the layer table and equations" : "Show the layer table, training settings and equations"}</button>
      {open && (
        <>
          <div className="mm-scroll">
            <table className="mla-table mm-arch-table">
              <thead><tr><th>#</th><th>Layer</th><th>Type</th><th>What it does</th><th>Size in → out</th><th>Activation</th><th className="mla-num">Learned numbers</th></tr></thead>
              <tbody>
                {a.rows.map((r, i) => (
                  <tr key={r.layer}><td className="mla-muted">{i + 1}</td><td><b>{r.layer}</b></td><td>{r.kind}</td><td>{r.plain}</td>
                    <td className="mla-num">{r.shape}</td><td>{r.activation}</td><td className="mla-num">{r.params ? r.params.toLocaleString() : "—"}</td></tr>))}
                <tr className="mm-total"><td /><td colSpan={5}><b>Total</b></td><td className="mla-num"><b>{a.total.toLocaleString()}</b></td></tr>
              </tbody>
            </table>
          </div>
          <p className="mla-muted" style={{ fontSize: 12 }}>Sizes: "28 × 23" means 28 shifts, each with 23 numbers. Activations are the simple functions that let a
            network bend: ReLU keeps positive values and sets negative ones to 0; ELU is a smooth ReLU; sigmoid squeezes a score into a chance between 0 and 1;
            softmax turns several scores into chances that add up to 1; a GLU gate multiplies by a sigmoid to let a signal through or hold it back.</p>
          <div className="mm-eq">
            <div className="mm-plain">
              <span className="mla-io-h">Training settings</span>
              <table className="mla-table"><tbody>{a.training.map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{typeof v === "number" ? v.toLocaleString() : v}</b></td></tr>)}</tbody></table>
            </div>
            <div className="mm-math">
              <span className="mla-io-h">Inside the network (building-block equations)</span>
              {a.latex.map((l) => <Tex key={l} src={l} block />)}
              <table className="mla-table mm-sym"><tbody>{a.symbols.map(([s, t]) => <tr key={s}><td><Tex src={s} /></td><td>{t}</td></tr>)}</tbody></table>
            </div>
          </div>
        </>)}
    </div>
  );
}

function wrap(s: string, n: number): string[] {
  const out: string[] = [];
  let cur = "";
  s.split(" ").forEach((w) => { if ((cur + " " + w).trim().length > n) { if (cur) out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); });
  if (cur) out.push(cur);
  return out.slice(0, 4);
}
