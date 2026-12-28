import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display, Sora } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  display: "swap",
});

/* Sora — typographie premium de l'écran de veille tablette (v42) :
   titres 700-800, corps 400-500, chiffres d'horloge/température 300. */
const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Maellis — L'Assistant Intelligent",
  description: "Conciergerie IA pour particuliers. Sécurité, voix, QR codes, suggestions contextuelles et bien plus.",
  keywords: ["maellis", "assistant intelligent", "conciergerie IA", "smart home", "domotique"],
  authors: [{ name: "Maellis" }],
  icons: {
    icon: "/logo.svg",
    apple: "/icon-192.png",
  },
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#d4a853",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className={`${inter.variable} ${playfair.variable} ${sora.variable} font-sans antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
