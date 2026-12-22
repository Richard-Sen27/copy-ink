// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button, ConfirmDialog, describeProblem, Dialog, Menu, mountUi, UiRoot, useToast } from '../../src/ui/index.js'

afterEach(cleanup)

function Dialogs({ onDelete = () => {} }: { onDelete?: () => void }): React.ReactNode {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>Edit</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Edit post" footer={<Button>Save</Button>}>
        <input aria-label="Title" />
        <Button onClick={() => setAsking(true)}>Delete</Button>
      </Dialog>
      <ConfirmDialog
        open={asking}
        danger
        title="Delete this post?"
        message="You can undo this until you publish."
        confirmLabel="Delete post"
        onCancel={() => setAsking(false)}
        onConfirm={onDelete}
      />
    </>
  )
}

describe('dialog focus', () => {
  it('moves in, stays in, and returns', async () => {
    const user = userEvent.setup()
    render(<Dialogs />, { wrapper: UiRoot })
    const opener = screen.getByRole('button', { name: 'Edit' })
    await user.click(opener)

    expect(document.activeElement).toBe(screen.getByLabelText('Title'))

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('closes one layer at a time, and does not start on the destructive button', async () => {
    const user = userEvent.setup()
    render(<Dialogs />, { wrapper: UiRoot })
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    const question = screen.getByRole('alertdialog', { name: 'Delete this post?' })
    expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Cancel' }))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete' }))
  })
})

describe('menu', () => {
  it('is worked by arrow keys and hands focus back', async () => {
    const user = userEvent.setup()
    const remove = vi.fn()
    render(<Menu label="More" items={[{ label: 'Duplicate' }, { label: 'Remove', onSelect: remove }]} />, { wrapper: UiRoot })

    const button = screen.getByRole('button', { name: 'More' })
    button.focus()
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Remove' }))
    await user.keyboard('{Enter}')

    expect(remove).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(button)
  })
})

describe('toasts', () => {
  function Trigger({ onUndo }: { onUndo: () => void }): React.ReactNode {
    const toast = useToast()
    return <Button onClick={() => toast.show({ message: 'Deleted', action: { label: 'Undo', onSelect: onUndo } })}>Go</Button>
  }

  it('announces through a region that was there before, and offers undo', async () => {
    const undo = vi.fn()
    const user = userEvent.setup()
    render(<Trigger onUndo={undo} />, { wrapper: UiRoot })
    const live = screen.getByRole('status')

    await user.click(screen.getByRole('button', { name: 'Go' }))
    await vi.waitFor(() => expect(live.textContent).toBe('Deleted'))

    await user.tab()
    await user.keyboard('{Enter}')
    expect(undo).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Go' }))
  })
})

describe('mountUi', () => {
  it('renders into a shadow root once, and keeps typing from the page’s shortcuts', async () => {
    const shortcut = vi.fn()
    document.addEventListener('keydown', shortcut)
    const ui = mountUi({ id: 'kit', layout: 'overlay' })!
    await act(async () => ui.render(<input aria-label="Name" />))

    expect(document.querySelector('input')).toBeNull()
    expect(mountUi({ id: 'kit', layout: 'overlay' })).toBeNull()

    ui.shadow.querySelector('input')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: '/', bubbles: true, composed: true }),
    )
    expect(shortcut).not.toHaveBeenCalled()

    await act(async () => ui.unmount())
    expect(document.getElementById('kit')).toBeNull()
    document.removeEventListener('keydown', shortcut)
  })
})

describe('describeProblem', () => {
  it('says what to do, and never repeats the server', () => {
    expect(describeProblem({ status: 401 }).action).toBe('sign-in')
    expect(describeProblem(new TypeError('Failed to fetch')).title).toBe('No connection')
    expect(describeProblem({ ok: false, code: 'STALE_BASE' }).action).toBe('review')
    expect(describeProblem({ code: 'NOT_AUTHORISED', status: 403 }).action).toBeNull()
    expect(describeProblem(new Error('ENOENT: content/_index.yml')).message).not.toContain('ENOENT')
  })
})
