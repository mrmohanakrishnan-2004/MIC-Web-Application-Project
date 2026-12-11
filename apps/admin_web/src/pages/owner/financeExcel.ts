import type { FinanceData, FinanceModel } from './financeModel';
import { parsePaise } from './financeModel';
const headers=['category','role_or_description','amount_inr','branch_or_shared','shared_split_rule','period_start_ist','period_end_ist','payment_date_ist','bill_reference_no','idempotency_key'];
const categories=['Employee Salary','Shop Rent','Electricity Bill','Other Expenses'];
const salaryRoles=['shopkeeper','delivery_person','washing_staff','ironing_staff','operations_manager','developer'];
export function parseAllocations(value:string,branches:FinanceData['branches']) {
 const allocations=value.split(';').filter(s=>s.trim()).map(part=>{
  const index=part.lastIndexOf(':');if(index<0)throw Error('Use Branch name:percentage;Branch name:percentage for shared allocation.');
  const branch=branches.find(b=>b.id===part.slice(0,index).trim()||b.name.toLowerCase()===part.slice(0,index).trim().toLowerCase());
  if(!branch)throw Error('Unknown allocation branch.');
  return {branch_id:branch.id,bps:parsePaise(part.slice(index+1).replace('%','').trim())};
 });
 if(!allocations.length||allocations.reduce((s,a)=>s+a.bps,0)!==10000||new Set(allocations.map(a=>a.branch_id)).size!==allocations.length)throw Error('Unique branch percentages must total 100%.');
 return allocations;
}
async function workbook() { const { Workbook }=await import('exceljs');return new Workbook(); }
async function download(book:Awaited<ReturnType<typeof workbook>>,name:string) {
 const bytes=await book.xlsx.writeBuffer();const blob=new Blob([bytes as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function downloadFinanceTemplate() {
 const book=await workbook(),sheet=book.addWorksheet('Expenses');sheet.addRow(headers);sheet.getRow(1).font={bold:true};sheet.columns.forEach(c=>c.width=25);
 const guide=book.addWorksheet('Instructions');
 guide.addRows([['Use live branch names or Shared. Amounts are INR, with up to 2 decimals.'],['Shared split: Branch name:50;Other branch:50. Percentages must sum to 100.'],['Dates: YYYY-MM-DD. Covered period is spread in paise across calendar days.'],['Salary roles: '+salaryRoles.join(', ')],['Categories: '+categories.join(', ')],['Use a stable, unique idempotency_key and bill reference. Imports are atomic; invalid rows are never posted.']]);
 await download(book,'MIC-Expense-Import-Template.xlsx');
}
export async function exportFinance(model:FinanceModel) {
 const book=await workbook();
 function add(name:string,columns:string[],rows:unknown[][]){const sheet=book.addWorksheet(name);sheet.addRow(columns);for(const row of rows)sheet.addRow(row);sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach(c=>c.width=23);}
 const s=model.summary;
 add('Summary',['Start IST','End IST','Branch','Sales INR','Collections INR','Outstanding INR','Expenses INR','Profit INR','Margin %','coverage_status'],[[model.range.start,model.range.end,model.range.branch,s.sales/100,s.collections/100,s.outstanding/100,s.expense/100,s.profit===null?null:s.profit/100,s.margin,s.coverage]]);
 add('Daily',['Date IST','Sales INR','Collections INR','Expenses INR','Profit INR','coverage_status'],model.daily.map(d=>[d.date,d.sales/100,d.collections/100,d.expense/100,d.profit===null?null:d.profit/100,d.coverage]));
 add('Branch',['Branch','Sales INR','Expenses INR','Profit INR','coverage_status'],model.branchRows.map(b=>[b.name,b.sales/100,b.expense/100,b.profit===null?null:b.profit/100,b.coverage]));
 add('Expenses',['Category','Description','Role','Amount INR','Covered start','Covered end','Paid date','Bill reference','Allocations','Idempotency key'],model.expenses.map(e=>[e.category,e.description,e.employee_role,e.amount_paise/100,e.period_start,e.period_end,e.payment_date,e.bill_reference,JSON.stringify(e.allocations),e.idempotency_key]));
 add('Piece-Rate',['Employee','Work date','Branch','Garment','Pieces','Snapshot INR per piece','Wages INR','Status','Payout INR'],model.pieces.map(p=>[model.employees.find(e=>e.id===p.employee_id)?.name??p.employee_id,p.work_date,model.branches.find(b=>b.id===p.branch_id)?.name??p.branch_id,p.garment,p.pieces,p.rate_paise/100,p.pieces*p.rate_paise/100,p.status,p.paid_paise/100]));
 add('Paid-Unpaid',['Order','Fulfilled date','Branch','Billed INR','Allocated paid INR','Outstanding INR','Status'],model.orders.map(o=>[o.order_number,o.fulfilled_date,o.branch_name,o.billed_paise/100,o.paid_paise/100,o.balance_paise/100,o.payment_status]));
 add('Collections',['Payment','Date IST','Branch','Method','Amount INR'],model.payments.map(p=>[p.id,p.date,model.branches.find(b=>b.id===p.branch_id)?.name??p.branch_id,p.method,p.amount_paise/100]));
 add('Accounting notes',['Note'],[[model.accounting_note],['Batch payments without a linked service order are allocated proportionally to remaining billed amounts with deterministic paise rounding.'],['Pending P&L values are blank, not zero. Payouts are tracked separately and never counted twice as expenses.']]);
 await download(book,`MIC-Finance-${model.range.start}-to-${model.range.end}.xlsx`);
}
export type ImportRow={row:number;category:string;branch:string;amount:string;error:string|null;payload:Record<string,unknown>|null};
export async function previewFinanceImport(buffer:ArrayBuffer,data:FinanceData):Promise<ImportRow[]> {
 if(buffer.byteLength>5*1024*1024)throw Error('Import files must be under 5 MB.');
 const book=await workbook();await book.xlsx.load(buffer);const sheet=book.getWorksheet('Expenses')??book.worksheets[0];
 if(!sheet||sheet.rowCount<2||sheet.rowCount>501)throw Error('Upload 1–500 expense rows.');
 const first=sheet.getRow(1).values as unknown[];
 const positions=headers.map(h=>first.findIndex(v=>String(v??'').trim()===h));
 if(positions.some(p=>p<1))throw Error('Use all columns in the downloaded template.');
 const seenKeys=new Set<string>(),seenRefs=new Set<string>(),rows:ImportRow[]=[];
 const value=(row:number,index:number)=>{const v=sheet.getRow(row).getCell(positions[index]).value;if(v instanceof Date)return v.toISOString().slice(0,10);if(typeof v==='object'&&v!==null)throw Error('Formula and rich-text cells are not accepted; paste plain values.');return String(v??'').trim();};
 for(let i=2;i<=sheet.rowCount;i++) {
  if(!sheet.getRow(i).hasValues)continue;
  const entry:ImportRow={row:i,category:'',branch:'',amount:'',error:null,payload:null};
  try {
   const fields=headers.map((_,j)=>value(i,j));const [category,description,amount,branch,split,start,end,paid,ref,key]=fields;
   entry.category=category;entry.branch=branch;entry.amount=amount;
   if(!categories.includes(category)||!description)throw Error('Valid category and description are required.');
   for(const d of [start,end,...(paid?[paid]:[])])if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d)throw Error('Dates must be valid YYYY-MM-DD values.');
   if(start>end||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('Invalid covered period.');
   if(!key||!ref)throw Error('Bill reference and stable idempotency key are required for imports.');
   if(seenKeys.has(key)||seenRefs.has(ref+'|'+start)||data.expenses.some(e=>e.idempotency_key===key||(e.bill_reference===ref&&e.period_start===start)))throw Error('Duplicate row; already present in this file or loaded ledger.');
   const employee_role=category==='Employee Salary'?description.split('|')[0].trim():null;
   if(employee_role&&!salaryRoles.includes(employee_role))throw Error('For salary use role_code | description. See template instructions.');
   const found=data.branches.find(b=>b.id===branch||b.name.toLowerCase()===branch.toLowerCase());
   const allocations=branch.toLowerCase()==='shared'?parseAllocations(split,data.branches):found?[{branch_id:found.id,bps:10000}]:null;
   if(!allocations)throw Error('Unknown branch.');
   entry.payload={category,description,employee_role,amount_paise:parsePaise(amount),period_start:start,period_end:end,payment_date:paid||null,bill_reference:ref,idempotency_key:key,allocations};
   seenKeys.add(key);seenRefs.add(ref+'|'+start);
  } catch(error){entry.error=error instanceof Error?error.message:'Invalid row';}
  rows.push(entry);
 }
 return rows;
}
