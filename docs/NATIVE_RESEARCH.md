# NATIVE_RESEARCH

Référence : https://docs.fivem.net/natives/ · https://docs.fivem.net/docs/ · https://github.com/citizenfx/fivem
Colonne **Test** : `non testé` tant qu'aucune exécution sur un client/serveur FiveM réel n'a eu lieu. **Aucune native ci-dessous n'a encore été testée** (pas de FXServer dans l'environnement de cette session). Les noms proviennent de la documentation et de la connaissance de l'équipe ; chacun doit être revérifié sur la référence avant implémentation.

## 1. Identité et réseau
| Fonctionnalité | Natives / API | Contexte | Limitations | Test | Stratégie |
|---|---|---|---|---|---|
| Identifiants joueur | `GetPlayerIdentifierByType(src, 'license'/'license2'/'fivem'/'discord')`, `GetPlayerIdentifiers`, `GetPlayerTokens` | Serveur | Discord absent si client non lié ; `license2` absent sur certains comptes | non testé | Clé primaire de compte = `license2` sinon `license` ; autres identifiants en table liée ; tokens pour détection de ban evasion |
| File de connexion | `playerConnecting` + `deferrals.defer/update/presentCard/done` | Serveur | Adaptive Cards limitées | non testé | Vérif. sanctions + maintenance + création de compte |
| Synchronisation d'état | `Player(src).state`, `Entity(ent).state`, `GlobalState`, `AddStateBagChangeHandler` | Les deux | Client peut écrire ses propres bags si non protégé → n'utiliser que des clés écrites côté serveur (`replicated=true`), le client ne fait que lire ; `sv_filterRequestControl` | non testé | État public répliqué (crew, wanted, passif). Données sensibles jamais dans des bags |
| Instances | `SetPlayerRoutingBucket`, `SetEntityRoutingBucket`, `SetRoutingBucketPopulationEnabled`, `SetRoutingBucketEntityLockdownMode` | Serveur | Voix pma-voice doit suivre le bucket ; entités créées client dans un bucket « strict » refusées | non testé | Bucket par instance de mission/braquage/propriété, lockdown `strict` + spawn serveur |
| Entités serveur | `CreateVehicleServerSetter`, `CreatePed` (RPC), `NetworkGetEntityOwner`, `SetEntityOrphanMode`, `DeleteEntity`, événement `entityCreating`/`entityRemoved` | Serveur | Création RPC dépend d'un client proche (owner) ; `CreateVehicleServerSetter` ne demande pas de client | non testé | Véhicules joueurs via `CreateVehicleServerSetter` ; PNJ police via `CreatePed` + orphan mode « keep » pendant l'incident puis nettoyage directeur |
| Population | convar `onesync_population`, `SetRoutingBucketPopulationEnabled`, client `SetPedDensityMultiplierThisFrame`, `SetVehicleDensityMultiplierThisFrame` | Les deux | Multiplicateurs « ThisFrame » = boucle par frame | non testé | Densité contrôlée par zone via une boucle unique côté client |

## 2. Police
| Fonctionnalité | Natives | Contexte | Limitations | Test | Stratégie |
|---|---|---|---|---|---|
| Désactiver le wanted natif | `SetMaxWantedLevel(0)`, `ClearPlayerWantedLevel`, `SetPoliceIgnorePlayer`, `EnableDispatchService(i,false)` (i = 1..15), `SetDispatchCopsForPlayer` | Client | Le wanted natif est local au client, non autoritatif en OneSync | non testé | Couper le natif, état serveur (D-107) |
| Comportement PNJ policier | `SetPedAsCop`, `SetPedRelationshipGroupHash`/`AddRelationshipGroup`, `SetRelationshipBetweenGroups`, `SetPedCombatAttributes`, `SetPedCombatAbility`, `SetPedAccuracy` | Client (owner) | Doit être réappliqué si l'owner réseau change | non testé | Script IA côté owner, configuration rejouée sur `entity.state['fw:ai']` |
| Poursuite véhicule | `TaskVehicleChase`, `SetTaskVehicleChaseBehaviorFlag`, `SetTaskVehicleChaseIdealPursuitDistance`, `TaskVehicleDriveToCoordLongrange`, `SetDriveTaskDrivingStyle` | Client (owner) | Tâches perdues lors d'une migration d'owner | non testé | Ré-émission de la tâche à la migration (détection via `NetworkGetEntityOwner` côté serveur + bag) |
| Combat / arrestation | `TaskCombatPed`, `TaskArrestPed`, `TaskAimGunAtEntity`, `TaskGoToEntity`, `TaskHandsUp` | Client | `TaskArrestPed` ne fonctionne pas sur un joueur réseau de manière fiable | non testé | Arrestation = mécanique custom (menottage : animation + état serveur) |
| Barrages | `CreateVehicleServerSetter`, `SetVehicleSiren`, `TaskStartScenarioInPlace` | Serveur + owner | Coût en entités | non testé | Réservé niveaux 3+, budget directeur |
| Hélicoptère | `TaskHeliChase`, `TaskHeliMission`, `SetVehicleSearchlight` | Client | | non testé | Niveaux 3+, 1 par incident max |
| Ligne de vue | `HasEntityClearLosToEntity`, `IsPedFacingPed` | Client | Calcul client → rapport au serveur contrôlé (vraisemblance) | non testé | Le client owner des PNJ rapporte « suspect vu » ; le serveur valide la distance |
| HUD étoiles | NUI personnalisé ; `SetFakeWantedLevel` possible pour l'affichage natif | Client | Fake = affichage seulement | non testé | HUD NUI maison |

### Poursuites et crimes de rue (27 novembre 2026)
- `entityDamaged(victim, culprit, weapon, baseDamage)` : complément client aux dégâts réseau, notamment collisions et PNJ locaux. [Événements client Cfx](https://docs.fivem.net/docs/scripting-reference/events/client-events/). Le rapport est dédupliqué avec `weaponDamageEvent` et recoupé avec les entités / distances serveur ; l'attribution des dégâts locaux repose sur le client.
- Une étoile : `WEAPON_STUNGUN`, `TaskGoToEntity`, `TaskShootAtEntity`, `IsPedBeingStunned`. Deux étoiles et plus : `TaskCombatPed`. Groupe `FW_PURSUIT` neutre envers les joueurs, ciblage explicite du suspect.
- Poursuite : `SetDriverAbility`, `SetDriverAggressiveness`, `SetDriveTaskCruiseSpeed`, renouvellement des ordres et transitions sortie / remontée en voiture. `SetPoliceIgnorePlayer` activé uniquement sans recherche ; dispatch natif toujours coupé.
- Radar : `AddBlipForRadius`, `AddBlipForEntity`, `SetBlipShowCone`, `ShowHeadingIndicatorOnBlip`. Zone centrée sur la dernière position connue serveur ; le repérage reste calculé par proximité, sans test des murs côté serveur.
- Statut : vérification statique uniquement ; poursuite, taser et affichage à vérifier avec un client FiveM.

## 3. Personnage
| Fonctionnalité | Natives | Contexte | Test | Stratégie |
|---|---|---|---|---|
| Modèle freemode | `mp_m_freemode_01`/`mp_f_freemode_01`, `SetPlayerModel` | Client | non testé | Base de tout personnage |
| Hérédité / visage | `SetPedHeadBlendData`, `SetPedFaceFeature`, `SetPedHeadOverlay`, `SetPedHeadOverlayColor`, `SetPedHairColor`, `SetPedEyeColor` | Client | non testé | Données sérialisées en JSON (`characters.appearance`) |
| Vêtements | `SetPedComponentVariation`, `SetPedPropIndex`, `GetNumberOfPedDrawableVariations` | Client | non testé | Catalogues configurables, compatibles vêtements streamés |
| Caméras/cinématiques | `CreateCam`, `SetCamActive`, `RenderScriptCams`, `DoScreenFadeOut/In`, `ShutdownLoadingScreenNui`, `PrepareMusicEvent` | Client | non testé | Intro scénarisée + loading screen NUI (`loadscreen` manifest) |

## 4. Véhicules
`CreateVehicleServerSetter` (serveur), `SetVehicleNumberPlateText`, `GetVehicleNumberPlateText`, `SetVehicleMod`/`GetVehicleMod`, `SetVehicleColours`, `GetVehicleBodyHealth` / `GetVehicleEngineHealth` (serveur), `SetVehicleDoorsLocked` (serveur). Stratégie : un véhicule persistant n'existe qu'une fois (verrou `vehicles.spawned_netid` + statut), réattribution de la plaque côté serveur. Non testé.

## 5. Intérieurs
IPL natifs (`RequestIpl`, `RemoveIpl`, `GetInteriorAtCoords`, `ActivateInteriorEntitySet`) : boîtes de nuit, bunkers, entrepôts, bureaux, clubs de motards de GTA Online sont disponibles avec `sv_enforceGameBuild` ≥ la build du DLC concerné. La ressource open source **bob74_ipl** (licence à vérifier avant intégration) fournit une API documentée. Non testé.

## 6. Missions / braquages
Routing buckets + `SetRoutingBucketEntityLockdownMode('strict')`, objets serveur (`CreateObjectNoOffset`), `StartAudioScene`, `PlaySoundFrontend`, `DrawMarker` (boucle unique de proximité). Non testé.

## 7. Monde
`NetworkOverrideClockTime`/`SetWeatherTypeNowPersist` côté client synchronisés via `GlobalState` (heure/météo serveur). Événements : directeur serveur, blips (`AddBlipForCoord`). Non testé.

## 8. Vocal
pma-voice : `MumbleSetVoiceTarget`, routage par bucket, exports `setPlayerRadio`, `setPlayerCall`, `setCallChannel` (à confirmer dans le README de pma-voice). Non testé.

## 9. Staff (serveur, OneSync)
- `SetEntityCoords` et `FreezeEntityPosition` appelés **côté serveur** sur le ped d'un joueur (téléportation, gel) : RPC natives OneSync, effet attendu sur l'entité possédée par le client — **à vérifier en jeu** (CORE_SMOKE §8.3).
- `SetPlayerRoutingBucket` avant téléportation / spectate (cible dans une autre instance).
- Client : `NetworkSetInSpectatorMode`, `CreateFakeMpGamerTag`, `DisplayOnscreenKeyboard`, `ActivateFrontendMenu(FE_MENU_VERSION_MP_PAUSE / FE_MENU_VERSION_LANDING_MENU)`.

## Tests à mener en premier (client réel requis)
1. Wanted natif neutralisé à 100 % avec 2 clients (aucun policier natif généré, y compris en tirant).
2. Migration d'owner d'un PNJ policier en poursuite (owner se déconnecte) → la tâche est-elle perdue ?
3. `CreateVehicleServerSetter` + plaque + bucket.
4. State bag `replicated` écrit par le serveur, tentative d'écriture client rejetée.
5. Coût CPU client d'une boucle IA pour 20 PNJ.
