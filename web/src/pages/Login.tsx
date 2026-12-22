import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Radar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import type { User } from '@/App'

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false)
  const [mode, setMode] = useState<'in' | 'up'>('in'), [name, setName] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      if (mode === 'up') {
        await api('/signup', { body: { name, email, password } })
        toast.success('Account created. An admin must approve it before you can sign in.')
        setMode('in'); setPassword('')
      } else onLogin(await api<User>('/login', { body: { email, password } }))
    }
    catch (err) { toast.error((err as Error).message) }
    finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#14161b] p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5"><span className="grid size-9 place-items-center rounded-lg bg-[var(--brand)]"><Radar className="size-5" /></span><span className="text-lg font-semibold tracking-tight">Outreach</span></div>
        <div className="relative z-10 max-w-md">
          <h2 className="text-[40px] font-semibold leading-[1.08] tracking-tight">Find the problem on their website. Then write the email about it.</h2>
          <p className="mt-5 text-lg text-white/60">Every message is researched, drafted by the AI agent, and approved by a person before it goes anywhere.</p>
        </div>
        <svg aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-[520px] text-[var(--brand)] opacity-[0.16]" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round"><path d="M100 20c42 0 70 42 40 78-22 26-8 54 20 62" /><path d="M100 180c-42 0-70-42-40-78 22-26 8-54-20-62" /></svg>
        <p className="relative z-10 text-sm text-white/40">Sensations Solutions</p>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="grid w-full max-w-sm gap-5" autoComplete="off">
          <div><h1 className="text-3xl font-semibold">{mode === 'in' ? 'Sign in' : 'Create account'}</h1><p className="mt-1.5 text-sm text-muted-foreground">{mode === 'in' ? 'Use the account your admin created for you.' : 'An admin will approve your account before you can sign in.'}</p></div>
          {mode === 'up' && <div className="grid gap-2"><Label htmlFor="name">Name</Label>
            <Input id="name" autoComplete="off" required className="h-11 bg-card" value={name} onChange={(e) => setName(e.target.value)} /></div>}
          <div className="grid gap-2"><Label htmlFor="email">Email</Label>
            <Input id="email" name="portal-email" type="email" autoComplete="off" data-lpignore="true" data-1p-ignore required className="h-11 bg-card" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="grid gap-2"><Label htmlFor="pw">Password</Label>
            <Input id="pw" name="portal-secret" minLength={mode === 'up' ? 10 : undefined} type={show ? 'text' : 'password'} autoComplete="off" data-lpignore="true" data-1p-ignore required className="h-11 bg-card" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show password</label>
          <Button type="submit" size="lg" className="h-11 text-base" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{mode === 'in' ? 'Sign in' : 'Create account'}</Button>
          <p className="text-center text-sm text-muted-foreground">{mode === 'in' ? "Don't have an account? " : 'Already have an account? '}<button type="button" className="font-medium text-[var(--brand)] hover:underline" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Sign up' : 'Sign in'}</button></p>
        </form>
      </div>
    </div>
  )
}
