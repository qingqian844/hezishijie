// Summer 2013 replay. Keep the existing bottle board and the gold key
// ranking identical. The other ledgers have insert order but no timestamp.
export function standings(db,kind){
 const bottles=kind==='bottles';
 const scores=bottles?`SELECT account,day,SUM(amount) AS amount,MAX(at) AS reached
    FROM (
     SELECT account,json_extract(receipt,'$.summer.day') AS day,
       json_extract(receipt,'$.summer.amount') AS amount,json_extract(receipt,'$.at') AS at
      FROM spirit_paradise_orders
      WHERE json_extract(receipt,'$.summer.kind')='bottles' AND json_extract(receipt,'$.summer.day') IN (?,?)
     UNION ALL
     SELECT account,day,amount,at FROM spirit_bottle_fights WHERE day IN (?,?)
    ) GROUP BY day,account`:`SELECT account,day,SUM(amount) AS amount,MAX(rowid) AS reached
    FROM summer_marks WHERE kind=? AND day IN (?,?) GROUP BY day,account`;
 // Prepare after all stores including the nursery and social blocks exist.
 let totals;
 return (a,day)=>{
  totals??=db.prepare(`WITH scores AS (${scores}), ranked AS (
    SELECT account,day,amount,account=? AS mine,
      ROW_NUMBER() OVER(PARTITION BY day ORDER BY amount DESC,reached,CAST(account AS INTEGER),account) AS place
    FROM scores
   )
   SELECT r.day,r.amount,r.place,r.mine,
    CASE WHEN EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=r.account)
          OR EXISTS(SELECT 1 FROM social_blocks WHERE target=? AND actor=r.account) THEN NULL
         ELSE json_extract(u.profile,'$.name') END AS name
    FROM ranked r JOIN users u ON r.account=u.account
    WHERE r.place<=10 OR r.mine=1 ORDER BY r.day,r.place`);
  const today={day,rows:[],mine:null},yesterday={day:day-1,rows:[],mine:null};
  for(const s of totals.all(...(bottles?[day,day-1]:[kind]),day,day-1,a,a,a)){
   const v=s.day===day?today:yesterday;
   if(s.place<=10)v.rows.push({place:s.place,amount:s.amount,mine:!!s.mine,name:s.name});
   if(s.mine)v.mine={place:s.place,amount:s.amount};
  }
  return {today,yesterday};
 };
}
