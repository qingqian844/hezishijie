import {randomUUID} from 'node:crypto';

// Only for isolated tests. Keep the real API's shape, expiry, origin and
// credential checks and replace the external provider with a one-use issuer.
export function fixtureChallenge(){
  const pending=new Map();
  return {
    issue(now=Date.now()){
      const lot_number=randomUUID().replaceAll('-','');
      const proof={lot_number,captcha_output:'local-test',pass_token:randomUUID(),gen_time:String(Math.floor(now/1000))};
      pending.set(lot_number,proof.pass_token);
      return proof;
    },
    async verify(proof){
      return proof.captcha_output==='local-test'&&pending.get(proof.lot_number)===proof.pass_token&&pending.delete(proof.lot_number);
    },
    close(){pending.clear();}
  };
}
