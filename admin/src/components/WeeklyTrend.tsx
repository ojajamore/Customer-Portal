type TrendPoint = { week: string; count: number };

type WeeklyTrendProps = {
  points: TrendPoint[];
  label: string;
};

const WIDTH = 132;
const HEIGHT = 36;
const PAD = 3;

export default function WeeklyTrend({ points, label }: WeeklyTrendProps) {
  if (points.length === 0) return <span className="muted">No trend data</span>;

  const max = Math.max(1, ...points.map((point) => point.count));
  const step = points.length > 1 ? (WIDTH - PAD * 2) / (points.length - 1) : 0;
  const coordinates = points.map((point, index) => ({
    x: PAD + index * step,
    y: HEIGHT - PAD - (point.count / max) * (HEIGHT - PAD * 2),
  }));
  const path = coordinates
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
    )
    .join(' ');
  const last = coordinates[coordinates.length - 1];
  const total = points.reduce((sum, point) => sum + point.count, 0);
  const latest = points[points.length - 1].count;
  const description = `${label}: ${total} in the last ${points.length} weeks; latest week ${latest}`;

  return (
    <div className="weekly-trend">
      <svg
        className="weekly-trend-chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={description}
        preserveAspectRatio="none"
      >
        <title>{description}</title>
        <path
          d={path}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={last.x} cy={last.y} r="3" fill="var(--accent)" />
      </svg>
      <span className="weekly-trend-value">{latest} this week</span>
    </div>
  );
}
