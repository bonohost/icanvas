import type { Metadata } from 'next';
import FlappyGame from './FlappyGame';

export const metadata: Metadata = {
  title: 'Flappy Bird - iCanvas',
  description: 'Jogo Flappy Bird em TypeScript',
};

export default function FlappyPage() {
  return <FlappyGame />;
}
