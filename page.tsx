import styles from './page.module.css';
import { ImpedanceCalculator } from '@/components/ImpedanceCalculator';

export default function HomePage() {
  return (
    <main className={styles.main}>
      <ImpedanceCalculator />
    </main>
  );
}
