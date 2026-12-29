import styles from "./concert-drawing.module.css";

/**
 * Simple shapes made from the ID of a concert, so each concert always has the same drawing.
 * Only decoration: a screen reader skips it.
 */
export function ConcertDrawing({ seed }: { seed: string }) {
  const next = numbersFrom(seed);
  const colours = [styles.action, styles.quiet, styles.line];
  return (
    <svg
      className={styles.drawing}
      viewBox="0 0 320 120"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: 6 }, (_, index) => {
        const colour = colours[index % colours.length];
        const x = 20 + (next() % 280);
        const size = 16 + (next() % 44);
        return next() % 2 ? (
          <circle
            key={index}
            className={colour}
            cx={x}
            cy={20 + (next() % 80)}
            r={size}
          />
        ) : (
          <rect
            key={index}
            className={colour}
            x={x - size / 2}
            y={120 - size * 2}
            width={size}
            height={size * 2}
          />
        );
      })}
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
