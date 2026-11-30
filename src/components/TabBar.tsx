import { ChartLine, ClipboardList, History, House, Settings } from 'lucide-preact';

const TABS = [
  { href: '', label: 'Accueil', Icon: House, match: [''] },
  { href: 'programme', label: 'Programme', Icon: ClipboardList, match: ['programme', 'exercices'] },
  { href: 'historique', label: 'Historique', Icon: History, match: ['historique'] },
  { href: 'progres', label: 'Progrès', Icon: ChartLine, match: ['progres', 'exercice'] },
  { href: 'reglages', label: 'Réglages', Icon: Settings, match: ['reglages'] }
];

export function TabBar(props: { section: string }) {
  return (
    <div class="tabbar">
      <nav aria-label="Navigation principale">
        {TABS.map(({ href, label, Icon, match }) => {
          const on = match.includes(props.section);
          return (
            <a href={'#/' + href} aria-current={on ? 'page' : undefined}>
              <Icon size={24} strokeWidth={on ? 2.3 : 1.9} />
              {label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
