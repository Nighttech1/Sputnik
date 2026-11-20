import { AnimatePresence, MotionConfig, type Transition, type Variant, motion } from 'motion/react'
import React, {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'
import './linear-modal.css'

interface DialogContextType {
  isOpen: boolean
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>
  uniqueId: string
  triggerRef: React.RefObject<HTMLDivElement | null>
}

const DialogContext = React.createContext<DialogContextType | null>(null)

function useDialog() {
  const context = useContext(DialogContext)
  if (!context) throw new Error('useDialog must be used within a DialogProvider')
  return context
}

function DialogProvider({
  children,
  transition,
}: {
  children: React.ReactNode
  transition?: Transition
}) {
  const [isOpen, setIsOpen] = useState(false)
  const uniqueId = useId()
  const triggerRef = useRef<HTMLDivElement>(null)
  const contextValue = useMemo(
    () => ({ isOpen, setIsOpen, uniqueId, triggerRef }),
    [isOpen, uniqueId],
  )
  return (
    <DialogContext.Provider value={contextValue}>
      <MotionConfig transition={transition}>{children}</MotionConfig>
    </DialogContext.Provider>
  )
}

export function Dialog({
  children,
  transition,
}: {
  children: React.ReactNode
  transition?: Transition
}) {
  return (
    <DialogProvider transition={transition}>
      <MotionConfig transition={transition}>{children}</MotionConfig>
    </DialogProvider>
  )
}

export function DialogTrigger({
  children,
  className,
  style,
}: {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  const { setIsOpen, isOpen, uniqueId, triggerRef } = useDialog()
  const handleClick = useCallback(() => setIsOpen(!isOpen), [isOpen, setIsOpen])
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setIsOpen(!isOpen)
      }
    },
    [isOpen, setIsOpen],
  )
  return (
    <motion.div
      ref={triggerRef}
      layoutId={`dialog-${uniqueId}`}
      className={cn('lm-trigger', className)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      style={style}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-controls={`dialog-content-${uniqueId}`}
    >
      {children}
    </motion.div>
  )
}

export function DialogContent({
  children,
  className,
  style,
}: {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  const { setIsOpen, isOpen, uniqueId, triggerRef } = useDialog()
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [setIsOpen])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      if (containerRef.current) containerRef.current.scrollTop = 0
    } else {
      document.body.style.overflow = ''
      triggerRef.current?.focus()
    }
  }, [isOpen, triggerRef])

  return (
    <motion.div
      ref={containerRef}
      layoutId={`dialog-${uniqueId}`}
      className={cn('lm-content', className)}
      style={{ ...style, willChange: 'transform, opacity' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`dialog-title-${uniqueId}`}
      initial={{ scale: 0.95, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.95, opacity: 0 }}
      transition={{ type: 'spring', damping: 25, stiffness: 300, mass: 0.8 }}
    >
      {children}
    </motion.div>
  )
}

export function DialogContainer({
  children,
  className,
  overlayClassName,
}: {
  children: React.ReactNode
  className?: string
  overlayClassName?: string
}) {
  const { isOpen, setIsOpen, uniqueId } = useDialog()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) document.body.classList.add('overflow-hidden')
    else document.body.classList.remove('overflow-hidden')
    return () => document.body.classList.remove('overflow-hidden')
  }, [isOpen])

  if (!mounted) return null

  return createPortal(
    <AnimatePresence initial={false} mode="wait">
      {isOpen && (
        <>
          <motion.div
            key={`backdrop-${uniqueId}`}
            data-lenis-prevent
            className={cn('lm-backdrop', overlayClassName)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.4, 1] }}
            onClick={() => setIsOpen(false)}
          />
          <motion.div className={cn('lm-portal', className)} style={{ willChange: 'transform' }}>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function DialogTitle({
  children,
  className,
  style,
}: {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  const { uniqueId } = useDialog()
  return (
    <motion.h2
      layoutId={`dialog-title-container-${uniqueId}`}
      className={className}
      style={style}
      layout
      id={`dialog-title-${uniqueId}`}
    >
      {children}
    </motion.h2>
  )
}

export function DialogSubtitle({
  children,
  className,
  style,
}: {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  const { uniqueId } = useDialog()
  return (
    <motion.div
      layoutId={`dialog-subtitle-container-${uniqueId}`}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  )
}

export function DialogDescription({
  children,
  className,
  variants,
  disableLayoutAnimation,
}: {
  children: React.ReactNode
  className?: string
  disableLayoutAnimation?: boolean
  variants?: { initial: Variant; animate: Variant; exit: Variant }
}) {
  const { uniqueId } = useDialog()
  return (
    <motion.div
      key={`dialog-description-${uniqueId}`}
      layoutId={disableLayoutAnimation ? undefined : `dialog-description-content-${uniqueId}`}
      variants={variants}
      className={className}
      initial="initial"
      animate="animate"
      exit="exit"
      id={`dialog-description-${uniqueId}`}
    >
      {children}
    </motion.div>
  )
}

export function DialogImage({
  src,
  alt,
  className,
  style,
}: {
  src: string
  alt: string
  className?: string
  style?: React.CSSProperties
}) {
  const { uniqueId } = useDialog()
  return (
    <motion.img
      src={src}
      alt={alt}
      className={cn('lm-img', className)}
      layoutId={`dialog-img-${uniqueId}`}
      style={style}
    />
  )
}

export function DialogClose({
  children,
  className,
  variants,
}: {
  children?: React.ReactNode
  className?: string
  variants?: { initial: Variant; animate: Variant; exit: Variant }
}) {
  const { setIsOpen, uniqueId } = useDialog()
  return (
    <motion.button
      onClick={() => setIsOpen(false)}
      type="button"
      aria-label="Close dialog"
      key={`dialog-close-${uniqueId}`}
      className={cn('lm-close', className)}
      initial="initial"
      animate="animate"
      exit="exit"
      variants={variants}
    >
      {children ?? '×'}
    </motion.button>
  )
}

export function useDialogOpen() {
  return useDialog()
}
