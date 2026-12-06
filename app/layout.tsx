import type { Metadata } from "next";
import "./globals.css";
import "./stage-title.css";

export const metadata: Metadata = {
  title: "Lucky Pony 3D: Free Horse Race Lucky Draw for Events",
  description:
    "A free 3D horse-racing lucky draw for parties, team events and giveaways. Add names and photos, draw the riders and let the race pick the winners. Runs in your browser, nothing is uploaded.",
  keywords: [
    "lucky draw",
    "horse race lucky draw",
    "raffle picker",
    "random name picker",
    "event games",
    "party game",
    "annual dinner lucky draw",
  ],
  openGraph: {
    title: "Lucky Pony 3D: Free Horse Race Lucky Draw",
    description:
      "Turn your lucky draw into a 3D horse race. Free, in the browser, with your own names, photos and logo.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/* Display face for the game title; falls back to Impact offline. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin=""
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Luckiest+Guy&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
