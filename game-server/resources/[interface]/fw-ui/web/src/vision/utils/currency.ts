import { getConfig } from "@/config";

export const getCurrencySymbol = (): string => {
	return getConfig().currencySymbol || "$";
};

export const getCurrencyImage = (): string => {
	return getConfig().currencyImage || "";
};

export const formatCurrency = (amount: number | string): string => {
	const symbol = getCurrencySymbol();
	const num = typeof amount === "string" ? parseFloat(amount) : amount;
	if (isNaN(num)) return `0 ${symbol}`;
	const formatted = Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
	return `${formatted} ${symbol}`;
};
