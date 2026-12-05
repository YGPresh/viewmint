import { intakeMode } from "../../../lib/intakeStore";

// Always answered live: the recording state depends on the
// server's environment at request time, never at build time.
export const dynamic = "force-dynamic";

// Tells the submit and claim pages whether recording is switched
// on, so the pages can say so plainly before a visitor fills a form.
export async function GET() {
  const mode = intakeMode();
  return Response.json({ open: mode !== "none", mode });
}
