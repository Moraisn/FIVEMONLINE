// Écrans importés de Vision (D-114) : créateur de personnage, notifications, menu Échap, Gestion (G), inventaire (TAB), HUD d'arme, catalogue boutique (NewGrandMenu : magasins de vêtements), banque.
// Code d'origine dans ./features et ./components ; les adaptations fw sont marquées « fw : ».
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import CreationPersonnage from './features/characterCration';
import Notifications from './features/Hud/components/notifications';
import EscapeMenu from './features/escapeMenu';
import ServerGestion from './features/serverGestion';
import Inventory from './features/inventory';
import WeaponHud from './features/Hud/WeaponHud';
import FoodDrinkHud from './features/Hud/FoodDrinkHud';
import NewGrandMenu from './features/NewGrandMenu';
import Banking from './features/Banking';
import RadialMenus from './features/RadialMenus';
import OrgaManagement from './features/orgaManagement/orgaManagement';
import ActivityCreationMenu from './features/activityCreationMenu';
import ContextMenu from './features/contextMenu';
import DeathScreen from './features/deathscreen';
import CrewLevelUp from './features/CrewLevelUp';
import PropertyAgency from '../properties/PropertyAgency';
import PropertyInterior from '../properties/PropertyInterior';
import HeistBoard from '../properties/HeistBoard';
import MissionBoard from '../properties/MissionBoard';
import Customs from '../vehicles/Customs';
import GarageScreen from '../vehicles/Garage';
import MissionInfo from './features/MissionInfo';
import MissionMinigame from './features/MissionMinigame';
import HeistSummary from '../properties/HeistSummary';
import { startNotifyBridge } from './fwNotifyBridge';

startNotifyBridge();

export function VisionScreens() {
  return (
    <>
      <CreationPersonnage />
      <EscapeMenu />
      <ServerGestion />
      <Inventory />
      <WeaponHud />
      <FoodDrinkHud />
      <NewGrandMenu />
      <Banking />
      <RadialMenus />
      <OrgaManagement />
      <ActivityCreationMenu />
      <ContextMenu />
      <DeathScreen />
      <CrewLevelUp />
      <PropertyAgency />
      <PropertyInterior />
      <HeistBoard />
      <MissionBoard />
      <MissionInfo />
      <MissionMinigame />
      <HeistSummary />
      <Customs />
      <GarageScreen />
      <Notifications visible />
    </>
  );
}
