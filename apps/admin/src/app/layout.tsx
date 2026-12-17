import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { APP_NAME } from '@brightxstain/shared';
import { StoreHydrator, themeScript } from '@/components/shell/store-hydrator';
import { env } from '@/env';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_ADMIN_URL),
  title: {
    default: `${APP_NAME} Admin`,
    template: `%s | ${APP_NAME} Admin`,
  },
  description: `${APP_NAME} commerce admin.`,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en-IN"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-bg text-fg min-h-full">
        <StoreHydrator />
        {children}
      </body>
    </html>
  );
}
