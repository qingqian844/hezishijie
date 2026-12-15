// Both the growth engine and the lesson ledger use the same private stock.
// Callers hold the account transaction; never replace other spirit fields.
const initial=()=>({version:1,eggs:[],training:[],released:[],fight:null,tutorial:{hatch:false,bag:false,battle:false},trialRewards:{day:0,count:0}});
export function createSpiritState({db,one,run,now}){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_state(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;`);
  function read(account){const row=one('SELECT data FROM spirit_state WHERE account=?',account);return row?JSON.parse(row.data):initial();}
  function write(account,data){run('INSERT INTO spirit_state VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),now());}
  return {read,write};
}
