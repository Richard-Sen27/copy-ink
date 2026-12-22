import { Copy } from 'copy-ink'
import { getCopy } from 'copy-ink/server'

// Told neither the language nor anything about the page around it.
export async function Shared() {
  const site = await getCopy({ scope: '_global' })
  return <footer title={site.get('company')}><Copy field="company" scope="_global" /></footer>
}
