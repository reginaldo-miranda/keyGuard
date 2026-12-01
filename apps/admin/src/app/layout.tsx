import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KeyGuard — Painel de Licenças',
  description: 'Gerenciamento centralizado de licenças multi-produto',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
