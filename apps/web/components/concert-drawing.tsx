import styles from "./concert-drawing.module.css";

const looks = ["petrol", "stage", "light", "night"] as const;

/**
 * The open door of our logo, with its light on the people in front. It is made from the ID of a
 * concert, so each concert always has the same one. Only decoration: a screen reader skips it.
 */
export function ConcertDrawing({
  seed,
  size = "card",
}: {
  seed: string;
  /** "banner" has no round corners, because it touches the sides of the page. */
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
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <rect className={styles.wall} width="320" height="180" />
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
        {Array.from({ length: 13 }, (_, index) => {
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
