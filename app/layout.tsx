import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from 'next/font/google';
import Scene from "./components/canvas/Scene";
import Header from "./components/ui/Header";
import "./globals.css";

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://icanvas.com.br";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "iCanvas - Visualização 3D de Próxima Geração",
    template: "%s | iCanvas",
  },
  description: "Simuladores interativos WebGL para canecas, móveis, planner 3D de ambientes e tours virtuais 360°.",
  keywords: [
    "iCanvas",
    "WebGL 3D",
    "Planner 3D",
    "Planta Baixa 3D",
    "Tour Virtual 360",
    "Simulador 3D",
    "Configurador de Móveis",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: SITE_URL,
    siteName: "iCanvas",
    title: "iCanvas - Visualização 3D de Próxima Geração",
    description: "Simuladores interativos WebGL para canecas, móveis, planner 3D de ambientes e tours virtuais 360°.",
  },
  twitter: {
    card: "summary_large_image",
    title: "iCanvas - Visualização 3D de Próxima Geração",
    description: "Simuladores interativos WebGL para canecas, móveis, planner 3D de ambientes e tours virtuais 360°.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-br" className={`dark ${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "iCanvas",
              applicationCategory: "DesignApplication",
              operatingSystem: "Web",
              url: SITE_URL,
              description:
                "Simuladores interativos WebGL para canecas, móveis, planner 3D de ambientes e tours virtuais 360°.",
            }),
          }}
        />
      </head>
      <body>
        <Header />
        {/* O conteúdo da página (children) é renderizado aqui */}
        {children}

        {/* O Canvas 3D é gerenciado por um Client Component para evitar erros */}
        <Scene />
      </body>
    </html>
  );
}
