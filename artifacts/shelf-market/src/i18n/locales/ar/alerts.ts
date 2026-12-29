/** Email alerts and payment reminders. */
import type { Dict } from "../../core";

const d: Dict = {
  "InRaf plan invoice": "فاتورة باقة InRaf",
  "Payment to confirm": "دفعة محتاجة تأكيد",
  "{name} says {ref} ({label}, €{amount}) was paid on {date}. Confirm it if it has arrived, or tell them if it hasn't.": "{name} بيقول إن {ref} ({label}، €{amount}) اتدفعت يوم {date}. أكّد لو وصلت، أو بلّغه لو لسه.",
  "Payment due soon": "دفعة ميعادها قرّب",
  "{ref} ({label}) for {shop}: €{amount} is due on {date}. Pay the shop directly, then mark it as paid on InRaf.": "{ref} ({label}) لمحل {shop}: €{amount} ميعادها {date}. ادفع للمحل على طول، وبعدين علّم عليها مدفوعة على InRaf.",
  "Payment overdue": "دفعة متأخرة",
  "{ref} ({label}) for {shop}: €{amount} was due on {date}. If you have paid, mark it as paid on InRaf. A late fee may apply.": "{ref} ({label}) لمحل {shop}: €{amount} كان ميعادها {date}. لو دفعت، علّم عليها مدفوعة على InRaf. ممكن يتضاف رسم تأخير.",
  "{name} hasn't marked {ref} ({label}) as paid: €{amount} was due on {date}. If you have received it, confirm it on InRaf.": "{name} لسه ما علّمش إن {ref} ({label}) اتدفعت: €{amount} كان ميعادها {date}. لو وصلتك، أكّدها على InRaf.",
  "InRaf invoice due soon": "فاتورة InRaf ميعادها قرّب",
  "InRaf's invoice {ref} ({label}): €{amount} is due on {date}.": "فاتورة InRaf رقم {ref} ({label}): €{amount} ميعادها {date}.",
  "InRaf invoice overdue": "فاتورة InRaf متأخرة",
  "InRaf's invoice {ref} ({label}): €{amount} was due on {date}. If you have paid, mark it as paid on InRaf.": "فاتورة InRaf رقم {ref} ({label}): €{amount} كان ميعادها {date}. لو دفعت، علّم عليها مدفوعة على InRaf.",
  "Sales money due soon": "فلوس المبيعات ميعادها قرّب",
  "€{amount} from last month's sales at {shop} is due to {name} by {date}. Pay them, then record it on InRaf.": "€{amount} من مبيعات الشهر اللي فات في {shop} لازم تتدفع لـ {name} لحد {date}. ادفعها، وبعدين سجّلها على InRaf.",
  "Sales money overdue": "فلوس المبيعات متأخرة",
  "€{amount} from last month's sales at {shop} was due to {name} by {date}. If you have paid, record it on InRaf.": "€{amount} من مبيعات الشهر اللي فات في {shop} كان لازم تتدفع لـ {name} لحد {date}. لو دفعتها، سجّلها على InRaf.",
  "{shop} hasn't recorded paying you €{amount} from last month's sales. It was due by {date}. If it has arrived, ask them to record it.": "{shop} لسه ما سجّلش إنه دفعلك €{amount} من مبيعات الشهر اللي فات. آخر ميعاد كان {date}. لو وصلتك، اطلب منه يسجّلها.",
  "{count} update from InRaf": {"one": "تحديث واحد من InRaf", "two": "تحديثين من InRaf", "few": "{count} تحديثات من InRaf", "other": "{count} تحديث من InRaf"},
  "Open on InRaf": "افتح على InRaf",
  "You get this email because you have a shop or a shelf on InRaf.": "الإيميل ده وصلك عشان عندك محل أو رف على InRaf.",
  "Stop these emails": "وقّف الإيميلات دي",
  "Done. We won't email you about updates any more. You still see them here, and you can turn the emails back on when you sign in.": "تمام. مش هنبعتلك إيميلات بالتحديثات تاني. لسه هتشوفها هنا، وتقدر ترجّع الإيميلات لما تدخل على حسابك.",
  "Stop email alerts?": "توقّف تنبيهات الإيميل؟",
  "You won't get emails about requests, payments, stock or sales. Sign-in links still arrive.": "مش هيوصلك إيميلات عن الطلبات أو الدفع أو البضاعة أو المبيعات. لينكات الدخول هتفضل توصل.",
  "Email me about my shops and shelves": "ابعتولي إيميل عن محلاتي ورفوفي",
  "Requests, payments due or late, low stock and problems straight away. Sales once a day. Sent to {email}.": "الطلبات والدفعات اللي قرّبت أو اتأخرت والبضاعة القليلة والمشاكل على طول. المبيعات مرة في اليوم. بيتبعت على {email}.",
};

export default d;
