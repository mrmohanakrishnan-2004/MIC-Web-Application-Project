(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const inr=value=>value===null||value===undefined?'— (Pending)':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100);
  const send=(type,data={})=>parent.postMessage({type:'mic-finance:'+type,...data},'*');
  const text=(id,value)=>{if($(id))$(id).textContent=value;};
  const shortDate=date=>new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(date+'T00:00:00Z'));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  let model=null,comparison=null,previous=null,drill='orders',drillPage=0,pendingImport=[],lastFocus=null;
  const buttonClass='px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-lg';
  const inputClass='w-full rounded border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md';
  const pill=(label,complete=false)=>`<span class="px-2.5 py-0.5 rounded-full font-label text-label-sm ${complete?'bg-success-container text-on-success-container':'bg-warning-container text-on-warning-container'}">${esc(label)}</span>`;
  const branchName=id=>model?.branches.find(b=>b.id===id)?.name??id;
  const employeeName=id=>model?.employees.find(e=>e.id===id)?.name??id;
  const roleNames={shopkeeper:'Shopkeeper',delivery_person:'Delivery Person',washing_staff:'Washing Person',ironing_staff:'Ironing Person',operations_manager:'Operation Manager',developer:'Developer'};
  const status=document.createElement('div');status.id='finance-status';status.setAttribute('role','status');status.style.cssText='display:none;position:fixed;bottom:24px;right:24px;max-width:min(480px,calc(100vw - 32px));z-index:70;padding:12px 16px;border:1px solid #B45309;border-radius:8px;background:#FEF3C7;font:14px Commissioner,sans-serif';document.body.prepend(status);
  const style=document.createElement('style');style.textContent='body[data-loading] main{visibility:hidden}dialog{width:min(680px,calc(100vw - 24px));max-height:90dvh;overflow:auto;border:1px solid #BFC8CD;border-radius:16px;padding:24px;background:white;color:#181C1E}dialog::backdrop{background:rgba(0,0,0,.45)}input,select,button{font:inherit}button:disabled{opacity:.55;cursor:wait}[data-row-action]{cursor:pointer}';document.head.append(style);
  function notice(message,error=false){status.textContent=message;status.style.display='block';status.setAttribute('role',error?'alert':'status');}
  document.body.dataset.loading='true';notice('Loading live staging finance records…');
  const dialog=document.createElement('dialog');dialog.setAttribute('aria-labelledby','finance-dialog-title');document.body.append(dialog);
  function closeDialog(){dialog.close();lastFocus?.focus();}
  function openDialog(title,body,onSubmit){
    lastFocus=document.activeElement;dialog.innerHTML=`<form id="finance-form"><h2 id="finance-dialog-title" class="font-headline text-headline-md mb-4">${esc(title)}</h2><div id="dialog-error" role="alert" style="color:#BA1A1A"></div><div class="flex flex-col gap-gutter-md">${body}</div><div class="flex justify-end gap-gutter-sm mt-6"><button type="button" id="dialog-cancel" class="${buttonClass}">Cancel</button><button type="submit" class="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg">Save</button></div></form>`;
    $('dialog-cancel').onclick=closeDialog;
    $('finance-form').onsubmit=event=>{event.preventDefault();try{onSubmit(new FormData(event.currentTarget));dialog.querySelector('button[type="submit"]').disabled=true;}catch(error){text('dialog-error',error.message);}};
    if(!dialog.open)dialog.showModal();dialog.querySelector('input,select,button')?.focus();
  }
  const field=(label,name,value='',type='text',extra='')=>`<label class="font-label text-label-lg">${esc(label)}<input aria-label="${esc(label)}" class="${inputClass}" name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const select=(label,name,options,value='')=>`<label class="font-label text-label-lg">${esc(label)}<select aria-label="${esc(label)}" class="${inputClass}" name="${esc(name)}">${options.map(o=>`<option value="${esc(o.id)}" ${o.id===value?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`;
  const money=value=>{const s=String(value).trim();if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Use a nonnegative amount with up to 2 decimals.');const [a,b='']=s.split('.');const n=Number(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));if(!Number.isSafeInteger(n))throw Error('Amount is too large.');return n;};
  function allocations(branch,split){
    if(branch!=='shared')return [{branch_id:branch,bps:10000}];
    if(!String(split).trim())return [];
    const result=String(split).split(';').filter(s=>s.trim()).map(s=>{const i=s.lastIndexOf(':');const name=s.slice(0,i).trim();const found=model.branches.find(b=>b.id===name||b.name.toLowerCase()===name.toLowerCase());if(i<0||!found)throw Error('Use Branch name:50;Other branch:50 for shared splits.');return {branch_id:found.id,bps:money(s.slice(i+1).replace('%','').trim())};});
    if(result.reduce((sum,a)=>sum+a.bps,0)!==10000||new Set(result.map(a=>a.branch_id)).size!==result.length)throw Error('Unique branch shares must total 100%.');return result;
  }
  function write(action,data){send('write',{action,data});}
  function showExpense(){
    const key=crypto.randomUUID();
    openDialog('Add Expense',select('Category','category',['Employee Salary','Shop Rent','Electricity Bill','Other Expenses'].map(s=>({id:s,name:s})))+
      select('Salary role (for Employee Salary)','employee_role',Object.entries(roleNames).map(([id,name])=>({id,name})))+
      field('Description','description','','text','required maxlength="500"')+field('Amount (INR)','amount','','text','required inputmode="decimal"')+
      select('Branch / Shared','branch',[...model.branches,{id:'shared',name:'Shared Overhead'}],model.range.branch==='all'?'shared':model.range.branch)+
      field('Shared split — Branch name:50;Other branch:50 (blank = pending allocation)','split')+
      field('Covered from','period_start',model.range.start,'date','required')+field('Covered to','period_end',model.range.end,'date','required')+
      field('Payment date (optional)','payment_date','','date',`max="${today}"`)+field('Bill / reference','bill_reference'),data=>{
        const start=data.get('period_start'),end=data.get('period_end');if(start>end)throw Error('Covered from must be before covered to.');
        write('expense',{category:data.get('category'),employee_role:data.get('category')==='Employee Salary'?data.get('employee_role'):null,description:data.get('description'),amount_paise:money(data.get('amount')),period_start:start,period_end:end,payment_date:data.get('payment_date')||null,bill_reference:data.get('bill_reference')||null,idempotency_key:key,allocations:allocations(data.get('branch'),data.get('split'))});
      });
  }
  function showAllocation(expense){openDialog('Allocate Expense',`<p>${esc(expense.description)} · ${inr(expense.amount_paise)}</p>`+field('Branch percentages — Branch name:50;Other branch:50','split',expense.allocations.map(a=>branchName(a.branch_id)+':'+a.bps/100).join(';'),'text','required'),data=>write('allocate',{id:expense.id,old_allocations:expense.allocations,allocations:allocations('shared',data.get('split'))}));}
  function showPiece(piece=null,preset=null){
    const active=model.employees.filter(e=>e.active&&e.role==='ironing_staff');
    if(!active.length){notice('No active ironing employee exists. Add or activate the employee before recording wages.',true);return;}
    const employeeOptions=piece?[{id:piece.employee_id,name:employeeName(piece.employee_id)}]:active;
    const branchOptions=piece?[{id:piece.branch_id,name:branchName(piece.branch_id)}]:model.branches;
    openDialog(piece?'Edit Piece-Rate Entry':'Add Piece-Rate Entry',select('Employee','employee_id',employeeOptions,piece?.employee_id??preset?.id)+
      select('Work branch','branch_id',branchOptions,piece?.branch_id??preset?.branch_id??(model.range.branch==='all'?model.branches[0]?.id:model.range.branch))+
      field('Work date','work_date',piece?.work_date??model.range.end,'date',`required max="${today}" ${piece?'readonly':''}`)+
      field('Garment','garment',piece?.garment??'All Garments','text',piece?'readonly':'')+
      field('Whole pieces','pieces',piece?.pieces??'','number','required min="0" max="1000000" step="1"')+
      field('Rate per piece (INR, snapshotted)','rate',piece?(piece.rate_paise/100).toFixed(2):'','text',`required inputmode="decimal" ${piece?'readonly':''}`)+
      '<label><input type="checkbox" name="confirm_zero"> Confirm zero-piece work day (distinct from missing entry)</label><p class="text-body-sm text-light-on-surface-variant">A changed non-zero entry returns to Pending Approval. Payouts are recorded separately.</p>',data=>{
        const pieces=Number(data.get('pieces'));if(!Number.isInteger(pieces)||pieces<0)throw Error('Whole pieces are required.');
        write('piece',{...(piece?{id:piece.id,version:piece.version}:{}),employee_id:data.get('employee_id'),branch_id:data.get('branch_id'),work_date:data.get('work_date'),garment:data.get('garment'),pieces,rate_paise:money(data.get('rate')),confirm_zero:data.has('confirm_zero')});
      });
  }
  function showPayout(piece){openDialog('Record Wage Payout',`<p>${esc(employeeName(piece.employee_id))} · Accrued ${inr(piece.pieces*piece.rate_paise)} · Already paid ${inr(piece.paid_paise)}</p>`+field('Amount paid (INR)','amount','','text','required')+field('Payment date','payment_date',today,'date',`required max="${today}"`)+field('Unique payout reference','reference','','text','required'),data=>write('payout',{piece_id:piece.id,amount_paise:money(data.get('amount')),payment_date:data.get('payment_date'),reference:data.get('reference')}));}
  function showCoverage(){
    const month=model.range.end.slice(0,7)+'-01';
    openDialog('Confirm Expense Coverage',`<p class="text-body-sm">Confirm that all bills, shared allocations and work or zero-piece records for this scope and month have been reviewed. Missing records are never assumed to be zero.</p>`+
      field('Calendar month','month',month,'date','required')+select('Coverage scope','scope',[...model.branches,{id:'shared',name:'Shared Overhead'}],model.range.branch==='all'?model.branches[0]?.id:model.range.branch)+
      '<label><input type="checkbox" name="zero_confirmed"> I explicitly confirm zero expense for this scope if no costs are recorded.</label>'+field('Reviewer attestation / reason','note','','text','required minlength="5"'),data=>write('coverage',{month:data.get('month'),scope:data.get('scope'),zero_confirmed:data.has('zero_confirmed'),note:data.get('note')}));
  }
  function showClose(){
    const month=model.range.end.slice(0,7)+'-01',closed=model.periods.some(p=>p.month===month&&p.closed);
    openDialog(closed?'Reopen Period':'Close Period',`<p class="text-body-sm">${closed?'Reopening preserves the previous snapshot and requires coverage to be reviewed again.':'Closing requires a completed calendar month and confirmed coverage for every active branch and shared overhead.'}</p>`+field('Month start','month',month,'date','required')+field('Reason','note','','text','required minlength="5"'),data=>write(closed?'reopen':'close',{month:data.get('month'),note:data.get('note')}));
  }
  function table(headers,rows){return `<table class="w-full text-left border-collapse"><thead class="bg-light-surface-container-low border-b border-light-outline-variant"><tr>${headers.map(h=>`<th class="px-4 py-3 font-label text-label-sm uppercase text-light-on-surface-variant">${esc(h)}</th>`).join('')}</tr></thead><tbody class="divide-y divide-light-outline-variant tabular-nums">${rows.length?rows.map(row=>`<tr class="hover:bg-light-surface-container-low">${row.map(c=>`<td class="px-4 py-3 font-body text-body-md">${esc(c)}</td>`).join('')}</tr>`).join(''):`<tr><td class="px-4 py-6" colspan="${headers.length}">No records match these filters.</td></tr>`}</tbody></table>`;}
  function renderDrill(){
    if(!$('drill-tbody'))return;
    let headers,rows;
    if(drill==='orders'){headers=['Order ID','Handover Date','Branch','Billed After Discount','GST Itemization','Net Billed','Status'];rows=model.salesOrders.map(o=>[o.order_number,shortDate(o.fulfilled_date),o.branch_name,inr(o.billed_paise),'Unavailable',inr(o.billed_paise),'Fulfilled']);}
    else if(drill==='collections'){headers=['Payment ID','Txn Date','Order / Batch Ref','Branch','Method','Net Collected','Note'];rows=model.payments.map(p=>[p.id,shortDate(p.date),p.order_id??p.batch_id,branchName(p.branch_id),p.method,inr(p.amount_paise),'Non-voided transaction']);}
    else {headers=['Order ID','Completed Date','Branch','Net Billed','Paid to Cutoff (Allocated)','Outstanding','Status'];rows=model.orders.filter(o=>o.balance_paise>0).map(o=>[o.order_number,shortDate(o.fulfilled_date),o.branch_name,inr(o.billed_paise),inr(o.paid_paise),inr(o.balance_paise),o.payment_status]);}
    const count=rows.length;drillPage=Math.min(drillPage,Math.max(0,Math.ceil(count/50)-1));
    $('drill-thead').parentElement.innerHTML=table(headers,rows.slice(drillPage*50,(drillPage+1)*50)).replace(/^<table[^>]*>|<\/table>$/g,'');
    document.querySelectorAll('.drill-tab').forEach(button=>{button.setAttribute('aria-selected',String(button.dataset.drill===drill));button.className='drill-tab pb-3 border-b-2 font-label text-label-lg whitespace-nowrap '+(button.dataset.drill===drill?'border-light-primary text-light-primary':'border-transparent text-light-on-surface-variant');});
    // Restore ids so subsequent drill-down switches target the same table.
    const section=document.querySelector('[aria-label="Sales, Collections, and Unpaid Order Drill-Down"]');section.querySelector('thead').id='drill-thead';section.querySelector('tbody').id='drill-tbody';
    let pages=$('drill-pagination');if(!pages){pages=document.createElement('div');pages.id='drill-pagination';pages.className='px-4 py-3 flex items-center justify-between gap-gutter-sm border-t border-light-outline-variant text-body-sm';section.append(pages);}
    pages.innerHTML=`<span>${count?drillPage*50+1:0}–${Math.min((drillPage+1)*50,count)} of ${count} records</span><span><button id="drill-prev" class="px-3 py-1 text-light-primary" ${drillPage===0?'disabled':''}>Previous</button><button id="drill-next" class="px-3 py-1 text-light-primary" ${(drillPage+1)*50>=count?'disabled':''}>Next</button></span>`;
  }
  function setOptions(selectElement,options,value){if(!selectElement)return;selectElement.innerHTML=options.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');selectElement.value=value;}
  function renderFilters(){
    document.querySelectorAll('select[aria-label="Filter by branch"]').forEach(el=>{
      if(el.id==='exp-filter-branch')setOptions(el,[{id:'all',name:'All Branches + Shared'},...model.branches,{id:'shared',name:'Pending Shared Allocation'}],el.value&&model.branches.some(b=>b.id===el.value)?el.value:'all');
      else if(el.id==='pr-filter-branch')setOptions(el,[{id:'all',name:'All Branches'},...model.branches],model.range.branch);
      else setOptions(el,[{id:'all',name:'All Branches'},...model.branches],model.range.branch);
    });
    document.querySelectorAll('select[aria-label="Filter by period"]').forEach(el=>setOptions(el,[{id:'daily',name:'Daily ('+shortDate(model.range.end)+')'},{id:'monthly',name:'Monthly / MTD'},{id:'custom',name:'Custom Range'}],model.range.start===model.range.end?'daily':model.range.start===model.range.end.slice(0,7)+'-01'?'monthly':'custom'));
    if($('pr-filter-status'))setOptions($('pr-filter-status'),[{id:'all',name:'All Statuses'},{id:'approved',name:'Approved'},{id:'pending',name:'Pending Approval'},{id:'confirmed_zero',name:'Confirmed Zero-Piece'},{id:'missing',name:'Missing Entry'}],['all','approved','pending','confirmed_zero','missing'].includes($('pr-filter-status').value)?$('pr-filter-status').value:'all');
    text('range-from',model.range.start);if($('range-from'))$('range-from').value=model.range.start;if($('range-to'))$('range-to').value=model.range.end;
  }
  function filterRange(period,branch){if(period==='custom'){$('range-from')?.focus();return;}let start=model?.range.start??today.slice(0,7)+'-01',end=model?.range.end??today;if(period==='daily')start=end;if(period==='monthly')start=end.slice(0,7)+'-01';send('filters',{range:{start,end,branch:branch??model?.range.branch??'all'}});}
  function renderOverview(){
    if(!$('kpi-net-sales'))return;const s=model.summary;
    text('kpi-net-sales',inr(s.sales));text('kpi-net-collections',inr(s.collections));text('kpi-outstanding',inr(s.outstanding));text('kpi-expenses',inr(s.expense)+(s.coverage==='Complete'?'':' (Partial)'));text('kpi-pl',inr(s.profit));text('kpi-margin',s.margin===null?'—':s.margin.toFixed(1)+'%');
    text('kpi-exp-badge',s.coverage==='Complete'?'Complete':'Provisional');text('kpi-pl-badge',s.coverage==='Complete'?'Coverage Confirmed':'Pending Coverage');text('coverage-pill','Expense Coverage: '+s.coverage);
    text('coverage-detail',model.coverage.filter(c=>c.month===model.range.end.slice(0,7)+'-01'&&c.complete).length+' scope(s) confirmed · '+model.productivity.pending+' pending wage entries');
    text('cutoff-label',shortDate(model.range.end)+', 23:59 IST');
    text('kpi-pl-note','Left blank until branch and shared expense coverage is confirmed.');
    const salesCard=$('kpi-net-sales').parentElement.querySelector('p:last-child');salesCard.textContent='Fulfilled final totals after discounts · GST not itemized';
    const collectionsCard=$('kpi-net-collections').parentElement.querySelector('p:last-child');collectionsCard.textContent='Non-voided payments by corrected India business date';
    const closed=model.periods.some(p=>p.month===model.range.end.slice(0,7)+'-01'&&p.closed);if($('btn-period-lock'))$('btn-period-lock').querySelector('span').textContent=closed?'Reopen Period':'Close Period';
    renderDrill();
  }
  function chart(profit=false){
    const rows=model.daily,w=560,h=220,left=52,right=536,top=20,bottom=178;
    const values=profit?rows.flatMap(d=>d.profit===null?[]:[d.profit]):rows.flatMap(d=>[d.sales,d.collections]);
    const min=Math.min(0,...values),max=Math.max(10000,...values),span=max-min||1,y=v=>bottom-(v-min)/span*(bottom-top),x=i=>left+(i+.5)*(right-left)/Math.max(rows.length,1);
    let svg=`<svg viewBox="0 0 ${w} ${h}" class="w-full h-56" role="img" aria-label="${profit?'Live Profit / Loss trend; pending periods are gaps':'Live sales versus collections'}">`;
    for(let i=0;i<4;i++){const v=min+span*i/3;svg+=`<line x1="${left}" y1="${y(v)}" x2="${right}" y2="${y(v)}" stroke="#E0E3E5" stroke-dasharray="4 4"/><text x="46" y="${y(v)+4}" text-anchor="end" fill="#3F484C" font-size="10">${esc(inr(Math.round(v)))}</text>`;}
    svg+=`<line x1="${left}" y1="${y(0)}" x2="${right}" y2="${y(0)}" stroke="#6F787D"/>`;
    if(profit){rows.forEach((d,i)=>{if(d.profit===null){if(rows.length<18)svg+=`<text x="${x(i)}" y="${bottom-8}" text-anchor="middle" font-size="9" fill="#B45309">Pending</text>`;return;}const zero=y(0),py=y(d.profit);svg+=`<rect x="${x(i)-(right-left)/rows.length*.3}" y="${Math.min(zero,py)}" width="${(right-left)/rows.length*.6}" height="${Math.max(1,Math.abs(zero-py))}" fill="${d.profit>=0?'#15803D':'#BA1A1A'}"><title>${esc(shortDate(d.date)+' · '+inr(d.profit))}</title></rect>`;});}
    else for(const [key,color] of [['sales','#00566C'],['collections','#15803D']]){svg+=`<polyline fill="none" stroke="${color}" stroke-width="2.5" ${key==='collections'?'stroke-dasharray="6 3"':''} points="${rows.map((d,i)=>x(i)+','+y(d[key])).join(' ')}"/>`;rows.forEach((d,i)=>{svg+=`<circle cx="${x(i)}" cy="${y(d[key])}" r="3" fill="${color}"><title>${esc(shortDate(d.date)+' '+key+': '+inr(d[key]))}</title></circle>`;});}
    rows.forEach((d,i)=>{if(i===0||i===rows.length-1||i===Math.floor(rows.length/2))svg+=`<text x="${x(i)}" y="202" text-anchor="middle" fill="#3F484C" font-size="11">${esc(d.date.slice(5))}</text>`;});
    if(profit&&!values.length)svg+='<text x="280" y="98" text-anchor="middle" fill="#B45309" font-size="13">P&amp;L pending expense coverage</text>';
    return svg+'</svg>';
  }
  function article(title){return [...document.querySelectorAll('h2')].find(h=>h.textContent.trim()===title)?.closest('article');}
  function metricTiles(values){return '<div class="grid grid-cols-2 gap-gutter-md">'+values.map(([title,value])=>`<div class="p-3 rounded bg-light-surface-container-low"><p class="font-label text-label-sm text-light-on-surface-variant">${esc(title)}</p><p class="font-headline text-headline-md tabular-nums mt-1">${esc(value)}</p></div>`).join('')+'</div>';}
  function renderStatistics(){
    if(!$('charts-panel'))return;
    const graphs=$('charts-panel').querySelectorAll('svg');graphs[0].outerHTML=chart();graphs[1].outerHTML=chart(true);
    $('stats-table-panel').querySelector('table').outerHTML=table(['Date IST','Net Sales','Collections','Expenses','Operating P&L','Coverage'],model.daily.map(d=>[shortDate(d.date),inr(d.sales),inr(d.collections),inr(d.expense),inr(d.profit),d.coverage]));
    const breakdown=article('Expense Breakdown');breakdown.querySelector('header').nextElementSibling.innerHTML=model.breakdown.map(b=>`<div class="flex flex-col gap-1"><div class="flex justify-between text-body-md"><span>${esc(b.category)}</span><span class="tabular-nums">${inr(b.amount)}</span></div><div class="w-full h-2.5 rounded-full bg-light-surface-container-low"><div class="h-full bg-light-primary rounded-full" style="width:${Math.max(0,b.amount/Math.max(1,model.summary.expense)*100)}%"></div></div></div>`).join('');
    const branch=article('Branch Comparison');branch.querySelector('table').outerHTML=table(['Branch','Coverage','Net Sales','Expenses','P&L'],model.branchRows.map(b=>[b.name,b.coverage,inr(b.sales),inr(b.expense),inr(b.profit)]));
    const p=model.productivity;article('Ironing Productivity').querySelector('header').nextElementSibling.outerHTML=metricTiles([['Approved Pieces',p.pieces.toLocaleString('en-IN')],['Approved Wages',inr(p.wages)],['Weighted Avg / Pc',p.pieces?inr(Math.round(p.wages/p.pieces)):'—'],['Pending Entries',p.pending]]);
    const pay=article('Payment Statistics');pay.querySelector('header p').textContent='Balance cutoff: '+shortDate(model.range.end)+', 23:59 IST';pay.querySelector('header > span').textContent=model.orders.length+' completed orders';pay.querySelector('header').nextElementSibling.outerHTML=metricTiles([['Paid Orders',model.statuses.paid],['Partially Paid',model.statuses.partial],['Unpaid Orders',model.statuses.unpaid],['Outstanding',inr(model.summary.outstanding)]]);
    const subtitle=document.querySelector('h1').parentElement.parentElement.querySelector('p');
    const mtd=model.range.start===model.range.end.slice(0,7)+'-01';subtitle.textContent=mtd?`${shortDate(model.range.start)}–${shortDate(model.range.end)} vs ${shortDate(comparison.start)}–${shortDate(comparison.end)} (same elapsed days): Sales ${inr(model.summary.sales)} vs ${inr(previous.sales)}; Collections ${inr(model.summary.collections)} vs ${inr(previous.collections)}`:'Custom range: '+shortDate(model.range.start)+'–'+shortDate(model.range.end)+'. MTD comparison is available for a month-to-date range.';
  }
  function renderExpenses(){
    if(!$('expense-tbody'))return;const category=$('exp-filter-cat').value,branch=$('exp-filter-branch').value;
    const rows=model.expenses.filter(e=>(category==='all'||e.category===category)&&(branch==='all'||(branch==='shared'?!e.allocations.length:e.allocations.some(a=>a.branch_id===branch))));
    $('expense-tbody').innerHTML=rows.length?rows.map(e=>`<tr class="hover:bg-light-surface-container-low" data-row-action="allocate" data-id="${esc(e.id)}"><td class="px-4 py-3 font-label text-label-lg">${esc(e.category)}</td><td class="px-4 py-3 text-body-md">${esc(e.description)}${e.employee_role?' · '+esc(roleNames[e.employee_role]??e.employee_role):''}</td><td class="px-4 py-3 text-body-sm">${e.allocations.length?e.allocations.map(a=>esc(branchName(a.branch_id))+' '+a.bps/100+'%').join(' / '):'Shared — Pending Split'}</td><td class="px-4 py-3 text-body-sm">${esc(shortDate(e.period_start)+'–'+shortDate(e.period_end))}</td><td class="px-4 py-3 font-mono text-mono-sm">${esc(e.bill_reference??'—')}</td><td class="px-4 py-3 text-right">${inr(e.amount_paise)}</td><td class="px-4 py-3"><button data-allocate="${esc(e.id)}" class="text-light-primary">${pill(e.allocations.length?'Allocated':'Pending Allocation',!!e.allocations.length)}</button></td></tr>`).join(''):'<tr><td class="px-4 py-6" colspan="7">No expense records. Add an expense or explicitly confirm zero expense after review.</td></tr>';
  }
  function renderPieces(){
    if(!$('pr-tbody'))return;const branch=$('pr-filter-branch').value,statusFilter=$('pr-filter-status').value;
    if(statusFilter==='missing'){
      $('pr-tbody').innerHTML=model.missing.length?model.missing.map(e=>`<tr><td class="px-4 py-3"></td><td class="px-4 py-3">${esc(e.name)}</td><td class="px-4 py-3">${esc(shortDate(model.range.end))}</td><td class="px-4 py-3">${esc(branchName(e.branch_id??'Unassigned'))}</td><td class="px-4 py-3" colspan="5">Review needed · ${pill('Missing work / zero entry')} <button class="text-light-primary" data-review-employee="${esc(e.id)}">Add work or confirmed zero entry</button></td></tr>`).join(''):'<tr><td class="px-4 py-6" colspan="9">No missing entries for the selected day.</td></tr>';return;
    }
    const labels={approved:'Approved',pending:'Pending Approval',confirmed_zero:'Confirmed Zero-Piece'};
    const rows=model.pieces.filter(p=>(branch==='all'||p.branch_id===branch)&&(statusFilter==='all'||p.status===statusFilter));
    $('pr-tbody').innerHTML=rows.length?rows.map(p=>`<tr class="hover:bg-light-surface-container-low"><td class="px-4 py-3"><input type="checkbox" data-piece-select="${esc(p.id)}" aria-label="Select ${esc(employeeName(p.employee_id))}"></td><td class="px-4 py-3 font-label text-label-lg"><button data-edit="${esc(p.id)}" class="text-light-primary">${esc(employeeName(p.employee_id))}</button></td><td class="px-4 py-3">${esc(shortDate(p.work_date))}</td><td class="px-4 py-3">${esc(branchName(p.branch_id))}</td><td class="px-4 py-3 text-body-sm">${esc(p.garment)}</td><td class="px-4 py-3 text-right"><button data-edit="${esc(p.id)}" class="text-light-primary">${p.pieces}</button></td><td class="px-4 py-3 text-right">${inr(p.rate_paise)}</td><td class="px-4 py-3 text-right">${inr(p.pieces*p.rate_paise)}</td><td class="px-4 py-3">${pill(labels[p.status]??p.status,p.status!=='pending')}<p class="text-body-sm">Paid ${inr(p.paid_paise)} · ${p.status==='pending'?'Awaiting approval':'Accrued on work date'}</p><button data-payout="${esc(p.id)}" class="text-light-primary text-body-sm" ${p.status==='pending'?'disabled':''}>Record Payout</button></td></tr>`).join(''):'<tr><td class="px-4 py-6" colspan="9">No piece-rate entries. Missing records are not zero-piece confirmations.</td></tr>';
    text('sum-pieces',model.productivity.pieces.toLocaleString('en-IN'));text('sum-wages',inr(model.productivity.wages));
    const checklist=document.querySelector('[aria-label="Daily reviewer checklist"]');checklist.querySelector('p:first-child').textContent='Daily Reviewer Checklist ('+shortDate(model.range.end)+')';checklist.querySelector('p:nth-child(2)').textContent=model.missing.length+' active ironing employee(s) need work/zero review for the selected day; scheduling is not available. '+model.productivity.pending+' pending approval(s). '+model.missing.map(e=>e.name).join(', ');
  }
  function render(){
    if(!model)return;
    document.querySelectorAll('[data-owner-name]').forEach(el=>el.textContent=model.identity??'Owner');
    const initials=document.querySelector('aside div.w-8.h-8');if(initials)initials.textContent=(model.identity??'Owner').split(/\s+/).slice(0,2).map(n=>n[0]).join('');
    renderFilters();renderOverview();renderStatistics();renderExpenses();renderPieces();
    if(!$('accounting-note')){const note=document.createElement('p');note.id='accounting-note';note.className='text-body-sm text-light-on-surface-variant';document.querySelector('main').append(note);}text('accounting-note',model.accounting_note);
    delete document.body.dataset.loading;status.style.display='none';
  }
  function renderImport(rows){
    pendingImport=rows;const valid=rows.filter(r=>r.valid&&!r.error).length;
    $('import-preview-area').innerHTML=table(['Row','Category','Branch','Amount INR','Validation'],rows.map(r=>[r.row,r.category,r.branch,r.amount,r.error??'Valid']));
    $('btn-import-commit').textContent='Import '+valid+' Valid Row'+(valid===1?'':'s');$('btn-import-commit').disabled=!valid;
  }
  // The original reference controls stay in place; only their data and handlers change.
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');if(link){const href=link.getAttribute('href');if(href.startsWith('/')){event.preventDefault();send('navigate',{path:href});}return;}
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.dataset.drill){drill=button.dataset.drill;drillPage=0;renderDrill();return;}
    if(button.dataset.edit){showPiece(model.pieces.find(p=>p.id===button.dataset.edit));return;}
    if(button.dataset.reviewEmployee){showPiece(null,model.employees.find(e=>e.id===button.dataset.reviewEmployee));return;}
    if(button.dataset.payout){showPayout(model.pieces.find(p=>p.id===button.dataset.payout));return;}
    if(button.dataset.allocate){showAllocation(model.expenses.find(e=>e.id===button.dataset.allocate));return;}
    const id=button.id;
    if(id==='finance-retry')send('reload');
    if(id==='drill-prev'){drillPage--;renderDrill();}
    if(id==='drill-next'){drillPage++;renderDrill();}
    if(id==='btn-add-expense')showExpense();
    if(id==='btn-add-piece')showPiece();
    if(id==='btn-coverage')showCoverage();
    if(id==='btn-period-lock')showClose();
    if(id==='btn-export-xlsx')send('export');
    if(id==='btn-template')send('template');
    if(id==='btn-import-open'){$('import-modal').classList.remove('hidden');$('btn-import-commit').disabled=!pendingImport.some(r=>r.valid&&!r.error);}
    if(id==='btn-import-close'||id==='btn-import-cancel')$('import-modal').classList.add('hidden');
    if(id==='btn-import-commit'){button.disabled=true;send('write',{action:'import',data:{}});}
    if(id==='btn-approve-selected'){
      const ids=[...document.querySelectorAll('[data-piece-select]:checked')].map(el=>el.dataset.pieceSelect);
      const entries=model.pieces.filter(p=>ids.includes(p.id)).map(p=>({id:p.id,version:p.version}));
      if(!entries.length){notice('Select one or more wage entries to approve.',true);return;}write('approve',{entries});
    }
    if(id==='range-apply')send('filters',{range:{start:$('range-from').value,end:$('range-to').value,branch:model?.range.branch??'all'}});
    if(id==='view-charts'||id==='view-table'){
      $('charts-panel').classList.toggle('hidden',id==='view-table');$('stats-table-panel').classList.toggle('hidden',id==='view-charts');
      for(const key of ['view-charts','view-table']){$(key).setAttribute('aria-selected',String(key===id));$(key).classList.toggle('bg-light-surface-container-lowest',key===id);}
    }
  });
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.id==='exp-filter-cat'||el.id==='exp-filter-branch'){renderExpenses();return;}
    if(el.id==='pr-filter-status'){renderPieces();return;}
    if(el.matches('select[aria-label="Filter by branch"]'))filterRange(null,el.value);
    if(el.matches('select[aria-label="Filter by period"]'))filterRange(el.value);
    if(el.getAttribute('aria-label')==='Select all')document.querySelectorAll('[data-piece-select]').forEach(box=>box.checked=el.checked);
    if(el.id==='expense-file'&&el.files[0]){const file=el.files[0];if(file.size>5*1024*1024){notice('Choose an Excel file smaller than 5 MB.',true);return;}file.arrayBuffer().then(buffer=>send('import-preview',{buffer}));}
  });
  window.addEventListener('message',event=>{
    if(event.source!==parent)return;const message=event.data;
    if(message?.type==='mic-finance:data'){model={...message.model,identity:message.identity};comparison=message.comparison;previous=message.previous;try{render();}catch(error){document.body.dataset.loading='true';notice('Unable to render the finance data: '+error.message,true);}}
    if(message?.type==='mic-finance:loading'){document.body.dataset.loading='true';notice('Loading live staging finance records…');}
    if(message?.type==='mic-finance:error'){notice(message.message,true);const retry=document.createElement('button');retry.id='finance-retry';retry.textContent='Retry';retry.className='ml-3 underline';status.append(retry);document.body.dataset.loading='true';}
    if(message?.type==='mic-finance:action-error'){notice(message.message,true);text('dialog-error',message.message);dialog.querySelector('button[type="submit"]')?.removeAttribute('disabled');if($('btn-import-commit'))$('btn-import-commit').disabled=false;}
    if(message?.type==='mic-finance:success'){if(dialog.open)closeDialog();if($('import-modal'))$('import-modal').classList.add('hidden');notice(message.message);setTimeout(()=>{if(!document.body.dataset.loading)status.style.display='none';},5000);}
    if(message?.type==='mic-finance:import-preview')renderImport(message.rows);
  });
})();
