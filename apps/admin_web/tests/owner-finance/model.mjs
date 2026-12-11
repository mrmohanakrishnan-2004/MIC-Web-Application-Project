import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {allocatePaise,spreadPaise,buildFinanceModel,parsePaise,addDay} from '../../src/pages/owner/financeModel.ts';
assert.equal(parsePaise('10.25'),1025);assert.throws(()=>parsePaise('1.005'));assert.throws(()=>parsePaise('-1'));
for(let amount=0;amount<300;amount++) {
 const shares=allocatePaise(amount,[{id:'B',weight:3333},{id:'A',weight:3333},{id:'C',weight:3334}]);
 assert.equal([...shares.values()].reduce((s,n)=>s+n,0),amount);
 assert.deepEqual([...shares].sort(),[...allocatePaise(amount,[{id:'C',weight:3334},{id:'A',weight:3333},{id:'B',weight:3333}])].sort());
 let spread=0;for(let day=0;day<31;day++)spread+=spreadPaise(amount,'2019-12-15','2020-01-14',addDay('2019-12-15',day));assert.equal(spread,amount);
}
const data=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url),'utf8'));
const range={start:'2020-01-01',end:'2020-01-31',branch:'all'};
const all=buildFinanceModel(data,range),a=buildFinanceModel(data,{...range,branch:data.branches[0].id}),b=buildFinanceModel(data,{...range,branch:data.branches[1].id});
assert.equal(all.summary.sales,20000);assert.equal(all.summary.collections,10000);assert.equal(all.summary.outstanding,10000);assert.equal(a.summary.outstanding+b.summary.outstanding,10000);
assert.equal(a.summary.expense+b.summary.expense,all.summary.expense);assert.equal(all.summary.profit,null);assert.equal(all.productivity.wages,45000);assert.equal(all.pieces[0].paid_paise,10000);
const approved=structuredClone(data);for(const scope of [...data.branches.map(b=>b.id),'shared'])approved.coverage.push({month:'2020-01-01',scope,complete:true,zero_confirmed:true});
assert.equal(buildFinanceModel(approved,range).summary.profit,null);
for(let day=1;day<=31;day++)if(day!==5)approved.pieces.push({...approved.pieces[0],id:'zero-'+day,work_date:'2020-01-'+String(day).padStart(2,'0'),pieces:0,status:'confirmed_zero',paid_paise:0});
const complete=buildFinanceModel(approved,range);assert.equal(complete.summary.profit,complete.summary.sales-complete.summary.expense);
approved.pieces[0].pieces=120;const before=buildFinanceModel(approved,range);const branchBBefore=buildFinanceModel(approved,{...range,branch:data.branches[1].id});
approved.pieces[0].pieces=150;const after=buildFinanceModel(approved,range);assert.equal(before.summary.profit-after.summary.profit,9000);assert.equal(buildFinanceModel(approved,{...range,branch:data.branches[1].id}).summary.profit,branchBBefore.summary.profit);
approved.pieces[0].status='pending';assert.equal(buildFinanceModel(approved,range).summary.profit,null);
approved.pieces[0].status='approved';approved.expenses[0].allocations=[];assert.equal(buildFinanceModel(approved,range).summary.profit,null);
console.log('PASS finance model: exact paise parsing/allocation/daily spread, shared costs counted once, direct and batch receipt balances, 120→150 reduces P&L by ₹90, Branch B unchanged, payouts not double-counted, missing coverage/unapproved wages remain pending');
