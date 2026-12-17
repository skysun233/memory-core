// Preserve typed metadata from the old writer. A nickname or event id
// by itself is never a sender identity or a platform message id.
export function legacyIdentity(key,item){
  if(!key.startsWith('group:') || item.self || item.who==='self' || item.recalled || item.revoked || item.removed)return {};
  const valid=x=>typeof x==='string'?x.trim():Number.isSafeInteger(x)?String(x):'';
  const a=valid(item.speakerId),b=valid(item.senderId),speakerId=a||b;
  if(!speakerId || (a&&b&&a!==b) || ['self','assistant','system','0'].includes(speakerId))return {};
  const mid=valid(item.mid),source=valid(item.sourceId);
  if(source && !['in:','local:'].some(p=>source.startsWith(p+speakerId+':') && source.length>p.length+speakerId.length+1))return {};
  if(mid && source && source!=='in:'+speakerId+':'+mid)return {};
  const sourceId=source || (mid && mid!=='0'?'in:'+speakerId+':'+mid:'');
  return {speakerId,...(sourceId?{sourceId}:{})};
}
