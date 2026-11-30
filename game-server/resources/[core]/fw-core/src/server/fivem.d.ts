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
declare function GetPedSourceOfDeath(ped: number): number;
declare function GetResourceKvpInt(key: string): number;
declare function SetResourceKvpInt(key: string, value: number): void;
declare function GetAllVehicles(): number[];
declare function GetEntityVelocity(entity: number): number[];
declare function GetPedInVehicleSeat(vehicle: number, seat: number): number;
declare function RegisterCommand(name: string, handler: (src: number, args: string[], raw: string) => void, restricted: boolean): void;
declare function DoesEntityExist(entity: number): boolean;
declare function IsPlayerAceAllowed(src: string | number, ace: string): boolean;
declare function GetConvar(name: string, def: string): string;
declare function GetConvarInt(name: string, def: number): number;
declare function SetPlayerRoutingBucket(src: string, bucket: number): void;
declare function DropPlayer(src: string, reason: string): void;
// Staff (services/staff.ts) — NATIVE_RESEARCH §Staff
declare function GetPlayerPing(src: string): number;
declare function GetPlayerRoutingBucket(src: string): number;
declare function SetEntityCoords(entity: number, x: number, y: number, z: number, alive: boolean, deadFlag: boolean, ragdoll: boolean, clearArea: boolean): void;
declare function FreezeEntityPosition(entity: number, toggle: boolean): void;
declare function GetEntityHealth(entity: number): number;
// Police (services/police.ts)
declare function NetworkGetEntityFromNetworkId(netId: number): number;
declare function DeleteEntity(entity: number): void;
declare function GetEntityType(entity: number): number;
declare function IsPedAPlayer(ped: number): boolean;
// Véhicules (services/vehicles.ts)
declare function CreateVehicleServerSetter(model: number, type: string, x: number, y: number, z: number, heading: number): number;
declare function GetHashKey(name: string): number;
// Inventaire / armes (services/inventory.ts)
declare function GiveWeaponToPed(ped: number, weapon: number, ammo: number, hidden: boolean, equipNow: boolean): void;
declare function RemoveAllPedWeapons(ped: number, includeGadgets: boolean): void;
declare function SetPedArmour(ped: number, amount: number): void;
declare function SetEntityHeading(entity: number, heading: number): void;
declare function CreatePed(pedType: number, model: number, x: number, y: number, z: number, heading: number, isNetwork: boolean, scriptHost: boolean): number;
declare function SetEntityOrphanMode(entity: number, mode: number): void;
declare function SetVehicleNumberPlateText(vehicle: number, plate: string): void;
declare function GetVehicleNumberPlateText(vehicle: number): string;
declare function NetworkGetNetworkIdFromEntity(entity: number): number;
declare function SetPedIntoVehicle(ped: number, vehicle: number, seat: number): void;
declare function GetVehiclePedIsIn(ped: number, lastVehicle: boolean): number;
declare function SetVehicleDoorsLocked(vehicle: number, status: number): void;
declare function GetVehicleDoorLockStatus(vehicle: number): number;
declare function GetVehicleEngineHealth(vehicle: number): number;
declare function GetVehicleBodyHealth(vehicle: number): number;
declare function GetVehiclePetrolTankHealth(vehicle: number): number;
declare function Entity(entity: number): { state: { set(key: string, value: unknown, replicated: boolean): void; [k: string]: any } };
// Gestion (services/server.ts, services/config.ts)
declare function GetNumResources(): number;
declare function GetResourceByFindIndex(i: number): string;
declare function GetResourceState(name: string): string;
declare function StartResource(name: string): boolean;
declare function StopResource(name: string): boolean;
declare function ExecuteCommand(cmd: string): void;
declare const GlobalState: { set(key: string, value: unknown, replicated: boolean): void; [k: string]: any };
declare function GetCurrentResourceName(): string;
declare function GetInvokingResource(): string | null;
declare function Player(src: number | string): { state: { set(key: string, value: unknown, replicated: boolean): void; [k: string]: any } };
declare const exports: Record<string, any> & ((name: string, fn: (...args: any[]) => any) => void);
declare const source: number;
