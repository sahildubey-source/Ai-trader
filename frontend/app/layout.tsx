import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AI Trading — Paper Trading Platform',
  description: 'AI-powered crypto paper trading with live Binance price feeds and intelligent strategy signals.',
  keywords: ['crypto', 'trading', 'AI', 'paper trading', 'Bitcoin', 'Ethereum'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} font-sans bg-[#0b0e14] text-gray-100 antialiased`}>
        {children}
      </body>
    </html>
  );
}
