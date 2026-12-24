// Both the 2013 gold chest and the treasure map name these two pets.
// Each local replay offers one egg with equal odds. Keep the draw server-side.
import {randomInt} from 'node:crypto';

export const SUMMER_EGGS=Object.freeze(['frostDrop','fireflyTorch']);
export function drawSummerEgg(){
 return SUMMER_EGGS[randomInt(SUMMER_EGGS.length)];
}
