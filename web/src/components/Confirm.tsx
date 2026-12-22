import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type ConfirmOptions = {
  title: string
  description?: React.ReactNode
  /** Key/value summary shown in the dialog, e.g. recipient and subject before sending */
  details?: [string, string][]
  confirmText?: string
  destructive?: boolean
  /** The user must type this word to enable the button (for irreversible deletes) */
  requireText?: string
}
type Fn = (o: ConfirmOptions) => Promise<boolean>
const Ctx = createContext<Fn>(() => Promise.resolve(false))
export const useConfirm = () => useContext(Ctx)

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null), [typed, setTyped] = useState('')
  const resolver = useRef<(v: boolean) => void>(() => {})
  const confirm = useCallback<Fn>((o) => new Promise<boolean>((resolve) => { resolver.current = resolve; setTyped(''); setOpts(o) }), [])
  const close = (v: boolean) => { resolver.current(v); setOpts(null) }
  const blocked = !!opts?.requireText && typed.trim().toLowerCase() !== opts.requireText.toLowerCase()
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <AlertDialog open={!!opts} onOpenChange={(o) => { if (!o) close(false) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{opts?.title}</AlertDialogTitle>
            {opts?.description && <AlertDialogDescription>{opts.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          {opts?.details && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted p-3 text-sm">
              {opts.details.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v || '—'}</dd></div>)}
            </dl>)}
          {opts?.requireText && <div className="grid gap-1.5 text-sm"><span>Type <b>{opts.requireText}</b> to confirm</span><Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} /></div>}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button variant={opts?.destructive ? 'destructive' : 'default'} disabled={blocked} onClick={() => close(true)}>{opts?.confirmText ?? 'Confirm'}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Ctx.Provider>
  )
}
