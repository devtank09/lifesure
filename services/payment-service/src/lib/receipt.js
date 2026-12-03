import PDFDocument from 'pdfkit';

const inr = (n) => `INR ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PURPOSE = { NEW_POLICY: 'New policy premium', RENEWAL: 'Policy renewal', PREMIUM: 'Premium instalment' };

/** Builds a one-page PDF receipt for a successful payment. Resolves to a Buffer. */
export function buildReceiptPdf(payment) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(22).fillColor('#0b6e75').text('LifeSure', { continued: true }).fillColor('#333').text('  Payment receipt');
    doc.moveDown(0.3).fontSize(9).fillColor('#777').text('Learning project - mock payment, no real money was charged.');
    doc.moveDown(1.5).fillColor('#000').fontSize(11);

    const rows = [
      ['Receipt number', payment.paymentNumber],
      ['Date', (payment.completedAt || new Date()).toISOString().slice(0, 10)],
      ['Received from', payment.userName || payment.userEmail || payment.userId],
      ['Purpose', PURPOSE[payment.purpose] || payment.purpose],
      ['Description', payment.description || '-'],
      ['Payment method', describeMethod(payment)],
      ['Transaction id', payment.gatewayTxnId || '-'],
      ['Amount', inr(payment.amount)],
    ];
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.font('Helvetica-Bold').text(label, 50, y, { width: 160 });
      doc.font('Helvetica').text(String(value), 220, y, { width: 320 });
      doc.moveDown(0.6);
    }
    doc.moveDown(2).fontSize(9).fillColor('#777').text('This is a computer-generated receipt and needs no signature.', 50);
    doc.end();
  });
}

function describeMethod(p) {
  const d = p.methodDetails || {};
  if (p.method === 'CARD') return `Card ending ${d.cardLast4}`;
  if (p.method === 'UPI') return `UPI (${d.upiId})`;
  if (p.method === 'NETBANKING') return `Net banking (${d.bankCode})`;
  return '-';
}
