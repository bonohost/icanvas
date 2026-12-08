import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Simulador 3D de Caneca & Latte Art',
  description:
    'Personalize canecas em 3D em tempo real com arte no café, estampas externas e acabamento cerâmico em WebGL.',
  alternates: {
    canonical: '/mug-coffee',
  },
};

export default function MugCoffeeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
