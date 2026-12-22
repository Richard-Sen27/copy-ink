import { useEffect, useRef, useState } from 'react'
import type { ImageField } from '../../config/index.js'
import type { FieldValue } from '../../core/fields.js'
import { isImageNode, type ImageNode } from '../../core/images.js'
import { Button } from '../Button.js'
import { copy } from '../copy.js'
import { Field } from './Field.js'
import { IMAGE_ACCEPT, readRemote, readUpload } from './image-file.js'
import { TextInput } from './simple.js'
import type { InputProps } from './types.js'

function Shot({ url, alt, caption, old }: { url: string | null; alt: string; caption?: string; old?: boolean }): React.ReactNode {
  const [failed, setFailed] = useState<string | null>(null)

  return (
    <figure data-old={old ? '' : undefined}>
      <div className="ci-shot">
        {url === null || failed === url ? (
          copy.image.unavailable
        ) : (
          <img src={url} alt={alt} onError={() => setFailed(url)} />
        )}
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  )
}

export function ImageInput(props: InputProps<ImageField>): React.ReactNode {
  const { id, schema, context, value } = props
  const node = isImageNode(value) ? value : null
  const original = isImageNode(props.original) ? props.original : null
  const replaced = original !== null && node?.src !== original.src
  const disabled = props.disabled || props.locked

  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [uploaded, setUploaded] = useState<{ src: string; url: string } | null>(null)
  const picker = useRef<HTMLInputElement | null>(null)
  const choose = useRef<HTMLButtonElement | null>(null)

  // Reading a file takes a moment, in which the description may have changed or
  // a second file may have been picked. The last pick wins.
  const latest = useRef(props)
  latest.current = props
  const turn = useRef(0)
  useEffect(() => () => void (turn.current += 1), [])

  const commit = (next: Pick<ImageNode, 'src' | 'width' | 'height'>): void => {
    const current = isImageNode(latest.current.value) ? latest.current.value : null
    latest.current.onChange({
      ...(current as unknown as Record<string, FieldValue> | null),
      _type: 'image',
      alt: current?.alt ?? '',
      src: next.src,
      width: next.width ?? null,
      height: next.height ?? null,
    })
  }

  const run = async <T,>(
    work: Promise<{ ok: true; value: T } | { ok: false; problem: string }>,
    use: (value: T) => void,
  ): Promise<void> => {
    const mine = (turn.current += 1)
    setBusy(true)
    setProblem(null)

    const outcome = await work
    if (mine !== turn.current) return

    setBusy(false)
    if (outcome.ok) use(outcome.value)
    else setProblem(outcome.problem)
  }

  const take = (files: FileList | null | undefined): void => {
    const file = files?.[0]
    if (!file || disabled) return

    void run(readUpload(file, context.maxUploadBytes), (upload) => {
      setUploaded({ src: upload.filename, url: upload.dataUrl })
      latest.current.context.onUpload(upload)
      commit({ src: upload.filename, width: upload.width, height: upload.height })
    })
  }

  const applyAddress = (): void => {
    void run(readRemote(address ?? '', context.allowedHosts), (remote) => {
      setAddress(null)
      commit(remote)
      choose.current?.focus()
    })
  }

  const urlOf = (src: string): string | null => (uploaded?.src === src ? uploaded.url : context.imageUrl(src))
  const error = problem ?? props.error

  return (
    <Field {...props} as="group" description={schema.description} required={schema.required} error={error}>
      <div
        className="ci-image"
        onPaste={(event) => {
          if (event.clipboardData.files.length === 0) return
          event.preventDefault()
          take(event.clipboardData.files)
        }}
      >
        {node || replaced ? (
          <div className="ci-image-shots">
            {replaced ? (
              <Shot url={urlOf(original.src)} alt={original.alt ?? ''} caption={copy.image.current} old />
            ) : null}
            {node ? (
              <Shot url={urlOf(node.src)} alt={node.alt ?? ''} caption={replaced ? copy.image.next : undefined} />
            ) : null}
          </div>
        ) : null}

        {disabled ? null : (
          <div
            className="ci-drop"
            data-empty={node ? undefined : ''}
            data-over={over ? '' : undefined}
            data-invalid={error ? '' : undefined}
            onDragOver={(event) => {
              if (![...event.dataTransfer.types].includes('Files')) return
              event.preventDefault()
              setOver(true)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
            }}
            onDrop={(event) => {
              event.preventDefault()
              setOver(false)
              take(event.dataTransfer.files)
            }}
          >
            <input
              ref={picker}
              type="file"
              accept={IMAGE_ACCEPT}
              hidden
              onChange={(event) => {
                take(event.target.files)
                // Picking the same file again has to count as a change.
                event.target.value = ''
              }}
            />
            <Button
              ref={choose}
              id={id}
              icon="upload"
              busy={busy}
              autoFocus={props.autoFocus}
              aria-describedby={error ? `${id}-error` : undefined}
              onClick={() => picker.current?.click()}
            >
              {busy ? copy.image.reading : node ? copy.image.replace : copy.image.choose}
            </Button>
            <p className="ci-drop-hint">{copy.image.dropHint}</p>
          </div>
        )}

        {address !== null ? (
          <div className="ci-inline">
            <div className="ci-field">
              <label className="ci-field-label" htmlFor={`${id}-address`}>
                {copy.image.address}
              </label>
              <input
                id={`${id}-address`}
                className="ci-input"
                type="url"
                placeholder="https://"
                value={address}
                autoFocus
                aria-invalid={problem ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                onChange={(event) => setAddress(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  applyAddress()
                }}
              />
            </div>
            <Button busy={busy} onClick={applyAddress}>
              {copy.image.applyAddress}
            </Button>
          </div>
        ) : null}

        {node ? (
          <TextInput
            id={`${id}-alt`}
            label={copy.image.description}
            schema={{ type: 'text', description: copy.image.descriptionHint }}
            value={node.alt ?? ''}
            disabled={disabled}
            context={context}
            onSubmit={props.onSubmit}
            onChange={(alt) => props.onChange({ ...(node as unknown as Record<string, FieldValue>), alt })}
          />
        ) : null}

        {disabled ? null : (
          <div className="ci-link-actions">
            {context.allowedHosts.length > 0 && address === null ? (
              <Button size="sm" variant="ghost" icon="link" onClick={() => setAddress('')}>
                {copy.image.useAddress}
              </Button>
            ) : null}
            {replaced ? (
              <Button
                size="sm"
                variant="ghost"
                icon="undo"
                onClick={() => {
                  setProblem(null)
                  props.onChange(original as unknown as FieldValue)
                  choose.current?.focus()
                }}
              >
                {copy.image.keepCurrent}
              </Button>
            ) : null}
            {node ? (
              <Button
                size="sm"
                variant="ghost"
                icon="trash"
                onClick={() => {
                  setProblem(null)
                  props.onChange(null)
                  choose.current?.focus()
                }}
              >
                {copy.image.remove}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </Field>
  )
}
