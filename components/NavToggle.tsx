'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';

export function NavToggle() {
  const [collapsed, setCollapsed] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.nav === 'collapsed',
  );
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.nav = 'collapsed';
    else delete document.documentElement.dataset.nav;
    try { localStorage.setItem('nav', next ? 'collapsed' : 'open'); } catch { /* private mode */ }
  }
  return (
    <button type="button" className="btn btn-s btn-i nav-toggle" onClick={toggle} aria-expanded={!collapsed} aria-controls="sidebar"
      aria-label={collapsed ? 'توسيع القائمة الجانبية' : 'طيّ القائمة الجانبية'} title={collapsed ? 'توسيع القائمة' : 'طيّ القائمة'}>
      <Icon name="panel" />
    </button>
  );
}
