import "./globals.css";
import WalletProviders from "../components/WalletProviders";
import RoomsBar from "../components/RoomsBar";

// One wallet connection for the whole site: the providers live
// here, in the root layout, so the connection made from the
// header is the same connection every page, card and trade panel
// reads. Connect once and the whole site knows.

export const metadata = {
  metadataBase: new URL("https://viewmintapp.vercel.app"),
  title: "ViewMint",
  description: "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
  openGraph: {
    title: "ViewMint",
    description: "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
    images: ["/og-share.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ViewMint",
    description: "ViewMint gives YouTube channels a price tag. Buy a channel's coin when you believe it will grow. Every trade pays the creator. Built on Solana.",
    images: ["/og-share.png"],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <RoomsBar />
        <WalletProviders>{children}</WalletProviders>
        {/* No floating signup ask lives here any more: the
            automatic alerts prompt was retired for good in
            redesign Wave 2 (Dec 3, 2026; Plan v2, Ruling 5).
            The ask lives in exactly one designed place — the
            homepage's in flow alerts strip — and the header
            bell links to it. Nothing interrupts any page. */}
      </body>
    </html>
  );
}
