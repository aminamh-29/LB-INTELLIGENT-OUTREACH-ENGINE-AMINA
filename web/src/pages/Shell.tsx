import { useEffect, useState } from 'react'
import Logo from '@/components/Logo'
import CompanyIcon from '@/components/CompanyIcon'
import { Building2, FileClock, History, ChartColumn, Loader2, LogOut, PanelLeftClose, PanelLeftOpen, Send, Settings, Users, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { companyStatus, NEEDS_YOU, type Company } from '@/lib/engine'
import type { User } from '@/App'

export default function Shell({ user, onLogout, route, children }: { user: User; onLogout: () => void; route: string; children: React.ReactNode }) {
  const { data: q } = usePoll(() => api<{ approval: number; ready: number }>('/outreach/summary'), [], () => false)
  const { data: companies } = usePoll(() => api<Company[]>('/engine/companies'), [], () => false, 'companies')
  const [small, setSmall] = useState(() => localStorage.getItem('sidebar') === 'small')
  const toggle = () => { localStorage.setItem('sidebar', small ? 'wide' : 'small'); setSmall(!small) }
  const waiting = (companies ?? []).filter((c) => NEEDS_YOU.includes(companyStatus(c)[0]))
  const working = (companies ?? []).filter((c) => companyStatus(c)[0] === 'Researching')
  // what needs attention, one click away
  const shortcuts = [...working, ...waiting].slice(0, 6)
  useEffect(() => { window.scrollTo(0, 0) }, [route])
  const nav = [
    { group: 'Work', to: '/', label: 'Companies', icon: Building2, active: route === '/' || route.startsWith('/company') || route.startsWith('/lead'), count: waiting.length },
    { group: 'Work', to: '/outreach', label: 'Send queue', icon: Send, active: route.startsWith('/outreach'), count: (q?.approval ?? 0) + (q?.ready ?? 0) + (companies ?? []).filter((c) => ['Email to approve', 'Email needs work'].includes(companyStatus(c)[0])).length },
    { group: 'Insights', to: '/analytics', label: 'Analytics', icon: ChartColumn, active: route === '/analytics' },
    { group: 'Insights', to: '/history', label: 'Run history', icon: FileClock, active: route === '/history' },
    { group: 'Insights', to: '/activity', label: 'Activity', icon: History, active: route === '/activity' },
    { group: 'Insights', to: '/usage', label: 'Usage', icon: Wallet, active: route.startsWith('/usage') },
    ...(user.role === 'admin' ? [{ group: 'Manage', to: '/settings', label: 'Settings', icon: Settings, active: route.startsWith('/settings') }] : []),
    { group: 'Manage', to: '/users', label: user.role === 'admin' ? 'Users' : 'My account', icon: Users, active: route === '/users' },
  ]
  const Brand = (
    <a href="#/" className="flex items-center gap-2.5">
      <Logo />
      <span className="text-[17px] font-semibold tracking-tight text-white">Outreach</span>
    </a>
  )
  return (
    <div className={cn('min-h-screen', small ? 'lg:pl-16' : 'lg:pl-60')}>
      {/* desktop sidebar */}
      <aside className={cn('fixed inset-y-0 left-0 z-20 hidden flex-col bg-[var(--navy)] px-3 py-5 lg:flex', small ? 'w-16' : 'w-60')}>
        <div className={cn('flex items-center pb-6', small ? 'justify-center' : 'justify-between pl-2')}>
          {!small && Brand}
          <button onClick={toggle} aria-label={small ? 'Widen sidebar' : 'Narrow sidebar'} title={small ? 'Widen sidebar' : 'Narrow sidebar'} className="rounded-md p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
            {small ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
        </div>
        <nav className="grid gap-0.5" aria-label="Main">
          {nav.map((n, i) => { const starts = i === 0 || nav[i - 1].group !== n.group; return (
            <div key={n.to} className={cn(starts && i > 0 && 'mt-3')}>
              {starts && (small ? i > 0 && <div className="mx-2 mb-3 border-t border-white/10" /> : <p className="px-3 pb-1 text-xs text-white/35">{n.group}</p>)}
              <a href={'#' + n.to} aria-current={n.active ? 'page' : undefined} title={small ? `${n.label}${n.count ? ` (${n.count})` : ''}` : undefined}
                className={cn('relative flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm text-white/65 transition-colors hover:bg-white/5 hover:text-white', n.active && 'bg-white/10 font-medium text-white')}>
                <n.icon className="size-4 shrink-0" /><span className={cn(small && 'sr-only')}>{n.label}</span>
                {!!n.count && <span className={cn('rounded-full bg-[var(--brand)] text-[11px] font-medium text-white', small ? 'absolute -right-1 -top-1 px-1.5' : 'ml-auto px-1.5 py-px')}>{n.count}</span>}
              </a>
            </div>) })}
        </nav>
        {!small && shortcuts.length > 0 && <div className="mt-4 min-h-0 overflow-y-auto border-t border-white/10 pt-3">
          <p className="px-3 pb-1 text-xs text-white/35">Waiting for you</p>
          {shortcuts.map((c) => { const [label] = companyStatus(c); const here = route === `/company/${c.id}`; return (
            <a key={c.id} href={`#/company/${c.id}`} aria-current={here ? 'page' : undefined} title={`${c.company || c.domain}: ${label}`} className={cn('flex items-center gap-2.5 rounded-lg px-3 py-1.5 hover:bg-white/5', here && 'bg-white/10')}>
              <CompanyIcon id={c.id} name={c.company || c.domain} className="size-5 rounded" />
              <span className="min-w-0 flex-1 truncate text-sm text-white/80">{c.company || c.domain}</span>
              {label === 'Researching' ? <Loader2 className="size-3 shrink-0 animate-spin text-white/50" /> : <span aria-label={label} className={cn('size-2 shrink-0 rounded-full', label === 'Ready to send' ? 'bg-sky-400' : 'bg-amber-400')} />}
            </a>) })}
        </div>}
        <div className={cn('mt-auto flex items-center gap-2.5 border-t border-white/10 pt-3', small ? 'flex-col' : 'px-1')}>
          <span aria-hidden title={user.email} className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white">{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
          {!small && <span className="min-w-0 flex-1 leading-tight" title={user.email}><span className="block truncate text-sm text-white/85">{user.name || user.email}</span><span className="block text-xs capitalize text-white/40">{user.role}</span></span>}
          <button onClick={onLogout} aria-label="Sign out" title="Sign out" className="rounded-md p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
        </div>
      </aside>
      {/* mobile top bar */}
      <header className="sticky top-0 z-20 bg-[var(--navy)] px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between">{Brand}<button onClick={onLogout} aria-label="Sign out" className="text-white/60"><LogOut className="size-5" /></button></div>
        <nav className="-mx-1 mt-3 flex gap-1 overflow-x-auto" aria-label="Main">
          {nav.map((n) => (
            <a key={n.to} href={'#' + n.to} className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-white/60', n.active && 'bg-white/10 text-white')}>
              <n.icon className="size-4" />{n.label}{!!n.count && <span className="rounded-full bg-[var(--brand)] px-1.5 text-xs text-white">{n.count}</span>}
            </a>))}
        </nav>
      </header>
      <main className="mx-auto max-w-[1180px] px-4 py-7 sm:px-8"><div key={route.startsWith('/settings') ? '/settings' : route} className="page-in">{children}</div></main>
    </div>
  )
}
