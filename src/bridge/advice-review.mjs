// Seeing an idea, trying it, and having a result are three different
// events. A delivery receipt proves only that the idea was sent.
const part = s=>s.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')
const denial=/^(?:(?:我|咱)(?:可|也|并|还|其实)?(?:并没|没有|没|不会|不敢|不能|无法)(?:就此|直接|因此|这样)?(?:说过?|断言|认定|确认|确定|推断|判断|断定|保证)|(?:这(?:个|事)?|目前|现在|仅凭这(?:些)?)?(?:还|并|可|也)?(?:不能说明|无法确定|不代表|不等于|不能证明|说明不了|不能确定|没法判断))(?:你|您)?(?:就|肯定|一定|已经|真|真的|也|会|试着|还|是|都){0,3}(?:(?:采纳|听取|采用|试用|试过|用过|用上|用了)(?:过|了)?(?:(?:我|咱)(?:提|给|说)?的|之前的|那个|那条|这个|那)?(?:建议|办法|方法|招|招数|想法|法子|主意)|(?:照|按|听)(?:着|从)?(?:我|咱)(?:之前|当时|刚才)?(?:提的|说的|讲的|建议的|的建议|的办法)(?:做过?|试过?)?了?)(?:呀|啊|哈|哦|呢|的)?$/u
const rejectsCausality=/^(?:现在|目前|这|这样|这还|还|仅凭这(?:些)?|我|也|并|可){0,4}(?:没法|无法|不能|不敢|不好)(?:断言|证明|说明|确定|推断|确认|认定|保证)(?:就是|是|一定是|真的|到底是)?(?:我|咱|当时|之前|上次|那|个|条|这|的|提|说){0,8}(?:办法|主意|建议|法子|招|方法)(?:真的|已经|终于|确实|有|就|才|一定|能){0,4}(?:起了?作用|管用|奏效|好使|有效|见效|帮上忙)(?:了|呀|呢|啊)?$/u
const adoption=/(?:采纳|照办|听劝|听进去|没听|听进心里|用上了?(?:我|咱)|(?:按|照|遵照|依|听|使|用|试|采用|套用|尝试)(?:照|着|过|上|了|从|的|取|是|之前|上次|当时|先前){0,4}(?:我|咱|那招|这招|这条建议|那条建议|之前的|上次的|老办法|那个建议)|(?:我|咱)(?:给你|之前|上次|当时|的|那|这|个|条|教你|教的|刚才){0,5}(?:办法|法子|方法|那招|主意|建议|思路|小妙招|点子).{0,10}(?:灵|有效|见效|奏效|好使|管用|帮上|好用|不赖|有用|派上|起了?作用|搞定|解决|救|用上|用过|靠得住|没白|成了)|(?:多亏|幸亏|全靠|得亏|多谢|还得是|归功于|靠的就是|亏得).{0,8}(?:我|咱|那招|建议|那个办法|那法子)|(?:是|靠|按|听)(?:我|咱)(?:教|说|讲|推荐|告诉|提醒|嘱咐)(?:过|了)?(?:你|的).{0,8}(?:才|就|果然|起|见效|管用|有用|好用|有效|好使)|(?:那招|这招|建议|主意|法子|方法|办法).{0,5}(?:奏效|见效|管用|有用|起了?作用|用上了|派上用场))/u
const stereotype=/(?:你|您|果然|我就知道|你果然)(?:真|可|就|还|是|原来|一直|总|从来|天生|向来){0,6}(?:是(?:一?个)?|属于|就是).{0,16}(?:那类人|[的种]人|性格|体质|主义者|类型|的人啊)|(?:你|您)(?:从来|向来|总是|一向|一直|天生|永远).{0,6}(?:爱|喜欢|害怕|讨厌|最怕|总会|在意|介意|受不了|不敢|不爱|擅长|不擅长)/u
// Acknowledging a result is fine. Taking credit needs separate evidence.
const honor=/(?:全|多|都|纯|亏得|多亏|还是|就是|也|全是|幸好|幸亏|得亏)?(?:凭|靠|亏|归功于|有赖于)(?:了|的|得|有|是)?(?:我|咱)(?:自己|亲自|来|这边|的|帮|替|给|教|说|指|出|提醒|点|叫|请|推荐|动手|操作|安排)|(?:这|那|都|就|功|还|全|也|真|可|其实|正|当然|肯定|得|要|才)?(?:是|算|归|给|多亏)(?:了|得|是)?(?:我|咱)(?:亲自|刚才|上次|这次|帮你|替你|给你|顺手|当时|先前|特地|之前){0,5}(?:请来|叫来|找来|叫到|邀来|带来|喊来|招来|搞定|约来|安排|通知|邀请|教好|教你|帮你|办好|修好|弄好|拉开|处理好|解决|操作|做完|搞好|换好|锁好|完成|搞的)|(?:功劳|功勋|功绩|功臣|功不可没|功夫|功力).{0,10}(?:归|给|分|算|有|是|记|靠|多亏).{0,4}(?:我|咱)|(?:我|咱).{0,6}(?:的功劳|有功|是功臣|功不可没|立了功|功劳很大)|(?:这次|这回|这事)?(?:可|还|也|得|应当|应该|都|要){0,3}算(?:我|咱)(?:一份|一功)/u
const noHonor=/^(?:这|这个|那|其实|可|并|我|咱|这次|这回|也|功劳){0,4}(?:不该|并不|不能|不可|没法|无法|别|并非|不是|不算|不敢|没有|没)(?:就|是|说|都|只|全|凭|靠|多亏|在|算|记|给|有|归|我|咱|的|上|什么|功劳|帮忙|帮上忙|一份|呀|啊|了){1,10}$/u
export function claimsCredit(draft){
 if(typeof draft!=='string')return false
 const parts=part(draft).split(/[,。.!?;、…]+|(?:但是|不过|可是|而是|其实|却|所以|只是|反而|但(?!愿))/u)
 return honor.test(parts.filter(c=>!noHonor.test(c)&&!disclaimsUse(c)).join(''))
}
export function groundedWording(draft){
 if(typeof draft!=='string'||!draft.trim()||draft.length>1600)return false
 // Remove only a *whole* clause that denies making a claim. Adjacent
 // claims and claims split by punctuation remain subject to the check.
 const clauses=part(draft).split(/[,。.!?;、…]+|(?:但是|不过|可是|而是|其实|然后|却|所以|只是|反而|但(?!愿))/u)
 const remainder=clauses.filter(c=>!disclaimsUse(c)).join('')
 return !adoption.test(remainder)&&!stereotype.test(remainder)&&!claimsCredit(draft)
}
export const disclaimsUse=s=>typeof s==='string'&&(denial.test(part(s))||rejectsCausality.test(part(s)))

// Even when no optional history is used, a casual update alone cannot
// establish that an assistant did the work, or that the speaker is wrong.
export function plausibleReply(draft,question){
 if(draft==null||typeof question!=='string')return true
 if(typeof draft!=='string')return false
 const q=part(question),d=part(draft)
 if(!d||/[「“『"]/.test(d)&&/(?:台词|翻译|引用|造句|写一句|改写|原话|举例)/u.test(q))return true
 for(const piece of d.split(/[,。.!?;、…]+|但是|不过|可是|而是/u)){
  if(!piece||noHonor.test(piece)||disclaimsUse(piece))continue
  if(/(?:全|都|只是|纯|完全|全是|就)(?:凭|靠|归功于|多亏)(?:了|的|得)?(?:我|咱)(?:自己|帮忙|出的主意|的建议|的办法)?(?:啦|啊|呀|了|呢|哦|吧)?$/u.test(piece)&&
     !/(?:不能|并非|不是|不敢|不该|不应|哪能|怎么能|不算|别说)/u.test(piece))return false
 }
 // An unsupported reversal is different from quoting two stated facts
 // and asking whether the user has since changed their mind.
 if(/(?:你|您)(?:又|肯定|一定|就是|明显)?(?:记错|记反|搞反|搞错|弄反|弄错|说反|记岔)(?:了|啦|吧|呀|啊|哦|呢|,|。|!|$)/u.test(d)&&
    /(?:你|您)?.{0,4}(?:上次|以前|刚才|之前|原先|那回|先前|当初).{0,20}(?:明明|相反|反过来|反着|完全不同|恰好反了)/u.test(d)&&
    !/(?:两次|对照|核对|记错了吗|哪里错了|说反了吗|是否有误|哪里不对)/u.test(q))return false
 return true
}
