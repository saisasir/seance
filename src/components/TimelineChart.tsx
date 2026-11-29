type YearCount = { year: number; commits: number };

const W = 400;
const H = 220;
const PAD_X = 16;
const TOP = 30;
const BOTTOM = 36;
const PLOT_H = H - TOP - BOTTOM;

/** Commits per year as a plain SVG bar chart, with a hidden table so screen readers get the numbers. */
export function TimelineChart({
  data,
  sampleCommits,
  limitReached,
}: {
  data: YearCount[];
  sampleCommits: number;
  limitReached: boolean;
}) {
  const max = Math.max(1, ...data.map((d) => d.commits));
  const slot = (W - PAD_X * 2) / Math.max(1, data.length);
  const barW = Math.min(48, slot * 0.6);
  const first = data[0]?.year;
  const last = data[data.length - 1]?.year;

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Bar chart of commits per year, ${first} to ${last}. The same numbers are in the table that follows.`}
        className="w-full"
      >
        <line x1={PAD_X} x2={W - PAD_X} y1={H - BOTTOM} y2={H - BOTTOM} strokeWidth="2" className="stroke-bone-dim" />
        {data.map((d, i) => {
          const cx = PAD_X + slot * i + slot / 2;
          const h = d.commits === 0 ? 0 : Math.max(4, (d.commits / max) * PLOT_H);
          return (
            <g key={d.year}>
              <rect
                x={cx - barW / 2}
                y={H - BOTTOM - h}
                width={barW}
                height={h}
                rx="3"
                className="fill-glow"
              />
              <text x={cx} y={H - BOTTOM - h - 8} textAnchor="middle" fontSize="18" className="fill-bone font-semibold">
                {d.commits}
              </text>
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="18" className="fill-bone-dim">
                {d.year}
              </text>
            </g>
          );
        })}
      </svg>

      <table className="sr-only">
        <caption>Commits per year</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Commits</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.year}>
              <th scope="row">{d.year}</th>
              <td>{d.commits}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2 text-sm text-bone-dim">
        {sampleCommits === 0
          ? "GitHub returned no commits, so every year shows zero."
          : `Counted from the latest ${sampleCommits} commits GitHub returned.`}
        {limitReached && " That is GitHub's limit for one request, so older years may look emptier than they were."}
      </p>
    </div>
  );
}
