// Wave 5A instruction card sets (Transformation Spec Part 3.1):
// a step number in a 32px seed circle, the line at Card title,
// one support line at Small, on --tint-quiet, radius 20px.
// `stack` stacks upright (Claim's checklist); the default is the
// sideways rail with the next card peeking 24px (spec 3.1).

export default function W5aCards({ cards, stack = false, label }) {
  return (
    <div
      className={stack ? "w5a-cards w5a-cards-stack" : "w5a-cards w5a-cards-rail"}
      role="list"
      aria-label={label}
    >
      {cards.map((c, i) => (
        <article className="w5a-card" role="listitem" key={c.line}>
          <span className="w5a-card-num" aria-hidden="true">{i + 1}</span>
          <h3 className="vm-cardtitle w5a-card-line">{c.line}</h3>
          <p className="vm-small w5a-card-support">{c.support}</p>
        </article>
      ))}
    </div>
  );
}
