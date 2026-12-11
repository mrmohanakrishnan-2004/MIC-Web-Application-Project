import { describeReview, reviewTime, type PaymentReviewEvent } from '../shopkeeper/payment/paymentReview';
import { downloadXlsx } from '../../utils/xlsxExport';
export type PaymentReviewRow={history:PaymentReviewEvent[];id:string;order_id:string|null;order_number:string;customer_name:string;branch_name:string;payment_method:string;verified_at:string|null;amount:number;verifier_name:string|null;actual_payment_date:string|null;delivery_date:string|null};

export type ReviewExportRow = Omit<PaymentReviewRow,'payment_method'|'amount'> & {
  payment_method: string | null; amount: number | null; payment_id?: string | null;
};
export function exportPaymentReviews(filename: string, rows: ReviewExportRow[]) {
     downloadXlsx(filename,[
       {header:'Order ID',value:r=>r.order_number},{header:'Customer',value:r=>r.customer_name},
       {header:'Branch',value:r=>r.branch_name},{header:'Amount',value:r=>r.amount},{header:'Payment type',value:r=>r.payment_method},
       {header:'Paid date',value:r=>r.actual_payment_date},{header:'Delivery date',value:r=>r.delivery_date},
       {header:'Status',value:r=>r.payment_id===null?'No linked payment':r.verified_at?'Verified':'Awaiting verification'},
       {header:'Last changed by',value:r=>r.history.find(event=>Object.keys(event.fields).length)?.actor},
       {header:'Last changed at',value:r=>{const change=r.history.find(event=>Object.keys(event.fields).length);return change && reviewTime(change.recorded_at);}},
       {header:'Payment history',value:r=>r.history.map(event=>[reviewTime(event.recorded_at),event.actor,event.order_number,describeReview(event)].join(' · ')).join('\n')},
       {header:'Verified by',value:r=>r.verifier_name},{header:'Verified at',value:r=>r.verified_at}
     ],rows);
}
