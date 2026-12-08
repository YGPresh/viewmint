// One fold for the Wave 5B surfaces (homepage, Rooms),
// built on the house fold pattern (Transformation Spec,
// Part 1): a 56px header carrying the block's name at Card
// title size and one honest summary line at Small, a body
// that opens under it over the doctrine settle. A native
// details element, so the head is a real tappable target
// and its state is announced, and the component renders on
// the server — no client state stands between a visitor
// and the fold. Styles live in leap-w5b.css under .w5b-fold.

export default function W5bFold({ name, summary, children, className = "" }) {
  return (
    <details className={`w5b-fold${className ? ` ${className}` : ""}`}>
      <summary className="w5b-fold-head">
        <span className="w5b-fold-text">
          <span className="vm-cardtitle w5b-fold-name">{name}</span>
          {summary && (
            <span className="vm-small w5b-fold-summary">{summary}</span>
          )}
        </span>
        <span className="w5b-fold-chevron" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="w5b-fold-body">{children}</div>
    </details>
  );
}
