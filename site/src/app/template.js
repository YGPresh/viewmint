"use client";

// One fast, quiet page transition for the whole site: each new page
// settles in over a fraction of a second. It carries no content and
// no data, it only softens the cut between pages. The reduced motion
// rules in the stylesheet turn it off completely for visitors who
// ask for that.

export default function Template({ children }) {
  return <div className="page-in">{children}</div>;
}
