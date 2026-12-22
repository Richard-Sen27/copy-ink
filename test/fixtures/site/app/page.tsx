import { Copy } from 'copy-ink'
import { Shared } from './shared'

// The language and scope are named, so the page prerenders — which is what the smoke check asserts on.
export default function HomePage() {
  return (
    <Copy.Page scope="" locale="en">
      <h1><Copy field="heroTitle" /></h1>
      <ul>
        <Copy.Each field="links">
          {(link) => {
            // @ts-expect-error proves the entry is typed: without it `label` is `any`.
            const label: number = link.label
            return <li>{label} <Copy.Image node={link.icon} /></li>
          }}
        </Copy.Each>
      </ul>
      <Shared />
    </Copy.Page>
  )
}
