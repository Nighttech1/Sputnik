import { useRef, type ChangeEvent } from 'react'
import './image-replace-btn.css'

type Props = {
  onReplace: (dataUrl: string) => void
  className?: string
  title?: string
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** Small top-right upload control for image slots */
export function ImageReplaceBtn({ onReplace, className = '', title = 'Заменить картинку' }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const url = await readFileAsDataUrl(file)
    onReplace(url)
  }

  return (
    <span className={`img-replace ${className}`.trim()}>
      <button
        type="button"
        className="img-replace__btn"
        title={title}
        aria-label={title}
        onClick={(e) => {
          e.stopPropagation()
          inputRef.current?.click()
        }}
      >
        ⇧
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={onChange}
      />
    </span>
  )
}
