// A round photo. Artists show their official press photo when one is licensed (photo_url);
// until then, a silhouette on a colour picked from their name.
const COLOURS = ["#d4ff3a", "#ffb547", "#4fd1ff", "#ff8fb1", "#9b7bff"];
const colourFor = (name: string) => COLOURS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLOURS.length];

export default function Avatar({ name, src, size = 56, ring }: { name: string; src?: string | null; size?: number; ring?: boolean }) {
  return (
    <span className={`avatar${ring ? " ring" : ""}`} style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} width={size} height={size} />
      ) : (
        <svg viewBox="0 0 64 64" role="img" aria-label={name} style={{ background: colourFor(name) }}>
          <circle cx="32" cy="25" r="11" fill="#0b0b0f" opacity=".85" />
          <path d="M10 64c2-13 11-20 22-20s20 7 22 20z" fill="#0b0b0f" opacity=".85" />
        </svg>
      )}
    </span>
  );
}
