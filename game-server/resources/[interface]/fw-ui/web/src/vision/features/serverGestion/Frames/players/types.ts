export interface PlayerCharacter {
	id: number;
	firstname: string;
	lastname: string;
	mugshot?: string;
}

export interface PlayerLog {
	date: string;
	message: string;
}

export interface PlayerVehicle {
	model: string;
	plate: string;
}

export interface PlayerInstance {
	id: number;
	name: string;
	canTp?: boolean;
	pos?: { x: number; y: number; z: number };
}

export interface PlayerInventoryItem {
	slot: number;
	name: string;
	count: number;
	type?: string;
}

export interface PlayerPremium {
	status: string;
	vcoins: number;
	history: { date: string; action: string }[];
}

export interface IPlayer {
	id: number;
	source?: number;
	name: string;
	discord: string;
	identifier?: string;
	uuid?: string;
	dateCreation: string;
	lastConnection: string;
	playtime: number;
	playtimeLabel?: string;
	warns: number;
	crew: string;
	job: string;
	onDuty?: boolean;
	bank: number;
	cash: number;
	status: string;
	image: string;
	characters: PlayerCharacter[];
	vehicles: PlayerVehicle[];
	instances: PlayerInstance[];
	inventory: PlayerInventoryItem[];
	serverLogs?: { date: string; action: string }[];
	premium: PlayerPremium;
	online: boolean;
}
