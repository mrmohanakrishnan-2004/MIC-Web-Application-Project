import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {readFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
const base=process.env.FINANCE_TEST_URL??'http://127.0.0.1:5189';
const origin=process.env.FINANCE_SUPABASE_ORIGIN??'https://owner-reports-test.supabase.co';
const storageKey='sb-'+new URL(origin).hostname.split('.')[0]+'-auth-token';
const state=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
let server=null;
if(!process.env.FINANCE_TEST_URL){
 server=spawn(process.execPath,[fileURLToPath(new URL('../../node_modules/vite/bin/vite.js',import.meta.url)),'--host','127.0.0.1','--port','5189','--strictPort'],{cwd:fileURLToPath(new URL('../..',import.meta.url)),env:{...process.env,VITE_SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:'test-publishable-key'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 let logs='';server.stdout.on('data',chunk=>logs+=chunk);server.stderr.on('data',chunk=>logs+=chunk);
 let ready=false;for(let attempt=0;attempt<150;attempt++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 if(!ready){server.kill();throw Error('Finance test server failed: '+logs);}
}
const browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1100}});const page=await context.newPage();const errors=[];const writes=[];
page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')console.log('BROWSER ERROR:',message.text());});
const employee={id:'10000000-0000-4000-8000-000000000001',auth_user_id:'20000000-0000-4000-8000-000000000001',role:'owner',is_active:true,employee_name:'Test Owner',branch_id:null,email:'test@example.com'};
await context.addInitScript(({storageKey,employee})=>{if(window.top!==window)return;localStorage.setItem(storageKey,JSON.stringify({access_token:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIyMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDEifQ.test',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:employee.auth_user_id,aud:'authenticated',role:'authenticated',email:'test@example.com',app_metadata:{},user_metadata:{}}}));},{storageKey,employee});
await page.route(origin+'/**',async route=>{
 const path=new URL(route.request().url()).pathname;let data=[];
 if(path.endsWith('/employees'))data=employee;
 if(path.endsWith('/user'))data={id:employee.auth_user_id};
 if(path.endsWith('/owner_finance_comparison'))data={start:'2019-12-01',end:'2019-12-31',sales:0,collections:0};
 if(path.endsWith('/owner_finance_read')){
  const {p_start:start,p_end:end}=route.request().postDataJSON();data=structuredClone(state);
  data.orders=data.orders.filter(o=>o.order_date<=end);data.payments=data.payments.filter(p=>p.date>=start&&p.date<=end);data.expenses=data.expenses.filter(e=>e.period_start<=end&&e.period_end>=start);data.pieces=data.pieces.filter(p=>p.work_date>=start&&p.work_date<=end);
 }
 if(path.endsWith('/owner_finance_write')){
  const {p_action:action,p_data:payload}=route.request().postDataJSON();writes.push({action,payload});data={saved:true};
  if(action==='expense')state.expenses.push({id:'new-expense',...payload});
  if(action==='import')for(const row of payload.rows)state.expenses.push({id:'import-'+row.idempotency_key,...row});
  if(action==='piece') {const current=state.pieces.find(p=>p.id===payload.id);Object.assign(current,{...payload,status:'pending',version:current.version+1});}
  if(action==='approve')for(const entry of payload.entries){const current=state.pieces.find(p=>p.id===entry.id);current.status='approved';current.version++;}
 }
 await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});
try {
 await page.goto(base+'/reports/pnl?from=2020-01-01&to=2020-01-31&branch=all');
 let frame=page.frameLocator('iframe');await frame.locator('#kpi-net-sales').filter({hasText:'₹200.00'}).waitFor();
 await frame.getByRole('tab',{name:'Collections & Refunds',exact:true}).click();await frame.getByText('Non-voided transaction',{exact:true}).first().waitFor();
 await frame.getByRole('tab',{name:'Unpaid Orders (Cutoff)',exact:true}).click();assert.match(await frame.locator('#drill-tbody').innerText(),/ORDER-A/);
 const exported=page.waitForEvent('download');await frame.getByRole('button',{name:'Export .xlsx',exact:true}).click();const exportFile=await exported;assert.match(exportFile.suggestedFilename(),/MIC-Finance.*\.xlsx/);const exportedBook=new ExcelJS.Workbook();await exportedBook.xlsx.readFile(await exportFile.path());assert.equal(exportedBook.worksheets.length,8);assert.equal(typeof exportedBook.getWorksheet('Summary').getCell('D2').value,'number');assert.equal(exportedBook.getWorksheet('Summary').getCell('H2').value,null);
 mkdirSync(new URL('../../test-results/owner-finance',import.meta.url),{recursive:true});await page.screenshot({path:new URL('../../test-results/owner-finance/finance-overview.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await frame.getByRole('tab',{name:'Statistics',exact:true}).click();await page.waitForURL('**/reports/statistics?*');frame=page.frameLocator('iframe');await frame.locator('#finance-status').waitFor({state:'hidden'});await frame.getByRole('tab',{name:'Table',exact:true}).click();await frame.getByText('Daily Exact Values Table',{exact:true}).waitFor();await frame.getByRole('tab',{name:'Charts',exact:true}).click();assert.equal(await frame.locator('#charts-panel svg').count(),2);
 await page.screenshot({path:new URL('../../test-results/owner-finance/finance-statistics.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await frame.getByRole('tab',{name:'Expense Register',exact:true}).click();await page.waitForURL('**/reports/expenses?*');frame=page.frameLocator('iframe');await frame.getByText('Cross-month shared bill',{exact:false}).waitFor();
 const template=page.waitForEvent('download');await frame.getByRole('button',{name:'Download Template',exact:true}).click();assert.equal((await template).suggestedFilename(),'MIC-Expense-Import-Template.xlsx');
 await frame.getByRole('button',{name:'+ Add Expense',exact:true}).click();await frame.getByLabel('Category',{exact:true}).selectOption('Other Expenses');await frame.getByLabel('Description',{exact:true}).fill('UI tested water bill');await frame.getByLabel('Amount (INR)',{exact:true}).fill('10.25');await frame.getByLabel('Branch / Shared',{exact:true}).selectOption(state.branches[0].id);await frame.getByRole('button',{name:'Save',exact:true}).click();await frame.getByText('UI tested water bill',{exact:true}).waitFor();assert.equal(writes.find(w=>w.action==='expense').payload.amount_paise,1025);
 const importBook=new ExcelJS.Workbook(),importSheet=importBook.addWorksheet('Expenses');importSheet.addRow(['category','role_or_description','amount_inr','branch_or_shared','shared_split_rule','period_start_ist','period_end_ist','payment_date_ist','bill_reference_no','idempotency_key']);const importRow=['Other Expenses','Imported water bill',20.25,'Branch A','','2020-01-01','2020-01-31','','UI-IMPORT','ui-import-key'];importSheet.addRow(importRow);importSheet.addRow(importRow);importSheet.addRow(['Other Expenses','Bad amount',-1,'Branch A','','2020-01-01','2020-01-31','','UI-BAD','ui-bad']);
 const importBytes=await importBook.xlsx.writeBuffer();await frame.getByRole('button',{name:'Import Excel',exact:true}).click();await frame.getByLabel('Expense Excel file',{exact:true}).setInputFiles({name:'expenses.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(importBytes)});await frame.getByRole('button',{name:'Import 1 Valid Row',exact:true}).waitFor();await frame.getByRole('button',{name:'Import 1 Valid Row',exact:true}).click();await frame.getByText('Imported water bill',{exact:true}).waitFor();assert.equal(writes.find(w=>w.action==='import').payload.rows.length,1);
 await frame.getByRole('tab',{name:'Piece-Rate Register',exact:true}).click();await page.waitForURL('**/reports/piece-rate?*');frame=page.frameLocator('iframe');await frame.getByRole('button',{name:'Ironing A',exact:true}).waitFor();
 await frame.getByRole('button',{name:'Ironing A',exact:true}).click();await frame.getByLabel('Whole pieces',{exact:true}).fill('180');await frame.getByRole('button',{name:'Save',exact:true}).click();await frame.locator('#pr-tbody').getByText('Pending Approval',{exact:true}).waitFor();assert.equal(writes.find(w=>w.action==='piece').payload.pieces,180);
 await frame.getByLabel('Select Ironing A',{exact:true}).check();await frame.getByRole('button',{name:'Approve Selected',exact:true}).click();await frame.locator('#pr-tbody').getByText('Approved',{exact:true}).waitFor();assert(writes.some(w=>w.action==='approve'));
 await page.screenshot({path:new URL('../../test-results/owner-finance/finance-pieces.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:new URL('../../test-results/owner-finance/finance-mobile.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});
 assert.deepEqual(errors,[]);console.log('PASS finance UI: reference shell, four tabs, drilldowns, chart/table, 8-sheet XLSX numeric/blank cells, template, expense posting, validated Excel import excluding duplicates/invalid rows, wage edit/approval, mobile layout');
} catch(error) {console.log('Page errors:',errors);console.log((await page.frameLocator('iframe').locator('body').innerText()).slice(-5000));await page.screenshot({path:new URL('../../test-results/owner-finance/finance-failure.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});throw error;} finally {await browser.close();server?.kill();}
