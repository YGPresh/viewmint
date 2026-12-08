import { notFound, redirect } from "next/navigation";
import predictData from "../../../../data/predict.json";

// The market share route (Dec 7, 2026, item 14, the
// founder's override): a shared market link must carry the
// market itself. This route exists so the link
// /predict/m/<id> wears the market's own share picture (the
// opengraph-image beside this file) and its own title, then
// lands the visitor on the market's own view. The market
// itself never lives here; the board is its one home.

function findMarket(id) {
  return (predictData.markets || []).find((m) => m.id === id) || null;
}

function shortQuestion(m) {
  const by = (m.deadlineText || "").replace(/, \d{4}$/, "");
  if (m.kind === "headtohead") return `Which video gains more views by ${by}?`;
  if (m.kind === "basket" && m.threshold !== null && m.threshold !== undefined)
    return `Will these videos reach ${Number(m.threshold).toLocaleString("en-US")} combined views by ${by}?`;
  if (m.kind === "video" && m.threshold !== null && m.threshold !== undefined)
    return `Will this video reach ${Number(m.threshold).toLocaleString("en-US")} views by ${by}?`;
  return m.question;
}

export function generateMetadata({ params }) {
  const m = findMarket(params.id);
  if (!m) return { title: "ViewMint Predict" };
  const title = `${shortQuestion(m)} · ViewMint Predict`;
  const description =
    "A live prediction market on ViewMint. People set the price; the real view count decides who wins. Trades with test money on the test network.";
  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function MarketSharePage({ params }) {
  const m = findMarket(params.id);
  if (!m) notFound();
  redirect(`/predict#market-${m.id}`);
}
