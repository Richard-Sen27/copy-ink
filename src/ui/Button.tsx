import type { ComponentPropsWithRef } from 'react'
import { Icon, type IconName } from './icons.js'

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  icon?: IconName
  /** Shows progress and ignores clicks, but keeps focus where it is. */
  busy?: boolean
}

export function Button(props: ButtonProps): React.ReactNode {
  const { variant = 'secondary', size = 'md', icon, busy = false, children, onClick, ...rest } = props
  // `disabled` would drop focus to the page the moment work starts.
  const inert = busy || rest['aria-disabled'] === true || rest['aria-disabled'] === 'true'

  return (
    <button
      type="button"
      {...rest}
      className={rest.className ? `ci-btn ${rest.className}` : 'ci-btn'}
      data-variant={variant}
      data-size={size}
      aria-busy={busy || undefined}
      aria-disabled={inert || undefined}
      onClick={inert ? (event) => event.preventDefault() : onClick}
    >
      {busy ? <span className="ci-spinner" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  )
}

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'icon' | 'aria-label'> {
  icon: IconName
  /** The accessible name, and the tooltip unless `title` says otherwise. */
  label: string
}

export function IconButton({ icon, label, variant = 'ghost', ...rest }: IconButtonProps): React.ReactNode {
  return <Button title={label} {...rest} variant={variant} icon={icon} aria-label={label} data-icon-only="" />
}
