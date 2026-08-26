import type { ReactNode } from 'react'
import { CopyInkScripts } from 'copy-ink/server'
import '../copy-ink.setup'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <CopyInkScripts />
      </body>
    </html>
  )
}
