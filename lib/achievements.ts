export type AchievementMetric = 'shifts' | 'streak' | 'earnings' | 'distance';
export type AchievementDefinition = { id: string; title: string; description: string; icon: string; metric: AchievementMetric; target: number; unit: string; };
export const ACHIEVEMENTS: AchievementDefinition[] = [
  ...[1,5,10,20,30,40,50,100,150,200,300,400,500].map(target=>({id:'shifts-'+target,title:target+' смен'+(target===1?'а':''),description:'Заверши '+target+' смен',icon:'🚕',metric:'shifts' as const,target,unit:'смен'})),
  ...[5,7,30].map(target=>({id:'streak-'+target,title:target+' смен подряд',description:'Работай '+target+' календарных дней подряд',icon:'🔥',metric:'streak' as const,target,unit:'дней'})),
  ...[5000,10000,50000,100000,500000,1000000].map(target=>({id:'earnings-'+target,title:target>=1000000?'Первый миллион':new Intl.NumberFormat('ru-RU').format(target)+' ₽',description:'Заработай '+new Intl.NumberFormat('ru-RU').format(target)+' ₽ чистыми',icon:'💰',metric:'earnings' as const,target,unit:'₽'})),
  ...[100,300,500,1000,5000,10000].map(target=>({id:'distance-'+target,title:target.toLocaleString('ru-RU')+' км',description:'Проедь '+target.toLocaleString('ru-RU')+' км',icon:'🛣️',metric:'distance' as const,target,unit:'км'}))
];
export type AchievementStats = { shifts:number; streak:number; earnings:number; distance:number };

function dateKey(value:string|Date,timeZone?:string){
  const date=value instanceof Date?value:new Date(value);
  if(!Number.isFinite(date.getTime()))return '';
  if(!timeZone)return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const part=(type:string)=>parts.find(p=>p.type===type)?.value||'';
  return part('year')+'-'+part('month')+'-'+part('day');
}
function dayNumber(key:string){const [year,month,day]=key.split('-').map(Number);return Math.floor(Date.UTC(year,month-1,day)/86400000);}
function completedShifts(shifts:any[]){
  return shifts.filter(s=>s.status==='done'||s.status==='completed'||Boolean(s.endedAt||s.ended_at))
    .map(s=>({...s,_started:s.startedAt||s.started_at,_completed:s.endedAt||s.ended_at||s.startedAt||s.started_at}))
    .sort((a,b)=>new Date(a._completed).getTime()-new Date(b._completed).getTime());
}

export function calculateAchievementUnlockDates(shifts:any[],timeZone?:string):Record<string,string>{
  const done=completedShifts(shifts);
  const unlocked:Record<string,string>={};
  let earnings=0,distance=0;
  const dayMap=new Map<string,string>();
  for(let i=0;i<done.length;i++){
    const shift=done[i];
    const completedAt=new Date(shift._completed);
    const stamp=Number.isFinite(completedAt.getTime())?completedAt.toISOString():'';
    const startKey=dateKey(shift._started,timeZone);
    if(startKey&&!dayMap.has(startKey))dayMap.set(startKey,stamp);
    earnings+=Number(shift.netIncome??shift.net_income??0);
    const start=Number(shift.startOdo??shift.startOdometer??shift.start_odometer??0);
    const end=Number(shift.endOdo??shift.endOdometer??shift.end_odometer??0);
    if(Number.isFinite(start)&&Number.isFinite(end))distance+=Math.max(0,end-start);
    for(const achievement of ACHIEVEMENTS){
      if(unlocked[achievement.id])continue;
      if(achievement.metric==='shifts'&&i+1>=achievement.target)unlocked[achievement.id]=stamp;
      if(achievement.metric==='earnings'&&earnings>=achievement.target)unlocked[achievement.id]=stamp;
      if(achievement.metric==='distance'&&distance>=achievement.target)unlocked[achievement.id]=stamp;
    }
  }
  const days=[...dayMap.entries()].sort((a,b)=>dayNumber(a[0])-dayNumber(b[0]));
  let run=0,previous:number|undefined;
  for(const [key,stamp] of days){
    const current=dayNumber(key);
    run=previous!==undefined&&current-previous===1?run+1:1;
    previous=current;
    for(const achievement of ACHIEVEMENTS){
      if(achievement.metric==='streak'&&!unlocked[achievement.id]&&run>=achievement.target)unlocked[achievement.id]=stamp;
    }
  }
  return unlocked;
}

export function calculateAchievementStats(shifts:any[],timeZone?:string):AchievementStats{
  const done=completedShifts(shifts);
  const dates=new Set<string>();
  let earnings=0,distance=0;
  for(const s of done){
    const key=dateKey(s._started,timeZone);
    if(key)dates.add(key);
    earnings+=Number(s.netIncome??s.net_income??0);
    const start=Number(s.startOdo??s.startOdometer??s.start_odometer??0);
    const end=Number(s.endOdo??s.endOdometer??s.end_odometer??0);
    if(Number.isFinite(start)&&Number.isFinite(end))distance+=Math.max(0,end-start);
  }
  const sorted=[...dates].sort((a,b)=>dayNumber(a)-dayNumber(b));
  let streak=0,longest=0,previous:number|undefined;
  for(const key of sorted){const current=dayNumber(key);streak=previous!==undefined&&current-previous===1?streak+1:1;longest=Math.max(longest,streak);previous=current;}
  return {shifts:done.length,streak:longest,earnings,distance};
}
export function achievementProgress(stats:AchievementStats,achievement:AchievementDefinition){
  const value=stats[achievement.metric];return {value,unlocked:value>=achievement.target,percent:Math.min(100,Math.max(0,value/achievement.target*100))};
}
