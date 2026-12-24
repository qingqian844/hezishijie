/* Shared local loading scene. run() resolves after successful preload and fade;
 * failures remain visible and retryable. cancel() resolves {cancelled:true}.
 * No account API requests or storage writes are made here. Protected resources
 * use the browser's existing same-origin session cookie.
 */
(function (root) {
  'use strict';
  const BASE='/legacy/', ART=['UI/loading/background-v3.png','UI/loading/reference-frame.png','UI/loading/hammer.png','UI/loading/mouse-v2.png'].map(p=>BASE+p);
  const local=paths=>Object.freeze(paths.map(p=>BASE+p));
  // Entry waits for executable code and styles, not every shop/map/minigame
  // image in the world. Keep queries identical to the actual game document.
  const gameEntry=local([
    'game.html','local-game.js?v=video-503','local-bootstrap.js?v=video-503','local-audio.js','local-mobile.js?v=video-316','local-loading.js?v=video-503','script/lib/sweetalert.js',
    'local-scene-loading.js?v=video-503','canvas/looking-glass/chapters.js?v=video-477','local-scenes.js?v=video-503','local-quay.js','local-voyage.js?v=video-244','local-inventory.js?v=video-503','local-backpack.js?v=video-397','local-navigation.js','local-api.js',
    'local-avatar-geometry.js?v=video-172','local-avatar-actions.js?v=video-49','local-online.js?v=video-487','local-companions.js?v=video-468','local-spirit-pairs.js?v=video-420','local-spirit-learning.js?v=video-67','local-spirit-chat.js?v=video-279',
    'local-scene-companions.js?v=video-422','local-appearance.js?v=video-148','local-scene-decorations.js?v=video-428','local-travel.js','local-travel-routes.js?v=video-247','local-farm-art.js?v=video-262',
    'local-home.js?v=video-449','local-missions.js?v=video-489','local-kunta-appearance.js?v=video-61','local-kunta-card.js?v=video-433','local-kunta-card.css?v=video-224',
    'local-social.js?v=video-488','local-private-chat.js?v=video-42','local-garage-entry.js?v=video-397',
    'local-teams.js?v=video-243','local-home-welcome.js?v=video-59','local-theater-avatar.js?v=video-11','local-theater.js?v=video-279',
    'local-handbook.js?v=video-216','local-party.js?v=video-39','local-timed-events.js?v=video-425','local-knowledge.js?v=video-222','local-postal.js?v=video-472','local-cinema.js',
    'local-craft.js?v=video-157','local-home-visitors.js?v=video-219','local-citizen-hud.js?v=video-257','css/style.css',
    'local-loading.css?v=video-102','css/scene.css?v=video-455','css/wear.css','local-native-common.css','css/msg-sender.css',
    'local-postal.css?v=video-472','local-party.css?v=video-39','local-timed-events.css?v=video-425',
    'local-knowledge.css?v=video-222','local-cinema.css','local-craft.css?v=video-157','local-private-chat.css?v=video-42',
    'canvas/medals/wall.css?v=video-247','local-social.css?v=video-275','local-missions.css?v=video-306','local-citizen-hud.css?v=video-14','local-avatar-geometry.css',
    'local-theater.css?v=video-101','local-theater-avatar.css?v=video-11','local-handbook.css?v=video-216',
    'local-teams.css?v=video-243','local-citizen.css','css/swal-heziify.css?v=video-174','local-game.css?v=video-493','local-inventory.css?v=video-227','local-backpack.css?v=video-487','local-online.css?v=video-447',
    'local-companions.css?v=video-468','local-spirit-pairs.css?v=video-386','local-spirit-learning.css?v=video-67','local-spirit-chat.css?v=video-11','local-scene-companions.css','local-appearance.css','local-scene-decorations.css?v=video-428',
    'local-travel.css?v=video-227','local-native-action.css','local-updated-scenes.css?v=video-153','local-world-atlas.css?v=video-283','local-box-crystals.css',
    'local-crystal-wearables.js?v=video-184','local-hat-directions.js?v=video-172','local-box-crystals.js','local-world-battles.js?v=video-465','local-world-atlas.js?v=video-283','local-audio-controls.js','local-music-week.css?v=video-155',
    'local-music-week.js?v=video-249'
  ]);
  const episode2=local([
    'UI/music-week/balloons/poster-v1.svg',
    'UI/music-week/balloons/stage-v1.svg',
    'UI/music-week/balloons/room-v1.svg',
    'UI/music-week/balloons/notes-v1.svg',
    'UI/music-week/balloons/flower-v1.svg',
    'UI/music-week/balloons/mirror-v1.svg',
    'UI/music-week/balloons/ice-v1.svg',
    'UI/music-week/balloons/snail-v1.svg',
    'UI/music-week/balloons/sky-v1.svg',
    'UI/music-week/balloons/basket-v1.svg',
    'UI/music-week/balloons/crack-v1.svg',
    'UI/garage/icecream/41000099-v1.svg',
    'UI/garage/icecream/41000100-v1.svg',
    'UI/garage/icecream/41000101-v1.svg',
    'UI/garage/icecream/41000102-v1.svg',
    'UI/garage/icecream/41000103-v1.svg',
    'local-island-sleep.css?v=video-453','local-island-sleep.js?v=video-453','UI/collection-native/sleep-machine.png',
    'local-voyage.css?v=video-98','local-voyage.js?v=video-244','local-mining.css?v=video-134','local-mining.js?v=video-307',
    'canvas/mall/assets/UI/episode2/purchase-success-v2.png',
    'canvas/mall/assets/UI/pager/caret-back-circle-outline.svg','canvas/mall/assets/UI/pager/caret-forward-circle-outline.svg','canvas/mall/assets/UI/pager/arrow-drop-up-material.svg',
    'local-citizen-hud.js?v=video-257','local-citizen-hud.css?v=video-14','UI/citizen-hud/status-frame-v1.png','life/room-present.svg','life/room-plan.svg','life/model-toolbox.svg','life/room-locked.svg','life/room-tools.svg','life/theme-renewal.svg',
    'UI/missions/npc-dialogue-scroll-v1.svg',
    'UI/theater/send-arrow-native-derived-v1.svg',
    'life/episode2/produce-bookflower-v1.png',
    'life/episode2/produce-cotton-v1.png','life/episode2/produce-strawberry-v1.png','life/episode2/produce-dotgrass-v1.png',
    'local-theater-avatar.js?v=video-11','local-theater-avatar.css?v=video-11',
    'life/episode2/theater-lobby-v2.png',
    'life/episode2/theater-wolf-head-front-v1.png','life/episode2/theater-wolf-head-back-v1.png',
    'life/episode2/theater-red-hood-front-v1.png','life/episode2/theater-red-hood-back-v1.png',
    'life/episode2/theater-hunter-cap-v1.png','life/episode2/theater-grandmother-hair-v1.png',
    'life/episode2/theater-pine-s.svg','life/episode2/theater-pine-se.svg','life/episode2/theater-pine-e.svg','life/episode2/theater-pine-ne.svg','life/episode2/theater-pine-n.svg',
    'UI/training-camp/yinwei-training-ad-v1.png','canvas/tetris/coin.svg','UI/spirit-chat/wood-chat-body-v2.png',
    'local-flea-market.js?v=video-229','local-flea-market.css?v=video-229',
    'local-birth-certificate.js?v=video-212','local-birth-certificate.css?v=video-84','local-craft.js?v=video-157','local-craft.css?v=video-157',
    'local-home-visitors.js?v=video-219','local-home-visitors.css?v=video-219','local-home-notes.js?v=video-219','local-room-fair.css?v=video-257','local-room-fair.js?v=video-230','local-knowledge.js?v=video-222','local-knowledge.css?v=video-222',
    'local-api.js','local-audio.js','canvas/local-save.js','canvas/yinwei/index.html',
    'canvas/yinwei/battle-loading.js?v=video-90','canvas/yinwei/battle-loading.css?v=video-90','canvas/yinwei/assets/episode2/box-sweep-v1.svg',
    'canvas/yinwei/yinwei.js?v=video-200','canvas/yinwei/yinwei.css?v=video-200','canvas/yinwei/yinwei-missions.js?v=video-485','canvas/yinwei/yinwei-missions.css?v=video-128',
    'assets/font/round.ttf','UI/public/close_active.svg','UI/knowledge/board-v2.png','UI/knowledge/title-v1.png','UI/knowledge/clock-digits-v1.ttf',
    'assets/wear/10050.png','assets/wear/10045.png','assets/wear/10237.png',
    ...['temple','classroom','fortress','underwater'].map(name=>'canvas/yinwei/assets/episode2/arena-'+name+'-v1.png'),
    ...['battle-hud','skip-notebook','skip-button','defeat-tears'].map(name=>'canvas/yinwei/assets/episode2/'+name+'-v1.png'),
    ...['home-shop','home-shop-categories','candle-floor','shop-lights','shop-decoration'].map(name=>'life/episode2/'+name+'-v1.png'),
    ...['lights','decoration'].flatMap(group=>Array.from({length:10},(_,i)=>'life/episode2/shop-'+group+'-'+String(i).padStart(2,'0')+'-v1.png')),
    'UI/home-visitors/entry-v1.png','UI/home-visitors/board-v3.png','UI/home-visitors/header-no-title-v1.png','UI/home-visitors/flower-v1.png','UI/home-visitors/title-v1.png',"UI/home-visitors/paper-empty-v1.png","UI/home-visitors/empty-message-v1.png","UI/home-visitors/star-outline-v1.png",
    'map/npc/kela.png','map/npc/ironGuard.png','UI/public/close_hover.svg','UI/maimai/face.png','UI/public/close.png',
    'UI/native-station/next-up.svg','life/advanced-tools.png','UI/bb_button/submit.png','UI/emoji/emoji1.svg'
,
    "assets/wear/community/directions/10120/se-v1.png","assets/wear/community/directions/10120/e-v1.png","assets/wear/community/directions/10120/ne-v2.png","assets/wear/community/directions/10120/n-v1.png","assets/wear/community/directions/10120/nw-v1.png","assets/wear/community/directions/10120/w-v2.png","assets/wear/community/directions/10120/sw-v1.png",
    'life/episode2/farm-seed-purchase-shell-v2.png',
    'life/episode2/farm-seed-minus-v1.png',
    'life/episode2/farm-seed-plus-v1.png',
    'life/episode2/farm-seed-action-v2.png',
    'life/episode2/farm-seed-close-v1.png',
    'life/episode2/farm-market-slot-v1.png',
    'life/episode2/farm-market-page-left-v1.svg',
    'life/episode2/farm-market-page-right-v1.svg',
    'map/npc/collection/lu88-221.png','map/npc/collection/qiDada-210.png'
  ]);
  function withEpisode2(groups){groups.game=Object.freeze([...new Set(groups.game.concat(episode2,['/map/flea/stall_bg_stall.webp','/map/flea/stall_bg_buy.webp','/map/flea/stall_bg_restock.webp']))]);return groups;}
  const assetGroups=Object.freeze(withEpisode2({
    gameEntry,
    login:local(['login.html','css/login.css','css/swal-heziify.css?v=video-174','local-auth.js','script/lib/sweetalert.js','UI/bodybg.gif','UI/poster-home.jpg','UI/load_home.webp','UI/findPassword.png','UI/btn-login.png','UI/btn-login-h.png','UI/btn-reg.png','UI/btn-reg-h.png','UI/btn-star.png','UI/btn-star-h.png']),
    server:local(["native-station-ui.css","UI/native-station/previous-up.svg","UI/native-station/previous-over.svg","UI/native-station/previous-down.svg","UI/native-station/next-up.svg","UI/native-station/next-over.svg","UI/native-station/next-down.svg","UI/native-station/quick-enter-up.svg","UI/native-station/quick-enter-over.svg","UI/native-station/quick-enter-down.svg",'server.html','local-server.js','script/lib/flash2canvas.js','canvas/server_list/server_layout.css','canvas/server_list/assets/serverList.png','canvas/server_list/assets/balloons.svg','canvas/server_list/assets/submitText.svg','canvas/server_list/assets/submitText_Border.svg','canvas/server_list/assets/frames/serverFrames.js','canvas/server_list/assets/frames/serverFrames.mf']),
    game:local(["local-knights.js?v=video-169","local-knights.css?v=video-169","UI/avatar/10186.svg","UI/avatar/10187.svg","UI/avatar/10188.svg","local-hat-skills.js?v=video-164","local-hat-skills.css?v=video-164","local-professions.js?v=video-297","local-professions.css?v=video-297","local-craft-furniture.js?v=video-417","local-craft-furniture.css?v=video-417","local-station-interactions.js?v=video-157","local-station-interactions.css?v=video-157","local-scene-loading.js?v=video-503","local-kunta-appearance.js?v=video-61","local-avatar-actions.js?v=video-49","wear/avatar/gifAni/stroke_dance.gif","wear/avatar/gifAni/color_dance.gif","wear/avatar/gifAni/foot_dance.gif","wear/avatar/gifAni/stroke_greet.gif","wear/avatar/gifAni/color_greet.gif","wear/avatar/gifAni/foot_greet.gif","local-native-common.css","UI/native-common/player-bubble.svg","UI/native-common/magic-tray.svg","local-native-action.css","UI/native-action/panel.svg","UI/native-action/greet-states.svg","UI/native-action/dance-states.svg","UI/native-action/sit-states.svg","UI/native-action/emoji-1-state-1.svg","UI/native-action/emoji-1-state-2.svg","UI/native-action/emoji-2-state-1.svg","UI/native-action/emoji-2-state-2.svg","UI/native-action/emoji-3-state-1.svg","UI/native-action/emoji-3-state-2.svg","UI/native-action/emoji-4-state-1.svg","UI/native-action/emoji-4-state-2.svg","UI/native-action/emoji-5-state-1.svg","UI/native-action/emoji-5-state-2.svg","UI/native-action/emoji-6-state-1.svg","UI/native-action/emoji-6-state-2.svg","UI/native-action/emoji-7-state-1.svg","UI/native-action/emoji-7-state-2.svg","UI/native-action/emoji-8-state-1.svg","UI/native-action/emoji-8-state-2.svg","UI/native-action/emoji-9-state-1.svg","UI/native-action/emoji-9-state-2.svg","UI/native-action/emoji-10-state-1.svg","UI/native-action/emoji-10-state-2.svg",'local-birth-certificate.js?v=video-212','local-birth-certificate.css?v=video-84','local-craft.js?v=video-157','local-craft.css?v=video-157','local-home-visitors.js?v=video-219','local-home-visitors.css?v=video-219','local-home-notes.js?v=video-219','local-room-fair.css?v=video-257','local-room-fair.js?v=video-230','UI/birth/entry-shell-v1.png','UI/birth/certificate-shell-v1.png','life/episode2/theater-lobby-v1.png','life/episode2/theater-forest-v1.png','life/episode2/theater-red-button-v1.png','canvas/yinwei/assets/episode2-battle-actors/tree-opponent-v1.png','canvas/yinwei/assets/episode2-battle-actors/wool-opponent-v1.png','canvas/mining_instruction/bg.png','canvas/dig_mine/mut.png','canvas/dig_mine/assets/no7.png','canvas/dig_mine/diging.png','canvas/dig_mine/car.png','canvas/dig_mine/assets/continueBG.svg','canvas/dig_mine/assets/continueBG_active.svg','life/mining-bank-frame.png','canvas/dig_mine/assets/item/1.png','canvas/dig_mine/assets/item/2.png','canvas/dig_mine/assets/item/3.png','canvas/dig_mine/assets/item/4.png','canvas/dig_mine/assets/item/5.png','canvas/dig_mine/assets/item/6.png','canvas/dig_mine/assets/item/7.png','canvas/dig_mine/assets/item/8.png','canvas/dig_mine/assets/item/9.png','canvas/dig_mine/assets/item/10.png','canvas/dig_mine/assets/item/11.png','canvas/dig_mine/assets/item/12.png','UI/mining/native-ready/background-71.svg','UI/mining/native-ready/shadow-70.svg','UI/mining/native-ready/yes-up.png','UI/mining/native-ready/yes-over.png','UI/mining/native-ready/yes-down.png','UI/mining/native-ready/no-up.png','UI/mining/native-ready/no-over.png','UI/mining/native-ready/no-down.png','life/episode2/farm-remove-shell-v1.png','life/episode2/craft-panel-v1.png','life/episode2/craft-icons-v1.png','life/episode2/craft-materials-v1.png','life/episode2/craft-icon-10278-v1.png','life/episode2/craft-tab-caps-v1.png','life/episode2/craft-tab-furniture-v1.png','life/episode2/craft-cap-10276.png','life/episode2/craft-cap-10277.png','life/episode2/craft-cap-10310.png','life/episode2/craft-cap-10278.png','canvas/yinwei/yinwei-duels.js?v=video-360','canvas/yinwei/yinwei-duels.css?v=video-328','assets/wear/community/10121-v1.png','assets/wear/community/10120-v1.png','assets/wear/community/10118-v1.png','assets/wear/community/10117-v1.png','assets/wear/community/10116-v1.png','assets/wear/community/10115-v1.png','assets/wear/community/10106-v1.png','assets/wear/community/10353-v1.png','canvas/mall/assets/wear/community/preview-page01-v1.png','canvas/mall/assets/wear/community/preview-page02-v1.png','canvas/mall/assets/wear/community/preview-page05-v1.png','canvas/mall/assets/wear/community/preview-page03-source-v1.jpg','canvas/mall/assets/wear/transport/40029-v1.png','canvas/mall/assets/wear/transport/40028-v1.png','canvas/mall/assets/wear/transport/40009-v1.png','canvas/mall/assets/wear/transport/40008-v1.png','canvas/mall/assets/wear/transport/40007-v1.png','canvas/mall/assets/wear/transport/40006-v1.png','canvas/mall/assets/wear/transport/40005-v1.png','canvas/mall/assets/wear/teacup.png','canvas/mall/assets/wear/f6.png','canvas/mall/assets/wear/transport/f6.gif','life/episode2/craft-cap-10311.png','life/episode2/craft-icon-10311.png','game.html',"local-social.js?v=video-488","local-social.css?v=video-275","local-garage-entry.js?v=video-397","local-garage-growth.js?v=video-502","local-garage-growth.css?v=video-501","local-bootstrap.js?v=video-503","local-garage-pk.js?v=video-437","local-garage-pk.css?v=video-437","local-online.js?v=video-487","UI/garage/growth/garage-stage-v1.png","local-garage-workshop.js?v=video-502","local-garage-workshop.css?v=video-502",'local-game.js?v=video-503','canvas/looking-glass/chapters.js?v=video-477','local-scenes.js?v=video-503','local-navigation.js','local-inventory.js?v=video-503','local-backpack.js?v=video-397','local-game.css?v=video-493','local-inventory.css?v=video-227','local-backpack.css?v=video-487','css/style.css','css/scene.css?v=video-455','css/wear.css','css/msg-sender.css','avatar-directions.json','UI/avatar/native/sit-directions.json','canvas/mall/assets/wear/transport/teacup-l.png','canvas/mall/assets/wear/transport/teacup-r.png','canvas/mall/assets/wear/transport/teacup-t.png','UI/missions/citizen-book-v1.png','UI/missions/scarecrow-hznc-1-v1.png','UI/missions/honor-60002-v1.png','scene-data.json','music-scenes.json','UI/gui/bar.png','UI/map.png','UI/bp2.png','UI/bb.png','UI/action.png','UI/public/close.svg','UI/dialog.svg','UI/gui/news.svg','UI/gui/guide.svg','UI/gui/store.svg','UI/gui/college.png','UI/gui/member.svg','UI/gui/tower.png','UI/gui/gift.png','UI/gui/scroll.png','UI/gui/secret.png','UI/gui/bell.png','UI/bb_button/map.png','UI/bb_button/action.png','UI/bb_button/magic.png','UI/bb_button/backpack.png','UI/bb_button/home.png','UI/bb_button/maimai.png','UI/bb_button/chatRecord.png','wear/default.png','map/handrail.png','map/topic.svg','map/topic.png','map/cabinet.png','map/easel.png','assets/avatar/idle/foot/1.png',...Array.from({length:8},(_,i)=>'assets/avatar/foot-walk/w'+i+'.png')]).concat(local(['local-companions.js?v=video-468','local-companions.css?v=video-468','local-spirit-learning.js?v=video-67','local-spirit-learning.css?v=video-67','local-spirit-chat.js?v=video-279','local-spirit-chat.css?v=video-11','UI/spirit-chat/wood-chat-shell-v1.png',"UI/spirit-learning/task-board-v1.png","UI/spirit-learning/scroll-v1.png","UI/spirit-learning/coins-v1.png","UI/spirit-learning/pink-bottle-native-v1.png","canvas/yinwei/assets/mission-book-v1.png",'local-flea.js?v=video-229','local-flea.css?v=video-229','local-scene-companions.js?v=video-422','local-scene-companions.css','local-appearance.js?v=video-148','local-appearance.css','UI/appearance/stone-color-v3.png','local-farm-art.js?v=video-262','local-farm-supplies.js?v=video-415','local-farm-prince.js?v=video-398','local-farm-neighbors.js?v=video-400','local-farm-pollen.js?v=video-394','local-spirit-brewing.js?v=video-424','local-spirit-brewing.css?v=video-424','local-farm.js?v=video-400','local-farm.css?v=video-415','local-farm-flip.js?v=video-346','local-farm-flip.css?v=video-53','UI/farm-flip/board-v1.png','UI/farm-flip/card-v1.png','UI/party/1_up.png','UI/party/2_over.png','UI/party/3_down.png','local-dream.js?v=video-470','local-dream.css?v=video-344','local-oath.js?v=video-238','local-party.js?v=video-39','local-oath.css?v=video-43','local-party.css?v=video-39','local-timed-events.js?v=video-425','local-timed-events.css?v=video-425','life/online-gift-frame.png','life/online-gift-icons.png','life/timed-item-frame.png','life/timed-ice-icon.png','life/timed-backpack-icon.png','local-knowledge.js?v=video-222','local-knowledge.css?v=video-222','UI/knowledge/board-v1.png','UI/knowledge/notice-native.svg','life/oath-wait-frame.png','life/oath-detail-frame.png','life/oath-clouds.png','life/oath-altar.png','life/oath-actors.png','life/oath-pledge.svg','life/oath-fan.png','life/oath-token.png','local-lightyear.js?v=video-225','local-expeditions.css?v=video-431','local-library.js?v=video-237','local-postal.js?v=video-472','local-library.css?v=video-237','local-postal.css?v=video-472','UI/library/shelf-one-v1.png','UI/library/shelf-two-v1.png','UI/library/reader-v1.png','canvas/yinwei/assets/lesson-board-v1.png','canvas/yinwei/assets/preparation-board-v1.png','canvas/yinwei/assets/tutorial-avatars-v1.png','canvas/yinwei/assets/tutorial-icons-v1.png','local-farm-guide.js?v=video-36','local-farm-guide.css?v=video-36','local-farm-delivery.js?v=video-392','local-farm-delivery.css?v=video-392','life/farm-task-frame.png','life/farm-water-frame.png','life/farm-task-badge.png','life/farm-guide-frame.png','life/farm-guide-dialogue.png','life/farm-guide-icons.png','life/farm-delivery-map.png','life/farm-merchants.png','life/farm-order-frame.png','life/farm-order-granny.png','local-home.js?v=video-449','local-home.css?v=video-419','local-private-chat.js?v=video-42','local-private-chat.css?v=video-42','UI/private-chat-notice-icon.png','local-star-rain.js?v=video-503','local-star-rain.css?v=video-503','local-galaxy-parts.js?v=video-473','local-galaxy-parts.css?v=video-52','life/home-drawer-v2.png','life/home-purchase-frame.png','life/summer-starry-thumb.png','life/crops.png','life/seed-jars.png','life/episode2/seed-potato-v1.png',"life/episode2/seed-ordinary-cotton-v1.png","life/episode2/seed-ordinary-musicflower-v1.png","life/episode2/seed-ordinary-strawberry-v1.png","life/episode2/seed-ordinary-heartbubble-v1.png","life/episode2/seed-ordinary-dotgrass-v1.png","life/episode2/farm-market-title-v1.png","life/episode2/seed-ordinary-bamboo-v1.png","life/episode2/seed-ordinary-pumpkin-v1.png","life/episode2/seed-ordinary-rice-v1.png","life/episode2/seed-ordinary-umbrella-v1.png","life/episode2/seed-ordinary-colorflower-v1.png","life/episode2/seed-ordinary-balloongrass-v1.png","assets/wear/community/directions/10106/se-v2.png","assets/wear/community/directions/10106/e-v2.png","assets/wear/community/directions/10106/ne-v1.png","assets/wear/community/directions/10106/n-v1.png","assets/wear/community/directions/10106/nw-v1.png","assets/wear/community/directions/10106/w-v3.png","assets/wear/community/directions/10106/sw-v2.png","assets/wear/community/directions/10115/se-v1.png","assets/wear/community/directions/10115/e-v1.png","assets/wear/community/directions/10115/ne-v1.png","assets/wear/community/directions/10115/n-v1.png","assets/wear/community/directions/10115/nw-v1.png","assets/wear/community/directions/10115/w-v1.png","assets/wear/community/directions/10115/sw-v1.png","assets/wear/community/directions/10353/se-v1.png","assets/wear/community/directions/10353/e-v1.png","assets/wear/community/directions/10353/ne-v1.png","assets/wear/community/directions/10353/n-v1.png","assets/wear/community/directions/10353/nw-v1.png","assets/wear/community/directions/10353/w-v1.png","assets/wear/community/directions/10353/sw-v1.png","life/episode2/seed-multi-potato-v1.png","life/episode2/seed-multi-pumpkin-v1.png","life/episode2/seed-multi-rice-v1.png","life/episode2/seed-multi-apple-v1.png","life/episode2/seed-multi-cotton-v1.png","life/episode2/seed-multi-strawberry-v1.png","life/episode2/seed-multi-heartbubble-v1.png","life/episode2/seed-multi-dotgrass-v1.png","assets/wear/community/directions/10116/se-v1.png","assets/wear/community/directions/10116/e-v1.png","assets/wear/community/directions/10116/ne-v1.png","assets/wear/community/directions/10116/n-v1.png","assets/wear/community/directions/10116/nw-v1.png","assets/wear/community/directions/10116/w-v1.png","assets/wear/community/directions/10116/sw-v1.png","assets/wear/community/directions/10121/se-v1.png","assets/wear/community/directions/10121/e-v1.png","assets/wear/community/directions/10121/ne-v1.png","assets/wear/community/directions/10121/n-v1.png","assets/wear/community/directions/10121/nw-v1.png","assets/wear/community/directions/10121/w-v1.png","assets/wear/community/directions/10121/sw-v1.png","assets/wear/community/directions/10118/se-v1.png","assets/wear/community/directions/10118/e-v1.png","assets/wear/community/directions/10118/ne-v1.png","assets/wear/community/directions/10118/n-v1.png","assets/wear/community/directions/10118/nw-v1.png","assets/wear/community/directions/10118/w-v1.png","assets/wear/community/directions/10118/sw-v1.png","assets/wear/community/directions/10117/se-v1.png","assets/wear/community/directions/10117/e-v1.png","assets/wear/community/directions/10117/ne-v1.png","assets/wear/community/directions/10117/n-v1.png","assets/wear/community/directions/10117/nw-v1.png","assets/wear/community/directions/10117/w-v1.png","assets/wear/community/directions/10117/sw-v1.png",'life/furniture.png','life/farm-plot.png','life/tools.png','life/farm-header.png','life/home-gift-frame.png','life/home-warehouse-frame.png','life/home-buttons.png','life/farm-drawer.png','life/farm-drawer-six-v1.png','life/episode2/farm-market-empty-v2.png','local-scene-decorations.js?v=video-428','local-scene-decorations.css?v=video-428','local-travel.js','local-travel-routes.js?v=video-247','local-travel.css?v=video-227','UI/travel/source/loading.jpg','UI/travel/restored/station-train-v1.png','UI/travel/restored/jellyfish-shuttle-rebuild-v1.png','UI/travel/restored/timedoor-shuttle-rebuild-v1.png','UI/travel/restored/box-rocket-v1.png','canvas/mall/assets/wear/custom/meiying_b/e.png','UI/travel/restored/ostrich-shuttle-v1.png','UI/travel/restored/cup-shuttle-v1.png','UI/travel/restored/steam-train-v2.png','UI/travel/restored/frog-bus-v1.png','map/npc/restored/treeM-stump-v2.png','map/npc/restored/paopao-v1.png','UI/companions/spirit-card-shell-v1.png','UI/companions/spirit-storage-v1.png','UI/companions/spirit-starter-v1.png','UI/companions/egg-wood-v1.png','UI/companions/egg-fire-v1.png','UI/companions/egg-water-v1.png','UI/companions/egg-thunder-v1.png','UI/garage/garage-restored-v2.png',"local-home-welcome.js?v=video-59","local-home-welcome.css?v=video-59","UI/home/welcome-v1.png","local-theater.js?v=video-279","local-handbook.js","local-handbook.css","UI/handbook/board-v2.png",'UI/handbook/farm-promo-v1.png','UI/handbook/lesson-guide-v1.png','UI/handbook/lesson-bag-v1.png','UI/handbook/lesson-hat-v1.png','UI/handbook/lesson-avatar-native.svg',"UI/handbook/entry-1_up.png","UI/handbook/entry-2_over.png","UI/handbook/entry-3_down.png","local-theater.css?v=video-101","life/theater-library.png","life/theater-book.png","life/theater-roles.png","life/theater-stages.png","UI/companions/tutorial/kunta-elder-v1.png","UI/companions/tutorial/guide-shell-v1.png","UI/companions/tutorial/guide-hatch-v1.png","UI/companions/tutorial/guide-bag-v1.png","UI/companions/tutorial/guide-battle-v1.png","UI/companions/tutorial/incubator-basket-v1.png","UI/garage/native-collection/repair-arm.png","UI/garage/native-collection/screen-workbench.png","UI/garage/native-collection/capsule-platform.png","UI/garage/native-collection/red-machine.png","UI/garage/native-collection/steering-emblem.png","UI/collection-native/draw-board-original.png","UI/collection-native/bee-hatcher.png","UI/collection-native/mood-bread-entry.png","UI/garage/native-reference/apple-car-v1.png","life/native-reference/22000034-stages-v1.png","life/native-reference/22000030-stages-v1.png","life/native-reference/22000031-stages-v1.png",'map/spirit/seedBaby.png','map/spirit/dropBaby.png','map/spirit/numbMonkey.png','map/spirit/thunderMice.png']),["/legacy/life/football-juggle/pitch-v1.png","/legacy/life/football-juggle/box-poses-v1.png","/legacy/life/football-juggle/stripe-ball-v1.png","/legacy/canvas/yinwei/assets/chapter-leaf-preview-v2.png","/legacy/canvas/yinwei/assets/chapter-reward-title-v2.png","/legacy/canvas/yinwei/assets/directory-blue-v2.png","/legacy/canvas/yinwei/assets/directory-gold-v2.png","/legacy/canvas/yinwei/assets/mission-check-v2.png","/legacy/canvas/yinwei/assets/mission-close-v2.png","/legacy/canvas/yinwei/assets/mission-lock-v2.png","/legacy/canvas/yinwei/assets/mission-logo-v2.png","/legacy/canvas/yinwei/assets/mission-pin-v2.png","/legacy/canvas/yinwei/assets/mission-practice-preview-v2.png","/legacy/canvas/yinwei/assets/mission-question-v2.png","/legacy/canvas/yinwei/assets/page-arrow-left-v2.png","/legacy/canvas/yinwei/assets/page-arrow-right-v2.png","/legacy/canvas/yinwei/assets/reward-badge-preview-v2.png","/legacy/canvas/yinwei/assets/reward-exp-v2.png","/legacy/canvas/yinwei/assets/reward-green-preview-v2.png","/legacy/canvas/yinwei/assets/reward-wood-preview-v2.png","/legacy/canvas/yinwei/assets/section-reward-title-v2.png","/legacy/canvas/yinwei/assets/tab-main-v2.png","/legacy/canvas/yinwei/assets/tab-story-v2.png","/legacy/canvas/yinwei/assets/task-card-v2.png","/legacy/canvas/yinwei/assets/task-pointer-v2.png","/legacy/life/profession-preview/stars-v1.png","/legacy/UI/garage/race-demo/track-v1.png","/legacy/UI/garage/race-demo/rival-car-v1.png","/legacy/UI/garage/race-demo/result-panel-v1.png","/legacy/UI/garage/race-demo/lightning-bubble-v1.png","/legacy/UI/garage/race-demo/countdown-disc-v1.png","/legacy/UI/spirit-learning/title-source-led-v1.png","/legacy/cinema/news-three-native-v1.png","/legacy/local-cinema.js","/legacy/local-cinema.css","/legacy/cinema/night-visit-v1/castle.png","/legacy/cinema/night-visit-v1/village.png","/legacy/cinema/night-visit-v1/milk-house.png","/legacy/cinema/night-visit-v1/window-close.png","/legacy/cinema/night-visit-v1/climb.png","/legacy/cinema/night-visit-v1/flip.png","/legacy/canvas/yinwei/assets/directory-blue-v3.png","/legacy/canvas/yinwei/assets/directory-gold-v3.png","/legacy/canvas/yinwei/assets/task-card-v3.png","/legacy/UI/garage/car-browser/detail-shell-v1.png","/legacy/UI/garage/car-browser/cars-shell-v1.png","/legacy/UI/garage/car-browser/growth-preview-1-source.png","/legacy/UI/garage/car-browser/growth-preview-2-source.png","/legacy/UI/garage/car-browser/growth-preview-3-source.png","/legacy/UI/garage/car-browser/growth-preview-4-source.png","/legacy/UI/garage/car-browser/growth-preview-5-source.png","/legacy/UI/spirit-learning/task-board-v2.png","/legacy/UI/garage/native-collection/equipment-tip-v1.png","/legacy/UI/scene-gifts/garage-gifts-board-v1.png","/legacy/UI/scene-gifts/farm-gifts-board-v1.png","/legacy/UI/scene-gifts/qualification-badge-native.png","/legacy/UI/scene-gifts/star-gift-today-v1.png","/legacy/UI/scene-gifts/star-gift-tomorrow-v1.png","/legacy/UI/scene-gifts/ordinary-gift-today-v2.png","/legacy/UI/scene-gifts/ordinary-gift-tomorrow-v2.png",'/legacy/life/reindeer-bed-v1.png','/map/restored/dream-world-native-v1.jpg','/map/restored/home-yard-flower-clean-v1.png','/legacy/life/yard-flower/hua_1.png','/map/restored/home-summer-starry-v1.png','/map/coffee2.jpg','/map/restored/farm-video-v3.png','/map/restored/spiritRoom-video-v3.png','/map/restored/tower1F-v2.png','/map/restored/ranch-oath-clean-v1.png','/map/restored/meditation-room-clean-v1.png','/map/restored/garage-v3.png','/map/flea/zones.json','/map/flea/atlas.png','/map/flea/zone_slots.json','/map/flea/stall_layout.json','/map/flea/stall_atlas.png','/map/fleaZone.jpg'])
  }));
  const artworkCache=new Map();
  let active=null,lastError=null;
  const abortError=()=>Object.assign(new Error('Loading cancelled'),{name:'AbortError'});
  function element(tag,className,text) {
    const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;
  }
  // Draw the uneven outlines and pencil hatching directly. The label must
  // still be visible when webfonts, image requests or background clips fail.
  let paperSerial=0;
  function drawPencil(word){
    if(!document.createElementNS)return;
    const node=(tag,props)=>{
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(props))el.setAttribute(key,value);
      return el;
    };
    const id='paperHatch'+(++paperSerial),ink='#211b11';
    const svg=node('svg',{viewBox:'0 0 350 70',width:350,height:70,focusable:'false'});
    const hatch=node('pattern',{id,width:12,height:12,patternUnits:'userSpaceOnUse'});
    hatch.append(node('path',{d:'M-7 9L5-3M-3 12L10-1M1 14L14 1M6 15L16 5',fill:'none',stroke:ink,'stroke-width':2.3}));
    const letters=[
      'M34 10Q39 6 46 9L46 21L48 39L64 39Q69 43 65 49L35 50Q32 28 34 10Z',
      'M72 22C84 1 108 3 112 25Q116 49 95 51Q78 54 71 42Q66 34 72 22ZM83 26Q77 39 88 40Q104 41 100 24Q94 11 83 26Z',
      'M115 48Q113 40 124 18Q131 6 140 10L154 38L157 49L146 50L141 43L126 44Q121 52 115 48ZM130 34L138 33L134 23Z',
      'M161 11Q173 7 189 13Q204 21 198 36Q192 51 161 50L162 25ZM173 20L174 40Q187 38 188 29Q187 21 173 20Z',
      'M206 10Q212 7 218 11L217 32L219 49Q214 51 206 49L207 31Z',
      'M224 47L225 24Q222 5 234 10L250 28L252 11Q259 6 263 11L261 46Q257 54 251 48L236 29L235 49Q228 52 224 47Z',
      'M304 21Q289 13 281 24Q273 44 294 40L297 34L288 34L289 26L310 26L307 50L299 48Q270 56 268 32Q267 4 296 8Q318 12 304 21Z'
    ].join(' ');
    const pen={stroke:ink,'stroke-linejoin':'round','stroke-linecap':'round'};
    svg.append(hatch,node('path',{...pen,d:letters,'stroke-width':2.8,'fill-rule':'evenodd',fill:'url(#'+id+')'}),
      node('path',{...pen,d:letters,transform:'translate(1.6 -1.5)','stroke-width':1.3,fill:'none',opacity:.72}),
      node('path',{...pen,d:'M5 65Q16 59 52 61T101 60T141 62T202 61T253 59Q301 58 345 60M9 61Q44 58 85 63T133 61T178 62Q190 65 225 59T312 60L341 61','stroke-width':2.5,fill:'none'}));
    word.replaceChildren(svg);
  }
  // Inline dialogs sit over the current scene, not the full-screen transfer.
  // One pencil card for the book, shop, careers and companion conversation.
  function paperCard(parent,label,onCancel,caption='正在加载…'){
    const note=element('div','box-paper-loading'),word=element('div','box-paper-pencil','LOADING');
    word.setAttribute('aria-hidden','true');drawPencil(word);
    const dots=element('div','box-paper-dots');dots.setAttribute('aria-hidden','true');
    for(let i=0;i<6;i++)dots.append(element('i','box-paper-dot'));
    const meter=element('div','box-paper-meter','0%');
    meter.setAttribute('role','progressbar');meter.setAttribute('aria-label',label);
    meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax','100');meter.setAttribute('aria-valuenow','0');
    const exit=element('button','box-paper-cancel','×');exit.type='button';
    exit.setAttribute('aria-label','取消加载'+label);
    exit.addEventListener('click',event=>{event?.stopPropagation?.();if(note.isConnected)onCancel();});
    note.append(word,dots,element('span','box-paper-caption',caption),meter,exit);parent.append(note);
    return {meter,exit};
  }
  function decodeArtwork(url,signal,message='图案未载入，请重试。'){
    return new Promise((resolve,reject)=>{
      const image=new root.Image();
      let settled=false;
      const stop=()=>finish(false);
      const timer=root.setTimeout(stop,8000);
      function finish(ok){
        if(settled)return;settled=true;
        root.clearTimeout(timer);signal.removeEventListener('abort',stop);
        if(ok)resolve(image);
        else{image.removeAttribute?.('src');reject(Error(message));}
      }
      signal.addEventListener('abort',stop,{once:true});
      if(signal.aborted){stop();return;}
      try{image.src=url;image.decode().then(()=>finish(true),stop);}catch{stop();}
    });
  }
  // The server revalidates images on each navigation. Keep just the small
  // set of already decoded, public UI images. Never cache a profile read.
  const paperArt=new Map();
  let paperPixels=0;
  function rememberArt(url,image){
    const pixels=image.naturalWidth*image.naturalHeight;
    if(!pixels||pixels>3000000||paperArt.has(url))return;
    paperArt.set(url,image);paperPixels+=pixels;
    while(paperArt.size>32||paperPixels>3000000){
      const [key,old]=paperArt.entries().next().value;
      paperArt.delete(key);paperPixels-=old.naturalWidth*old.naturalHeight;
    }
  }
  // Only wait for this panel's artwork and (optionally) its existing read.
  // A missing decorative image must not block use of the underlying controls.
  // The visitor book uses decodeArtwork directly as it needs all seven parts.
  function waitForArt({layer,panel,label,urls,ready,hide=false,onCancel}){
    if(!root.Image?.prototype?.decode||!root.AbortController||!layer||!panel)return null;
    const files=[...new Set(urls.filter(Boolean))],total=files.length+(ready?1:0);
    if(!total)return null;
    const aborter=new root.AbortController(),shade=element('div','box-paper-shade');
    const before=document.activeElement,wasInert=panel.inert,wasHidden=panel.hidden;
    let card,done=0,finished=false,settle;
    const promise=new Promise(resolve=>{settle=resolve;});
    function finish(ok){
      if(finished)return;
      finished=true;root.clearTimeout(timer);aborter.abort();
      const focused=shade.contains(document.activeElement);
      shade.remove();panel.inert=wasInert;if(hide)panel.hidden=wasHidden;
      if(focused&&panel.isConnected)(before?.isConnected&&panel.contains(before)?before:panel).focus({preventScroll:true});
      settle(ok);
    }
    function cancel(){finish(false);}
    function dismiss(){if(!finished){cancel();onCancel?.();}}
    function update(){
      if(!card)return;
      const percent=Math.round(100*done/total);
      card.meter.textContent=percent+'%';card.meter.setAttribute('aria-valuenow',String(percent));
    }
    function advance(){if(!finished){done++;update();if(done===total)finish(true);}}
    shade.setAttribute('role','dialog');shade.setAttribute('aria-modal','true');
    shade.setAttribute('aria-label','正在加载'+label);shade.tabIndex=-1;
    shade.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();dismiss();}
      if(event.key==='Tab'){event.preventDefault();card?.exit.focus({preventScroll:true});}
    });
    for(const type of ['click','pointerdown','mousedown'])shade.addEventListener(type,event=>event.stopPropagation());
    layer.append(shade);panel.inert=true;if(hide)panel.hidden=true;
    // Delay the paint, never the result. Cached panels should not flash.
    const timer=root.setTimeout(()=>{
      if(finished||!shade.isConnected)return;
      card=paperCard(shade,label,dismiss);
      update();if(document.activeElement===shade)card.exit.focus({preventScroll:true});
    },120);
    shade.focus({preventScroll:true});
    for(const file of files){
      if(paperArt.has(file)){advance();continue;}
      decodeArtwork(file,aborter.signal).then(image=>{
        if(!finished)rememberArt(file,image);
        advance();
      },advance);
    }
    if(ready)Promise.resolve(ready).then(advance,advance);
    return {promise,cancel};
  }
  // One pointer game, two covers. Transfers must not share the entry
  // controller: they can finish immediately, fail, or be superseded.
  const poster=BASE+'UI/loading/music-week-kunta-v1.webp';
  const musicArt=[poster,...ART.slice(2)];
  function musicSelected(){
    const theme=document.getElementById?.('loginContainer')?.dataset?.loginTheme;
    if(theme)return theme==='music';
    try{return root.localStorage?.getItem('box-world-login-theme')==='music';}catch{return false;}
  }
  function addWhack(stage,media){
    const state={frame:0,disposed:false,timers:new Set(),listeners:[]};
    const mouse=element('div','box-loading-mouse'),hammer=element('div','box-loading-hammer');
    for(const prop of [mouse,hammer]){prop.setAttribute('aria-hidden','true');prop.hidden=true;stage.appendChild(prop);}
    function listen(el,type,handler,settings) {el.addEventListener(type,handler,settings);state.listeners.push(()=>el.removeEventListener(type,handler,settings));}
    function later(fn,ms) {if(state.disposed)return 0;const id=setTimeout(()=>{state.timers.delete(id);if(!state.disposed)fn();},ms);state.timers.add(id);return id;}
    function clearLater(id) {clearTimeout(id);state.timers.delete(id);}
    let pointer={x:512,y:315,inside:false},rat={x:540,y:555,tx:540,ty:555,next:0,facing:1,motion:'idle',started:0,duration:0,rotation:0,lift:0},strikeTimer=0,stunTimer=0;
    function mousePosition() {
      mouse.style.left=rat.x+'px';mouse.style.top=(rat.y+rat.lift)+'px';
      mouse.style.transform='translate(-50%,-50%) scaleX('+rat.facing+') rotate('+rat.rotation+'deg)';
      mouse.dataset.motion=rat.motion;
    }
    function newMouseTarget(now,flee) {
      const distance=Math.hypot(rat.x-pointer.x,rat.y-pointer.y);
      const angle=flee&&distance>8?Math.atan2(rat.y-pointer.y,rat.x-pointer.x)+(Math.random()-.5)*.8:Math.random()*Math.PI*2;
      const length=flee?230+Math.random()*100:70+Math.random()*120;
      rat.tx=Math.max(34,Math.min(990,rat.x+Math.cos(angle)*length));rat.ty=Math.max(16,Math.min(586,rat.y+Math.sin(angle)*length));
      rat.fromX=rat.x;rat.fromY=rat.y;rat.started=now;rat.duration=flee?260+Math.random()*100:360+Math.random()*160;
      rat.next=now+rat.duration+(flee?140+Math.random()*100:180+Math.random()*200);rat.motion='dart';
      if(Math.abs(rat.tx-rat.x)>1)rat.facing=rat.tx<rat.x?-1:1;
    }
    function tick(now) {
      state.frame=0;if(state.disposed||media.matches||!mouse.dataset.ready)return;
      const fleeing=pointer.inside&&Math.hypot(pointer.x-rat.x,pointer.y-rat.y)<135;
      if(rat.motion==='stunned') {
        const progress=Math.max(0,Math.min(1,(now-rat.started)/300));
        rat.rotation=Math.sin(progress*Math.PI*3)*12*(1-progress);rat.lift=-Math.sin(progress*Math.PI)*6;
      } else {
        rat.rotation=rat.lift=0;
        if(now>=rat.next)newMouseTarget(now,fleeing);
        if(rat.motion==='dart') {
          const progress=Math.max(0,Math.min(1,(now-rat.started)/rat.duration)),ease=1-Math.pow(1-progress,3);
          rat.x=rat.fromX+(rat.tx-rat.fromX)*ease;rat.y=rat.fromY+(rat.ty-rat.fromY)*ease;
          if(progress===1)rat.motion='idle';
        }
      }
      mousePosition();state.frame=requestAnimationFrame(tick);
    }
    function motionPreference() {cancelAnimationFrame(state.frame);state.frame=0;if(!media.matches&&!state.disposed&&mouse.dataset.ready)state.frame=requestAnimationFrame(tick);}
    if(media.addEventListener)listen(media,'change',motionPreference);
    function point(event) {const r=stage.getBoundingClientRect();return {x:(event.clientX-r.left)*1024/(r.width||1024),y:(event.clientY-r.top)*630/(r.height||630),inside:true};}
    function pointerMove(event) {
      const next=point(event),difference=next.x-pointer.x;
      if(pointer.inside&&Math.abs(difference)>3)hammer.style.setProperty('--hammer-facing',difference<0?-1:1);
      pointer=next;const button=event.target.closest&&event.target.closest('button');
      hammer.hidden=!!button||!hammer.dataset.ready;hammer.style.left=pointer.x+'px';hammer.style.top=pointer.y+'px';
      if(rat.motion==='idle'&&Math.hypot(pointer.x-rat.x,pointer.y-rat.y)<135&&performance.now()>rat.next-100)newMouseTarget(performance.now(),true);
    }
    listen(stage,'pointermove',pointerMove);
    listen(stage,'pointerleave',()=>{pointer.inside=false;hammer.hidden=true;});
    listen(stage,'pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      if(event.target.closest&&event.target.closest('button'))return;
      event.preventDefault();event.stopPropagation();pointerMove(event);
      hammer.classList.remove('is-striking');void hammer.offsetWidth;hammer.classList.add('is-striking');
      clearLater(strikeTimer);strikeTimer=later(()=>hammer.classList.remove('is-striking'),180);
      if(!mouse.hidden&&Math.hypot(pointer.x-rat.x,pointer.y-rat.y)<42) {
        clearLater(stunTimer);rat.motion='stunned';rat.started=performance.now();rat.rotation=rat.lift=0;
        mouse.classList.add('is-stunned');mousePosition();
        const spark=element('span','box-loading-spark');spark.setAttribute('aria-hidden','true');spark.style.left=rat.x+'px';spark.style.top=(rat.y-8)+'px';
        spark.append(element('i','box-loading-impact'),element('i','box-loading-hit-dot'));
        for(let i=0;i<7;i++){
          const particle=element('i','box-loading-particle'+(i%2===0?' is-bubble':''));
          particle.style.setProperty('--from-x',(10+Math.random()*12)+'px');particle.style.setProperty('--from-y',(-7+Math.random()*8)+'px');
          particle.style.setProperty('--px',(23+i*4+Math.random()*14)+'px');particle.style.setProperty('--py',(7+i*4+Math.random()*11)+'px');
          particle.style.setProperty('--size',(3+Math.random()*3)+'px');particle.style.setProperty('--duration',(330+Math.random()*80)+'ms');spark.appendChild(particle);
        }
        stage.appendChild(spark);later(()=>spark.remove(),420);
        stunTimer=later(()=>{
          mouse.classList.remove('is-stunned');rat.rotation=rat.lift=0;
          if(media.matches){rat.motion='idle';rat.next=performance.now()+400;}
          else newMouseTarget(performance.now(),true);
          mousePosition();
        },300);
      }
    });
    mousePosition();motionPreference();
    return {
      showMouse(url){
        mouse.style.backgroundImage='url("'+url+'")';mouse.hidden=false;mouse.dataset.ready='true';
        rat.next=performance.now()+400;motionPreference();
      },
      showHammer(url){hammer.style.backgroundImage='url("'+url+'")';hammer.dataset.ready='true';},
      dispose(){
        if(state.disposed)return;
        state.disposed=true;cancelAnimationFrame(state.frame);
        state.timers.forEach(clearTimeout);state.listeners.splice(0).forEach(off=>off());
      }
    };
  }
  function musicPlate(stage,bar){
    const number=element('span','loading-count');
    const legend=element('div','loading-poster-line','盒子世界主题电影《昆塔：盒子总动员》2013暑期上映！');
    number.setAttribute('aria-hidden','true');legend.setAttribute('aria-hidden','true');
    stage.classList.add('loading-kunta');stage.appendChild(legend);bar.appendChild(number);
    return (done,total)=>{number.textContent=Math.floor(done*100/Math.max(1,total))+'%  ['+done+'/'+total+']';};
  }
  function mountScene(parent,name){
    const layer=element('div','box-loading'),stage=element('div','box-loading-stage');
    const bar=element('div','box-loading-progress'),fill=element('div','box-loading-fill');
    const label=element('div','box-loading-status','正在进入'+name+'……');
    const error=element('div','box-loading-error');
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','场景加载进度');bar.setAttribute('aria-valuemin','0');
    error.hidden=true;bar.appendChild(fill);stage.append(bar,label,error);
    const update=musicPlate(stage,bar);
    const game=addWhack(stage,root.matchMedia?.('(prefers-reduced-motion: reduce)')||{matches:false});
    layer.addEventListener('click',event=>event.stopPropagation());
    const urls=[];
    // Reuse verified entry art when available; none of this decorative work
    // is part of the destination's readiness or failure contract.
    function art(src){
      if(!artworkCache.size)return src;
      const blob=artworkCache.get(new URL(src,document.baseURI).href);
      if(!blob)return src;
      try{const url=URL.createObjectURL(blob);urls.push(url);return url;}catch{return src;}
    }
    stage.style.backgroundImage='url("'+art(poster)+'")';
    game.showHammer(art(ART[2]));game.showMouse(art(ART[3]));
    layer.appendChild(stage);parent.appendChild(layer);
    let disposed=false;
    return {
      progress(done,total){
        if(disposed)return;
        bar.setAttribute('aria-valuemax',String(total));bar.setAttribute('aria-valuenow',String(done));
        fill.style.transform='scaleX('+(total?done/total:0)+')';update(done,total);
      },
      fail(retry,cancel){
        if(disposed)return;
        stage.classList.add('load-failed');error.hidden=false;
        stage.querySelector?.('.box-loading-hammer')?.setAttribute('hidden','');
        const message=element('div','','场景暂时未能载入，请重试。');
        const again=element('button','box-loading-retry','重试'),back=element('button','box-loading-retry','取消');
        again.type=back.type='button';
        again.onclick=()=>{if(!disposed&&again.parentNode===error&&!error.hidden){error.hidden=true;stage.classList.remove('load-failed');retry();}};
        back.onclick=()=>{if(!disposed&&back.parentNode===error&&!error.hidden)cancel();};
        error.replaceChildren(message,again,back);again.focus?.({preventScroll:true});
      },
      dispose(){if(disposed)return;disposed=true;game.dispose();urls.forEach(url=>URL.revokeObjectURL(url));layer.remove();}
    };
  }
  function run(options={}) {
    if(active)return active.promise;
    const host=typeof options.container==='string'?document.querySelector(options.container):options.container||document.body;
    if(!host||!host.appendChild)return Promise.reject(new TypeError('BoxLoading requires a container element'));
    let resolve,reject;
    const state={promise:new Promise((yes,no)=>{resolve=yes;reject=no;}),disposed:false,attempt:0,loaded:0,total:0,controller:null,timers:new Set(),urls:new Set(),artURLs:new Map(),completed:new Set(),retrying:0,listeners:[],inert:new Map()};
    active=state;
    const previousFocus=document.activeElement,oldPosition=host.style.position,oldBusy=host.getAttribute('aria-busy');
    const minDuration=Number.isFinite(options.minDuration)?Math.max(0,options.minDuration):2600;
    const media=root.matchMedia?root.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
    const layer=element('div','box-loading'),stage=element('div','box-loading-stage');
    const music=musicSelected(),artList=music?musicArt:ART;
    const bar=element('div','box-loading-progress'),fill=element('div','box-loading-fill');
    const status=element('div','box-loading-status','正在载入 0/0'),errorBox=element('div','box-loading-error');
    const errorText=element('div','','加载暂时中断，请重试'),retry=element('button','box-loading-retry','重试');
    layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','正在载入');layer.tabIndex=-1;
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','资源加载进度');bar.setAttribute('aria-valuemin','0');
    status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    errorBox.hidden=true;retry.type='button';
    errorBox.append(errorText,retry);bar.appendChild(fill);stage.append(bar,status,errorBox);layer.appendChild(stage);
    const showCount=music?musicPlate(stage,bar):null,game=addWhack(stage,media);
    const bodyHost=host===document.body||host===document.documentElement;
    if(bodyHost)layer.classList.add('box-loading-viewport');
    else if(getComputedStyle(host).position==='static')host.style.position='relative';
    host.setAttribute('aria-busy','true');host.appendChild(layer);
    function lockChildren() {
      for(const child of host.children)if(child!==layer&&!state.inert.has(child)){state.inert.set(child,{value:!!child.inert,attribute:child.getAttribute('inert')});child.inert=true;}
    }
    lockChildren();layer.focus({preventScroll:true});
    function listen(el,type,handler,settings) {el.addEventListener(type,handler,settings);state.listeners.push(()=>el.removeEventListener(type,handler,settings));}
    function later(fn,ms) {if(state.disposed)return 0;const id=setTimeout(()=>{state.timers.delete(id);if(!state.disposed)fn();},ms);state.timers.add(id);return id;}
    function clearLater(id) {clearTimeout(id);state.timers.delete(id);}
    function resize() {const rect=layer.getBoundingClientRect();stage.style.setProperty('--loading-scale',Math.min((rect.width||1024)/1024,(rect.height||630)/630));}
    const resizeObserver=root.ResizeObserver?new ResizeObserver(resize):null;
    if(resizeObserver)resizeObserver.observe(layer);else listen(root,'resize',resize);
    const mutationObserver=root.MutationObserver?new MutationObserver(()=>{if(!host.isConnected){state.cancel();return;}lockChildren();}):null;
    if(mutationObserver)mutationObserver.observe(document.documentElement,{childList:true,subtree:true});
    resize();
    listen(layer,'click',event=>event.stopPropagation());
    listen(root,'keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();}},true);
    listen(root,'pagehide',()=>{if(state.completion){cleanup();resolve(state.completion);}else state.cancel();});
    function cleanup() {
      if(state.disposed)return;state.disposed=true;state.attempt++;state.controller?.abort();
      game.dispose();state.timers.forEach(clearTimeout);state.timers.clear();
      resizeObserver?.disconnect();mutationObserver?.disconnect();state.listeners.splice(0).forEach(off=>off());
      layer.remove();state.urls.forEach(url=>URL.revokeObjectURL(url));state.urls.clear();state.artURLs.clear();
      state.inert.forEach((old,child)=>{child.inert=old.value;if(old.attribute===null)child.removeAttribute('inert');else child.setAttribute('inert',old.attribute);});
      if(oldBusy===null)host.removeAttribute('aria-busy');else host.setAttribute('aria-busy',oldBusy);
      if(host.style.position==='relative'&&oldPosition!=='relative')host.style.position=oldPosition;
      if(previousFocus?.isConnected&&!previousFocus.inert)previousFocus.focus?.({preventScroll:true});
      if(active===state)active=null;
    }
    state.cancel=()=>{if(state.disposed)return;const result={cancelled:true,loaded:state.loaded,total:state.total};cleanup();resolve(result);};
    function updateProgress() {
      if(showCount){
        showCount(state.loaded,state.total);
        status.textContent=state.retrying?'网络较慢，正在重试……':'努力加载ing……';
      }else status.textContent='正在载入 '+state.loaded+'/'+state.total+(state.retrying?'，网络较慢，正在重试':'');
      bar.setAttribute('aria-valuemax',String(state.total));bar.setAttribute('aria-valuenow',String(state.loaded));
      fill.style.transform='scaleX('+(state.total?state.loaded/state.total:0)+')';
    }
    function artwork(url,blob) {
      let objectURL=state.artURLs.get(url);
      if(!objectURL){objectURL=URL.createObjectURL(blob);state.artURLs.set(url,objectURL);state.urls.add(objectURL);}
      if(url.endsWith(poster)||url.endsWith('/UI/loading/background-v3.png'))stage.style.backgroundImage='url("'+objectURL+'")';
      else if(url.endsWith('/UI/loading/reference-frame.png'))stage.style.setProperty('--loading-reference','url("'+objectURL+'")');
      else if(url.endsWith('/UI/loading/mouse-v2.png'))game.showMouse(objectURL);
      else if(url.endsWith('/UI/loading/hammer.png'))game.showHammer(objectURL);
    }
    function decode(blob,signal) {
      return new Promise((yes,no)=>{
        const img=new Image(),url=URL.createObjectURL(blob);state.urls.add(url);let done=false;
        const finish=error=>{if(done)return;done=true;img.onload=img.onerror=null;signal.removeEventListener('abort',abort);URL.revokeObjectURL(url);state.urls.delete(url);error?no(error):yes();};
        const abort=()=>{finish(abortError());img.src='';};
        signal.addEventListener('abort',abort,{once:true});
        img.onload=()=>img.naturalWidth?finish():finish(Object.assign(new Error('Empty image'),{code:'RESOURCE_DECODE'}));
        img.onerror=()=>finish(Object.assign(new Error('Image decoding failed'),{code:'RESOURCE_DECODE'}));
        if(signal.aborted){abort();return;}img.src=url;
      });
    }
    function wait(ms,signal) {
      return new Promise((yes,no)=>{
        if(signal.aborted){no(abortError());return;}
        let timer;
        const abort=()=>{clearLater(timer);signal.removeEventListener('abort',abort);no(abortError());};
        signal.addEventListener('abort',abort,{once:true});
        timer=later(()=>{signal.removeEventListener('abort',abort);yes();},ms);
      });
    }
    async function loadResource(url,signal,number) {
      if(signal.aborted)throw abortError();
      const isArt=artList.some(p=>new URL(p,document.baseURI).href===url);
      if(isArt&&artworkCache.has(url)){artwork(url,artworkCache.get(url));return;}
      const controller=new AbortController(),abort=()=>controller.abort();
      signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
      let timeout,timedOut=false;
      const expired=()=>{timedOut=true;controller.abort();};
      // Slow transfers may take minutes while making progress. A stalled
      // connection still times out, and the absolute limit bounds each request.
      function progress(){clearLater(timeout);timeout=later(expired,60000);}
      const maximum=later(expired,300000);progress();
      try {
        const response=await fetch(url,{signal:controller.signal,credentials:'same-origin',mode:'same-origin',cache:number>1?'reload':'default'});
        progress();
        if(response.status===401||response.status===403)throw Object.assign(new Error('Authentication expired during loading'),{code:'AUTH_REQUIRED',status:response.status});
        if(response.redirected&&new URL(response.url||url,document.baseURI).pathname.endsWith('/login.html')&&!new URL(url).pathname.endsWith('/login.html'))throw Object.assign(new Error('Authentication expired during loading'),{code:'AUTH_REQUIRED'});
        if(!response.ok)throw Object.assign(new Error('Resource HTTP '+response.status),{code:'HTTP_ERROR',status:response.status,retryAfter:response.headers?.get('Retry-After')});
        const path=new URL(url).pathname,isImage=/\.(png|jpe?g|webp|svg|gif|avif)$/i.test(path);
        let blob;
        if(typeof response.body?.getReader==='function'){
          const reader=response.body.getReader(),chunks=[];
          try{
            for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw abortError();if(chunk.done)break;chunks.push(chunk.value);progress();}
          }finally{reader.releaseLock?.();}
          blob=new Blob(chunks,{type:response.headers?.get('Content-Type')||''});
        }else blob=await response.blob();
        if(controller.signal.aborted)throw abortError();progress();
        if(!blob.size)throw Object.assign(new Error('Empty resource'),{code:'INVALID_RESOURCE'});
        if(!/\.html?$/i.test(path)&&/text\/html/i.test(blob.type))throw Object.assign(new Error('Unexpected HTML resource'),{code:'INVALID_RESOURCE'});
        if(isImage)await decode(blob,controller.signal);
        else if(/\.json$/i.test(path)){
          try{JSON.parse(await blob.text());}catch(error){throw Object.assign(error,{code:'INVALID_RESOURCE'});}
        }
        if(controller.signal.aborted)throw abortError();
        if(isArt){artworkCache.set(url,blob);artwork(url,blob);}
      }catch(error){
        if(signal.aborted)throw abortError();
        if(timedOut)throw Object.assign(new Error('Resource transfer stalled'),{code:'RESOURCE_TIMEOUT'});
        throw error;
      }finally{clearLater(timeout);clearLater(maximum);signal.removeEventListener('abort',abort);controller.abort();}
    }
    async function loadWithRetry(url,signal,token) {
      for(let number=1;number<=3;number++){
        try{await loadResource(url,signal,number);return;}
        catch(error){
          if(signal.aborted||state.disposed||token!==state.attempt)throw abortError();
          error.resource=new URL(url).pathname;error.attempts=number;
          const transient=error.name==='TypeError'||['RESOURCE_TIMEOUT','RESOURCE_DECODE','INVALID_RESOURCE'].includes(error.code)||error.code==='HTTP_ERROR'&&(error.status>=500||[408,429].includes(error.status));
          if(!transient||number===3)throw error;
          let delay=700*number;
          if(error.status===429&&error.retryAfter){
            const seconds=Number(error.retryAfter),parsed=Date.parse(error.retryAfter);
            const requested=Number.isFinite(seconds)?seconds*1000:Number.isFinite(parsed)?parsed-Date.now():0;
            delay=Math.max(delay,Math.min(60000,Math.max(0,requested)));
          }
          state.retrying++;updateProgress();
          try{await wait(delay,signal);}finally{if(!state.disposed&&token===state.attempt){state.retrying--;updateProgress();}}
        }
      }
    }
    async function attempt() {
      if(state.disposed)return;
      state.controller?.abort();const controller=new AbortController();state.controller=controller;
      const token=++state.attempt,started=performance.now();state.loaded=state.completed.size;state.retrying=0;lastError=null;errorBox.hidden=true;bar.hidden=false;status.hidden=false;retry.disabled=true;
      stage.classList.remove('load-failed');
      try {
        const supplied=options.assets===undefined?[]:options.assets;
        if(!Array.isArray(supplied))throw new TypeError('assets must be an array');
        const resources=[...new Set([...artList,...supplied].map(value=>{
          const url=new URL(typeof value==='string'?value:value.src,document.baseURI);
          if(url.origin!==location.origin||!/^https?:$/.test(url.protocol))throw new Error('Only local same-origin assets are supported');
          return url.href;
        }))];
        state.total=resources.length;fill.style.transition='none';updateProgress();void fill.offsetWidth;fill.style.transition='';
        let cursor=0;
        await Promise.all(Array.from({length:Math.min(4,resources.length)},async()=>{
          while(cursor<resources.length&&!controller.signal.aborted){
            const url=resources[cursor++];if(state.completed.has(url))continue;
            await loadWithRetry(url,controller.signal,token);
            if(state.disposed||token!==state.attempt||controller.signal.aborted)return;
            state.completed.add(url);state.loaded=state.completed.size;updateProgress();
          }
        }));
        if(state.disposed||token!==state.attempt||controller.signal.aborted)return;
        // Keep the cover until authenticated state and the first scene are ready.
        // A failed preparation uses the same retry button as a failed resource.
        if(typeof options.prepare==='function'){
          status.textContent=music?'正在进入盒子世界……':'资源已载入 '+state.loaded+'/'+state.total+'，正在进入世界';
          await options.prepare({signal:controller.signal});
          if(state.disposed||token!==state.attempt||controller.signal.aborted)return;
        }
        // The number above always reflects loaded resources. Only the bar's
        // visual interpolation and minimum display time are deliberately eased.
        const remaining=Math.max(0,minDuration-(performance.now()-started),media.matches?0:340);
        later(()=>{
          if(token!==state.attempt)return;
          const result={cancelled:false,loaded:state.loaded,total:state.total};
          function fade(){if(state.disposed||token!==state.attempt)return;layer.classList.add('is-leaving');later(()=>{if(token!==state.attempt)return;cleanup();resolve(result);},media.matches?0:220);}
          if(typeof options.onComplete==='function'){
            // Navigation callbacks run under the opaque cover, avoiding a flash
            // of the previous form. pagehide cleans up immediately; non-navigation
            // callbacks fall back to normal fade after a short navigation grace.
            state.completion=result;
            try{options.onComplete(result);}catch(error){cleanup();reject(error);return;}
            later(fade,400);
          }else fade();
        },remaining);
      } catch(error) {
        if(state.disposed||token!==state.attempt)return;
        controller.abort();state.retrying=0;updateProgress();errorBox.hidden=false;retry.disabled=false;
        stage.classList.add('load-failed');
        const expired=error.code==='AUTH_REQUIRED';
        layer.setAttribute('aria-label',expired?'登录状态已失效':'加载暂时中断，请重试');
        errorText.textContent=expired?'登录状态已失效，请重新登录':error.code==='HTTP_ERROR'&&error.status===404?'部分资源暂时不可用，请稍后重试':'网络连接不稳定，请重试，已加载内容会保留';
        retry.textContent=expired?'重新登录':'重试';
        lastError=Object.freeze({code:error.code||error.name||'LOAD_ERROR',status:error.status||null,resource:error.resource||null,attempts:error.attempts||1,loaded:state.loaded,total:state.total});
        root.console?.warn?.('[BoxLoading] load failed',lastError);
        // Keep successfully loaded resources within this run, including when
        // preparation fails. Other runs never reuse authenticated page results.
        retry.focus({preventScroll:true});
      }
    }
    listen(retry,'click',event=>{
      event.preventDefault();event.stopPropagation();
      if(lastError?.code==='AUTH_REQUIRED'){if(!root.BoxMobile?.navigate('/legacy/login.html'))root.top.location.href='/legacy/login.html';return;}
      retry.textContent='重试';layer.setAttribute('aria-label','正在载入');attempt();
    });
    attempt();return state.promise;
  }
  root.BoxLoading={run,mountScene,paperCard,decodeArtwork,waitForArt,assetGroups,cancel(){active?.cancel();},get active(){return !!active;},get lastError(){return lastError;}};
})(globalThis);
