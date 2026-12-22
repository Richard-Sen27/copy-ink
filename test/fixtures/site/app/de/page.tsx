import { Copy } from 'copy-ink'
import { Shared } from '../shared'

export default function GermanPage() {
  return (
    <Copy.Page scope="" locale="de">
      <h1><Copy field="heroTitle" /></h1>
      <Shared />
    </Copy.Page>
  )
}
