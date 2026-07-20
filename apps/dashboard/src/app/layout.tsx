import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stepwise",
  description:
    "You run the worker; we remember every step. Code-first durable TypeScript workflows.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
