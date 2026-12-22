import { useRef, useState } from 'react'
import { Button, IconButton } from '../../Button.js'
import { copy } from '../../copy.js'
import { useFocusScope } from '../../focus.js'
import { describedBy } from '../Field.js'
import { normaliseAddress } from '../markdown-commands.js'

export interface LinkFormProps {
  id: string
  target: { readonly text: string; readonly href: string; readonly existing: boolean }
  onApply: (text: string, href: string) => void
  onRemove: () => void
  onCancel: () => void
}

export function LinkForm({ id, target, onApply, onRemove, onCancel }: LinkFormProps): React.ReactNode {
  const [text, setText] = useState(target.text)
  const [href, setHref] = useState(target.href)
  const [problem, setProblem] = useState(false)

  // Escape closes this, not the dialog around it and everything written there.
  const ref = useRef<HTMLDivElement | null>(null)
  useFocusScope(ref, { active: true, trap: false, onEscape: onCancel })

  const apply = (): void => {
    const address = normaliseAddress(href)
    if (address === null) setProblem(true)
    else onApply(text, address)
  }

  return (
    <div
      ref={ref}
      className="ci-link-form"
      role="group"
      aria-label={copy.rich.link}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || (event.target as Element).tagName !== 'INPUT') return
        event.preventDefault()
        apply()
      }}
    >
      <div className="ci-field">
        <label className="ci-field-label" htmlFor={`${id}-link-text`}>
          {copy.rich.linkText}
        </label>
        <input
          id={`${id}-link-text`}
          className="ci-input"
          value={text}
          autoFocus={target.text === ''}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="ci-field">
        <label className="ci-field-label" htmlFor={`${id}-link-href`}>
          {copy.rich.linkAddress}
        </label>
        <input
          id={`${id}-link-href`}
          className="ci-input"
          inputMode="url"
          autoCapitalize="none"
          value={href}
          autoFocus={target.text !== ''}
          {...describedBy(`${id}-link`, { error: problem })}
          onChange={(event) => {
            setHref(event.target.value)
            setProblem(false)
          }}
        />
      </div>
      <div className="ci-link-actions">
        <Button variant="primary" onClick={apply}>
          {copy.rich.applyLink}
        </Button>
        {target.existing ? (
          <IconButton icon="trash" label={copy.rich.removeLink} onClick={onRemove} />
        ) : null}
        <IconButton icon="close" label={copy.cancel} onClick={onCancel} />
      </div>
      {problem ? (
        <p className="ci-field-error" id={`${id}-link-error`} role="alert">
          {copy.rich.badLink}
        </p>
      ) : null}
    </div>
  )
}
