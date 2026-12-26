// July 7, 16:00–16:10 in the central station (7k7k 180716, 5068 103706).
// The optional on-demand showing, one claim per account and extensions
// of the August pass are local rules. Reading the poster starts nothing.
import {createStationWindow} from './station-window.mjs';

export function createStationTrial(options){
  const {get,write,getClaim}=createStationWindow(options,{
    event:'station-trial',month:7,date:7,taken:'车站的三天体验已经领过了。',
    summary(account,claim){
      const augustEnd=options.lastAugust(account)?.expiresAt??null;
      const flightEnd=options.lastFlightEnd(account),homeworkEnd=options.lastHomeworkEnd(account);
      return {augustEnd,...(flightEnd?{flightEnd}:{}),...(homeworkEnd?{homeworkEnd}:{}),
        expiresAt:Math.max(augustEnd??0,flightEnd??0,homeworkEnd??0,claim?.expiresAt??0)||null};
    },
    grant({station,serverTime}){
      const from=Math.max(serverTime,station.expiresAt??0);
      return {days:3,from,changed:true,previousEnd:station.expiresAt,expiresAt:from+3*86400000};
    }
  });
  return {getStationTrial:get,stationTrialAction:write,stationClaim:getClaim};
}
