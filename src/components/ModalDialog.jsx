import { useLayoutEffect, useRef } from 'react'

export default function ModalDialog({ open, onClose, labelledBy, children, className = '', dismissOnBackdrop = false }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!open) return
    const previous = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [open])

  function keepTabInside(event) {
    if (event.key !== 'Tab' || event.target.closest('dialog') !== ref.current) return
    const buttons = Array.from(ref.current.querySelectorAll(
      'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex="0"]'
    )).filter(item => item.getClientRects().length)
    const first = buttons[0]
    const last = buttons.at(-1)
    if (event.shiftKey && document.activeElement === first && last) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last && first) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={labelledBy}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onClose()
      }}
      onKeyDown={keepTabInside}
      className={`fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-3 backdrop:bg-slate-950/60 sm:p-6 ${className}`}>
      {children}
    </dialog>
  )
}
