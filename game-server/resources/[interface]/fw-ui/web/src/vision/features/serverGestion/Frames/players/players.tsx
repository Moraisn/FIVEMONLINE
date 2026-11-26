// fw : écran Gestion → Joueurs de Vision. Adaptations : pont RPC (fw/playersBridge.ts), carte d'influence
// et boutique (vcoins) retirées. Les autres blocs sont inchangés.
import GestionActions from '@/features/serverGestion/components/GestionActions';
import React, { useEffect, useMemo, useState } from 'react';
import { useNuiEvent } from "@/hook";
import { playersNui as fetchNui } from "../../fw/playersBridge"; // fw : routes RPC de fw-core
import { useT } from "@/i18n";
import styles from "./players.module.scss";
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import { SectionHeader } from '../../components/ListGroup';
import { FieldRow } from '../../components/FieldRow';
import Button from '../../components/Button/Button';
import { useConfirm } from '../../components/ConfirmPopup/useConfirm';
import { FaTriangleExclamation } from 'react-icons/fa6';
import { IPlayer, PlayerInventoryItem } from './types';
import confirmStyles from '../../components/ConfirmPopup/ConfirmPopup.module.scss';
import { LogEntry } from '../logs/types';
import { MOCK_LOGS } from '../logs/data';
import { isEnvBrowser } from '@utils/misc';


type TTab = 'joueurs' | 'map';

type TFilter = 'all' | 'online' | 'warn' | 'ban' | 'premium';
type TSort = 'none' | 'playtime' | 'money';

const FILTERS: { key: TFilter; labelKey: string; icon: string }[] = [
	{ key: 'all', labelKey: 'serverGestion.players.filters.all', icon: 'user.svg' },
	{ key: 'online', labelKey: 'serverGestion.players.filters.online', icon: 'blip.svg' },
	{ key: 'warn', labelKey: 'serverGestion.players.filters.warn', icon: 'interact.svg' },
	{ key: 'ban', labelKey: 'serverGestion.players.filters.ban', icon: 'cross.svg' },
];

const SORTS: { key: TSort; labelKey: string; icon: string }[] = [
	{ key: 'playtime', labelKey: 'serverGestion.players.sorts.playtime', icon: 'time.svg' },
	{ key: 'money', labelKey: 'serverGestion.players.sorts.money', icon: 'eco.svg' },
];

const formatPlaytimeHms = (playtime: number): string => {
	const totalMinutes = Number.isFinite(playtime) ? Math.max(0, Math.floor(playtime)) : 0;
	const totalSeconds = totalMinutes * 60;
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return `${hours}h ${minutes}m ${seconds}s`;
};

const getPlaytimeDisplay = (player: IPlayer): string => {
	const raw = (player.playtimeLabel || "").trim();
	return raw !== "" ? raw : formatPlaytimeHms(player.playtime);
};

const cleanLogText = (value: string): string => value.replace(/\*\*/g, "").trim();

const MOCK_PLAYERS: IPlayer[] = [
	{ id: 1, name: "Jean Dupont", discord: "jean#0001", dateCreation: "2024-01-15", lastConnection: "2026-03-30", playtime: 12000, warns: 0, crew: "LSPD", job: "Police", bank: 45000, cash: 1200, status: "Actif", image: "", characters: [
		{ id: 101, firstname: "Jean", lastname: "Dupont", mugshot: "https://i.pravatar.cc/150?img=12" },
		{ id: 102, firstname: "Marco", lastname: "Valentino" },
	], vehicles: [], instances: [], inventory: [], premium: { status: "premium", vcoins: 500, history: [
		{ date: "2026-04-01T18:30:00", action: "Achat 250 VCoins" },
		{ date: "2026-03-28T14:15:00", action: "Achat Premium 30j" },
		{ date: "2026-03-20T09:45:00", action: "Achat 100 VCoins" },
	] }, online: true, serverLogs: [
		{ date: "2026-04-02T10:22:00", action: "Connexion au serveur" },
		{ date: "2026-04-02T08:15:00", action: "Deconnexion du serveur" },
		{ date: "2026-04-01T22:45:00", action: "Achat vehicule Sultan RS" },
		{ date: "2026-04-01T19:30:00", action: "Transfert 5000$ a Marie Martin" },
		{ date: "2026-03-31T16:10:00", action: "Warn recu - FailRP" },
		{ date: "2026-03-30T12:00:00", action: "Connexion au serveur" },
	] },
	{ id: 2, name: "Marie Martin", discord: "marie#0002", dateCreation: "2024-02-10", lastConnection: "2026-03-29", playtime: 8500, warns: 1, crew: "LSPD", job: "Police", bank: 32000, cash: 800, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false, serverLogs: [
		{ date: "2026-03-29T20:00:00", action: "Deconnexion du serveur" },
		{ date: "2026-03-29T14:30:00", action: "Connexion au serveur" },
		{ date: "2026-03-28T18:20:00", action: "Vente arme Pistol" },
	] },
	{ id: 3, name: "Lucas Bernard", discord: "lucas#0003", dateCreation: "2024-03-05", lastConnection: "2026-03-28", playtime: 6200, warns: 0, crew: "LSPD", job: "Police", bank: 18000, cash: 500, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: true },
	{ id: 4, name: "Sophie Leroy", discord: "sophie#0004", dateCreation: "2024-01-20", lastConnection: "2026-03-30", playtime: 15000, warns: 0, crew: "LSPD", job: "Police", bank: 62000, cash: 3000, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "premium plus", vcoins: 1200, history: [] }, online: true },
	{ id: 5, name: "Pierre Moreau", discord: "pierre#0005", dateCreation: "2024-04-12", lastConnection: "2026-03-27", playtime: 4300, warns: 0, crew: "USSS", job: "Police", bank: 25000, cash: 700, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false },
	{ id: 6, name: "Claire Petit", discord: "claire#0006", dateCreation: "2024-05-01", lastConnection: "2026-03-30", playtime: 9800, warns: 2, crew: "USSS", job: "Police", bank: 41000, cash: 1500, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "premium", vcoins: 300, history: [] }, online: true },
	{ id: 7, name: "Marc Dubois", discord: "marc#0007", dateCreation: "2024-02-28", lastConnection: "2026-03-26", playtime: 7100, warns: 0, crew: "LSSD", job: "Police", bank: 29000, cash: 900, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false },
	{ id: 8, name: "Emma Richard", discord: "emma#0008", dateCreation: "2024-06-15", lastConnection: "2026-03-30", playtime: 3200, warns: 0, crew: "LSSD", job: "Police", bank: 12000, cash: 400, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: true },
	{ id: 9, name: "Hugo Thomas", discord: "hugo#0009", dateCreation: "2024-03-20", lastConnection: "2026-03-25", playtime: 5600, warns: 1, crew: "LSSD", job: "Police", bank: 22000, cash: 600, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false },
	{ id: 10, name: "Julie Lambert", discord: "julie#0010", dateCreation: "2024-01-08", lastConnection: "2026-03-30", playtime: 18000, warns: 0, crew: "SAMU", job: "EMS", bank: 55000, cash: 2000, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "premium", vcoins: 800, history: [] }, online: true },
	{ id: 11, name: "Antoine Garcia", discord: "antoine#0011", dateCreation: "2024-07-01", lastConnection: "2026-03-29", playtime: 2800, warns: 0, crew: "SAMU", job: "EMS", bank: 15000, cash: 350, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false },
	{ id: 12, name: "Léa Martinez", discord: "lea#0012", dateCreation: "2024-04-25", lastConnection: "2026-03-30", playtime: 11000, warns: 0, crew: "SAMU", job: "EMS", bank: 38000, cash: 1100, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: true },
	{ id: 17, name: "Alexandre Morel", discord: "alex#0017", dateCreation: "2024-02-14", lastConnection: "2026-03-30", playtime: 20000, warns: 0, crew: "Gouvernement", job: "Administrative", bank: 80000, cash: 5000, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "premium plus", vcoins: 2000, history: [] }, online: true },
	{ id: 18, name: "Isabelle Fournier", discord: "isabelle#0018", dateCreation: "2024-05-10", lastConnection: "2026-03-28", playtime: 7500, warns: 0, crew: "Gouvernement", job: "Administrative", bank: 35000, cash: 1300, status: "Actif", image: "", characters: [], vehicles: [], instances: [], inventory: [], premium: { status: "", vcoins: 0, history: [] }, online: false },
];

const Players: React.FC<{ initialPlayerId?: number | string | null; onPlayerLoaded?: () => void; onNavigateToLog?: (playerName: string, logAction?: string) => void }> = ({ initialPlayerId, onPlayerLoaded, onNavigateToLog }) => {
	const t = useT();
	const { showConfirm } = useConfirm();
	const [tab, setTab] = useState<TTab>('joueurs');
	const [players, setPlayers] = useState<IPlayer[]>(isEnvBrowser() ? MOCK_PLAYERS : []);
	const [player, setPlayer] = useState<IPlayer | null>(null);
	const [search, setSearch] = useState("");
	const [activeFilter, setActiveFilter] = useState<TFilter>('all');
	const [activeSort, setActiveSort] = useState<TSort>('none');
	const [globalLogs, setGlobalLogs] = useState<LogEntry[]>(isEnvBrowser() ? MOCK_LOGS : []);
	const [inventoryFilter, setInventoryFilter] = useState<string | null>(null);
	const [inventoryDraft, setInventoryDraft] = useState<Record<number, string>>({});
	const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
	const [pendingAction, setPendingAction] = useState<{
		type: string;
		id: number;
		discord: string;
		name: string;
		reason: string;
		time: string;
	} | null>(null);
	const [bulkAction, setBulkAction] = useState<{
		type: string;
		reason: string;
		time: string;
	} | null>(null);
	const [pendingNavId, setPendingNavId] = useState<number | string | null>(initialPlayerId ?? null);

	useNuiEvent('nui:server-gestion-players:setPlayers', (data: IPlayer[]) => setPlayers(Array.isArray(data) ? data : []));
	useNuiEvent('nui:server-gestion-players:setCharacterData', (data: IPlayer) => {
		if (!data) return;
		setPlayers(prev => prev.some(p => p.id === data.id) ? prev.map(p => p.id === data.id ? data : p) : [...prev, data]);
		setPlayer(data);
		setPendingNavId(prev => {
			if (prev == null) return prev;
			if (prev === data.id || (data.identifier && prev === data.identifier)) {
				onPlayerLoaded?.();
				return null;
			}
			return prev;
		});
	});
	useNuiEvent<{ id: number; inventory: PlayerInventoryItem[] }>('nui:server-gestion-players:setInventory', (data) => {
		if (!data || typeof data.id !== 'number') return;
		const inventory = Array.isArray(data.inventory) ? data.inventory : [];
		setPlayers(prev => prev.map(p => p.id === data.id ? { ...p, inventory } : p));
		setPlayer(prev => prev && prev.id === data.id ? { ...prev, inventory } : prev);
	});
	useNuiEvent<{ id: number; balance: number }>('nui:server-gestion-players:setVcoinsBalance', (data) => {
		if (!data || typeof data.id !== 'number') return;
		setPlayers(prev => prev.map(p => p.id === data.id ? { ...p, premium: { ...p.premium, vcoins: data.balance } } : p));
		setPlayer(prev => prev && prev.id === data.id ? { ...prev, premium: { ...prev.premium, vcoins: data.balance } } : prev);
	});
	useNuiEvent<{ logs: LogEntry[] }>('nui:gestion:logs:data', (data) => {
		setGlobalLogs(Array.isArray(data?.logs) ? data.logs : []);
	});
	useEffect(() => {
		fetchNui("nui:server-gestion-players:requestPlayers");
		fetchNui("nui:gestion:logs:refresh");
	}, []);

	useEffect(() => {
		setInventoryDraft({});
		if (player) fetchNui("nui:gestion:logs:refresh");
	}, [player?.id, player?.source]);

	useEffect(() => {
		if (initialPlayerId == null) return;
		setPendingNavId(initialPlayerId);

		// Parsing des differents formats string :
		//   "discord:330701311467192330" → discord field (sans prefixe)
		//   "license:abc123..."          → identifier field
		//   "330701311467192330"         → discord field (numerique long)
		//   autre string                  → identifier field (fallback)
		let characterId = 0;
		let discord = "";
		let identifier = "";

		if (typeof initialPlayerId === 'number') {
			characterId = initialPlayerId;
		} else {
			const s = String(initialPlayerId);
			if (s.startsWith('discord:')) discord = s.slice(8);
			else if (s.startsWith('license:')) identifier = s;
			else if (/^\d{15,}$/.test(s)) discord = s;
			else identifier = s;
		}

		fetchNui("nui:server-gestion-players:selectCharacter", { characterId, discord, identifier });
	}, [initialPlayerId]);

	useEffect(() => {
		if (pendingNavId == null || players.length === 0) return;
		const target = typeof pendingNavId === 'string'
			? players.find(p =>
				p.identifier === pendingNavId
				|| p.discord === pendingNavId
				|| (typeof pendingNavId === 'string' && pendingNavId.startsWith('discord:') && p.discord === pendingNavId.slice(8))
			)
			: players.find(p => p.id === pendingNavId);
		if (target) {
			setPlayer(target);
			fetchNui("nui:server-gestion-players:selectCharacter", {
				characterId: target.id,
				discord: target.discord,
				identifier: target.identifier || ""
			});
			setPendingNavId(null);
			onPlayerLoaded?.();
		}
	}, [pendingNavId, players]);

	useEffect(() => {
		if (pendingNavId == null) return;
		const timer = setTimeout(() => setPendingNavId(null), 10000);
		return () => clearTimeout(timer);
	}, [pendingNavId]);

	const filtered = useMemo(() => {
		let list = players.filter(p => {
			if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
			return true;
		});

		switch (activeFilter) {
			case 'online':
				list = list.filter(p => p.online);
				break;
			case 'warn':
				list = list.filter(p => p.warns > 0);
				break;
			case 'ban':
				list = list.filter(p => p.status === 'Banni');
				break;
			case 'premium':
				list = list.filter(p => {
					const s = (p.premium?.status || '').toLowerCase();
					return s !== '' && s !== 'inactif' && s !== 'non';
				});
				break;
		}

		switch (activeSort) {
			case 'playtime':
				list = [...list].sort((a, b) => b.playtime - a.playtime);
				break;
			case 'money':
				list = [...list].sort((a, b) => (b.bank + b.cash) - (a.bank + a.cash));
				break;
		}

		return list;
	}, [players, search, activeFilter, activeSort]);

	const selectedPlayerServerLogs = useMemo(() => {
		if (!player) return [];
		const pid = String(player.id);
		const logs = globalLogs
			.filter((log) => log.playerId === pid || log.playerName === player.name)
			.map((log) => ({
				date: log.timestamp || "",
				action: cleanLogText([log.action, log.details].filter(Boolean).join(" - ")),
			}))
			.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

		const fallback = (player.serverLogs || []).map((h) => ({ date: h.date, action: cleanLogText(h.action || "") }));
		return [...logs, ...fallback].filter((entry) => entry.action !== "");
	}, [player, globalLogs]);

	const updatePlayerInventoryLocal = (playerId: number, updater: (inventory: IPlayer["inventory"]) => IPlayer["inventory"]) => {
		setPlayers(prev => prev.map(p => p.id === playerId ? { ...p, inventory: updater(p.inventory || []) } : p));
		setPlayer(prev => prev && prev.id === playerId ? { ...prev, inventory: updater(prev.inventory || []) } : prev);
	};

	// La cible cote Lua est l'id serveur (`source`), pas l'id du personnage (`id`).
	const inventoryTarget = (p: IPlayer) => ({ id: p.id, source: p.source ?? 0, online: p.online === true });

	// On ne pousse la modification qu'a la validation (blur / Entree) : chaque frappe
	// declenchait un remove + give cote serveur, ce qui deplacait le slot en cours d'edition.
	const commitInventoryAmount = (item: PlayerInventoryItem) => {
		if (!player) return;

		const raw = inventoryDraft[item.slot];
		setInventoryDraft(prev => {
			if (!(item.slot in prev)) return prev;
			const next = { ...prev };
			delete next[item.slot];
			return next;
		});

		if (raw === undefined) return;

		const parsed = parseInt(raw, 10);
		const count = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
		if (count === item.count) return;

		updatePlayerInventoryLocal(player.id, inventory =>
			inventory.map(invItem => invItem.slot === item.slot ? { ...invItem, count } : invItem)
		);
		fetchNui("nui:server-gestion-players:setItemAmount", { ...inventoryTarget(player), slot: item.slot, count });
	};

	// ─── Selection ───
	const toggleSelect = (id: number) => {
		setSelectedIds(prev => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id); else next.add(id);
			return next;
		});
	};

	const selectAll = () => {
		const ids = filtered.map(p => p.id);
		setSelectedIds(new Set(ids));
	};

	const deselectAll = () => setSelectedIds(new Set());

	const allSelected = filtered.length > 0 && filtered.every(p => selectedIds.has(p.id));

	// ─── Single player actions ───
	const executeAction = (type: string, payload: any, playerName: string) => {
		showConfirm({
			title: type,
			message: t("serverGestion.players.confirmSingle", type, playerName),
			onConfirm: () => fetchNui(`nui:server-gestion-players:${type.toLowerCase().replace(/ /g, '')}`, payload),
		});
	};

	const action = (type: string) => {
		if (!player) return;
		const mustAskReason = type === "Jail" || type === "Bannir" || type === "Warn" || type === "Wipe";
		if (!mustAskReason) {
			executeAction(type, { id: player.id, discord: player.discord }, player.name);
			return;
		}

		setPendingAction({
			type,
			id: player.id,
			discord: player.discord,
			name: player.name,
			reason: "",
			time: type === "Jail" ? "1" : (type === "Bannir" ? "24" : "")
		});
	};

	const confirmPendingAction = () => {
		if (!pendingAction) return;

		const payload: any = { id: pendingAction.id, discord: pendingAction.discord };

		if (pendingAction.type === "Jail" || pendingAction.type === "Bannir" || pendingAction.type === "Warn" || pendingAction.type === "Wipe") {
			const reason = pendingAction.reason.trim();
			if (!reason) return;
			payload.reason = reason;
		}

		if (pendingAction.type === "Jail" || pendingAction.type === "Bannir") {
			const time = Number(pendingAction.time);
			if (!Number.isFinite(time) || time < 0 || (pendingAction.type === "Jail" && time <= 0)) return;
			payload.time = time;
			if (pendingAction.type === "Bannir") {
				payload.banType = time <= 0 ? "perm" : "heures";
			}
		}

		executeAction(pendingAction.type, payload, pendingAction.name);
		setPendingAction(null);
	};

	// ─── Bulk actions ───
	const selectedPlayers = players.filter(p => selectedIds.has(p.id));

	const startBulkAction = (type: string) => {
		if (selectedIds.size === 0) return;
		const needsReason = type === "Bannir" || type === "Warn" || type === "Jail" || type === "Wipe";
		if (!needsReason) {
			showConfirm({
				title: t("serverGestion.players.bulkTitle", type, selectedIds.size),
				message: t("serverGestion.players.bulkMessage", type, selectedIds.size),
				onConfirm: () => {
					selectedPlayers.forEach(p => {
						fetchNui(`nui:server-gestion-players:${type.toLowerCase().replace(/ /g, '')}`, { id: p.id, discord: p.discord });
					});
					deselectAll();
				},
			});
			return;
		}
		setBulkAction({ type, reason: "", time: type === "Jail" ? "1" : (type === "Bannir" ? "24" : "") });
	};

	const confirmBulkAction = () => {
		if (!bulkAction) return;
		const reason = bulkAction.reason.trim();
		if (!reason) return;

		showConfirm({
			title: t("serverGestion.players.bulkTitle", bulkAction.type, selectedIds.size),
			message: t("serverGestion.players.bulkMessage", bulkAction.type, selectedIds.size),
			onConfirm: () => {
				selectedPlayers.forEach(p => {
					const payload: any = { id: p.id, discord: p.discord, reason };
					if (bulkAction.type === "Jail" || bulkAction.type === "Bannir") {
						const time = Number(bulkAction.time);
						payload.time = time;
						if (bulkAction.type === "Bannir") payload.banType = time <= 0 ? "perm" : "heures";
					}
					fetchNui(`nui:server-gestion-players:${bulkAction.type.toLowerCase().replace(/ /g, '')}`, payload);
				});
				deselectAll();
				setBulkAction(null);
			},
		});
	};

	return (
		<div className={styles.root}>
			<div className={styles.tabs}>
				<button className={`${styles.tab} ${tab === 'joueurs' ? styles.tabActive : ''}`} onClick={() => setTab('joueurs')}>
					<MediaCdn path="assets/icons" name="user.svg" />
					<span>{t("serverGestion.players.tabs.joueurs")}</span>
				</button>
			</div>


			{tab === 'joueurs' && <div className={styles.body}>
					{/* Col 1: Filter + Liste joueurs */}
					<div className={`${styles.column} ${styles.playerList}`}>
						<SectionHeader title={`${activeFilter === 'all' ? t("serverGestion.players.tabs.joueurs") : t(FILTERS.find(f => f.key === activeFilter)?.labelKey || 'serverGestion.players.tabs.joueurs')}${activeSort !== 'none' ? ` - ${t(SORTS.find(s => s.key === activeSort)?.labelKey || '')}` : ''}`} icon="user.svg" />
						<div className={styles.filtersRow}>
							<div className={styles.filterGroup}>
								{FILTERS.map(f => (
									<button
										key={f.key}
										className={`${styles.filterChip} ${activeFilter === f.key ? styles.filterChipActive : ''}`}
										onClick={() => setActiveFilter(f.key)}
										title={t(f.labelKey)}
									>
										<MediaCdn path="assets/icons" name={f.icon} />
									</button>
								))}
							</div>
							<div className={styles.filterDivider} />
							<div className={styles.filterGroup}>
								{SORTS.map(s => (
									<button
										key={s.key}
										className={`${styles.sortChip} ${activeSort === s.key ? styles.sortChipActive : ''}`}
										onClick={() => setActiveSort(activeSort === s.key ? 'none' : s.key)}
										title={t(s.labelKey)}
									>
										<MediaCdn path="assets/icons" name={s.icon} />
									</button>
								))}
							</div>
						</div>
						<div className={styles.selectBar}>
							<label className={styles.selectAllToggle}>
								<input type="checkbox" checked={allSelected} onChange={() => allSelected ? deselectAll() : selectAll()} />
								<span>{t("serverGestion.players.selectAll")}</span>
							</label>
							{selectedIds.size > 0 && <span className={styles.selectCount}>{t("serverGestion.players.selectCount", selectedIds.size)}</span>}
						</div>
						<div className={`${styles.listContent} ${styles.scrollbar}`}>
							{pendingNavId != null && !players.find(p => p.id === pendingNavId) && (
								<div className={`${styles.playerRow} ${styles.playerRowPending}`}>
									<div className={styles.playerRowContent}>
										<div className={styles.playerInfo}>
											<span className={styles.playerName}>{t("serverGestion.players.loading")}</span>
										</div>
										<div className={styles.playerMeta}>
											<span className={styles.playerId}>#{pendingNavId}</span>
										</div>
									</div>
								</div>
							)}
							{filtered.map(p => (
								<div key={p.id} className={`${styles.playerRow} ${player?.id === p.id ? styles.playerRowActive : ''} ${pendingNavId === p.id ? styles.playerRowPending : ''} ${selectedIds.has(p.id) ? styles.playerRowSelected : ''}`}>
									<input
										type="checkbox"
										className={styles.playerCheckbox}
										checked={selectedIds.has(p.id)}
										onChange={() => toggleSelect(p.id)}
										onClick={e => e.stopPropagation()}
									/>
									<div
										className={styles.playerRowContent}
										onClick={() => {
											setPlayer(p);
											fetchNui("nui:server-gestion-players:selectCharacter", {
												characterId: p.id,
												discord: p.discord,
												identifier: p.identifier || ""
											});
										}}
									>
										<div className={styles.playerInfo}>
											<span className={styles.playerName}>{p.name}</span>
											{(activeSort === 'money') && (
												<span className={styles.playerMoney}>{(p.bank + p.cash).toLocaleString()} $</span>
											)}
											{(activeSort === 'playtime') && (
												<span className={styles.playerPlaytime}>{getPlaytimeDisplay(p)}</span>
											)}
											{(activeFilter === 'warn') && (
												<span className={styles.playerWarns}>{t(p.warns > 1 ? "serverGestion.players.warnsPlural" : "serverGestion.players.warnsSingular", p.warns)}</span>
											)}
										</div>
										<div className={styles.playerMeta}>
											{p.online && <span className={styles.onlineDot} />}
											<span className={styles.playerId}>{p.id}</span>
										</div>
									</div>
								</div>
							))}
							{filtered.length === 0 && <div className={styles.emptyList}>{t("serverGestion.players.emptyList")}</div>}
						</div>
						<div className={styles.searchBar}>
							<input type="text" placeholder={t("serverGestion.players.searchPlaceholder")} value={search} onChange={e => setSearch(e.target.value)} />
						</div>
					</div>

					{/* Col 2: Fiche joueur + Premium */}
					<div className={`${styles.column} ${styles.sheetColumn}`}>
						{player ? (<>
							<div className={styles.playerSheet}>
								<SectionHeader title={t("serverGestion.players.sheet.title")} icon="user.svg" />
								<div className={`${styles.sheetContent} ${styles.scrollbar}`}>
									<div className={styles.sheetHeader}>
										<div className={styles.sheetId}>{player.id}</div>
										<div className={styles.sheetAvatar}>
											{player.image ? <img src={player.image} alt="" /> : <MediaCdn path="assets/gestion-serveur/crew" name="user.svg" />}
										</div>
										<div className={styles.sheetName}>
											<div className={styles.sheetLastName}>{player.name.split(' ')[1] || player.name}</div>
											<div className={styles.sheetFirstName}>{player.name.split(' ')[0]}</div>
										</div>
									</div>

									<SectionHeader title={t("serverGestion.players.sheet.informations")} subtitle icon="name.svg" />
									<FieldRow icon="discord.svg" iconPath="assets/animations" label={t("serverGestion.players.sheet.discord")}>
										{player.discord} <span className={styles.accountTag}>{t("serverGestion.players.sheet.accountTag")}</span>
									</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.creationDate")}>{player.dateCreation}</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.lastConnection")}>
										{player.lastConnection} <span className={styles.accountTag}>{t("serverGestion.players.sheet.accountTag")}</span>
									</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.playtime")}>
										{getPlaytimeDisplay(player)} <span className={styles.accountTag}>{t("serverGestion.players.sheet.accountTag")}</span>
									</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.warns")}>
										<span className={
											player.warns <= 0
												? styles.warnZero
												: player.warns <= 5
													? styles.warnMedium
													: styles.warnHigh
										}>
											{player.warns}
										</span> <span className={styles.accountTag}>{t("serverGestion.players.sheet.accountTag")}</span>
									</FieldRow>
									<FieldRow icon="user.svg" label={t("serverGestion.players.sheet.crew")}>{player.crew || '-'}</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.job")}>{player.job}</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.onDuty")}>
										<span style={{ color: player.onDuty ? '#5cd97f' : '#ff7a7a', fontWeight: 600 }}>
											{player.onDuty ? t("serverGestion.players.sheet.onDutyYes") : t("serverGestion.players.sheet.onDutyNo")}
										</span>
									</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.bank")}>{player.bank.toLocaleString()} $</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.cash")}>{player.cash.toLocaleString()} $</FieldRow>
									<FieldRow icon="name.svg" label={t("serverGestion.players.sheet.status")}>
										<span className={
											player.status === "Banni"
												? styles.statusBanned
												: player.status === "Hors ligne"
													? styles.statusOffline
													: styles.statusActive
										}>
											{player.status}
										</span>
									</FieldRow>

									<SectionHeader title={t("serverGestion.players.sheet.linkedCharacters")} subtitle icon="user.svg" />
									{(player.characters || []).map(c => (
										<div
											key={c.id}
											className={`${styles.characterRow} ${player.id === c.id ? styles.characterRowActive : ''}`}
											onClick={() => {
												if (player.id === c.id) return;
												fetchNui("nui:server-gestion-players:selectCharacter", {
													characterId: c.id,
													discord: player.discord,
													identifier: player.identifier || ""
												});
												if (isEnvBrowser()) {
													const found = players.find(p => p.id === c.id);
													if (found) setPlayer(found);
												}
											}}
										>
											<MediaCdn path="assets/gestion-serveur/crew" name="user.svg" />
											<span>{c.firstname} {c.lastname}</span>
										</div>
									))}
								</div>
							</div>
													</>) : (
							<div className={styles.emptyState}>
								<div className={styles.emptyIcon}>&#9776;</div>
								<div className={styles.emptyText}>{t("serverGestion.players.emptyState")}</div>
							</div>
						)}
					</div>

					{/* Col 3: Inventaire / Instances / Véhicules */}
					<div className={`${styles.column} ${styles.middlePanel}`}>
						{player ? (<>
							<div className={`${styles.subPanel} ${styles.inventoryPanel}`}>
								<SectionHeader title={t("serverGestion.players.inventory.title")} icon="name.svg" />
								{(() => {
									const types = [...new Set((player.inventory || []).map(i => i.type).filter(Boolean))];
									if (types.length === 0) return null;
									return (
										<div className={styles.invFilterBar}>
											<button className={`${styles.invFilterBtn} ${inventoryFilter === null ? styles.invFilterActive : ''}`} onClick={() => setInventoryFilter(null)}>{t("serverGestion.players.inventory.filterAll")}</button>
											{types.map(tp => (
												<button key={tp} className={`${styles.invFilterBtn} ${inventoryFilter === tp ? styles.invFilterActive : ''}`} onClick={() => setInventoryFilter(tp!)}>
													{t(`serverGestion.players.inventory.types.${tp}`) !== `serverGestion.players.inventory.types.${tp}` ? t(`serverGestion.players.inventory.types.${tp}`) : tp}
												</button>
											))}
										</div>
									);
								})()}
								<div className={`${styles.subPanelContent} ${styles.scrollbar}`}>
									{(player.inventory || []).filter(item => !inventoryFilter || item.type === inventoryFilter).map(item => (
										<div key={item.slot} className={styles.invRow}>
											<span className={styles.listRowSlot}>{item.slot}</span>
											<span className={styles.listRowName}>{item.name}</span>
											<input
												type="number"
												className={styles.invAmount}
												value={inventoryDraft[item.slot] ?? String(item.count)}
												min={0}
												onChange={e => setInventoryDraft(prev => ({ ...prev, [item.slot]: e.target.value }))}
												onBlur={() => commitInventoryAmount(item)}
												onKeyDown={e => {
													if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
													if (e.key === 'Escape') {
														setInventoryDraft(prev => {
															const next = { ...prev };
															delete next[item.slot];
															return next;
														});
														(e.target as HTMLInputElement).blur();
													}
												}}
											/>
											<button className={styles.invDeleteBtn} onClick={() => {
												updatePlayerInventoryLocal(player.id, (inventory) => inventory.filter(invItem => invItem.slot !== item.slot));
												fetchNui("nui:server-gestion-players:removeItem", { ...inventoryTarget(player), slot: item.slot });
											}}>
												<MediaCdn path="assets/icons" name="cross.svg" />
											</button>
										</div>
									))}
									{(player.inventory || []).length === 0 && <div className={styles.emptyList}>{t("serverGestion.players.inventory.empty")}</div>}
								</div>
							</div>
							<div className={styles.subPanel}>
								<SectionHeader title={t("serverGestion.players.instances.title")} icon="name.svg" />
								<div className={`${styles.subPanelContent} ${styles.scrollbar}`}>
									{(() => {
										const instances = Array.isArray(player.instances)
											? player.instances
											: Object.values(player.instances || {}) as any[];

										if (instances.length === 0) {
											return <div className={styles.emptyList}>{t("serverGestion.players.instances.empty")}</div>;
										}

										return instances.map((inst: any) => (
											<div key={inst.id} className={styles.instanceRow}>
												<img src="https://cdn.visionrp.fr/vision-cdn-v2/assets/catalogues/habitation/habitation.svg" alt="" className={styles.instanceIcon} />
												<span className={styles.listRowName}>{inst.name}</span>
												<button
													className={styles.instanceTpBtn}
													disabled={inst.canTp === false}
													onClick={() => fetchNui("nui:server-gestion-players:tpInstance", {
														id: player.id,
														instanceId: inst.id,
														source: player.source || 0,
														online: player.online ? 1 : 0,
														pos: inst.pos || null
													})}
												>
													{t("serverGestion.players.instances.tp")}
												</button>
											</div>
										));
									})()}
								</div>
							</div>
							<div className={styles.subPanel}>
								<SectionHeader title={t("serverGestion.players.vehicles.title")} icon="car.svg" iconPath="assets/gestion-serveur/crew" />
								<div className={`${styles.subPanelContent} ${styles.scrollbar}`}>
									{(player.vehicles || []).map((v, i) => (
										<div key={i} className={styles.listRow}>
											<MediaCdn path="assets/gestion-serveur/crew" name="car.svg" />
											<span className={styles.listRowName}>{v.model}</span>
										</div>
									))}
									{(player.vehicles || []).length === 0 && <div className={styles.emptyList}>{t("serverGestion.players.vehicles.empty")}</div>}
								</div>
							</div>
						</>) : null}
					</div>

					{/* Col 4: Logs */}
					<div className={`${styles.column} ${styles.rightPanel}`}>
						{player ? (<>
							<div className={styles.subPanel}>
								<SectionHeader title={t("serverGestion.players.logs.title")} icon="name.svg" />
								<div className={`${styles.subPanelContent} ${styles.scrollbar}`}>
									{selectedPlayerServerLogs.length > 0 ? selectedPlayerServerLogs.map((log, i) => (
										<div key={i} className={`${styles.logRow} ${onNavigateToLog ? styles.logRowClickable : ''}`} onClick={() => onNavigateToLog?.(player!.name, log.action)}>
											<span className={styles.logDate}>
												{(() => {
													const d = new Date(log.date);
													if (isNaN(d.getTime())) return log.date;
													const day = String(d.getDate()).padStart(2, '0');
													const month = String(d.getMonth() + 1).padStart(2, '0');
													const hours = String(d.getHours()).padStart(2, '0');
													const minutes = String(d.getMinutes()).padStart(2, '0');
													return <>{day}/{month} <span className={styles.logTime}>{hours}:{minutes}</span></>;
												})()}
											</span>
											<span className={styles.logMessage}>{log.action}</span>
										</div>
									)) : <div className={styles.emptyList}>{t("serverGestion.players.logs.empty")}</div>}
								</div>
							</div>
						</>) : null}
					</div>
				</div>}

			{/* ─── Footer: actions single + bulk ─── */}
			{tab === 'joueurs' && (selectedIds.size > 1 || player) && (
				<GestionActions className={styles.footer}>
					<div className={styles.footerActions}>
						{selectedIds.size > 1 ? (
							<>
								<Button label={t("serverGestion.players.actions.debanAll")} onClick={() => startBulkAction("Deban")} variant="save" />
								<Button label={t("serverGestion.players.actions.bannirAll")} onClick={() => startBulkAction("Bannir")} variant="danger" />
								<Button label={t("serverGestion.players.actions.warnAll")} onClick={() => startBulkAction("Warn")} variant="warning" />
							</>
						) : player ? (
							<>
								<Button label={t("serverGestion.players.actions.deban")} onClick={() => action("Deban")} variant="save" />
								<Button label={t("serverGestion.players.actions.bannir")} onClick={() => action("Bannir")} variant="danger" />
								<Button label={t("serverGestion.players.actions.warn")} onClick={() => action("Warn")} variant="warning" />
							</>
						) : null}
					</div>
				</GestionActions>
			)}

			{/* ─── Single action modal ─── */}
			{pendingAction && (
				<div className={confirmStyles.overlay} onClick={() => setPendingAction(null)}>
					<div className={confirmStyles.popup} onClick={(e) => e.stopPropagation()}>
						<div className={confirmStyles.header}>
							<span className={`${confirmStyles.icon} ${confirmStyles.iconDanger}`}><FaTriangleExclamation /></span>
							<span className={confirmStyles.title}>{pendingAction.type}</span>
						</div>
						<div className={confirmStyles.message}>{t("serverGestion.players.playerLabel")}: {pendingAction.name}</div>
						<div className={confirmStyles.form}>
							<label className={confirmStyles.label}>{t("serverGestion.players.reason")}</label>
							<input
								type="text"
								placeholder={t("serverGestion.players.reasonPlaceholder")}
								value={pendingAction.reason}
								onChange={(e) => setPendingAction(prev => prev ? { ...prev, reason: e.target.value } : prev)}
								className={confirmStyles.input}
							/>
							{(pendingAction.type === "Jail" || pendingAction.type === "Bannir") && (
								<>
									<label className={confirmStyles.label}>
										{pendingAction.type === "Jail" ? t("serverGestion.players.timeHours") : t("serverGestion.players.timeHoursPerm")}
									</label>
									<input
										type="number"
										min={pendingAction.type === "Jail" ? 1 : 0}
										placeholder={pendingAction.type === "Jail" ? t("serverGestion.players.timeJailPh") : t("serverGestion.players.timeBanPh")}
										value={pendingAction.time}
										onChange={(e) => setPendingAction(prev => prev ? { ...prev, time: e.target.value } : prev)}
										className={confirmStyles.input}
									/>
								</>
							)}
						</div>
						<div className={confirmStyles.actions}>
							<Button label={t("serverGestion.players.cancel")} onClick={() => setPendingAction(null)} className={confirmStyles.btn} />
							<Button label={t("serverGestion.players.validate")} onClick={confirmPendingAction} variant="save" className={confirmStyles.btn} />
						</div>
					</div>
				</div>
			)}

			{/* ─── Bulk action modal ─── */}
			{bulkAction && (
				<div className={confirmStyles.overlay} onClick={() => setBulkAction(null)}>
					<div className={confirmStyles.popup} onClick={(e) => e.stopPropagation()}>
						<div className={confirmStyles.header}>
							<span className={`${confirmStyles.icon} ${confirmStyles.iconDanger}`}><FaTriangleExclamation /></span>
							<span className={confirmStyles.title}>{t("serverGestion.players.bulkTitle", bulkAction.type, selectedIds.size)}</span>
						</div>
						<div className={confirmStyles.message}>
							{selectedPlayers.slice(0, 5).map(p => p.name).join(', ')}
							{selectedPlayers.length > 5 && ` ${t("serverGestion.players.andMore", selectedPlayers.length - 5)}`}
						</div>
						<div className={confirmStyles.form}>
							<label className={confirmStyles.label}>{t("serverGestion.players.reason")}</label>
							<input
								type="text"
								placeholder={t("serverGestion.players.reasonPlaceholder")}
								value={bulkAction.reason}
								onChange={(e) => setBulkAction(prev => prev ? { ...prev, reason: e.target.value } : prev)}
								className={confirmStyles.input}
							/>
							{(bulkAction.type === "Jail" || bulkAction.type === "Bannir") && (
								<>
									<label className={confirmStyles.label}>
										{bulkAction.type === "Jail" ? t("serverGestion.players.timeHours") : t("serverGestion.players.timeHoursPerm")}
									</label>
									<input
										type="number"
										min={bulkAction.type === "Jail" ? 1 : 0}
										placeholder={bulkAction.type === "Jail" ? t("serverGestion.players.timeJailPh") : t("serverGestion.players.timeBanPh")}
										value={bulkAction.time}
										onChange={(e) => setBulkAction(prev => prev ? { ...prev, time: e.target.value } : prev)}
										className={confirmStyles.input}
									/>
								</>
							)}
						</div>
						<div className={confirmStyles.actions}>
							<Button label={t("serverGestion.players.cancel")} onClick={() => setBulkAction(null)} className={confirmStyles.btn} />
							<Button label={t("serverGestion.players.validate")} onClick={confirmBulkAction} variant="save" className={confirmStyles.btn} />
						</div>
					</div>
				</div>
			)}
		</div>
	);
};

export default Players;
