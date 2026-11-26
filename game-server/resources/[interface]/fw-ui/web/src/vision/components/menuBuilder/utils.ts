import { getCurrencySymbol } from "@utils/currency";

export const formatNumberForDollar = (value: number) => {
	const formatted = new Intl.NumberFormat("de-DE", {
		minimumFractionDigits: 0,
		maximumFractionDigits: 0,
	}).format(value);
	return `${formatted} ${getCurrencySymbol()}`;
};

export const setArrayLength = (array: any[], target: number) => {
	const _array = [...array];
	for (let i = array.length; i <= target - 1; i++) {
		_array.push({ isPlaceholder: true });
	}
	return _array;
};
