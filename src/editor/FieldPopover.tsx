import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FieldSchema, SelectOption } from '../config/index.js'
import type { Anchor } from './anchors.js'
import { popoverPosition } from './position.js'
import { readImageFile, validateRemoteUrl, validateUpload, type UploadedImage } from './upload.js'

export interface ImageEdit {
  readonly alt: string
  readonly remoteUrl: string | null
  readonly upload: UploadedImage | null
}

export interface FieldPopoverProps {
  anchor: Anchor
  schema: FieldSchema | null
  label: string
  initialValue: string
  initialAlt: string
  allowedHosts: readonly string[]
  maxUploadBytes: number
  onSaveText: (value: string) => void
  onSaveImage: (edit: ImageEdit) => void
  onClose: () => void
}

function optionsOf(schema: FieldSchema | null): SelectOption[] {
  if (!schema || schema.type !== 'select') return []
  return schema.options.map((option) =>
    typeof option === 'string' ? { label: option, value: option } : option,
  )
}

/**
 * v1 edits through a click-to-open popover rather than `contenteditable`,
 * which fights paste-with-styles, IME input, mobile keyboards and React's
 * controlled inputs. This gives most of the perceived magic for a fraction of
 * the bugs.
 */
export function FieldPopover(props: FieldPopoverProps): React.ReactNode {
  const { anchor, schema, label } = props

  const ref = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const [value, setValue] = useState(props.initialValue)
  const [alt, setAlt] = useState(props.initialAlt)
  const [remoteUrl, setRemoteUrl] = useState('')
  const [upload, setUpload] = useState<UploadedImage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return

    const rect = anchor.element.getBoundingClientRect()
    setPosition(
      popoverPosition(
        { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        { width: window.innerWidth, height: window.innerHeight },
        { width: element.offsetWidth || 420, height: element.offsetHeight || 180 },
      ),
    )
  }, [anchor])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        props.onClose()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [props])

  const isImage = anchor.kind === 'image'
  const isRich = anchor.kind === 'rich'
  const selectOptions = optionsOf(schema)

  const submit = (): void => {
    setError(null)

    if (!isImage) {
      props.onSaveText(value)
      return
    }

    if (remoteUrl.trim() !== '') {
      const problem = validateRemoteUrl(remoteUrl, props.allowedHosts)
      if (problem) {
        setError(problem)
        return
      }
      props.onSaveImage({ alt, remoteUrl: remoteUrl.trim(), upload: null })
      return
    }

    props.onSaveImage({ alt, remoteUrl: null, upload })
  }

  const onFile = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setError(null)

    const problem = validateUpload(file, { maxUploadBytes: props.maxUploadBytes })
    if (problem) {
      setError(problem)
      return
    }

    try {
      setUpload(await readImageFile(file))
      setRemoteUrl('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That image could not be read.')
    }
  }

  return (
    <div
      ref={ref}
      className="ci-popover"
      role="dialog"
      aria-label={`Edit ${label}`}
      style={position ? { top: position.top, left: position.left } : { visibility: 'hidden' }}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="ci-popover-head">
        <span className="ci-label">{label}</span>
        <span className="ci-meta">
          {anchor.locale} · {anchor.scope === '' ? '/' : anchor.scope}
        </span>
      </div>

      {anchor.locked ? (
        <p className="ci-note">
          This field is locked by your developer and cannot be edited here.
        </p>
      ) : null}

      {!isImage && selectOptions.length > 0 ? (
        <select
          className="ci-select"
          aria-label={label}
          value={value}
          disabled={anchor.locked}
          onChange={(event) => setValue(event.target.value)}
        >
          {selectOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : null}

      {!isImage && selectOptions.length === 0 && isRich ? (
        <textarea
          className="ci-textarea"
          aria-label={label}
          value={value}
          disabled={anchor.locked}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
        />
      ) : null}

      {!isImage && selectOptions.length === 0 && !isRich ? (
        <input
          className="ci-input"
          aria-label={label}
          type={schema?.type === 'number' ? 'number' : schema?.type === 'date' ? 'date' : 'text'}
          value={value}
          disabled={anchor.locked}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit()
          }}
        />
      ) : null}

      {isRich ? <p className="ci-note">Markdown: **bold**, *italic*, [link](url), - list, # heading</p> : null}

      {isImage ? (
        <>
          <input
            className="ci-input"
            type="file"
            aria-label="Upload an image"
            accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
            disabled={anchor.locked}
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
          <input
            className="ci-input"
            type="url"
            aria-label="Or paste an image URL"
            placeholder="Or paste an image URL"
            value={remoteUrl}
            disabled={anchor.locked}
            onChange={(event) => setRemoteUrl(event.target.value)}
          />
          <input
            className="ci-input"
            type="text"
            aria-label="Alt text"
            placeholder="Alt text"
            value={alt}
            disabled={anchor.locked}
            onChange={(event) => setAlt(event.target.value)}
          />
          {upload ? (
            <p className="ci-note">
              {upload.filename} · {upload.width}×{upload.height}
            </p>
          ) : null}
          {anchor.locale !== '' ? (
            <p className="ci-note">
              Uploading here overrides the image for {anchor.locale} only.
            </p>
          ) : null}
        </>
      ) : null}

      {error ? (
        <p className="ci-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="ci-actions">
        <button type="button" className="ci-btn" onClick={props.onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="ci-btn ci-btn-primary"
          disabled={anchor.locked}
          onClick={submit}
        >
          Done
        </button>
      </div>
    </div>
  )
}
