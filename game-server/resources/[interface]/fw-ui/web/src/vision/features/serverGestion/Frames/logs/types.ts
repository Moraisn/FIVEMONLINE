export type LogCategory = 'players' | 'economy' | 'inventory' | 'vehicles' | 'staff' | 'society' | 'illegal' | 'chat' | 'anticheat';

export type LogLevel = 'info' | 'warning' | 'error' | 'success';

export interface LogEntry {
	id: string;
	category: LogCategory;
	level: LogLevel;
	timestamp: string;
	playerName: string;
	playerId: string;
	action: string;
	details: string;
	metadata?: Record<string, string>;
	mugshot?: string;
}

export interface LogCategoryInfo {
	id: LogCategory;
	label: string;
	labelKey?: string;
	icon: string;
	iconPath: string;
}
