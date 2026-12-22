import { clearCache } from '@/lib/hooks'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { api } from '@/lib/api'
import { useRoute } from '@/lib/router'
import Login from '@/pages/Login'
import Shell from '@/pages/Shell'
import Companies from '@/pages/Companies'
import Company from '@/pages/Company'
import SettingsPage from '@/pages/SettingsPage'
import Outreach from '@/pages/Outreach'
import UsagePage from '@/pages/UsagePage'
import { setRole } from '@/lib/perms'
import UsersPage from '@/pages/UsersPage'
import HistoryPage from '@/pages/HistoryPage'
import ActivityPage from '@/pages/ActivityPage'
import AnalyticsPage from '@/pages/AnalyticsPage'

export type User = { id: number; email: string; name: string; role: 'admin' | 'operator' | 'reviewer' | 'pending' }

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const route = useRoute()
  useEffect(() => { api<User>('/me').then(setUser).catch(() => setUser(null)) }, [])
  useEffect(() => {
    const on = () => { setUser((u) => { if (u) toast.error('Your session expired. Please sign in again.'); return null }) }
    addEventListener('session-expired', on)
    return () => removeEventListener('session-expired', on)
  }, [])
  const logout = useCallback(async () => { await api('/logout', { method: 'POST' }).catch(() => {}); clearCache(); setUser(null) }, [])

  const admin = user?.role === 'admin'
  setRole(user?.role ?? '')
  let page = <Companies admin={admin} />
  const company = route.match(/^\/(?:company|lead)\/(\d+)$/)
  if (company) page = <Company key={company[1]} id={Number(company[1])} admin={admin} />
  else if (route.startsWith('/settings') && admin) page = <SettingsPage section={route.split('/')[2] ?? ''} />
  else if (route === '/users' && user) page = <UsersPage me={user} />
  else if (route.startsWith('/outreach')) page = <Outreach />
  else if (route === '/history') page = <HistoryPage />
  else if (route === '/activity' && user) page = <ActivityPage me={user} />
  else if (route === '/analytics') page = <AnalyticsPage />
  else if (route === '/usage') page = <UsagePage />

  return (
    <>
      {user === undefined ? null : user ? <Shell user={user} onLogout={logout} route={route}>{page}</Shell> : <Login onLogin={setUser} />}
      <Toaster richColors position="top-right" />
    </>
  )
}
