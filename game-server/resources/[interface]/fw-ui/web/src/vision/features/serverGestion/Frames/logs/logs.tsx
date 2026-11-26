import Portrait from "@/components/Portrait";
import GestionActions from '@/features/serverGestion/components/GestionActions';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNuiEvent } from "@/hook";
import { rpc } from '../../fw/api';

// fw : journaux = audit_logs de fw-core (route gestion.logs, permission gestion.logs). La réponse est réinjectée
// dans l'événement d'origine de Vision (nui:gestion:logs:data) pour garder l'écran inchangé.
const refreshLogs = () => {
	void rpc<LogEntry[]>('gestion.logs', {}).then(r => {
		if (r.ok) window.postMessage({ action: 'nui:gestion:logs:data', data: { logs: r.data } }, '*');
	});
};
import { SectionHeader } from '../../components/ListGroup';
import Button from '../../components/Button/Button';
import styles from './logs.module.scss';
import { LogEntry, LogCategory, LogLevel } from './types';
import { LOG_CATEGORIES, MOCK_LOGS } from './data';
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import ItemImage from '@/components/ItemImage/ItemImage';
import { isEnvBrowser } from '@utils/misc';
import { t as tFn, useT } from '@/i18n';

const getLevelLabels = (): Record<LogLevel, string> => ({
	info: tFn('serverGestion.logs.levels.info'),
	warning: tFn('serverGestion.logs.levels.warning'),
	error: tFn('serverGestion.logs.levels.error'),
	success: tFn('serverGestion.logs.levels.success'),
});

interface LogsProps {
	pendingSearch?: string | null;
	pendingLogAction?: string | null;
	pendingTs?: number;
	onPendingHandled?: () => void;
}

const Logs: React.FC<LogsProps> = ({ pendingSearch, pendingLogAction, pendingTs, onPendingHandled }) => {
	const t = useT();
	const LEVEL_LABELS = getLevelLabels();
	const [selectedCategory, setSelectedCategory] = useState<LogCategory | 'all'>('all');
	const [logs, setLogs] = useState<LogEntry[]>(isEnvBrowser() ? MOCK_LOGS : []);
	const [selectedLog, setSelectedLog] = useState<LogEntry | undefined>(undefined);
	const [filter, setFilter] = useState('');
	const [levelFilter, setLevelFilter] = useState<LogLevel | 'all'>('all');
	const [serverLogo, setServerLogo] = useState<string | null>(null);
	const [detailVisible, setDetailVisible] = useState(false);
	const detailRef = useRef<HTMLDivElement>(null);
	const pendingRef = useRef<{ search?: string | null; action?: string | null }>({});
	useEffect(() => { refreshLogs(); }, []);
	const logsRef = useRef<LogEntry[]>(logs);
	logsRef.current = logs;

	const findMatchingLog = (logList: LogEntry[], playerName: string, action?: string | null): LogEntry | undefined => {
		const nameMatch = logList.filter(l => l.playerName === playerName);
		if (!action || nameMatch.length === 0) return nameMatch[0];
		// Match: the player log action text is "action - details", try to find a log where both parts match
		const actionLower = action.toLowerCase().replace(/\*\*/g, '').trim();
		return nameMatch.find(l => {
			const combined = [l.action, l.details].filter(Boolean).join(' - ').toLowerCase().replace(/\*\*/g, '').trim();
			return combined === actionLower || actionLower.includes(l.action.toLowerCase());
		}) || nameMatch[0];
	};

	useNuiEvent<{ logs: LogEntry[]; serverLogo?: string }>('nui:gestion:logs:data', (data) => {
		const newLogs = data.logs || [];
		setLogs(newLogs);
		if (data.serverLogo) setServerLogo(data.serverLogo);

		const pending = pendingRef.current;
		if (pending.search) {
			const target = findMatchingLog(newLogs, pending.search, pending.action);
			if (target) {
				setSelectedLog(target);
				setDetailVisible(true);
			} else {
				setSelectedLog(undefined);
				setDetailVisible(false);
			}
			pendingRef.current = {};
			onPendingHandled?.();
		} else {
			setSelectedLog(undefined);
			setDetailVisible(false);
		}
	});

	// Handle pending navigation from Players frame
	useEffect(() => {
		if (!pendingSearch) return;
		setFilter(pendingSearch);
		setSelectedCategory('all');
		setLevelFilter('all');

		// Try to select immediately if logs are already loaded
		const currentLogs = logsRef.current;
		if (currentLogs.length > 0) {
			const target = findMatchingLog(currentLogs, pendingSearch, pendingLogAction);
			if (target) {
				setSelectedLog(target);
				setDetailVisible(true);
				onPendingHandled?.();
				return;
			}
		}

		// Otherwise wait for refresh response
		pendingRef.current = { search: pendingSearch, action: pendingLogAction };
		refreshLogs();
	}, [pendingTs]);

	const handleSelectLog = (log: LogEntry) => {
		if (selectedLog?.id === log.id) {
			setDetailVisible(false);
			setTimeout(() => setSelectedLog(undefined), 250);
		} else {
			setSelectedLog(log);
			setDetailVisible(true);
		}
	};

	const handleCloseDetail = () => {
		setDetailVisible(false);
		setTimeout(() => setSelectedLog(undefined), 250);
	};

	const getCatCount = (id: LogCategory | 'all') => {
		if (id === 'all') return logs.length;
		return logs.filter(l => l.category === id).length;
	};

	const levelCounts = useMemo(() => {
		const counts: Record<string, number> = { info: 0, warning: 0, error: 0, success: 0 };
		logs.forEach(l => { counts[l.level]++; });
		return counts;
	}, [logs]);

	const filteredLogs = useMemo(() => {
		let result = logs;
		if (selectedCategory !== 'all') {
			result = result.filter(l => l.category === selectedCategory);
		}
		if (levelFilter !== 'all') {
			result = result.filter(l => l.level === levelFilter);
		}
		if (filter) {
			const q = filter.toLowerCase();
			result = result.filter(l =>
				l.playerName.toLowerCase().includes(q) ||
				l.playerId.includes(q) ||
				l.action.toLowerCase().includes(q) ||
				l.details.toLowerCase().includes(q)
			);
		}
		return result.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
	}, [logs, selectedCategory, levelFilter, filter]);

	const handleRefresh = () => {
		refreshLogs();
	};

	const handleCategoryChange = (cat: LogCategory | 'all') => {
		setSelectedCategory(cat);
		setDetailVisible(false);
		setTimeout(() => setSelectedLog(undefined), 250);
	};

	return (
		<div className={styles.root}>
			{/* ─── Top bar: search + level filters unified ─── */}
			<div className={styles.topBar}>
				<div className={styles.searchWrap}>
					<div className={styles.searchIcon}>
						<MediaCdn path="assets/icons/" name="blip.svg" />
					</div>
					<input
						type="text"
						placeholder={t("serverGestion.logs.searchPlaceholder")}
						value={filter}
						onChange={(e) => setFilter(e.target.value)}
					/>
				</div>
				<div className={styles.filtersRow}>
					<div
						className={`${styles.filterChip} ${levelFilter === 'all' ? styles.filterChipActive : ''}`}
						onClick={() => setLevelFilter('all')}
					>
						<span className={styles.filterLabel}>{t("serverGestion.logs.all")}</span>
						<span className={styles.filterBadge}>{logs.length}</span>
					</div>
					{(Object.keys(LEVEL_LABELS) as LogLevel[]).map(level => (
						<div
							key={level}
							className={`${styles.filterChip} ${styles[`filter_${level}`]} ${levelFilter === level ? styles.filterChipActive : ''}`}
							onClick={() => setLevelFilter(levelFilter === level ? 'all' : level)}
						>
							<div className={`${styles.filterDot} ${styles[`dot_${level}`]}`} />
							<span className={styles.filterLabel}>{LEVEL_LABELS[level]}</span>
							<span className={styles.filterBadge}>{levelCounts[level]}</span>
						</div>
					))}
				</div>
			</div>

			{/* ─── Body ─── */}
			<div className={styles.body}>
				{/* Sidebar categories */}
				<div className={styles.sidebar}>
					<SectionHeader title={t("serverGestion.logs.categories")} icon="blip.svg" iconPath="assets/icons/" />
					<div className={styles.catList}>
						<div
							className={`${styles.catItem} ${selectedCategory === 'all' ? styles.catActive : ''}`}
							onClick={() => handleCategoryChange('all')}
						>
							<div className={styles.catIcon}>
								<MediaCdn path="assets/icons/" name="blip.svg" />
							</div>
							<span className={styles.catLabel}>{t("serverGestion.logs.all")}</span>
							<span className={styles.catCount}>{getCatCount('all')}</span>
						</div>
						{LOG_CATEGORIES.map(cat => (
							<div
								key={cat.id}
								className={`${styles.catItem} ${selectedCategory === cat.id ? styles.catActive : ''}`}
								onClick={() => handleCategoryChange(cat.id)}
							>
								<div className={styles.catIcon}>
									<MediaCdn path={cat.iconPath} name={cat.icon} />
								</div>
								<span className={styles.catLabel}>{cat.labelKey ? t(cat.labelKey) : cat.label}</span>
								<span className={styles.catCount}>{getCatCount(cat.id)}</span>
							</div>
						))}
					</div>
				</div>

				{/* Main content */}
				<div className={styles.mainContent}>
					<div className={styles.listHeader}>
						<SectionHeader
							title={selectedCategory === 'all' ? t("serverGestion.logs.allLogs") : (() => { const c = LOG_CATEGORIES.find(c => c.id === selectedCategory); return c?.labelKey ? t(c.labelKey) : (c?.label || t("serverGestion.logs.title")); })()}
							icon="time.svg"
							iconPath="assets/icons/"
							count={filteredLogs.length}
						/>
					</div>

					<div className={styles.logsGrid}>
						{/* Log list */}
						<div className={styles.logsList}>
							{filteredLogs.length > 0 ? (
								filteredLogs.map((log, i) => (
									<div
										key={log.id}
										className={`${styles.logCard} ${selectedLog?.id === log.id ? styles.logCardActive : ''} ${styles[`card_${log.level}`]}`}
										style={{ animationDelay: `${Math.min(i * 0.03, 0.6)}s` }}
										onClick={() => handleSelectLog(log)}
									>
										<div className={styles.cardLeft}>
											{log.mugshot ? (
												<Portrait className={styles.cardAvatar} src={log.mugshot} alt="" />
											) : log.playerId === '0' && serverLogo ? (
												<img className={`${styles.cardAvatar} ${styles.cardServerLogo}`} src={serverLogo} alt="" />
											) : (
												<div className={styles.cardAvatarPlaceholder}>
													<MediaCdn path="assets/icons/" name="user.svg" />
												</div>
											)}
											<div className={`${styles.cardDot} ${styles[`dot_${log.level}`]}`} />
										</div>
										<div className={styles.cardBody}>
											<div className={styles.cardTop}>
												<span className={styles.cardPlayer}>{log.playerName}</span>
												<span className={styles.cardId}>#{log.playerId}</span>
												<span className={styles.cardAction}>{log.action}</span>
											</div>
											<div className={styles.cardDetails}>{log.details}</div>
										</div>
										<div className={styles.cardTime}>
											<span className={styles.cardDate}>{log.timestamp.split(' ')[0]}</span>
											<span className={styles.cardHour}>{log.timestamp.split(' ')[1]}</span>
										</div>
									</div>
								))
							) : (
								<div className={styles.emptyState}>
									<div className={styles.emptyIcon}>
										<MediaCdn path="assets/icons/" name="time.svg" />
									</div>
									<div className={styles.emptyText}>{t("serverGestion.logs.emptyLogs")}</div>
								</div>
							)}
						</div>

						{/* Detail panel */}
						<div
							ref={detailRef}
							className={`${styles.detailPanel} ${detailVisible ? styles.detailOpen : ''} ${!selectedLog && !detailVisible ? styles.detailHidden : ''}`}
						>
							{selectedLog ? (
								<div className={styles.detailInner}>
									<div className={styles.detailTopBar}>
										<SectionHeader title={t("serverGestion.logs.details")} icon="licence_plate.svg" iconPath="assets/boutique" />
										<div className={styles.detailClose} onClick={handleCloseDetail}>
											<MediaCdn path="assets/icons/" name="cross.svg" />
										</div>
									</div>

									<div className={styles.detailScroll}>
										<div className={styles.detailHeader}>
											{selectedLog.mugshot ? (
												<Portrait className={styles.detailMugshot} src={selectedLog.mugshot} alt="" />
											) : selectedLog.playerId === '0' && serverLogo ? (
												<img className={`${styles.detailMugshot} ${styles.detailServerLogo}`} src={serverLogo} alt="" />
											) : (
												<div className={styles.detailMugshotPlaceholder}>
													<MediaCdn path="assets/icons/" name="user.svg" />
												</div>
											)}
											<div className={styles.detailHeaderInfo}>
												<div className={`${styles.detailBadge} ${styles[`badge_${selectedLog.level}`]}`}>
													{LEVEL_LABELS[selectedLog.level]}
												</div>
												<div className={styles.detailPlayerName}>{selectedLog.playerName}</div>
												<div className={styles.detailTime}>{selectedLog.timestamp}</div>
											</div>
										</div>

										<SectionHeader title={t("serverGestion.logs.player")} subtitle icon="player.svg" iconPath="assets/radialmenus" />
										<div className={styles.detailFields}>
											<DetailField label={t("serverGestion.logs.name")} value={selectedLog.playerName} icon="renames.svg" />
											<DetailField label={t("serverGestion.logs.id")} value={`#${selectedLog.playerId}`} icon="renames.svg" />
											<DetailField label={t("serverGestion.logs.category")} value={(() => { const c = LOG_CATEGORIES.find(c => c.id === selectedLog.category); return c?.labelKey ? t(c.labelKey) : (c?.label || selectedLog.category); })()} icon="blip.svg" />
										</div>

										<SectionHeader title={t("serverGestion.logs.information")} subtitle icon="name.svg" />
										<div className={styles.detailFields}>
											<DetailField label={t("serverGestion.logs.action")} value={selectedLog.action} icon="time.svg" />
											<DetailField label={t("serverGestion.logs.details")} value={selectedLog.details} icon="renames.svg" />
										</div>

										{selectedLog.metadata?.Item && (
											<div className={styles.itemPreview}>
												<ItemImage
													className={styles.itemPreviewImg}
													name={selectedLog.metadata.Item}
													alt={selectedLog.metadata.Item}
												/>
												<div className={styles.itemPreviewInfo}>
													<div className={styles.itemPreviewName}>{selectedLog.metadata.Item}</div>
													{selectedLog.metadata['Quantite'] && (
														<div className={styles.itemPreviewQty}>x{selectedLog.metadata['Quantite']}</div>
													)}
												</div>
											</div>
										)}

										{selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 && (
											<>
												<SectionHeader title={t("serverGestion.logs.metadata")} subtitle icon="settings.svg" iconPath="assets/animations/" />
												<div className={styles.detailFields}>
													{Object.entries(selectedLog.metadata).map(([key, val]) => (
														<DetailField key={key} label={key} value={val} icon={key.toLowerCase() === 'screen' ? 'imageLogo.svg' : 'renames.svg'} />
													))}
												</div>
											</>
										)}
									</div>
								</div>
							) : (
								<div className={styles.emptyState}>
									<div className={styles.emptyIcon}>
										<MediaCdn path="assets/icons/" name="time.svg" />
									</div>
									<div className={styles.emptyText}>{t("serverGestion.logs.selectLog")}</div>
								</div>
							)}
						</div>
					</div>
				</div>
			</div>

			{/* Footer */}
			<GestionActions className={styles.footer}>
				<Button label={t("serverGestion.logs.refresh")} onClick={handleRefresh} variant="save" />
			</GestionActions>
		</div>
	);
};

const DetailField: React.FC<{ label: string; value: string; icon: string }> = ({ label, value, icon }) => (
	<div className={styles.fieldRow}>
		<div className={styles.fieldIcon}>
			<MediaCdn path="assets/icons/" name={icon} />
		</div>
		<div className={styles.fieldLabel}>{label}</div>
		<div className={styles.fieldValue}>{value}</div>
	</div>
);

export default Logs;
