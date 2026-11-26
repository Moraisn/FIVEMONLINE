import styles from "./manageContainer.module.scss";
import { useEffect, useRef, useState } from "react";
import { fetchNui } from "@/hook";
import { IManagement } from "@/features/orgaManagement/orga.type.ts";
import { useT } from "@/i18n";

type Props = {
    permissions: IManagement[];
    type: "crew" | "company" | "faction";
    canManageGrades?: boolean;
    ownGrade?: number;
};

type EditableGrade = { key: string; name?: string; label: string };

const PencilIcon = ({ onClick }: { onClick: (e: React.MouseEvent) => void }) => (
    <button type="button" className={styles.rowAction} onClick={onClick}>
        <svg width="14" height="14" viewBox="0 0 24 24">
            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        </svg>
    </button>
);

const ManageContainer = ({ permissions, type, canManageGrades, ownGrade }: Props) => {
    const t = useT();
    const MANAGEMENT_RANK_LABEL = ['', t("orgaManagement.manage.roles"), t("orgaManagement.manage.permissions"), t("orgaManagement.manage.access")];
    const [selectedPermissions, setSelectedPermissions] = useState<any[]>([]);
    const [selectedManagementIdx, setSelectedManagementIdx] = useState(0);
    const [currentSelectedGrade, setCurrentSelectedGrade] = useState<string | null>(null);

    // Rename state: { originalFname -> newName }
    const [renames, setRenames] = useState<Record<string, string>>({});
    const [editingRole, setEditingRole] = useState<string | null>(null);
    const [editingValue, setEditingValue] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const gradeRows = permissions.filter(e => e.id === 1);
    const gradeNums = gradeRows.map(g => g.grade ?? 0);
    const patronGrade = gradeNums.length ? Math.max(...gradeNums) : 0;
    const descNums = [...gradeNums].sort((a, b) => b - a);
    const copatronGrade = descNums.length > 1 ? descNums[1] : patronGrade;
    const ceiling = Math.min(copatronGrade, ownGrade ?? 0);
    const gradeAdmin = canManageGrades === true;

    const protectedRows = gradeRows
        .filter(g => (g.grade ?? 0) >= ceiling)
        .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0));

    const newKeyRef = useRef(0);
    const [editable, setEditable] = useState<EditableGrade[]>([]);
    const [gradesDirty, setGradesDirty] = useState(false);

    const [editingGradeKey, setEditingGradeKey] = useState<string | null>(null);
    const [editingGradeValue, setEditingGradeValue] = useState('');
    const gradeInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const init = gradeRows
            .filter(g => (g.grade ?? 0) < ceiling)
            .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0))
            .map(g => ({ key: 'g' + (g.gradeName ?? g.grade), name: g.gradeName, label: g.fname }));
        setEditable(init);
        setGradesDirty(false);
        setEditingGradeKey(null);
    }, [permissions]);

    useEffect(() => {
        if (editingGradeKey && gradeInputRef.current) {
            gradeInputRef.current.focus();
            gradeInputRef.current.select();
        }
    }, [editingGradeKey]);

    const moveEditable = (idx: number, dir: -1 | 1) => {
        setEditable(prev => {
            const j = idx + dir;
            if (j < 0 || j >= prev.length) return prev;
            const arr = [...prev];
            const tmp = arr[idx]; arr[idx] = arr[j]; arr[j] = tmp;
            return arr;
        });
        setGradesDirty(true);
    };
    const removeEditable = (idx: number) => { setEditable(prev => prev.filter((_, i) => i !== idx)); setGradesDirty(true); };
    const addEditable = () => { setEditable(prev => [...prev, { key: 'new' + (newKeyRef.current++), label: t("orgaManagement.manage.newGrade") }]); setGradesDirty(true); };

    const startGradeEdit = (e: React.MouseEvent, key: string, label: string) => {
        e.stopPropagation();
        setEditingGradeKey(key);
        setEditingGradeValue(label);
    };
    const commitGradeEdit = () => {
        if (!editingGradeKey) return;
        const trimmed = editingGradeValue.trim();
        setEditable(prev => prev.map(g => g.key === editingGradeKey ? { ...g, label: trimmed || g.label } : g));
        setEditingGradeKey(null);
        setGradesDirty(true);
    };

    const selectGradeForPerms = (row: IManagement | undefined) => {
        if (!row || !row.permission) return;
        setSelectedPermissions(row.permission);
        setCurrentSelectedGrade(row.fname);
    };

    useEffect(() => {
        if (permissions?.length > 0) {
            const first = permissions[0];
            if (first.permission) {
                setSelectedPermissions(first.permission);
                setCurrentSelectedGrade(first.fname);
            }
        }
    }, [permissions]);

    useEffect(() => {
        if (editingRole && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [editingRole]);

    const startEdit = (e: React.MouseEvent, originalName: string) => {
        e.stopPropagation();
        setEditingRole(originalName);
        setEditingValue(renames[originalName] ?? originalName);
    };

    const commitEdit = () => {
        if (editingRole === null) return;
        const trimmed = editingValue.trim();
        setRenames(prev => {
            const next = { ...prev };
            if (trimmed && trimmed !== editingRole) {
                next[editingRole] = trimmed;
            } else {
                delete next[editingRole];
            }
            return next;
        });
        setEditingRole(null);
    };

    const handlePermissionsChange = (perms: any[], index: number, toggle?: boolean) => {
        const updated = perms.map(permission => ({ ...permission }));
        if (toggle) updated[index].IsAcces = !updated[index].IsAcces;
        setSelectedPermissions(updated);
    };

    const [cooldown, setCooldown] = useState(false);

    const saveAll = async () => {
        if (cooldown) return;
        setCooldown(true);
        setTimeout(() => setCooldown(false), 4000);
        if (gradeAdmin && (gradesDirty || Object.keys(renames).length > 0)) {
            const payload = [...editable].reverse().map(g => ({ name: g.name ?? '', label: (g.label || '').trim() || t("orgaManagement.manage.newGrade") }));
            const labels: Record<string, string> = {};
            protectedRows.forEach(p => {
                if (p.gradeName && renames[p.fname]) labels[p.gradeName] = renames[p.fname];
            });
            await fetchNui('nui:orgaManagement:saveGrades', { grades: payload, labels });
        }
        fetchNui('nui:orgaManagement:UpdateRoles', {
            type,
            grade: currentSelectedGrade,
            gradeName: permissions.find(row => row.fname === currentSelectedGrade)?.gradeName,
            permissions: selectedPermissions,
            renames,
        });
    };

    return (
        <div className={`${styles.subContainer} ${styles.management}`}>
            <div className={styles.title} style={{ marginTop: -13, transform: 'translateX(-3px)' }}>{t("orgaManagement.manage.title")}</div>

            {[1, 2, 3].map((sectionId) => (
                <div key={sectionId}>
                    <div className={styles.label} style={{ marginTop: 40 }}>
                        {MANAGEMENT_RANK_LABEL[sectionId]}
                    </div>
                    <div className={styles.buttonList}>
                        {/* Roles / grade rows */}
                        {sectionId === 1 && gradeAdmin ? (
                            <>
                                {protectedRows.map((p, i) => {
                                    const isSelected = currentSelectedGrade === p.fname;
                                    const isEditing = editingRole === p.fname;
                                    const displayName = (renames[p.fname] ?? p.fname) + (p.lname ? ' ' + p.lname : '');
                                    return (
                                        <div
                                            key={'prot-' + i}
                                            className={`${styles.buttonElement} ${styles.gradeRow} ${isSelected ? styles.selected : ''}`}
                                            onClick={() => { if (!isEditing) selectGradeForPerms(p); }}
                                        >
                                            {isEditing ? (
                                                <input
                                                    ref={inputRef}
                                                    className={styles.roleInput}
                                                    value={editingValue}
                                                    onChange={e => setEditingValue(e.target.value)}
                                                    onBlur={commitEdit}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') commitEdit();
                                                        if (e.key === 'Escape') setEditingRole(null);
                                                    }}
                                                    onClick={e => e.stopPropagation()}
                                                />
                                            ) : (
                                                <span>{displayName}</span>
                                            )}
                                            {p.editRoleName && !isEditing && <div className={styles.rowActions}><PencilIcon onClick={(e) => startEdit(e, p.fname)} /></div>}
                                        </div>
                                    );
                                })}
                                {editable.map((g, i) => {
                                    const src = g.name ? gradeRows.find(r => r.gradeName === g.name) : undefined;
                                    const isSelected = !!src && currentSelectedGrade === src.fname;
                                    const isEditing = editingGradeKey === g.key;
                                    return (
                                        <div
                                            key={g.key}
                                            className={`${styles.buttonElement} ${styles.gradeRow} ${isSelected ? styles.selected : ''}`}
                                            onClick={() => { if (!isEditing) selectGradeForPerms(src); }}
                                        >
                                            {isEditing ? (
                                                <input
                                                    ref={gradeInputRef}
                                                    className={styles.roleInput}
                                                    value={editingGradeValue}
                                                    onChange={e => setEditingGradeValue(e.target.value)}
                                                    onBlur={commitGradeEdit}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') commitGradeEdit();
                                                        if (e.key === 'Escape') setEditingGradeKey(null);
                                                    }}
                                                    onClick={e => e.stopPropagation()}
                                                />
                                            ) : (
                                                <span>{g.label}</span>
                                            )}
                                            <div className={styles.rowActions}>
                                                {!isEditing && <PencilIcon onClick={(e) => startGradeEdit(e, g.key, g.label)} />}
                                                <button type="button" className={styles.rowAction} disabled={i === 0} onClick={(e) => { e.stopPropagation(); moveEditable(i, -1); }}>▲</button>
                                                <button type="button" className={styles.rowAction} disabled={i === editable.length - 1} onClick={(e) => { e.stopPropagation(); moveEditable(i, 1); }}>▼</button>
                                                <button type="button" className={styles.rowAction} onClick={(e) => { e.stopPropagation(); removeEditable(i); }}>✕</button>
                                            </div>
                                        </div>
                                    );
                                })}
                                <div className={styles.buttonElement} style={{ justifyContent: 'center', cursor: 'pointer', opacity: 0.85 }} onClick={addEditable}>
                                    + {t("orgaManagement.manage.addGrade")}
                                </div>
                            </>
                        ) : (
                            permissions.filter(e => e.id === sectionId).map((p, i) => {
                                const isSelected = selectedManagementIdx === i;
                                const isEditing = sectionId === 1 && editingRole === p.fname;
                                const displayName = (renames[p.fname] ?? p.fname) + (p.lname ? ' ' + p.lname : '');

                                return (
                                    <div
                                        key={sectionId + '-' + i}
                                        className={`${styles.buttonElement} ${sectionId === 1 ? styles.gradeRow : ''} ${isSelected ? styles.selected : ''}`}
                                        onClick={() => {
                                            if (isEditing) return;
                                            handlePermissionsChange(p.permission, i, false);
                                            setSelectedManagementIdx(i);
                                            setCurrentSelectedGrade(p.fname);
                                        }}
                                    >
                                        {isEditing ? (
                                            <input
                                                ref={inputRef}
                                                className={styles.roleInput}
                                                value={editingValue}
                                                onChange={e => setEditingValue(e.target.value)}
                                                onBlur={commitEdit}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') commitEdit();
                                                    if (e.key === 'Escape') setEditingRole(null);
                                                }}
                                                onClick={e => e.stopPropagation()}
                                            />
                                        ) : (
                                            <span>{displayName}</span>
                                        )}

                                        {sectionId === 1 && p.editRoleName && !isEditing && (
                                            <div className={styles.rowActions}><PencilIcon onClick={(e) => startEdit(e, p.fname)} /></div>
                                        )}
                                    </div>
                                );
                            })
                        )}

                        {/* Permissions toggles for selected grade */}
                        {selectedPermissions.filter(e => e.id === sectionId).map((perm) => {
                            const idx = selectedPermissions.indexOf(perm);
                            const checkboxId = `checkbox-${idx}`;
                            return (
                                <div key={idx} className={styles.buttonElement}>
                                    <span>{perm.fname} {perm.lname}</span>
                                    <input
                                        type="checkbox"
                                        checked={perm.IsAcces}
                                        className={styles.toggle}
                                        id={checkboxId}
                                        onChange={() => handlePermissionsChange(selectedPermissions, idx, true)}
                                    />
                                    <label htmlFor={checkboxId}></label>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}

            <div
                className={`${styles.submit} ${cooldown ? styles.disabled : ''}`}
                style={{ marginTop: 42 }}
                onClick={saveAll}
            >
                {t("common.save")}
            </div>
        </div>
    );
};

export default ManageContainer;
