import { useState } from 'react'
import ChangeList from '@/components/ChangeList'
import { Pick } from '@/components/Pick'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import type { User } from '@/App'

export default function ActivityPage({ me }: { me: User }) {
  const admin = me.role === 'admin'
  const [who, setWho] = useState('all')
  const { data: people } = usePoll(() => (admin ? api<User[]>('/users') : Promise.resolve([] as User[])), [admin])
  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Activity</h1><p className="text-sm text-muted-foreground">{admin ? 'Changes made by everyone. Recording began today.' : 'Changes you have made. Recording began today.'}</p></div>
        {admin && <Pick className="w-52" value={who} onChange={setWho} options={[{ value: 'all', label: 'Everyone' }, ...(people ?? []).map((p) => ({ value: p.email, label: p.name || p.email }))]} />}
      </header>
      <section className="rounded-xl border bg-card px-4 py-1 sm:px-5"><ChangeList showCompany user={who === 'all' ? undefined : who} /></section>
    </div>
  )
}
