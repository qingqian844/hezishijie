// Share the crystal ball's existing order. The keys do not encode a birth date.
export const companions=Object.freeze('yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' '));

// Four trios are attested. Mapping them to the mid-month zodiac by the
// repeated shapes of the handoff sprites is local, not the missing chart.
const monthlyIngredients=['12058','12057','12055','12056'];
export function companionAffinity(key){
  const index=companions.indexOf(key);
  return index<0?{companion:null,month:0,item:null}:
    {companion:key,month:index+1,item:monthlyIngredients[index%4]};
}
