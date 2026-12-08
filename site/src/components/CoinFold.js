"use client";

// One fold, built once for the coin surfaces (Transformation
// Spec, Part 1): a 56px header button carrying the block's
// name at Card title size and one honest summary line, a body
// that opens under it. A native details element, so the head
// is a real button-shaped target and its state is announced.
// Used below the coin panels only: money ground itself never
// folds (Spec 2.7).

export default function CoinFold({ name, summary, children }) {
  return (
    <details className="vm-fold">
      <summary className="vm-fold-head">
        <span className="vm-cardtitle fold-name">{name}</span>
        <span className="vm-small fold-summary">{summary}</span>
      </summary>
      <div className="vm-fold-body">{children}</div>
    </details>
  );
}
