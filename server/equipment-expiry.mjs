// Same day and clock on the China calendar; clamp directly to the target
// month's end. Three calendar months are not three successive one-month caps.
export function equipmentUntil(start,months){
  const offset=8*3600000,date=new Date(start+offset),day=date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+months);
  const end=new Date(date);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  date.setUTCDate(Math.min(day,end.getUTCDate()));
  return date.getTime()-offset;
}
