const W = 400;
const H = 200;
const PAD_X = 16;
const TOP = 28;
const BOTTOM = 32;
const PLOT_H = H - TOP - BOTTOM;

/**
 * Values per year as a plain SVG bar chart, with a table for screen readers that holds the same numbers.
 * `title` names the chart, `unit` names what is counted ("releases").
 */
export function YearBarChart({ data, title, unit, barClass = "fill-rust", testId }: { data: { year: number; value: number }[]; title: string; unit: string; barClass?: string; testId: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = (W - PAD_X * 2) / Math.max(1, data.length);
  const barW = Math.min(40, slot * 0.6);
  const fontSize = data.length > 10 ? 11 : 16;
  const first = data[0]?.year;
  const last = data[data.length - 1]?.year;
  return (
    <div data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart of ${unit} per year, ${first} to ${last}. The same numbers are in the table that follows.`} className="w-full">
        <line x1={PAD_X} x2={W - PAD_X} y1={H - BOTTOM} y2={H - BOTTOM} strokeWidth="2" className="stroke-ink-soft" />
        {data.map((d, i) => {
          const cx = PAD_X + slot * i + slot / 2;
          const h = d.value === 0 ? 0 : Math.max(4, (d.value / max) * PLOT_H);
          return (
            <g key={d.year}>
              <rect x={cx - barW / 2} y={H - BOTTOM - h} width={barW} height={h} rx="1" className={barClass} />
              <text x={cx} y={H - BOTTOM - h - 6} textAnchor="middle" fontSize={fontSize} className="fill-ink font-bold">
                {d.value}
              </text>
              <text x={cx} y={H - 10} textAnchor="middle" fontSize={fontSize} className="fill-ink-soft">
                {data.length > 10 ? String(d.year).slice(2) : d.year}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">{unit.charAt(0).toUpperCase() + unit.slice(1)}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.year}>
              <th scope="row">{d.year}</th>
              <td>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
