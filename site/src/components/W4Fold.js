"use client";

// One fold for the Wave 4 surfaces (channel, format), built on
// the same pattern as CoinFold (Transformation Spec, Part 1):
// a 56px header carrying the block's name at Card title size
// and one honest summary line at Small, a body that opens
// under it over the doctrine settle. A native details element,
// so the head is a real tappable target and its state is
// announced. Styles live in leap-w4.css under .w4.

export default function W4Fold({ name, summary, children }) {
  return (
    <details className="w4-fold">
      <summary className="w4-fold-head">
        <span className="w4-fold-text">
          <span className="vm-cardtitle w4-fold-name">{name}</span>
          {summary && <span className="vm-small w4-fold-summary">{summary}</span>}
        </span>
        <span className="w4-fold-chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="w4-fold-body">{children}</div>
    </details>
  );
}
