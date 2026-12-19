// Shared by the offline viewer and the local audit runner. No user text in the result.
(function install(root) {
  function audit(data,now=Date.now()) {
    const counts={member:0,source:0,recipient:0,broken:0,conflict:0,duplicate:0,
      outdated:0,revoked:0,scope:0,unlinked:0};
    const owners=new Map();
    for(const [key,c] of Object.entries(data.chats))for(const e of c.events) {
      if(e?.id)owners.set(e.id,key);
    }
    let total=0,media=0,linked=0;
    for(const [key,c] of Object.entries(data.chats)) {
      const group=key.startsWith('group:'), ids=new Map(),sources=new Set(),deliveries=new Set();
      media+=Array.isArray(c.mediaRefs)?c.mediaRefs.length:0;
      media+=Array.isArray(c.sentMedia)?c.sentMedia.length:0;
      for(const e of c.events)if(e?.id)ids.set(e.id,e);
      for(const e of c.events) {
        if (!e || e.removed)continue;
        total++;
        const self=e.kind==='self', human=group&&!self&&e.kind!=='insight';
        if(human&&!e.speakerId)counts.member++;
        if((human&&!e.sourceId) || (self&&(!e.sourceId || e.deliveryId==null)))counts.source++;
        if(group&&self&&!e.recipientId)counts.recipient++;
        if(e.revoked||e.recalled||e.revokedAt)counts.revoked++;
        if(e.sourceId && sources.has(e.sourceId) || self && e.deliveryId!=null && deliveries.has(String(e.deliveryId)))counts.duplicate++;
        if(e.sourceId)sources.add(e.sourceId);
        if(self && e.deliveryId!=null)deliveries.add(String(e.deliveryId));
        if(group&&self&&!e.replyTo&&!e.triggerSourceId)counts.unlinked++;
        if(group&&self&&e.triggerSourceId&&!['local:','in:'].some(p=>e.triggerSourceId.startsWith?.(p+e.recipientId+':')))counts.conflict++;
        if(self&&e.replyTo){
          const parent=ids.get(e.replyTo);
          if(!parent && owners.has(e.replyTo))counts.scope++;
          else if(!parent||parent.removed||parent.recalled||parent.revoked)counts.broken++;
          else if(parent.kind==='self'||(group && (parent.speakerId!==e.recipientId ||
            e.triggerSourceId&&parent.sourceId!==e.triggerSourceId)))counts.conflict++;
          else linked++;
        }
      }
      for(const versions of Object.values(c.facts||{})){
        if(!Array.isArray(versions))continue;
        const live=versions.filter(v=>v && !v.removed && (v.validFrom??v.at)<=now && (v.validTo==null||v.validTo>now));
        if(live.length>1)counts.outdated+=live.length-1;
        for(const v of live)if(ids.get(v.eventId)?.removed)counts.revoked++;
      }
    }
    return {total,linked,media,counts};
  }
  root.memoryHealth=audit;
})(globalThis);
