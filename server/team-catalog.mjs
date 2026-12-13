/** Original entry names and visible fields are recovered; economy and approval
 * policy were absent from the available SWFs and are explicitly reconstructed. */
export const TEAM_RULES=Object.freeze({pageSize:20,maxMembers:320,maxNameLength:12,maxAnnouncementLength:160,maxPendingPerAccount:20,maxPendingPerTeam:200,createCost:0,disbandItemId:'12132',disbandItemName:'散堂令',disbandItemPrice:1,provenance:'recording-ui-local-membership-v2'});
export function teamCatalog(){return {
  source:{title:'堂花名册',createLabel:'我要建堂',applyLabel:'申请加入',cancelLabel:'取消申请',visitLabel:'去堂驻地',success:'申请成功，请耐心等待！',
    config:[{id:'app_516',swf:'coster_xm',name:'堂主花名册'},{id:'app_517',swf:'creatTangMain_dog',name:'建堂'},{id:'app_518',swf:'tangPartyMain_dog',name:'堂活动'}],
    scene:{id:'1019',localId:'tang',serverType:'Kunta',command:'3,2,0'},disbandItem:{id:'12132',name:'散堂令',price:1,source:'config.xml:739',description:'堂主必须有这个令牌才能解散昆塔堂'},observed:'47:48–49:10，20项分页、名字搜索、堂详情、申请成功待审批；未展示建堂、审批、实战或角色编辑。',
    nativeEvidence:'config.xml:76–78/1410/1548；PhpKunta.getHallName/getBasciInfobyboxid；Shell.goTangById(hallid,hallname)。对应独立SWF本次未找到。'},
  rules:{...TEAM_RULES,reconstructed:['免费建堂；每个账号最多加入一个堂，堂主负责审批。','申请最多20个堂，每堂最多200条待审申请；真实成员上限320。','堂主可修改公告、移除成员；普通成员可退出。散堂令保留原配置1币价格和解散门槛，本地在解散事务消耗一枚，已持有时购买不重复扣币。','驻地按堂ID和堂主账号隔离，登录玩家可公开参观。','无战斗记录时堂战数据为0、堂级为1；本模块不伪造战斗、升级或经济奖励。']},
  ruleNotice:'原录像未展示建堂费用、审批及成长规则；本地建堂/审批用于真实多人闭环，免费且不发放奖励。散堂令沿用原配置12132、1盒币和解散须持有门槛；在本地解散时原子消耗一枚。'
};}
