import PDFDocument from 'pdfkit';
import { iso } from '../rules/dates.js';

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
// Built-in PDF fonts have no ₹ glyph, so amounts use "Rs."
const money = (n) => `Rs. ${inr.format(Number(n))}`;
const TYPE_LABEL = {
  HEALTH: 'Health Insurance',
  PERSONAL_ACCIDENT: 'Personal Accident Insurance',
  TERM_LIFE: 'Term Life Insurance',
  MOTOR: 'Motor Insurance',
};

/** Renders the policy schedule as a PDF Buffer. */
export function renderPolicyPdf(policy, application) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(22).fillColor('#0b6e75').text('LifeSure', { continued: true }).fillColor('#555').fontSize(12).text('   Policy schedule');
    doc.moveDown(0.5).fontSize(9).fillColor('#888').text('Learning project. This is not a real insurance policy.');
    doc.moveDown();

    const row = (label, value) => {
      doc.fontSize(10).fillColor('#555').text(label, { continued: true, width: 500 }).fillColor('#000').text(`  ${value ?? '-'}`);
    };
    doc.fontSize(14).fillColor('#000').text(`${policy.productName} (${TYPE_LABEL[policy.insuranceType]})`);
    doc.moveDown(0.5);
    row('Policy number:', policy.policyNumber);
    row('Policyholder:', policy.userName);
    row('Email:', policy.userEmail);
    row('Period:', `${iso(policy.startDate)} to ${iso(policy.endDate)}`);
    row(policy.insuranceType === 'MOTOR' ? 'Insured declared value:' : 'Sum insured:', money(policy.sumInsured));
    row('Premium:', `${money(policy.premiumAmount)} (${policy.paymentFrequency.toLowerCase().replace('_', '-')})`);
    if (policy.nextDueDate) row('Next premium due:', iso(policy.nextDueDate));
    doc.moveDown();

    const riders = policy.riders || [];
    doc.fontSize(12).text('Riders / add-ons');
    if (!riders.length) doc.fontSize(10).text('None');
    for (const r of riders) doc.fontSize(10).text(`- ${r.name}: ${money(r.premium)}`);
    doc.moveDown();

    const insured = application?.insuredDetails || {};
    doc.fontSize(12).text('Insured');
    if (policy.insuranceType === 'HEALTH') {
      for (const m of insured.members || []) doc.fontSize(10).text(`- ${m.fullName} (${m.relationship}), born ${m.dateOfBirth}`);
    } else if (policy.insuranceType === 'MOTOR') {
      const q = policy.quoteInput || {};
      doc.fontSize(10).text(`${q.make} ${q.model}, registration ${insured.registrationNumber}`);
      doc.text(`Chassis ${insured.chassisNumber}, engine ${insured.engineNumber}`);
    } else {
      doc.fontSize(10).text(`${insured.fullName}, born ${insured.dateOfBirth}`);
    }
    doc.moveDown();

    const nominees = policy.nominees || [];
    if (nominees.length) {
      doc.fontSize(12).text('Nominees');
      for (const n of nominees) doc.fontSize(10).text(`- ${n.fullName} (${n.relationship}): ${Number(n.sharePercent)}%`);
    }
    doc.moveDown(2).fontSize(8).fillColor('#888').text(`Issued ${new Date(policy.issuedAt).toISOString()}`);
    doc.end();
  });
}
