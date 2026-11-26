const binco = "https://cdn.visionrp.fr/vision-cdn-v2/assets/core-ui/binco.webp";
const suburban = "https://cdn.visionrp.fr/vision-cdn-v2/assets/core-ui/suburban.webp";
const ponsonbys = "https://cdn.visionrp.fr/vision-cdn-v2/assets/core-ui/ponsonbys.webp";
const logos = {
 binco: {src:binco, label:'Binco', viewBox:'130 115 1730 580', width:1983, height:793},
 suburban: {src:suburban, label:'Sub Urban', viewBox:'100 135 1575 695', width:1774, height:887},
 ponsonbys: {src:ponsonbys, label:'Ponsonbys', viewBox:'20 225 2135 275', width:2172, height:724}
};
export default function ShopBrandLogo({brand}:{brand:keyof typeof logos}) {
 const logo=logos[brand];
 return <svg className={'shopBrandLogo shopBrandLogo--'+brand} viewBox={logo.viewBox} role="img" aria-label={logo.label}><image href={logo.src} width={logo.width} height={logo.height}/></svg>;
}
