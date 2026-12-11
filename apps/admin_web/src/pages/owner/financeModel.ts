export type Branch = { id: string; name: string };
export type FinanceEmployee = { id: string; name: string; role: string; branch_id: string | null; active: boolean; created_date: string };
export type Allocation = { branch_id: string; bps: number };
export type Expense = { id: string; category: string; description: string; employee_role: string | null; amount_paise: number; period_start: string; period_end: string; payment_date: string | null; bill_reference: string | null; allocations: Allocation[]; idempotency_key: string };
export type Piece = { id: string; employee_id: string; branch_id: string; work_date: string; garment: string; pieces: number; rate_paise: number; status: string; version: number; paid_paise: number };
export type FinanceOrder = { id: string; order_number: string; order_batch_id: string; branch_id: string; branch_name: string; billed_paise: number; batch_paid_paise: number; batch_billed_paise: number; direct_paid_paise: number; unallocated_paid_paise: number; is_fulfilled: boolean; fulfilled_date: string | null; order_date: string; pieces: number };
export type FinancePayment = { id: string; batch_id: string; order_id: string | null; branch_id: string; date: string; amount_paise: number; method: string };
export type FinanceData = { branches: Branch[]; employees: FinanceEmployee[]; orders: FinanceOrder[]; payments: FinancePayment[]; expenses: Expense[]; pieces: Piece[]; coverage: { month: string; scope: string; complete: boolean; zero_confirmed: boolean }[]; periods: { month: string; closed: boolean }[]; accounting_note: string };
export type FinanceRange = { start: string; end: string; branch: string };
const dayMs = 86400000;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/dayMs);
export const addDay = (a: string, n: number) => new Date(Date.parse(a+'T00:00:00Z')+n*dayMs).toISOString().slice(0,10);
export const todayIst = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function parsePaise(value: string | number): number {
 const text=String(value).trim();
 if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw Error('Use a nonnegative amount with at most two decimal places.');
 const [whole,fraction='']=text.split('.');
 const result=Number(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
 if (!Number.isSafeInteger(result) || result>9000000000000) throw Error('Amount exceeds the supported limit.');
 return result;
}
export function allocatePaise(total: number, weights: { id: string; weight: number }[]) {
 if(!Number.isSafeInteger(total)||weights.some(w=>!Number.isSafeInteger(w.weight)||w.weight<0)) throw Error('Invalid ledger amount or weight.');
 const sum=weights.reduce((s,w)=>s+BigInt(w.weight),0n);
 const sign=total<0?-1:1, abs=BigInt(Math.abs(total));
 if(!sum) return new Map(weights.map(w=>[w.id,0]));
 const shares=weights.map(w=>({id:w.id,amount:Number(abs*BigInt(w.weight)/sum),remainder:abs*BigInt(w.weight)%sum}));
 let left=Math.abs(total)-shares.reduce((s,w)=>s+w.amount,0);
 shares.sort((a,b)=>a.remainder===b.remainder?a.id.localeCompare(b.id):a.remainder>b.remainder?-1:1);
 for(const row of shares){if(left--<=0)break;row.amount++;}
 return new Map(shares.map(w=>[w.id,w.amount*sign]));
}
export function spreadPaise(total: number, start: string, end: string, day: string) {
 const count=daysBetween(start,end)+1,index=daysBetween(start,day);
 if(count<1||index<0||index>=count)return 0;
 const base=Math.floor(total/count),rest=total%count;
 return base+(index<rest?1:0);
}
export function buildFinanceModel(data: FinanceData, range: FinanceRange) {
 const days=Array.from({length:daysBetween(range.start,range.end)+1},(_,i)=>addDay(range.start,i));
 if(days.length<1||days.length>367)throw Error('Choose a range of at most 367 days.');
 const branchMatches=(id:string)=>range.branch==='all'||range.branch===id;
 const payments=data.payments.filter(p=>branchMatches(p.branch_id));
 const grouped=new Map<string,FinanceOrder[]>();
 for(const row of data.orders){const list=grouped.get(row.order_batch_id)??[];list.push(row);grouped.set(row.order_batch_id,list);}
 const paidByOrder=new Map<string,number>();
 for(const group of grouped.values()) {
   const paid=allocatePaise(group[0].unallocated_paid_paise,group.map(o=>({id:o.id,weight:Math.max(0,o.billed_paise-o.direct_paid_paise)})));
   for(const order of group)paidByOrder.set(order.id,order.direct_paid_paise+(paid.get(order.id)??0));
 }
 const orders=data.orders.filter(o=>branchMatches(o.branch_id)&&o.fulfilled_date!==null&&o.fulfilled_date<=range.end).map(o=>({...o,paid_paise:paidByOrder.get(o.id)??0,balance_paise:Math.max(0,o.billed_paise-(paidByOrder.get(o.id)??0)),payment_status:(paidByOrder.get(o.id)??0)>=o.billed_paise?'Paid':(paidByOrder.get(o.id)??0)>0?'Partially Paid':'Unpaid'}));
 orders.sort((a,b)=>b.fulfilled_date!.localeCompare(a.fulfilled_date!)||a.order_number.localeCompare(b.order_number));
 payments.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const salesOrders=orders.filter(o=>o.fulfilled_date!>=range.start);
 const pieces=data.pieces.filter(p=>branchMatches(p.branch_id)).sort((a,b)=>b.work_date.localeCompare(a.work_date)||a.id.localeCompare(b.id));
 const approved=pieces.filter(p=>p.status!=='pending');
 const expenses=data.expenses.filter(e=>range.branch==='all'||e.allocations.some(a=>a.branch_id===range.branch));
 function dailyExpense(day:string,branch:string,category?:string) {
  let total=0;
  for(const expense of data.expenses) {
   if(category&&expense.category!==category)continue;
   const allocated=allocatePaise(expense.amount_paise,expense.allocations.map(a=>({id:a.branch_id,weight:a.bps})));
   if(branch==='all'&&allocated.size) {
     for(const amount of allocated.values())total+=spreadPaise(amount,expense.period_start,expense.period_end,day);
   } else total+=spreadPaise(branch==='all'?expense.amount_paise:(allocated.get(branch)??0),expense.period_start,expense.period_end,day);
  }
  if(!category||category==='Piece-Rate Ironing')for(const piece of data.pieces)if(piece.work_date===day&&piece.status!=='pending'&&(branch==='all'||piece.branch_id===branch))total+=piece.pieces*piece.rate_paise;
  return total;
 }
 function isComplete(day:string,branch:string) {
  const month=day.slice(0,7)+'-01';
  const scopes=branch==='all'?[...data.branches.map(b=>b.id),'shared']:[branch,'shared'];
  return scopes.every(scope=>data.coverage.some(c=>c.month===month&&c.scope===scope&&c.complete))
   && !data.orders.some(o=>o.is_fulfilled&&!o.fulfilled_date&&(branch==='all'||o.branch_id===branch))
   && !data.employees.some(e=>e.active&&e.role==='ironing_staff'&&e.created_date<=day&&(branch==='all'||e.branch_id===branch)&&!data.pieces.some(p=>p.employee_id===e.id&&p.work_date===day))
   && !data.expenses.some(e=>!e.allocations.length&&e.period_start<=day&&e.period_end>=day)
   && !data.pieces.some(p=>p.status==='pending'&&p.work_date.slice(0,7)===day.slice(0,7)&&(branch==='all'||p.branch_id===branch));
 }
 const daily=days.map(date=>{
  const sales=salesOrders.filter(o=>o.fulfilled_date===date).reduce((s,o)=>s+o.billed_paise,0);
  const collections=payments.filter(p=>p.date===date).reduce((s,p)=>s+p.amount_paise,0);
  const expense=dailyExpense(date,range.branch),complete=isComplete(date,range.branch);
  return {date,sales,collections,expense,coverage:complete?'Complete':'Pending',profit:complete?sales-expense:null};
 });
 const sales=daily.reduce((s,d)=>s+d.sales,0),collection=daily.reduce((s,d)=>s+d.collections,0),expense=daily.reduce((s,d)=>s+d.expense,0);
 const complete=daily.every(d=>d.profit!==null),profit=complete?sales-expense:null;
 const breakdown=['Employee Salary','Shop Rent','Electricity Bill','Other Expenses'].map(category=>({category:category==='Employee Salary'?'Employee Salary — Fixed':category,amount:days.reduce((s,d)=>s+dailyExpense(d,range.branch,category),0)}));
 breakdown.splice(1,0,{category:'Employee Salary — Piece-Rate Ironing',amount:approved.reduce((s,p)=>s+p.pieces*p.rate_paise,0)});
 const branchRows=data.branches.map(branch=>{
   const netSales=data.orders.filter(o=>o.branch_id===branch.id&&o.fulfilled_date&&o.fulfilled_date>=range.start&&o.fulfilled_date<=range.end).reduce((s,o)=>s+o.billed_paise,0);
   const cost=days.reduce((s,d)=>s+dailyExpense(d,branch.id),0),covered=days.every(d=>isComplete(d,branch.id));
   return {...branch,sales:netSales,expense:cost,profit:covered?netSales-cost:null,coverage:covered?'Complete':'Pending'};
 });
 const missing=data.employees.filter(e=>e.active&&e.role==='ironing_staff'&&e.created_date<=range.end&&(range.branch==='all'||e.branch_id===range.branch)&&!data.pieces.some(p=>p.employee_id===e.id&&p.work_date===range.end));
 const summary={sales,collections:collection,expense,profit,margin:profit!==null&&sales!==0?profit/sales*100:null,outstanding:orders.reduce((s,o)=>s+o.balance_paise,0),coverage:complete?'Complete':'Pending'};
 for(const value of Object.values(summary))if(typeof value==='number'&&!Number.isFinite(value))throw Error('Invalid financial aggregate.');
 return {range,summary,daily,orders,salesOrders,payments,expenses,pieces,breakdown,branchRows,missing,
  productivity:{pieces:approved.reduce((s,p)=>s+p.pieces,0),wages:approved.reduce((s,p)=>s+p.pieces*p.rate_paise,0),pending:pieces.filter(p=>p.status==='pending').length},
  statuses:{paid:orders.filter(o=>o.payment_status==='Paid').length,partial:orders.filter(o=>o.payment_status==='Partially Paid').length,unpaid:orders.filter(o=>o.payment_status==='Unpaid').length},
  branches:data.branches,employees:data.employees,coverage:data.coverage,periods:data.periods,accounting_note:data.accounting_note+
   (data.orders.some(o=>o.is_fulfilled&&!o.fulfilled_date)?' '+data.orders.filter(o=>o.is_fulfilled&&!o.fulfilled_date).length+' fulfilled orders have no business delivery date; their sales timing is unavailable and affected P&L remains pending.':'')};
}
export type FinanceModel=ReturnType<typeof buildFinanceModel>;
