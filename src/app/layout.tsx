import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tank Finds India | Shark Tank India Product Directory",
  description:
    "An independent searchable directory of products and brands featured on Shark Tank India, including pitch details, deal status, funding, and buy links.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
