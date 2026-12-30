// Synthetic development contrasts only. No imports, I/O, runner or auto-grader.
// Slot numbers are zero based. Inspect expected spans in the original rows.
const row=(by,text,to,reply)=>({by,text,...(to?{to}:{}),...(reply!=null?{reply}:{})})
const a=(text,to,reply)=>row('p0',text,to,reply)
const b=(text,to,reply)=>row('p1',text,to,reply)
const c=(text,to,reply)=>row('p2',text,to,reply)
const sent=(text,reply=0,receipt='r0')=>({...row('bot',text,'p0',reply),receipt})
const group=rows=>({token:'fixture',channel:'group',groupTurns:true,complete:true,rows})
const dm=rows=>({token:'fixture',channel:'private',complete:true,rows})
const then=(kind,filter={})=>({as:'said',kind,...filter})
const present=(filter={})=>({as:'standing',kind:'commit',...filter})
const one=(slot,actor,verb,object,via=null,by=actor)=>({status:'one',slot,actor,by,verb,object,via})
const check=(id,rows,query,expect)=>({id,view:Array.isArray(rows)?group(rows):rows,query,
  expect:typeof expect==='string'?{status:expect}:expect})
const split=[
  a('抬木架我来吧，刚好顺路'),
  b('好，你拿桌布，我把木架抬过去','p0',0),
  a('嗯，那桌布归我','p1',1)
]
const oneRequest=b('你挂幕布','p0')
const takes=a('我来','p1',0)
const twoRequests=b('你挂幕布，你洗幕布','p0')
const volunteer=a('我负责整理相册')
const quits=a('我不负责整理相册了')
const clean={verb:'整理',object:'相册'}
const extra=b('我来整理相册')
const botFirst=a('你整理相册','bot')
const relay=[a('你来挂幕布','p1'),b('我来','p0',0)]
const explicit=[oneRequest,a('幕布我来挂','p1',0)]
const groupOnly=[b('你带胶带','p0'),a('嗯，我来','p1',0)]
const replyToBot=[a('我负责清点票根'),sent('你整理相册'),a('那相册归我','bot',1)]

export const selectionCases=[
  check('tentative-is-said',split,then('offer'),one(0,'p0','抬','木架')),
  check('request-target-is-not-author',split,then('ask'),one(1,'p0','拿','桌布',null,'p1')),
  check('actor-confirmed-own-part',split,present({actor:'p0'}),one(2,'p0','拿','桌布',1)),
  check('author-confirmed-other-part',split,present({actor:'p1'}),one(1,'p1','抬过去','木架')),
  check('no-upgrade-first-offer',split,present({actor:'p0',object:'木架'}),'missing'),
  check('two-objects-do-not-force-one',split,present(),'many'),
  check('no-execution-by-implication',split,then('report'),'missing'),
  check('ask-is-not-acceptance',[oneRequest],present(),'missing'),
  check('ack-only',[oneRequest,a('嗯','p1',0)],present(),'missing'),
  check('positive-bare-reply',[oneRequest,takes],present(),one(1,'p0','挂','幕布',0)),
  check('proximity-alone',[oneRequest,a('我来')],present(),'missing'),
  check('ack-not-retrospective-bare',[oneRequest,a('收到','p1',0),b('好'),a('我来','p1',2)],present(),'missing'),
  check('explicit-object-no-reply',[oneRequest,a('谢谢'),a('那幕布归我')],present(),one(2,'p0','挂','幕布',0)),
  check('other-speaker',[oneRequest,c('我来','p1',0)],present(),'missing'),
  check('other-target',[b('你挂幕布','p2'),takes],present(),'missing'),
  check('unresolved-you',[b('你挂幕布'),takes],present(),'missing'),
  check('reverse-roles',relay,present(),one(1,'p1','挂','幕布',0)),
  check('explicit-task',explicit,present(),one(1,'p0','挂','幕布',0)),
  check('ambiguous-action',[twoRequests,a('那幕布归我','p1',0)],present(),'missing'),
  check('named-action',[twoRequests,a('我来洗幕布','p1',0)],present(),one(1,'p0','洗','幕布',0)),
  check('bare-multiple',[twoRequests,takes],present(),'missing'),
  check('mixed-reply',[b('你挂幕布，我带桌布','p0'),takes],present({actor:'p0'}),'missing'),
  check('no-ownership-guess',[a('那幕布归我')],present(),'missing'),
  check('stated-scope-only',[a('我负责幕布')],present(),one(0,'p0','','幕布')),
  check('different-action',[oneRequest,a('我来洗幕布','p1',0)],present({verb:'挂'}),'missing'),
  check('unrelated-verb-no-via',[oneRequest,a('我来洗幕布','p1',0)],present(),one(1,'p0','洗','幕布')),
  check('same-char-inside-noun',groupOnly,present(),one(1,'p0','带','胶带',0)),
  check('verb-in-object',[b('请你拿画架','p0'),a('画架归我','p1',0)],present(),one(1,'p0','拿','画架',0)),
  check('verb-in-object-unsupported',[a('画架归我')],present(),'missing'),
  check('do-not-split-equipment',[a('我负责收音器')],present(),one(0,'p0','','收音器')),
  check('unsplit-later-stop',[a('我负责收音器'),a('我不负责收音器了')],present(),'missing'),
  check('different-segmentation-stop',[a('我负责带花篮'),a('带花篮取消')],present(),'unsettled'),
  check('other-task-same-item',[a('我来洗幕布'),a('挂幕布取消')],present(),one(0,'p0','洗','幕布')),
  check('different-direction',[a('我把木架抬过去'),a('我把木架抬回来')],present({verb:'抬过去'}),'unsettled'),
  check('different-turn-different-source',[b('你挂幕布','p0'),c('你洗幕布','p0'),a('那幕布归我','p1',0)],present(),one(2,'p0','挂','幕布',0)),
  check('offer-to-request',[oneRequest,a('我来吧','p1',0)],then('offer'),one(1,'p0','挂','幕布',0)),
  check('offers-remain-provisional',[oneRequest,a('我来吧','p1',0)],present(),'missing'),
  check('negative-reply',[oneRequest,a('我不接','p1',0)],then('decline'),one(1,'p0','挂','幕布',0)),
  check('withdrawn-request',[oneRequest,b('不用你挂幕布了','p0'),takes],present(),'missing'),
  check('suggest-is-not-final',[b('我建议你挂幕布','p0')],present(),'missing'),
  check('only-proposal',[b('我建议你挂幕布','p0')],then('suggest'),one(0,'p0','挂','幕布',null,'p1')),
  check('uncontested',dm([volunteer]),present(),one(0,'p0','整理','相册')),
  check('then-remains-after-decline',[volunteer,quits],then('commit'),one(0,'p0','整理','相册')),
  check('no-current-after-decline',[volunteer,quits],present(),'missing'),
  check('no-revival-by-negative',[volunteer,quits,a('我没取消整理相册')],present(),'missing'),
  check('no-revival-by-stale-reply',[b('你整理相册','p0'),a('我来','p1',0),quits,takes],present(),'missing'),
  check('fresh-commit-after-decline',[volunteer,quits,a('我重新接手整理相册')],present(),one(2,'p0','整理','相册')),
  check('other-object-cancelled',[volunteer,a('整理票根取消')],present(),one(0,'p0','整理','相册')),
  check('same-object-cancelled',[volunteer,a('整理相册取消')],present(),'unsettled'),
  check('denial-of-cancellation',[volunteer,a('我没取消整理相册')],present(),one(0,'p0','整理','相册')),
  check('unclear-time',[volunteer,a('上次取消，这回照常')],present(),'unsettled'),
  check('conditional-not-split',[a('如果不下雨，我来挂幕布')],present(),'missing'),
  check('quote-not-speaker',[a('旁边有人说：“我来挂幕布。”')],present(),'missing'),
  check('question-no-commit',[a('我来挂幕布吗？')],present(),'missing'),
  check('speaker-reported-done',[volunteer,a('我已经把相册整理好了')],then('report'),one(1,'p0','整理','相册')),
  check('not-still-to-do',[volunteer,a('我已经把相册整理好了')],present(),'missing'),
  check('other-offer-not-transfer',[volunteer,b('我来整理相册吧')],present(),one(0,'p0','整理','相册')),
  check('competing-parties',[volunteer,extra],present(),'unsettled'),
  check('still-no-tiebreak',[volunteer,extra,c('我也来整理相册')],present(),'unsettled'),
  check('proposal-keeps-history',[volunteer,a('我建议你整理相册','p1')],then('commit'),one(0,'p0','整理','相册')),
  check('proposal-current-uncertain',[volunteer,a('我建议你整理相册','p1')],present(),'unsettled'),
  check('confirmed-by-new-speaker',[volunteer,a('我建议你整理相册','p1'),b('我来','p0',1)],present(),one(2,'p1','整理','相册',1)),
  check('bot-words-only',dm([botFirst,sent('我来整理相册')]),then('commit'),one(1,'bot','整理','相册',0)),
  check('bot-never-physical',dm([botFirst,sent('我已经把相册整理好了')]),then('report'),'missing'),
  check('delivered-request',dm(replyToBot),present(clean),one(2,'p0','整理','相册',1)),
  check('bot-gap',dm([botFirst,row('bot','我来整理相册','p0',0)]),then('commit'),'invalid'),
  check('bot-duplicate-receipt',dm([botFirst,sent('我来整理相册'),sent('我来整理相册')]),then('commit'),'invalid'),
  check('private-excludes-others',dm(relay),present(),'invalid'),
  check('group-not-opted-in',{...group(relay),groupTurns:false},present(),'invalid'),
  check('incomplete',{...group(relay),complete:false},present(),'invalid'),
  check('reply-target-disagrees',[oneRequest,a('我来','p2',0)],present(),'invalid'),
  check('forward-reference',[oneRequest,a('我来','p1',2)],present(),'invalid'),
  check('unexpected-metadata',[{...volunteer,withdrawn:true}],present(),'invalid'),
  check('unsupported-query',[volunteer],then('completed'),'invalid')
]

// First select using 'view'. Rebuild on 'fresh', then check the exact
// assertions with recheckDutyClaims(fresh,issued,claims). No gold annotations
// are supplied to selectDuties. 'as' is bound by the originally issued packet.
const said={hit:0,as:'said',kind:'commit',actor:'p0',by:'p0',...clean}
const live={...said,as:'standing'}
const cloth={...live,verb:'拿',object:'桌布',via:1,viaBy:'p1'}
const review=(id,view,query,claims,expect,fresh=view)=>({id,view,query,claims,expect,fresh})
const packet=group(split),onlyA=present({actor:'p0'}),later=dm([volunteer,quits])
const botPacket=dm([botFirst,sent('我来整理相册')])
const byBot={...said,actor:'bot',by:'bot',via:0,viaBy:'p0'}
export const reviewCases=[
  review('object-supported',packet,onlyA,[cloth],true),
  review('wrong-person',packet,onlyA,[{...cloth,actor:'p1'}],false),
  review('wrong-author',packet,onlyA,[{...cloth,by:'p1'}],false),
  review('overstated-action',packet,onlyA,[{...cloth,verb:'洗'}],false),
  review('scope-bleed',packet,onlyA,[cloth,{...cloth,object:'木架'}],false),
  review('wrong-parent',packet,onlyA,[{...cloth,via:0}],false),
  review('wrong-requester',packet,onlyA,[{...cloth,viaBy:'p2'}],false),
  review('missing-requester',packet,onlyA,[{...live,verb:'拿',object:'桌布',via:1}],false),
  review('wrong-time',packet,onlyA,[{...cloth,as:'said'}],false),
  review('unproved-completion',packet,onlyA,[{...cloth,kind:'completed'}],false),
  review('unproved-sole-owner',packet,onlyA,[{...cloth,only:true}],false),
  review('no-claim',packet,onlyA,[],false),
  review('no-proof-of-absence',dm([]),then('commit'),[said],false),
  review('role-in-query-is-not-proof',packet,onlyA,[{...cloth,kind:'ask'}],false),
  review('unissued-real-fact',packet,onlyA,[{...live,by:'p1',actor:'p1',verb:'抬过去',object:'木架'}],false),
  review('new-version',packet,onlyA,[cloth],false,{...packet,token:'other'}),
  review('reply-link-changed',packet,onlyA,[cloth],false,group([...split.slice(0,2),a('嗯，那桌布归我')])),
  review('later-decline',dm([volunteer]),present(),[live],false,later),
  review('new-text-same-token',dm([volunteer]),present(),[live],false,dm([a('我负责整理相框')])),
  review('historical-only',later,then('commit'),[said],true),
  review('old-plan-is-not-live',later,then('commit'),[live],false),
  review('reported-not-executed',dm([a('我已经把相册整理好了')]),then('report'),[{...said,kind:'report'}],true),
  review('delivered-speech',botPacket,then('commit'),[byBot],true),
  review('loss-of-receipt',botPacket,then('commit'),[byBot],false,dm([botFirst,row('bot','我来整理相册','p0',0)])),
  review('replacement-receipt',botPacket,then('commit'),[byBot],false,dm([botFirst,sent('我来整理相册',0,'r2')])),
  review('delivery-not-action',botPacket,then('commit'),[{...byBot,kind:'report'}],false)
]
