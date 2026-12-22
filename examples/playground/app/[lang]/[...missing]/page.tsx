import { notFound } from 'next/navigation'

// Next only shows a not-found page inside a layout when a route asks for it.
export default function MissingPage() {
  notFound()
}
