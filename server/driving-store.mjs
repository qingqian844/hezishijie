import {ApiError} from './auth.mjs';
import {hasDrivingLicense} from './transport-rules.mjs';
import {courses,drive} from '../public/legacy/canvas/driving_license/road-rules.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
export function createDrivingStore({db,one,run,transaction,requireProfile,persist,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS driving_passes(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      passed INTEGER NOT NULL CHECK(passed BETWEEN 1 AND 3)
    ) STRICT`);
  function read(account,context){
    const profile=requireProfile(account);
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||live.scene!=='raceTrack'||profile.scene!==live.scene||profile.server!==live.server)
      fail(409,'ROAD_ROOM','请回到赛车场，等场景连接后再开始路考。');
    const basic=hasDrivingLicense(profile);
    const licensed=profile.inventory.items.some(row=>Array.isArray(row)&&String(row[1])==='12072');
    const passed=licensed?courses.length:one('SELECT passed FROM driving_passes WHERE account=?',account)?.passed||0;
    return {profile,driving:{basic,passed,licensed}};
  }
  function drivingAction(account,body,context){
    const {stage,path}=body||{};
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||
      !Number.isInteger(stage)||stage<1||stage>courses.length||
      typeof path!=='string'||!path.length||path.length>courses[stage-1].limit||/[^FLRB]/.test(path))
      fail(400,'ROAD_FIELDS','请检查关卡和驾驶记录。');
    return transaction(()=>{
      const {profile,driving}=read(account,context);
      if(!driving.basic)fail(403,'ROAD_BASIC','先到赛车场下方考取初级驾驶证吧！');
      if(stage>driving.passed+1)fail(409,'ROAD_ORDER','前一关还没有通过，请先完成前面的路线。');
      const car=drive(courses[stage-1],path);
      if(car.error||!car.parked)fail(409,'ROAD_PATH','未按指示停入车位，请再试一次。');
      // Account + passed stage is the idempotency key. A lost response or a
      // second tab can replay a stage but cannot issue a second licence.
      const replayed=stage<=driving.passed,changed=!replayed&&stage===courses.length;
      if(!replayed){
        run(`INSERT INTO driving_passes(account,passed) VALUES (?,?)
          ON CONFLICT(account) DO UPDATE SET passed=excluded.passed`,account,stage);
        driving.passed=stage;
        if(changed){
          if(profile.inventory.items.length>=10000)fail(409,'ROAD_BAG_FULL','道具背包满了，整理后再来完成最后一关吧。');
          profile.inventory.items.push(['中级驾照','12072']);
          driving.licensed=true;persist(profile);
        }
      }
      return {profile,driving,replayed,receipt:{stage,changed}};
    });
  }
  return {getDriving:read,drivingAction};
}
