import styles from "./propertyContainer.module.scss"
import React from "react";
import MediaCdn from "@/components/mediaCdn/mediaCdn.tsx";
import {IProperties, IVehs} from "@/features/orgaManagement/orga.type.ts";
import {getCdnUrl} from "@/utils";
import {fetchNui} from "@/hook";
import { useT } from "@/i18n";

type Props = {
    properties: IProperties[],
    vehs: IVehs[],
    territories: string[],
    type: "crew" | "faction" | "company",
}

const PropertyContainer = ({properties, vehs, territories, type}: Props) => {
    const t = useT();
    const [propertyType, setPropertyType] = React.useState('Stockage');

    return (
        <div className={`${styles.subContainer} ${styles.properties}`}>
            <div className={styles.title} style={{marginTop: -13, transform: 'translateX(-3px)'}}>{t("orgaManagement.property.title")}
            </div>
            <div className={styles.informations} style={{marginTop: 29}}>
                <div className={styles.button + (propertyType === 'Stockage' ? ' ' + styles.selected : '')}
                     onClick={() => setPropertyType('Stockage')}>
                    <MediaCdn path={"assets/crew-management"} name={"storage.png"}
                              props={{className: styles.background}}/>
                    <p className={styles.title}>{(properties ?? []).length}</p>
                    <p className={styles.subtitle}>{t("orgaManagement.property.properties")}</p>
                </div>
                <div className={styles.button + (propertyType === 'Garage' ? ' ' + styles.selected : '')}
                     onClick={() => setPropertyType('Garage')}>
                    <MediaCdn path={"assets/crew-management"} name={"vehicle.png"}
                              props={{className: styles.background}}/>
                    <p className={styles.title}>{(vehs ?? []).length}</p>
                    <p className={styles.subtitle}>{t("orgaManagement.property.vehicles")}</p>
                </div>
                {type === "crew" && (
                    <div className={styles.button + (propertyType === 'Territories' ? ' ' + styles.selected : '')}
                         onClick={() => setPropertyType('Territories')}>
                        <p className={styles.title}>{territories.length}</p>
                        <p className={styles.subtitle}>{t("orgaManagement.property.territories")}</p>
                    </div>
                )}
            </div>
            {
                propertyType === "Stockage" && (
                    <>
                        <div className={styles.label} style={{marginTop: 25}}>{t("orgaManagement.property.garage")}</div>
                        <div className={styles.buttonList}>
                            {
                                properties.filter((p) => p.type == "Garage").map((property) => (
                                    <div
                                        key={property.id}
                                        className={styles.buttonElement}
                                    >
                                        <img src={getCdnUrl("assets/interacts", "Garage.svg")} alt=""/>
                                        <span>{t("orgaManagement.property.placesAt", property.maxPlaces, property.address)}</span>
                                        {property.pos && <span className={styles.tpBtn} onClick={(e) => { e.stopPropagation(); fetchNui('nui:orgaManagement:tp', property.pos); }}>{t("orgaManagement.property.tp")}</span>}
                                    </div>
                                ))
                            }
                        </div>
                        <div className={styles.label} style={{marginTop: 25}}>{t("orgaManagement.property.storage")}</div>
                        <div className={styles.buttonList}>
                            {
                                properties.filter((p) => p.type == "Stockage").map((property) => (
                                    <div
                                        key={property.id}
                                        className={styles.buttonElement}
                                    >
                                        <img src={getCdnUrl("assets/interacts", "Stockage.svg")}
                                             alt=""/>
                                        <span>{property.address}</span>
                                        {property.pos && <span className={styles.tpBtn} onClick={(e) => { e.stopPropagation(); fetchNui('nui:orgaManagement:tp', property.pos); }}>{t("orgaManagement.property.tp")}</span>}
                                    </div>
                                ))
                            }
                        </div>
                        {
                            type == 'crew' && (
                                <>
                                    <div className={styles.label} style={{marginTop: 25}}>{t("orgaManagement.property.laboratories")}</div>
                                    <div className={styles.buttonList}>
                                        {
                                            properties.filter((p) => p.type == "Laboratoire").map((property) => (
                                                <div
                                                    key={property.id}
                                                    className={styles.buttonElement}
                                                >
                                                    <img src={getCdnUrl("assets/interacts", "Laboratoire.svg")}
                                                         alt=""/>
                                                    <span>{property.address}</span>
                                                    {property.pos && <span className={styles.tpBtn} onClick={(e) => { e.stopPropagation(); fetchNui('nui:orgaManagement:tp', property.pos); }}>{t("orgaManagement.property.tp")}</span>}
                                                </div>
                                            ))
                                        }
                                    </div>
                                </>
                            )
                        }
                    </>
                )
            }
            {
                propertyType === "Garage" && (
                    <>
                        <div className={styles.label} style={{marginTop: 25}}>{t("orgaManagement.property.vehicle")}</div>
                        <div className={styles.buttonList}>
                            {
                                vehs.map((veh) => (
                                    <div
                                        key={veh.plate}
                                        className={styles.vehicleRow}
                                    >
                                        <div className={styles.vehicleImg}>
                                            <img
                                                src={`https://docs.fivem.net/vehicles/${veh.vehName.toLowerCase()}.webp`}
                                                alt=""
                                                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                            />
                                        </div>
                                        <span style={{flex: 1, textAlign: 'center', textTransform: 'uppercase'}}>{veh.vehName}</span>
                                    </div>
                                ))
                            }
                        </div>
                    </>
                )
            }
            {
                type === "crew" && propertyType === "Territories" && (
                    <>
                        <div className={styles.label} style={{marginTop: 25}}>{t("orgaManagement.property.vehicle")}</div>
                        <div className={styles.buttonList}>
                            {
                                territories.map((terr) => (
                                    <div
                                        key={terr}
                                        className={styles.buttonElement}
                                    >
                                        <img src={getCdnUrl("assets/interacts", "Garage.svg")} alt=""/>
                                        <span>{terr}</span>
                                    </div>
                                ))
                            }
                        </div>
                    </>
                )
            }
        </div>
    );
};

export default PropertyContainer;