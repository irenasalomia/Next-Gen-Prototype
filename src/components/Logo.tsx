// The EPS stamp: like the wristband stamp at the gate.
// "full" carries the ring text; the small mark is for headers and icons.
const FONT = { fontFamily: "var(--font-anton), Anton, Impact, sans-serif" };

export default function Logo({ size = 40, full = false }: { size?: number; full?: boolean }) {
  if (!full) {
    return (
      <svg width={size} height={size} viewBox="0 0 56 56" role="img" aria-label="EPS">
        <circle cx="28" cy="28" r="28" fill="#d4ff3a" />
        <circle cx="28" cy="28" r="17" fill="#0b0b0f" />
        <text x="28" y="34" textAnchor="middle" fontSize="15" fill="#d4ff3a" style={FONT}>EPS</text>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="EPS, Event Platform Systems">
      <defs><path id={`eps-ring-${size}`} d="M100 100 m-74 0 a74 74 0 1 1 148 0 a74 74 0 1 1 -148 0" /></defs>
      <circle cx="100" cy="100" r="94" fill="#d4ff3a" />
      <circle cx="100" cy="100" r="56" fill="#0b0b0f" />
      <text fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontSize="15" letterSpacing="3.2" fill="#0b0b0f">
        <textPath href={`#eps-ring-${size}`}>EVENT PLATFORM SYSTEMS · LIVE · </textPath>
      </text>
      <text x="100" y="117" textAnchor="middle" fontSize="46" fill="#d4ff3a" style={FONT}>EPS</text>
    </svg>
  );
}
