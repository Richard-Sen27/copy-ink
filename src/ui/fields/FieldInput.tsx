import type { FieldInputProps } from './types.js'
import { ImageInput } from './ImageInput.js'
import { ListInput } from './ListInput.js'
import { RichTextInput } from './RichTextInput.js'
import { BooleanInput, DateInput, NumberInput, SelectInput, TextInput } from './simple.js'

/**
 * One editable field of any type, label and messages included. It holds no
 * content of its own and fetches nothing, so the page popover, the item form
 * and the studio all get exactly the same behaviour.
 */
export function FieldInput({ schema, ...props }: FieldInputProps): React.ReactNode {
  switch (schema.type) {
    case 'text':
      return <TextInput {...props} schema={schema} />
    case 'richtext':
      return <RichTextInput {...props} schema={schema} />
    case 'number':
      return <NumberInput {...props} schema={schema} />
    case 'boolean':
      return <BooleanInput {...props} schema={schema} />
    case 'date':
      return <DateInput {...props} schema={schema} />
    case 'select':
      return <SelectInput {...props} schema={schema} />
    case 'image':
      return <ImageInput {...props} schema={schema} />
    case 'list':
      return <ListInput {...props} schema={schema} />
  }
}
