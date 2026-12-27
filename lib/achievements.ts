export type AchievementMetric = 'shifts' | 'streak' | 'earnings' | 'distance';
export type AchievementDefinition = { id: string; title: string; description: string; icon: string; metric: AchievementMetric; target: number; unit: string; };
export const ACHIEVEMENTS: AchievementDefinition[] = [
  ...[1,5,10,20,30,40,50,100,150,200,300,400,500].map(target=>({id:'shifts-'+target,title:target+' смен'+(target===1?'а':'') ,description:'Заверши '+target+' смен',icon:'🚕',metric:'shifts' as const,target,unit:'смен'})),
  ...[5,7,30].map(target=>({id:'streak-'+target,title:target+' смен подряд',description:'Выходи на смену '+target+' дней подряд',icon:'🔥',metric:'streak' as const,target,unit:'дней'})),
  ...[5000,10000,50000,100000,500000,1000000].map(target=>({id:'earnings-'+target,title:target>=1000000?'Первый миллион':new Intl.NumberFormat('ru-RU').format(target)+' ₽',description:'Заработай '+new Intl.NumberFormat('ru-RU').format(target)+' ₽ чистыми',icon:'💰',metric:'earnings' as const,target,unit:'₽'})),
  ...[100,300,500,1000,5000,10000].map(target=>({id:'distance-'+target,title:target.toLocaleString('ru-RU')+' км',description:'Проедь '+target.toLocaleString('ru-RU')+' км',icon:'🛣️',metric:'distance' as const,target,unit:'км'}))
];
export type AchievementStats = { shifts:number; streak:number; earnings:number; distance:number };
export function calculateAchievementStats(shifts:any[], timeZone?:string):AchievementStats {
  const done=shifts.filter(s=>s.status==='done'||s.status==='completed'||Boolean(s.endedAt||s.ended_at));
  const dates=new Set<string>();
  let earnings=0,distance=0;
  for(const s of done){
    const started=s.startedAt||s.started_at;
    if(started){const d=new Date(started);const parts=timeZone?new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d):[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');dates.add(parts);}
    earnings+=Number(s.netIncome??s.net_income??0);
    const start=Number(s.startOdo??s.start_odometer??0),end=Number(s.endOdo??s.end_odometer??0);
    if(Number.isFinite(start)&&Number.isFinite(end))distance+=Math.max(0,end-start);
  }
  const sorted=[...dates].sort();let streak=0,longest=0,previous=0;
  for(const day of sorted){const t=new Date(day+'T12:00:00').getTime();streak=previous&&t-previous===86400000?streak+1:1;longest=Math.max(longest,streak);previous=t;}
  return {shifts:done.length,streak:longest,earnings,distance};
}
export function achievementProgress(stats:AchievementStats,achievement:AchievementDefinition){
  const value=stats[achievement.metric];return {value,unlocked:value>=achievement.target,percent:Math.min(100,Math.max(0,value/achievement.target*100))};
}
