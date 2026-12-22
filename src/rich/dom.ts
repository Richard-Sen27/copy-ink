import { Fragment, isValidElement, type ReactNode } from 'react'
import { renderMarkdown } from './markdown.js'

const ATTRIBUTES: Readonly<Record<string, string>> = { className: 'class' }

function toDom(node: ReactNode, parent: Node): void {
  if (Array.isArray(node)) node.forEach((child) => toDom(child as ReactNode, parent))
  else if (typeof node === 'string' || typeof node === 'number') parent.appendChild(document.createTextNode(String(node)))
  else if (isValidElement<Record<string, unknown>>(node)) {
    const { children, ...props } = node.props
    if (node.type === Fragment) return toDom(children as ReactNode, parent)
    const element = document.createElement(node.type as string)
    for (const [name, value] of Object.entries(props)) {
      if (typeof value === 'string' || typeof value === 'number') element.setAttribute(ATTRIBUTES[name] ?? name, String(value))
    }
    toDom(children as ReactNode, element)
    parent.appendChild(element)
  }
}

/** What the site renders for this text, as nodes that belong to nobody. */
export function markdownNodes(source: string): Node[] {
  const box = document.createElement('div')
  toDom(renderMarkdown(source), box)
  return [...box.childNodes]
}
