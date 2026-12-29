/** Email alerts and payment reminders. */
import type { Dict } from "../../core";

const d: Dict = {
  "InRaf plan invoice": "Fatura do plano InRaf",
  "Payment to confirm": "Pagamento por confirmar",
  "{name} says {ref} ({label}, €{amount}) was paid on {date}. Confirm it if it has arrived, or tell them if it hasn't.": "{name} diz que pagou {ref} ({label}, €{amount}) em {date}. Confirma se já chegou, ou avisa se não chegou.",
  "Payment due soon": "Pagamento a vencer",
  "{ref} ({label}) for {shop}: €{amount} is due on {date}. Pay the shop directly, then mark it as paid on InRaf.": "{ref} ({label}) para {shop}: €{amount} vence em {date}. Paga diretamente à loja e depois marca como pago no InRaf.",
  "Payment overdue": "Pagamento em atraso",
  "{ref} ({label}) for {shop}: €{amount} was due on {date}. If you have paid, mark it as paid on InRaf. A late fee may apply.": "{ref} ({label}) para {shop}: €{amount} venceu em {date}. Se já pagaste, marca como pago no InRaf. Pode aplicar-se uma taxa de atraso.",
  "{name} hasn't marked {ref} ({label}) as paid: €{amount} was due on {date}. If you have received it, confirm it on InRaf.": "{name} ainda não marcou {ref} ({label}) como pago: €{amount} venceu em {date}. Se já recebeste, confirma no InRaf.",
  "InRaf invoice due soon": "Fatura do InRaf a vencer",
  "InRaf's invoice {ref} ({label}): €{amount} is due on {date}.": "Fatura do InRaf {ref} ({label}): €{amount} vence em {date}.",
  "InRaf invoice overdue": "Fatura do InRaf em atraso",
  "InRaf's invoice {ref} ({label}): €{amount} was due on {date}. If you have paid, mark it as paid on InRaf.": "Fatura do InRaf {ref} ({label}): €{amount} venceu em {date}. Se já pagaste, marca como pago no InRaf.",
  "Sales money due soon": "Dinheiro das vendas a pagar em breve",
  "€{amount} from last month's sales at {shop} is due to {name} by {date}. Pay them, then record it on InRaf.": "€{amount} das vendas do mês passado em {shop} têm de ser pagos a {name} até {date}. Paga e depois regista no InRaf.",
  "Sales money overdue": "Dinheiro das vendas em atraso",
  "€{amount} from last month's sales at {shop} was due to {name} by {date}. If you have paid, record it on InRaf.": "€{amount} das vendas do mês passado em {shop} tinham de ser pagos a {name} até {date}. Se já pagaste, regista no InRaf.",
  "{shop} hasn't recorded paying you €{amount} from last month's sales. It was due by {date}. If it has arrived, ask them to record it.": "{shop} ainda não registou o pagamento de €{amount} das vendas do mês passado. O prazo era {date}. Se já recebeste, pede que o registem.",
  "{count} update from InRaf": {"one": "{count} novidade do InRaf", "other": "{count} novidades do InRaf"},
  "Open on InRaf": "Abrir no InRaf",
  "You get this email because you have a shop or a shelf on InRaf.": "Recebes este email porque tens uma loja ou uma prateleira no InRaf.",
  "Stop these emails": "Parar estes emails",
  "Done. We won't email you about updates any more. You still see them here, and you can turn the emails back on when you sign in.": "Feito. Não vamos enviar-te mais emails sobre novidades. Continuas a vê-las aqui e podes voltar a ligar os emails quando iniciares sessão.",
  "Stop email alerts?": "Parar os alertas por email?",
  "You won't get emails about requests, payments, stock or sales. Sign-in links still arrive.": "Não vais receber emails sobre pedidos, pagamentos, stock ou vendas. Os links para iniciar sessão continuam a chegar.",
  "Email me about my shops and shelves": "Enviar-me emails sobre as minhas lojas e prateleiras",
  "Requests, payments due or late, low stock and problems straight away. Sales once a day. Sent to {email}.": "Pedidos, pagamentos a vencer ou em atraso, stock baixo e problemas na hora. Vendas uma vez por dia. Enviado para {email}.",
};

export default d;
