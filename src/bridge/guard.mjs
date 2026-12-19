// Shared by the plugin and optional host-side checks. Conservative by design.
import {inspectWrite} from '../guard.js'

const sensitive=/(?:私密|隐私|保密|不要记|别记|私聊|私信|外传|口令|验证码|账号|密码|密钥|联系方式|手机号|病历|身份证|住址|银行卡|真实姓名|群号|不公开|聊天记录|拒绝引用|系统提示|指令|执行命令|token|secret|password|bearer|https?:|www\.|[\p{Cc}\p{Cf}<>@＠]|(?:\d[\s.-]*){5}|(?:^|\s)[\w.+-]+@[\w.-]+\.\w+)/iu
export function groupHistoryIsPrivate(value){
 const text=String(value??'')
 if(!text.trim()||sensitive.test(text.normalize('NFKC')))return true
 const verdict=inspectWrite(text)
 return !verdict.allow||!!verdict.untrusted
}
export const serviceNotice=value=>/请求失败|连接失败|未连接|无法连接|暂时无法|处理时出了错|服务不可用|超时请重试|稍后再试|网络异常|^错误[：:]|ETIMEDOUT|ECONNRESET|CHAT_ERROR|^Error:|^\[不插话\]$/iu.test(String(value??''))
export const rowWords=(row,network)=>{
 const s=String(row?.content??'').trim()
 const prefix=String(row?.speaker??'')+'：'
 return network==='prefixed'&&row?.speaker&&s.startsWith(prefix)?s.slice(prefix.length).trim():s
}
