import Portrait from "@/components/Portrait";
import styles from "./memberContainer.module.scss";
import {getCdnUrl} from "@/utils";
import {IDataMembers, Information, IPlayer, MemberStat} from "../../orga.type";
import {fetchNui} from "@/hook";
import { useT, t as tStatic } from "@/i18n";


type Props = {
    type: "crew" | "company" | "faction",
    membersReceived: IDataMembers[]
    handleChangeGrade: (member: IPlayer, up: boolean) => void;
    handleKickMember: (member: IPlayer) => void;
    actionMessage: string | null;
    selectedMember: { Information: Information } | null
    setSelectedMember: (member: { Information: Information } | null) => void;
    setSelectedName: (name: string | null) => void;
    maxRank?: number;
    rankLabels?: Record<string, string>;
};

export const RANK_LABEL_CREW     = ['', 'Recrues', 'Membres', 'Gradés', 'Co-Lead', 'Lead'];
export const RANK_LABEL_COMPANY  = ['', 'Stagiaire', 'Salarié', 'DRH', 'CO-PDG', 'PDG'];
export const RANK_LABEL_FACTION  = ['', 'Rookie', 'Officer', 'Supervisor', 'Command Staff', 'Chef'];

export const getRankLabel = (type: "crew" | "company" | "faction", idx: number): string => {
    const fallback = type === "crew" ? RANK_LABEL_CREW[idx] : type === "company" ? RANK_LABEL_COMPANY[idx] : RANK_LABEL_FACTION[idx];
    const key = `orgaManagement.ranks.${type}.${idx}`;
    const translated = tStatic(key);
    return translated === key ? (fallback || '') : translated;
};

const CREW_ACTIVITY_KEYS = [
    'drugs_sell',
    'heist',
    'drugs_production',
    'kill',
    'gofast',
    'gofast_maritime',
    'atm',
    'fleeca',
    'heist_entreprise',
    'racket',
    'yacht',
    'tablet_delivery',
    'recel',
] as const;

const formatPlaytime = (seconds: number): string => {
    if (!seconds || seconds <= 0) return tStatic("orgaManagement.member.zeroMin");
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours < 1) return tStatic("orgaManagement.member.minutesShort", minutes);
    return tStatic("orgaManagement.member.hoursShort", hours);
};

const formatStatValue = (s: MemberStat): string => {
    if (s.format === "duration") return formatPlaytime(Number(s.value) || 0);
    if (s.format === "money") return `$${(Number(s.value) || 0).toLocaleString()}`;
    return String(s.value ?? 0);
};

const MugshotImg = ({src}: {src: string}) => (
    <div className={styles.memberMugshot}>
        <img src={src} alt="" onError={(e) => {(e.target as HTMLImageElement).style.display = 'none';}}/>
    </div>
);

import {useState} from "react";

const MemberContainer = ({
    type,
    membersReceived,
    handleChangeGrade,
    handleKickMember,
    actionMessage,
    setSelectedMember,
    selectedMember,
    setSelectedName,
    maxRank,
    rankLabels,
}: Props) => {
    const t = useT();
    const [memberSorting, setMemberSorting] = useState<string>('hierarchy');

    const filtreMembers: Record<"crew" | "faction" | "company", { label: string; id: string }[]> = {
        crew: [
            {label: t("orgaManagement.member.sort.hierarchy"), id: 'hierarchy'},
            {label: t("orgaManagement.member.sort.influence"), id: 'influence'},
            {label: t("orgaManagement.member.sort.activity"), id: 'activity'},
        ],
        faction: [
            {label: t("orgaManagement.member.sort.hierarchy"), id: 'hierarchy'},
            {label: t("orgaManagement.member.sort.activity"), id: 'activity'},
        ],
        company: [
            {label: t("orgaManagement.member.sort.hierarchy"), id: 'hierarchy'},
            {label: t("orgaManagement.member.sort.activity"), id: 'activity'},
        ],
    };

    const members = membersReceived as any as IPlayer[];
    const selectedTyped = selectedMember as any as IPlayer | null;
    const selectedRank = selectedTyped?.rank ?? 0;

    const openMember = (member: IPlayer) => {
        if (!member?.Information) return;
        setSelectedMember(member);
        setSelectedName(member.fname + " " + member.lname);
        fetchNui('nui:orgaManagement:requestMemberCam', {identifier: member.identifier});
    };

    const closeMember = () => {
        setSelectedMember(null);
        setSelectedName(null);
        fetchNui('nui:orgaManagement:requestMemberCam', {identifier: null});
    };

    return (
        <div className={`${styles.subContainer} ${styles.members}`}>

            {/* Header */}
            <div className={styles.title} style={{marginTop: -13, transform: 'translateX(-3px)', display: 'flex', alignItems: 'center', gap: '10px'}}>
                {selectedMember ? (
                    <div className={styles.backButton} onClick={closeMember}>
                        <div className={styles.backCircle}>
                            <img style={{transform: 'scaleX(-1)'}} src={getCdnUrl("assets/icons", "next.svg")} alt={t("common.back")}/>
                        </div>
                        <span>{t("common.back")}</span>
                    </div>
                ) : <>{t("orgaManagement.member.membersHeader")}</>}
            </div>

            {/* ── LIST VIEW ── */}
            {!selectedMember && (
                <>
                    {/* Sorting tabs */}
                    <div className={styles.sorting} style={{flexShrink: 0}}>
                        {filtreMembers[type]?.map(e => (
                            <div
                                key={`sorting-${e.id}`}
                                className={`${styles.buttonElement} ${memberSorting === e.id ? styles.selected : ''}`}
                                onClick={() => setMemberSorting(e.id)}
                            >{e.label}</div>
                        ))}
                    </div>

                    <div className={styles.listScrollable}>

                    {/* Hiérarchie */}
                    {memberSorting === "hierarchy" && (() => {
                        const presentRanks: number[] = Array.from(new Set(members.map(m => m.rank))).sort((a, b) => b - a);
                        return presentRanks.map((rankLevel) => {
                            const group = members.filter((m) => m.rank === rankLevel);
                            if (!group.length) return null;
                            const label = (rankLabels && rankLabels[String(rankLevel)]) || getRankLabel(type, rankLevel);
                            const isTop = rankLevel === presentRanks[0];
                            return (
                                <div key={`hierarchy-${rankLevel}`}>
                                    <div className={styles.label} style={{marginTop: 25}}>
                                        {label}
                                    </div>
                                    <div className={styles.buttonList} style={{margin: '0 0 -1vh'}}>
                                        {group.map((p, i) => (
                                            <div
                                                key={`member-${p.identifier}`}
                                                className={`${styles.memberRow} ${isTop && i === 0 ? styles.highlighted : ''} ${!p.Information?.mugshot ? styles.memberRowNoMugshot : ''}`}
                                                onClick={() => openMember(p)}
                                            >
                                                {p.Information?.mugshot && <MugshotImg src={p.Information.mugshot}/>}
                                                <span className={styles.memberName}>{p.fname} {p.lname}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        });
                    })()}

                    {/* Influence (XP) — crew only */}
                    {memberSorting === "influence" && type === "crew" && (
                        <div>
                            <div className={styles.label} style={{marginTop: 25}}>XP</div>
                            <div className={styles.buttonList}>
                                {[...members].sort((a: any, b: any) => b.xp - a.xp).map((p: any, i) => (
                                    <div
                                        key={`influence-${p.identifier}`}
                                        className={`${styles.memberRow} ${i === 0 ? styles.highlighted : ''} ${!p.Information?.mugshot ? styles.memberRowNoMugshot : ''}`}
                                        onClick={() => openMember(p)}
                                    >
                                        {p.Information?.mugshot && <MugshotImg src={p.Information.mugshot}/>}
                                        <span className={styles.memberName}>{p.fname} {p.lname}</span>
                                        <span className={styles.memberStat}>{p.xp}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Activité — heures de jeu uniquement */}
                    {memberSorting === "activity" && (() => {
                        const label = type === "crew" ? t("orgaManagement.member.playHours") : t("orgaManagement.member.serviceHours");
                        const sorted = [...members].sort((a: any, b: any) => (b.time ?? 0) - (a.time ?? 0));

                        return (
                            <div key="activity-playtime">
                                <div className={styles.label} style={{marginTop: 25}}>{label}</div>
                                <div className={styles.buttonList}>
                                    {sorted.map((p, i) => (
                                        <div
                                            key={`activity-playtime-${p.identifier}`}
                                            className={`${styles.memberRow} ${i === 0 ? styles.highlighted : ''} ${!p.Information?.mugshot ? styles.memberRowNoMugshot : ''}`}
                                            onClick={() => openMember(p)}
                                        >
                                            {p.Information?.mugshot && <MugshotImg src={p.Information.mugshot}/>}
                                            <span className={styles.memberName}>{p.fname} {p.lname}</span>
                                            <span className={styles.memberStat}>{formatPlaytime((p as any).time ?? 0)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })()}

                    </div>
                </>
            )}

            {/* ── DETAIL VIEW ── */}
            {selectedMember && (
                <div className={styles.detailContainer}>

                    {/* Profil */}
                    <div className={styles.detailProfile}>
                        {selectedMember.Information.mugshot && (
                            <div className={styles.detailMugshot}>
                                <Portrait src={selectedMember.Information.mugshot} alt="" onError={(e) => {(e.target as HTMLImageElement).style.display = 'none';}}/>
                            </div>
                        )}
                        <div className={styles.detailInfos}>
                            <div className={styles.detailInfoItem}>
                                <span className={styles.detailInfoLabel}>{t("orgaManagement.member.role")}</span>
                                <span className={styles.detailInfoValue}>{selectedMember.Information.roles}</span>
                            </div>
                            <div className={styles.detailInfoItem}>
                                <span className={styles.detailInfoLabel}>{t("orgaManagement.member.seniority")}</span>
                                <span className={styles.detailInfoValue}>{selectedMember.Information.seniority}</span>
                            </div>
                            <div className={styles.detailInfoItem}>
                                <span className={styles.detailInfoLabel}>{t("orgaManagement.member.speciality")}</span>
                                <span className={styles.detailInfoValue}>{selectedMember.Information.speciality || t("common.unknown")}</span>
                            </div>
                        </div>
                    </div>

                    {/* Statistiques — spécifiques au type de job (police/medic/entreprise) */}
                    {(selectedMember.Information.stats?.length ?? 0) > 0 && (
                        <div className={styles.detailSection}>
                            <div className={styles.detailSectionTitle}>{t("orgaManagement.member.statistics")}</div>
                            <div className={styles.detailRows}>
                                {selectedMember.Information.stats!.map((s) => (
                                    <div key={s.key} className={styles.detailRow}>
                                        <span className={styles.detailRowRank}>{s.classement ?? '-'}</span>
                                        <span className={styles.detailRowLabel}>{t(`orgaManagement.stat.${s.key}`)}</span>
                                        <span className={styles.detailRowScore}>{formatStatValue(s)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Total (Temps de jeu, XP) — trié par classement */}
                    {(selectedMember.Information.classements ?? []).some((e) => e.type === "total") && (
                        <div className={styles.detailSection}>
                            <div className={styles.detailSectionTitle}>{t("orgaManagement.member.total")}</div>
                            <div className={styles.detailRows}>
                                {[...(selectedMember.Information.classements ?? [])]
                                    .filter((e) => e.type === "total")
                                    .sort((a, b) => a.classement - b.classement)
                                    .map((c) => (
                                        <div key={c.label} className={styles.detailRow}>
                                            <span className={styles.detailRowRank}>{c.classement}</span>
                                            <span className={styles.detailRowLabel}>{c.label}</span>
                                            <span className={styles.detailRowScore}>{c.score}</span>
                                        </div>
                                    ))}
                            </div>
                        </div>
                    )}

                    {/* Activités — uniquement pour les crews */}
                    {type === "crew" && (
                    <div className={styles.detailSection}>
                        <div className={styles.detailSectionTitle}>{t("orgaManagement.member.activities")}</div>
                        <div style={{fontSize: '11px', color: 'rgba(255,255,255,0.4)', fontWeight: 300, marginBottom: '-2px', paddingLeft: '2px'}}>{t("orgaManagement.member.ranking")}</div>
                        <div className={styles.activityScroll}>
                            {CREW_ACTIVITY_KEYS.map((key) => {
                                const label = t(`orgaManagement.activity.${key}`);
                                const found = (selectedMember.Information.classements ?? []).find(
                                    (c) => c.type === "activity" && c.label === label
                                );
                                return (
                                    <div key={key} className={styles.detailRow} style={{width: '100%', height: '50px', flexShrink: 0}}>
                                        <span className={styles.detailRowRank}>{found?.classement ?? '-'}</span>
                                        <span className={styles.detailRowLabel}>{label}</span>
                                        <span className={styles.detailRowScore}>{found?.score ?? 0}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    )}

                    {/* Statut */}
                    <div className={styles.detailSection}>
                        <div className={styles.detailSectionTitle}>{t("orgaManagement.member.status")}</div>
                        <div className={styles.detailStatus}>
                            <span className={styles.detailStatusDot} style={{background: selectedMember.Information.status ? "#4caf50" : "#f44336"}}/>
                            <span>{selectedMember.Information.status ? t("orgaManagement.member.online") : t("orgaManagement.member.offline")}</span>
                        </div>
                    </div>

                    {actionMessage && <p className={styles.detailActionMessage}>{actionMessage}</p>}

                    {/* Actions */}
                    <div className={styles.detailActions}>
                        <div
                            className={styles.detailActionPromote}
                            style={selectedRank >= (maxRank ?? 5) ? {opacity: 0.3, pointerEvents: 'none'} : undefined}
                            onClick={() => handleChangeGrade(selectedMember as any, true)}
                        >{t("orgaManagement.member.promote")}</div>
                        <div
                            className={styles.detailActionDemote}
                            style={selectedRank <= 1 ? {opacity: 0.3, pointerEvents: 'none'} : undefined}
                            onClick={() => handleChangeGrade(selectedMember as any, false)}
                        >{t("orgaManagement.member.demote")}</div>
                        <div
                            className={styles.detailActionKick}
                            onClick={() => handleKickMember(selectedMember as any)}
                        >{t("orgaManagement.member.kick")}</div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default MemberContainer;
