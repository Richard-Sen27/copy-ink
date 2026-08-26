import { Copy } from 'copy-ink'

// Scoped, so the page prerenders — which is what the smoke check asserts on.
export default function HomePage() {
  return (
    <main>
      <h1><Copy field="heroTitle" scope="" /></h1>
    </main>
  )
}
