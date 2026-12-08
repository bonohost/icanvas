import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Planner 3D & Planta Baixa Interativa',
  description:
    'Crie plantas baixas 2D/3D, personalize múltiplos pisos, portas, janelas, iluminação PBR e gere tours virtuais 360° em 4K.',
  alternates: {
    canonical: '/studio',
  },
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
