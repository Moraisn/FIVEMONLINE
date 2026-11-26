import React, { useMemo } from "react";
import { InventoryCategory } from "../types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { useT } from "@/i18n";

interface Props {
	current: InventoryCategory;
	accessoriesOnly?: boolean;
	onChange: (category: InventoryCategory) => void;
}

const InventoryCategoriesNavigation: React.FC<Props> = props => {
	const t = useT();
	// Active toujours en position 1 (barre large), les autres en icônes après dans l'ordre original
	const array = useMemo(() => {
		const _array = [
			{ id: 'items', image: 'items', label: t("inventory.categories.items") },
			{ id: 'keys', image: 'key', label: t("inventory.categories.keys") },
			{ id: 'weapons', image: 'weapon', label: t("inventory.categories.weapons") },
			{ id: 'clothes', image: 'tshirt', label: t("inventory.categories.clothes") },
		];
		if (props.accessoriesOnly) return [{ ..._array[0], label: 'Accessoires' }];
		return [..._array.filter(e => e.id === props.current), ..._array.filter(e => e.id !== props.current)];
	}, [props.current, props.accessoriesOnly, t]);

	return (
		<div className="category-navigation">
			{array.map(e => {
				const isActive = props.current == e.id;
				return (
					<div
						key={e.id}
						className={isActive ? "navigation active" : "navigation"}
							onClick={() => {
								if (isActive) return;
								props.onChange(e.id as InventoryCategory);
							}}
						>
							<div style={{ width: e.id == "items" && isActive ? 28 : 22, height: e.id == "items" && isActive ? 28 : 22, marginTop: e.id == "items" && !isActive ? -10 : 0, marginLeft: e.id == "items" && !isActive ? -10 : 0 }}>
								{props.accessoriesOnly ? <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <circle cx="10" cy="10" r="8.5" />
                                    <circle cx="10" cy="10" r="5.4" />
                                    <circle cx="10" cy="10" r="2" fill="currentColor" stroke="none" />
                                    <circle cx="17" cy="17" r="6.5" fill="currentColor" stroke="none" />
                                    <path d="M17 13v8m-4-4h8" stroke="#25282c" strokeWidth="1.6" />
                                  </svg> : <MediaCdn path="assets/icons" name={`${e.image}.svg`} />}
							</div>
							{isActive && (
								<span className="navigation-label">{e.label}</span>
							)}
						</div>
				);
			})}
		</div>
	);
};

export default InventoryCategoriesNavigation;
