import {SNOW_ENTRY} from './garage-snow.mjs';
import {PAIR} from './garage-pair.mjs';
import {MACHINES} from './garage-machines.mjs';
import {SHOWCASE} from './garage-showroom.mjs';
import {GARAGE_RULES,GARAGE_STARTER,GARAGE_CAPACITY} from './garage-catalog.mjs';

import {PARKING_CARDS} from './garage-parking.mjs';
export const GARAGE_WORKSHOP_RULES_VERSION='local-garage-workshop-v1';
export const GARAGE_WORKSHOP_RULES=Object.freeze({rulesVersion:GARAGE_WORKSHOP_RULES_VERSION,maxCars:GARAGE_CAPACITY,maxResource:GARAGE_RULES.maxResource,durationMs:60000,deterministic:true,completionMode:'manual-collect',marketMissionMode:'purchase',originalMarketTrigger:null});
export const GARAGE_WORKSHOP_RECIPE=Object.freeze({id:'local-apple-car',name:'苹果车研发',rulesVersion:GARAGE_WORKSHOP_RULES_VERSION,sourceCarId:'41000001',originalTemplateId:null,originalRecipe:null,originalPrice:null,originalDurationMs:null,originalSuccessRate:null,durationMs:60000,cost:Object.freeze({wrenches:30,energy:500,coins:0,materials:Object.freeze([])}),output:Object.freeze({id:'appleCar',sourceCarId:'41000001',name:'苹果车',image:GARAGE_STARTER.car.image,xp:0,quantity:1}),reward:null});
export const GARAGE_WORKSHOP_OFFERS=Object.freeze([
 {id:'local-wrench',name:'扳手',resource:'wrenches',amount:1,currency:'coins',price:GARAGE_RULES.wrenchPrice},
 {id:'local-energy',name:'能量包',resource:'energy',amount:GARAGE_RULES.energyPack,currency:'coins',price:GARAGE_RULES.energyPrice},
 {id:'local-egg-crystal',name:'蛋晶',resource:'eggCrystals',amount:1,currency:'coins',price:GARAGE_RULES.crystalPrice}
].map(offer=>Object.freeze({...offer,rulesVersion:GARAGE_WORKSHOP_RULES_VERSION,priceProvenance:GARAGE_RULES.provenance,originalPrice:null})));
export function garageWorkshopCatalog(){return structuredClone({rulesVersion:GARAGE_WORKSHOP_RULES_VERSION,rules:GARAGE_WORKSHOP_RULES,recipes:[GARAGE_WORKSHOP_RECIPE],pair:PAIR,offers:GARAGE_WORKSHOP_OFFERS,parkingCards:PARKING_CARDS,machines:MACHINES,showcase:SHOWCASE,snowEntry:SNOW_ENTRY,sources:{carBuild:'mission 1010 carMake_1 establishes manufacture of an actual new instance; original recipe/price/timing/success rate unavailable',carMarket:'carMarket module establishes shopping intent; original mission trigger unavailable',sourcePriceTypes:{1:'boxCrystals',2:'energy',3:'coins'},unquotableSourcePrice:999999},reconstructed:['local-apple-car costs 30 wrenches and 500 energy, waits 60 seconds and deterministically adds an appleCar with XP 0 after manual collection','local capacity is 60 owned cars; existing larger garages are preserved','independent local market uses current local-rebuilt-v1 supply prices; purchase receipts alone advance app_carMarket_1'],unavailable:{originalTemplates:null,originalRecipes:null,originalPrices:null,originalResearchTiming:null,originalSuccessRates:null,originalMarketMissionTrigger:null}});}
