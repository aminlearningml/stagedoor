import styles from "./concert-drawing.module.css";

const looks = ["petrol", "stage", "light", "night"] as const;

// The places of the people. A banner has more of them on both sides.
const row = Array.from({ length: 13 }, (_, index) => index);
const wideRow = [...row, ...row.slice(0, 8).flatMap((n) => [-1 - n, 13 + n])];

/**
 * The open door of our logo, with its light on the people in front. It is made from the ID of a
 * concert, so each concert always has the same one. Only decoration: a screen reader skips it.
 */
export function ConcertDrawing({
  seed,
  size = "card",
}: {
  seed: string;
  /** "banner" is wide, and has no round corners because it touches the sides of the page. */
  size?: "card" | "banner";
}) {
  const next = numbersFrom(seed);
  const look = looks[next() % looks.length]!;
  const left = 70 + (next() % 150);
  const width = 26 + (next() % 30);
  const top = 18 + (next() % 20);
  const spread = 40 + (next() % 70);
  const lean = (next() % 80) - 40;
  const right = left + width;
  return (
    <svg
      className={`${styles.drawing} ${styles[size]} ${styles[look]}`}
      viewBox={size === "banner" ? "-216 0 752 180" : "0 0 320 180"}
      // What doesn't fit is cut off at the top, so the people always stay.
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <rect className={styles.wall} x="-216" width="752" height="180" />
      <path
        className={styles.beam}
        d={`M${left} 112H${right}L${right + spread + lean} 180H${left - spread + lean}z`}
      />
      <rect
        className={styles.door}
        x={left}
        y={top}
        width={width}
        height={112 - top}
      />
      <g className={styles.people}>
        {(size === "banner" ? wideRow : row).map((index) => {
          const x = index * 27;
          return (
            <g key={index}>
              <circle
                cx={x + (next() % 12)}
                cy={150 + (next() % 10)}
                r={9 + (next() % 5)}
              />
              <rect
                x={x - 9 + (next() % 6)}
                y={162 + (next() % 6)}
                width="32"
                height="40"
                rx="12"
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

// The same text always gives the same row of numbers.
function numbersFrom(seed: string): () => number {
  let state = 0;
  for (const character of seed)
    state = (Math.imul(state, 31) + character.charCodeAt(0)) >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state >>> 16;
  };
}
