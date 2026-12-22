import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import Sheet from '@/components/ui/sheet'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import { Pick } from '@/components/Pick'
import { useConfirm } from '@/components/Confirm'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import type { User } from '@/App'

type Row = User & { created_at: string; last_login_at: string | null; signed_in: number }
type Login = { email: string; password: string }
const ROLES = [{ value: 'operator', label: 'Operator' }, { value: 'reviewer', label: 'Reviewer' }, { value: 'admin', label: 'Admin' }, { value: 'pending', label: 'Pending (no access)' }]
const when = (v: string | null) => (v ? new Date(v.replace(' ', 'T') + 'Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never')

function People({ me }: { me: User }) {
  const confirm = useConfirm()
  const { data, error, reload } = usePoll(() => api<Row[]>('/users'), [], () => false, 'users')
  const [open, setOpen] = useState(false), [login, setLogin] = useState<Login | null>(null), [busy, setBusy] = useState(false)
  const [f, setF] = useState({ name: '', email: '', role: 'operator' })
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try { await fn(); if (done) toast.success(done); reload() } catch (e) { toast.error((e as Error).message) }
  }
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    await run(async () => { setLogin(await api<Login>('/users', { body: f })); setF({ name: '', email: '', role: 'operator' }) })
    setBusy(false)
  }
  const reset = async (u: Row) => {
    if (await confirm({ title: `Reset the password for ${u.name}?`, description: 'Their old password stops working and they are signed out.', confirmText: 'Reset password' }))
      run(async () => { setLogin(await api<Login>(`/users/${u.id}/password`, { method: 'POST' })); setOpen(true) })
  }
  const remove = async (u: Row) => {
    if (await confirm({ title: `Remove ${u.name}?`, description: 'They are signed out and can no longer log in. Companies and history stay.', confirmText: 'Remove user', destructive: true }))
      run(() => api(`/users/${u.id}`, { method: 'DELETE' }), 'User removed')
  }
  const close = () => { setOpen(false); setLogin(null) }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-[65ch] text-sm text-muted-foreground">Operators research, write and send what has been approved. Reviewers approve or reject, and can correct the wording. Admins can do both, plus settings, users and deleting.</p>
        <Button onClick={() => setOpen(true)}><Plus />Add user</Button>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table><TableHeader><TableRow className="hover:bg-transparent"><TableHead className="pl-4">Person</TableHead><TableHead>Role</TableHead><TableHead className="hidden sm:table-cell">Last sign in</TableHead><TableHead className="w-24" /></TableRow></TableHeader>
          <TableBody>{data.map((u) => (
            <TableRow key={u.id} className="h-14">
              <TableCell className="pl-4"><div className="font-medium">{u.name}{u.id === me.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">You</span>}</div><div className="text-xs text-muted-foreground">{u.email}</div></TableCell>
              <TableCell>{u.id === me.id ? <span className="text-sm capitalize">{u.role}</span> : <Pick className="w-32" value={u.role} options={ROLES} onChange={(v) => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { role: v } }), 'Role changed')} />}</TableCell>
              <TableCell className="hidden text-sm sm:table-cell">{when(u.last_login_at)}{!!u.signed_in && <div className="text-xs text-emerald-700">Signed in</div>}</TableCell>
              <TableCell>{u.id !== me.id && <div className="flex justify-end gap-1">
                <Button size="icon" variant="ghost" aria-label={`Reset password for ${u.name}`} title="Reset password" onClick={() => reset(u)}><KeyRound /></Button>
                <Button size="icon" variant="ghost" aria-label={`Remove ${u.name}`} title="Remove user" onClick={() => remove(u)}><Trash2 /></Button></div>}</TableCell>
            </TableRow>))}
          </TableBody></Table>
      </div>

      <Sheet open={open} onClose={close} title={login ? 'Send them this login' : 'Add user'} description={login ? 'The password is shown only now.' : 'A password is created for you to pass on.'}>
        {login ? (
          <div className="grid gap-3">
            <dl className="grid gap-3 rounded-lg border p-4 text-sm"><div><dt className="text-muted-foreground">Email</dt><dd className="break-all font-medium">{login.email}</dd></div><div><dt className="text-muted-foreground">Password</dt><dd className="break-all font-mono text-base">{login.password}</dd></div></dl>
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(login.password).then(() => toast.success('Password copied'))}><Copy />Copy password</Button>
            <Button onClick={close}>Done</Button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={add}>
            <label className="grid gap-1.5 text-sm font-medium">Name<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Email<Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            <div className="grid gap-1.5"><Label>Role</Label><Pick className="w-full" value={f.role} options={ROLES} onChange={(v) => setF({ ...f, role: v })} /></div>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Create login</Button>
          </form>)}
      </Sheet>
    </div>
  )
}

function OwnPassword() {
  const [f, setF] = useState({ current: '', next: '' }), [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await api('/me/password', { body: f }); setF({ current: '', next: '' }); toast.success('Password changed') } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="grid gap-3 rounded-lg border bg-card p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold">Change your password</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-[13px] font-medium">Current password<Input type="password" autoComplete="current-password" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></label>
        <label className="grid gap-1.5 text-[13px] font-medium">New password, 10 characters or more<Input type="password" autoComplete="new-password" required minLength={10} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></label>
      </div>
      <Button type="submit" className="w-fit" disabled={busy}>Change password</Button>
    </form>
  )
}

export default function UsersPage({ me }: { me: User }) {
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">{me.role === 'admin' ? 'Users' : 'My account'}</h1>
      {me.role === 'admin' && <People me={me} />}
      <OwnPassword />
    </div>
  )
}
