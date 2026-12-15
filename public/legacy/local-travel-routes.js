/* Central Station departures use the user-selected reference vehicle shapes.
 * Destination choreography remains reconstructed where no recording exists. */
(() => {
  'use strict';
  const travel=window.BoxTravel;
  if(!travel)return;
  const art='/legacy/UI/travel/restored/';
  const routes={
    '2': ['cup-shuttle-v1.png',2650],
    '3': ['steam-train-v2.png',2500],
    '4': ['steam-train-v2.png',2450],
    '5': ['station-train-v1.png',2750],
    '6': ['ostrich-shuttle-v1.png',2800],
    '7': ['frog-bus-v1.png',2750],
    '8': ['jellyfish-shuttle-rebuild-v1.png',2900],
    '9': ['timedoor-shuttle-rebuild-v1.png',2850],
    '10': ['box-rocket-v1.png',3000],
    dinosaur: ['box-rocket-v1.png',2900],
    deepSea: ['jellyfish-shuttle-rebuild-v1.png',2920],
    boxSchool: ['steam-train-v2.png',2550],
    illusionSwamp: ['frog-bus-v1.png',2800],
    gravelDesert: ['ostrich-shuttle-v1.png',2750],
    jurassicForest: ['frog-bus-v1.png',2880],
    blackHole: ['box-rocket-v1.png',2750]
  };
  for(const [id,[file,duration]] of Object.entries(routes)){
    travel.profiles[id]={duration:duration+800,inPlace:true,waitForAssets:true,vehicleSrc:art+file,assets:[art+file],backdrop:window.BoxScenes.assetFor(id),fallbackSrc:'/legacy/UI/travel/source/loading.jpg'};
  }
  travel.resolve=target=>travel.profiles[target]?target:'default';
})();
