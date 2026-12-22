import { Copy } from 'copy-ink'

// Scoped, so the page prerenders — which is what the smoke check asserts on.
export default function HomePage() {
  return (
    <main>
      <h1><Copy field="heroTitle" scope="" /></h1>
      <ul>
        <Copy.Each field="links" scope="">
          {(link) => {
            // @ts-expect-error proves the entry is typed: without it `label` is `any`.
            const label: number = link.label
            return <li>{label} <Copy.Image node={link.icon} /></li>
          }}
        </Copy.Each>
      </ul>
    </main>
  )
}
