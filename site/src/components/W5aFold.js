"use client";

// Wave 5A fold (Transformation Spec Part 1, spec 2.10-2.12):
// a 56px header carrying the block's name at Card title size and
// one honest summary line at Small, body opening under it. A
// native details element, so the head is a real tappable target
// and its state is announced. Styles live in leap-w5a.css (.w5a).

export default function W5aFold({ name, summary, children }) {
  return (
    <details className="w5a-fold">
      <summary className="w5a-fold-head">
        <span className="w5a-fold-text">
          <span className="vm-cardtitle w5a-fold-name">{name}</span>
          {summary && <span className="vm-small w5a-fold-summary">{summary}</span>}
        </span>
        <span className="w5a-fold-chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="w5a-fold-body">{children}</div>
    </details>
  );
}
