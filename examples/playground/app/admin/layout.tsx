import type { ReactNode } from 'react'
import '../../copy-ink.setup'

export const metadata = { title: 'Edit Wattgrund', robots: { index: false }, icons: '/favicon.svg' }

// A root layout of its own: the site's header and footer have no business here.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  )
}
