import { Icon, type IconName } from '@/components/Icon';

export function Badge({ cls, icon, children }: { cls: string; icon?: IconName; children: React.ReactNode }) {
  return <span className={`badge ${cls}`}>{icon && <Icon name={icon} size={14} />}{children}</span>;
}
