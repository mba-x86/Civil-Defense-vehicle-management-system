'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { GROUPS } from '@/components/Nav';
import { signOut } from '@/lib/actions';

type Tab = { href: string; label: string; icon: IconName };
const ADMIN_TABS: Tab[] = [
  { href: '/', label: 'الرئيسية', icon: 'dashboard' },
  { href: '/vehicles', label: 'المركبات', icon: 'truck' },
  { href: '/maintenance', label: 'الصيانة', icon: 'wrench' },
  { href: '/letters', label: 'المراسلات', icon: 'mail' },
];
const UNIT_TABS: Tab[] = [
  { href: '/', label: 'الرئيسية', icon: 'dashboard' },
  { href: '/vehicles', label: 'المركبات', icon: 'truck' },
  { href: '/reports', label: 'التقارير', icon: 'report' },
];

const match = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

/** Phone navigation: the main destinations, plus «المزيد» with every page, the account and sign-out. */
export function TabBar({ admin, user, role }: { admin: boolean; user: string; role: string }) {
  const path = usePathname();
  const tabs = admin ? ADMIN_TABS : UNIT_TABS;
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const groups = GROUPS.map(g => ({ ...g, items: g.items.filter(i => admin || !i.admin) })).filter(g => g.items.length > 0);
  const inTabs = tabs.some(t => match(path, t.href));

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);

  return (
    <>
      <nav className="tabbar" aria-label="التنقل السريع" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}>
        {tabs.map(t => {
          const on = match(path, t.href);
          return (
            <Link key={t.href} href={t.href} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
              <Icon name={t.icon} size={22} /><span>{t.label}</span>
            </Link>
          );
        })}
        <button type="button" className={`tab${!inTabs ? ' on' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
          <Icon name="menu" size={22} /><span>المزيد</span>
        </button>
      </nav>

      <dialog ref={ref} className="modal msheet" aria-label="القائمة" onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div className="msheet-h">
          <span className="msheet-u"><b>{user}</b><span>{role}</span></span>
          <button type="button" className="btn btn-t btn-i" onClick={() => setOpen(false)} aria-label="إغلاق"><Icon name="x" /></button>
        </div>
        <div className="msheet-b">
          {groups.map(g => (
            <section key={g.title}>
              {g.title && <h2 className="msheet-t">{g.title}</h2>}
              <ul>
                {g.items.map(i => {
                  const on = [i.href, ...(i.also ?? [])].some(h => match(path, h)) && !groups.flatMap(x => x.items).some(o => o.href.length > i.href.length && match(path, o.href));
                  return (
                    <li key={i.href}><Link href={i.href} className={`msheet-i${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
                      <Icon name={i.icon} size={20} /><span>{i.label}</span><Icon name="chevron" size={16} />
                    </Link></li>
                  );
                })}
              </ul>
            </section>
          ))}
          <form action={signOut}>
            <button className="btn btn-s msheet-out" type="submit"><Icon name="out" />تسجيل الخروج</button>
          </form>
        </div>
      </dialog>
    </>
  );
}
