import { useEffect } from 'preact/hooks';
import { useRoute } from './lib/router';
import { useStore } from './lib/hooks';
import { TabBar } from './components/TabBar';
import { RestTimer } from './components/RestTimer';
import { ActiveBar } from './components/ActiveBar';
import { DialogHost, ToastHost } from './components/ui';
import { HomeScreen } from './screens/Home';
import { WorkoutScreen } from './screens/Workout';
import { HistoryScreen, WorkoutDetail } from './screens/History';
import { ExerciseDetail, ProgressScreen } from './screens/Progress';
import { LibraryScreen, PrintScreen, ProgramScreen, SessionEditor } from './screens/Program';
import { RecoverySheet, SettingsScreen } from './screens/Settings';

function useTheme(theme: 'auto' | 'light' | 'dark') {
  useEffect(() => {
    const root = document.documentElement;
    try {
      localStorage.setItem('fonte:theme', JSON.stringify(theme));
    } catch {
      /* ignore */
    }
    if (theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0b0b0c' : '#f4f3ef'));
  }, [theme]);
}

export function App() {
  const path = useRoute();
  const st = useStore();
  useTheme(st.settings().theme);
  const [section = '', a, b] = path;

  let screen;
  switch (section) {
    case 'seance':
      screen = <WorkoutScreen />;
      break;
    case 'historique':
      screen = a ? <WorkoutDetail key={a} id={a} mode={b} /> : <HistoryScreen />;
      break;
    case 'progres':
      screen = <ProgressScreen />;
      break;
    case 'exercice':
      screen = <ExerciseDetail key={a} id={a ?? ''} />;
      break;
    case 'programme':
      screen = a ? <SessionEditor key={a} id={a} /> : <ProgramScreen />;
      break;
    case 'exercices':
      screen = <LibraryScreen />;
      break;
    case 'reglages':
      screen = <SettingsScreen />;
      break;
    case 'imprimer':
      return <PrintScreen />;
    default:
      screen = <HomeScreen />;
  }

  const inWorkout = section === 'seance';
  const showBar = !inWorkout && !!st.activeWorkout();
  return (
    <>
      <main class={'screen' + (inWorkout ? ' full' : '') + (showBar ? ' with-bar' : '')}>{screen}</main>
      {!inWorkout && <TabBar section={section} />}
      {showBar && <ActiveBar />}
      {inWorkout && <RestTimer />}
      <RecoverySheet />
      <ToastHost />
      <DialogHost />
    </>
  );
}
