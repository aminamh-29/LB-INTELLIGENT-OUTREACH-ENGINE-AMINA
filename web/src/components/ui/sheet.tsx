import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** A panel that slides in from the right. Focus is trapped, and Escape or the backdrop closes it. */
export default function Sheet({ open, onClose, title, description, wide, children }: { open: boolean; onClose: () => void; title: string; description?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className={`${wide ? 'max-w-3xl' : 'max-w-md'} fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-card shadow-xl outline-none transition-transform duration-250 ease-out data-ending-style:translate-x-full data-starting-style:translate-x-full motion-reduce:transition-none`}>
          <header className="flex items-start justify-between gap-3 border-b px-5 py-4">
            <div><Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">{description}</Dialog.Description>}</div>
            <Dialog.Close render={<Button size="icon" variant="ghost" aria-label="Close" />}><X /></Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
