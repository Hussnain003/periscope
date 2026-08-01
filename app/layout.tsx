import type { Metadata } from 'next'
import { Fraunces, Geist, Geist_Mono } from 'next/font/google'
import './globals.css'

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })
// The editorial voice: a warm serif for the wordmark and the headlines the agent
// pulls off competitors' pages, so quoted copy reads as copy.
const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'], axes: ['SOFT', 'WONK'] })

export const metadata: Metadata = {
  title: 'Periscope — competitor teardowns, with receipts',
  description:
    'Point it at a competitor. It opens their live marketing site, quotes their positioning, pricing and proof, and hands you the gaps to attack.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  )
}
