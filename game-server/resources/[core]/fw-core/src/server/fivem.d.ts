// Déclarations minimales des API serveur FiveM utilisées (remplaçables par @citizenfx/server).
// Chaque native listée ici doit figurer dans docs/NATIVE_RESEARCH.md.
declare function on(event: string, handler: (...args: any[]) => void): void;
declare function onNet(event: string, handler: (...args: any[]) => void): void;
declare function emit(event: string, ...args: any[]): void;
declare function emitNet(event: string, target: number | string, ...args: any[]): void;
declare function GetPlayerIdentifierByType(src: string, kind: string): string | null;
declare function GetPlayerName(src: string): string;
declare function GetPlayerEndpoint(src: string): string;
declare function GetPlayerPed(src: string | number): number;
declare function GetPlayers(): string[];
declare function GetEntityCoords(entity: number): number[];
declare function GetEntityHeading(entity: number): number;
declare function DoesEntityExist(entity: number): boolean;
declare function IsPlayerAceAllowed(src: string | number, ace: string): boolean;
declare function GetConvar(name: string, def: string): string;
declare function GetConvarInt(name: string, def: number): number;
declare function SetPlayerRoutingBucket(src: string, bucket: number): void;
declare function DropPlayer(src: string, reason: string): void;
declare function GetCurrentResourceName(): string;
declare function GetInvokingResource(): string | null;
declare function Player(src: number | string): { state: { set(key: string, value: unknown, replicated: boolean): void; [k: string]: any } };
declare const exports: Record<string, any> & ((name: string, fn: (...args: any[]) => any) => void);
declare const source: number;
