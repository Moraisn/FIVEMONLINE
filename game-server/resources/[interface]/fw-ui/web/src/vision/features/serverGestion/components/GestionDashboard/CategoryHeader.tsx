import { useT } from '@/i18n';
import type { CategoryId } from './navigation';
import styles from './CategoryHeader.module.scss';

interface Props {
    category: CategoryId;
    headingId?: string;
    level?: 1 | 2;
    moduleCount?: number;
}

export default function CategoryHeader({ category, headingId, level = 1, moduleCount }: Props) {
    const t = useT();
    const Heading = level === 1 ? 'h1' : 'h2';
    const descriptionKey = `serverGestion.dashboard.categoryDescriptions.${category}`;

    return <header className={styles.header} data-testid="gestion-category-header">
        <div className={styles.copy}>
            <Heading id={headingId} className={styles.title}>{t(`serverGestion.dashboard.categories.${category}`)}</Heading>
            <p className={styles.description}>{t(descriptionKey)}</p>
        </div>
        {moduleCount !== undefined && <span className={styles.count} role="status">
            {t(moduleCount === 1 ? 'serverGestion.dashboard.moduleCount' : 'serverGestion.dashboard.modulesCount', moduleCount)}
        </span>}
    </header>;
}
