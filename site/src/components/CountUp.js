"use client";

// A measured figure, shown as it stands. The number on the page
// is the real value from the first paint: no count up replay, so
// what a visitor reads, screenshots or shares is the figure
// itself, never a frame from an animation on its way there. A
// missing value reads as Measuring and waits for the engine.

export default function CountUp({ value }) {
  if (value === null || value === undefined) return <>Measuring</>;
  return <>{value.toLocaleString("en-US")}</>;
}
