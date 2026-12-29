/** Email alerts and payment reminders. */
import type { Dict } from "../../core";

const d: Dict = {
  "InRaf plan invoice": "InRaf plan faturası",
  "Payment to confirm": "Onaylanacak ödeme",
  "{name} says {ref} ({label}, €{amount}) was paid on {date}. Confirm it if it has arrived, or tell them if it hasn't.": "{name}, {ref} ({label}, €{amount}) ödemesini {date} tarihinde yaptığını söylüyor. Geldiyse onayla, gelmediyse haber ver.",
  "Payment due soon": "Ödeme tarihi yaklaşıyor",
  "{ref} ({label}) for {shop}: €{amount} is due on {date}. Pay the shop directly, then mark it as paid on InRaf.": "{shop} için {ref} ({label}): €{amount}, son ödeme tarihi {date}. Doğrudan dükkâna öde, sonra InRaf'ta ödendi olarak işaretle.",
  "Payment overdue": "Ödeme gecikti",
  "{ref} ({label}) for {shop}: €{amount} was due on {date}. If you have paid, mark it as paid on InRaf. A late fee may apply.": "{shop} için {ref} ({label}): €{amount}, son ödeme tarihi {date} idi. Ödediysen InRaf'ta ödendi olarak işaretle. Gecikme ücreti uygulanabilir.",
  "{name} hasn't marked {ref} ({label}) as paid: €{amount} was due on {date}. If you have received it, confirm it on InRaf.": "{name}, {ref} ({label}) ödemesini yaptı olarak işaretlemedi: €{amount}, son ödeme tarihi {date} idi. Aldıysan InRaf'ta onayla.",
  "InRaf invoice due soon": "InRaf faturasının tarihi yaklaşıyor",
  "InRaf's invoice {ref} ({label}): €{amount} is due on {date}.": "InRaf faturası {ref} ({label}): €{amount}, son ödeme tarihi {date}.",
  "InRaf invoice overdue": "InRaf faturası gecikti",
  "InRaf's invoice {ref} ({label}): €{amount} was due on {date}. If you have paid, mark it as paid on InRaf.": "InRaf faturası {ref} ({label}): €{amount}, son ödeme tarihi {date} idi. Ödediysen InRaf'ta ödendi olarak işaretle.",
  "Sales money due soon": "Satış parasının tarihi yaklaşıyor",
  "€{amount} from last month's sales at {shop} is due to {name} by {date}. Pay them, then record it on InRaf.": "{shop} dükkânındaki geçen ayın satışlarından €{amount}, en geç {date} tarihinde {name} adlı üreticiye ödenmeli. Öde, sonra InRaf'a kaydet.",
  "Sales money overdue": "Satış parası gecikti",
  "€{amount} from last month's sales at {shop} was due to {name} by {date}. If you have paid, record it on InRaf.": "{shop} dükkânındaki geçen ayın satışlarından €{amount}, en geç {date} tarihinde {name} adlı üreticiye ödenmeliydi. Ödediysen InRaf'a kaydet.",
  "{shop} hasn't recorded paying you €{amount} from last month's sales. It was due by {date}. If it has arrived, ask them to record it.": "{shop}, geçen ayın satışlarından sana €{amount} ödediğini kaydetmedi. Son tarih {date} idi. Para geldiyse kaydetmelerini iste.",
  "{count} update from InRaf": "InRaf'tan {count} güncelleme",
  "Open on InRaf": "InRaf'ta aç",
  "You get this email because you have a shop or a shelf on InRaf.": "Bu e-postayı InRaf'ta bir dükkânın ya da rafın olduğu için alıyorsun.",
  "Stop these emails": "Bu e-postaları durdur",
  "Done. We won't email you about updates any more. You still see them here, and you can turn the emails back on when you sign in.": "Tamam. Artık güncellemeler için e-posta göndermeyeceğiz. Onları burada görmeye devam edersin ve giriş yapınca e-postaları yeniden açabilirsin.",
  "Stop email alerts?": "E-posta uyarıları durdurulsun mu?",
  "You won't get emails about requests, payments, stock or sales. Sign-in links still arrive.": "Talepler, ödemeler, stok ve satışlar için e-posta almayacaksın. Giriş bağlantıları gelmeye devam eder.",
  "Email me about my shops and shelves": "Dükkânlarım ve raflarım için bana e-posta gönder",
  "Requests, payments due or late, low stock and problems straight away. Sales once a day. Sent to {email}.": "Talepler, yaklaşan ya da geciken ödemeler, azalan stok ve sorunlar hemen. Satışlar günde bir kez. {email} adresine gönderilir.",
};

export default d;
