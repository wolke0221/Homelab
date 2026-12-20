import PDFDocument from 'pdfkit';
import { createWriteStream } from 'node:fs';
import { resolve } from 'node:path';

const MEDIA_DIR = resolve(process.cwd(), 'media');

/**
 * Strip emojis and any characters that Helvetica can't render.
 * Keeps only ASCII + Latin-1 Supplement (U+0000–U+00FF).
 */
function stripEmojis(text) {
  return text
    .replace(/[^\u0000-\u00FF]/g, '')
    .replace(/^[\s,;:]+/, '')       // leading whitespace/punctuation after stripped emoji
    .replace(/\s{2,}/g, ' ');       // collapse multiple spaces
}

/**
 * Generate a PDF from text content.
 * Returns the file path.
 */
export function generatePDF(title, text, filename) {
  const filePath = resolve(MEDIA_DIR, filename);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = createWriteStream(filePath);

    doc.pipe(stream);

    // Title
    doc.fontSize(20).font('Helvetica-Bold').text(stripEmojis(title), { align: 'center' });
    doc.moveDown(0.3);

    // Date
    const d = new Date();
    const days = ['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
    const months = ['Januar','Februar','Maerz','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
    const date = `${days[d.getDay()]}, ${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`;
    doc.fontSize(9).font('Helvetica').fillColor('#888').text(date, { align: 'center' });
    doc.moveDown(0.5);

    // Thin separator after header
    drawLine(doc);
    doc.moveDown(0.8);
    doc.fillColor('#000');

    // Content — parse markdown
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const clean = stripEmojis(line);

      // --- separator → thin line
      if (clean.trim() === '---' || clean.trim() === '***') {
        doc.moveDown(0.3);
        drawLine(doc);
        doc.moveDown(0.5);
        continue;
      }

      // ## Heading (section titles)
      if (clean.startsWith('## ')) {
        doc.moveDown(0.6);
        doc.fontSize(13).font('Helvetica-Bold').fillColor('#1a1a1a').text(clean.slice(3).trim());
        doc.moveDown(0.3);
        continue;
      }

      // # Heading
      if (clean.startsWith('# ')) {
        doc.moveDown(0.5);
        doc.fontSize(16).font('Helvetica-Bold').fillColor('#000').text(clean.slice(2).trim());
        doc.moveDown(0.3);
        continue;
      }

      // ### Heading
      if (clean.startsWith('### ')) {
        doc.moveDown(0.3);
        doc.fontSize(11).font('Helvetica-Bold').fillColor('#333').text(clean.slice(4).trim());
        doc.moveDown(0.2);
        continue;
      }

      // Bullet points
      if (clean.startsWith('- ') || clean.startsWith('* ')) {
        const bulletText = cleanInlineMarkdown(clean.slice(2));
        doc.fontSize(9).font('Helvetica').fillColor('#333').text(`  \u2022  ${bulletText}`, { indent: 8, lineGap: 2 });
        continue;
      }

      // Bold-only line
      if (clean.startsWith('**') && clean.endsWith('**')) {
        doc.moveDown(0.2);
        doc.fontSize(10).font('Helvetica-Bold').fillColor('#000').text(clean.replace(/\*\*/g, ''));
        doc.moveDown(0.1);
        continue;
      }

      // Empty line
      if (clean.trim() === '') {
        doc.moveDown(0.3);
        continue;
      }

      // Normal text
      const bodyText = cleanInlineMarkdown(clean);
      doc.fontSize(10).font('Helvetica').fillColor('#222').text(bodyText, { lineGap: 3 });
    }

    // Footer
    doc.moveDown(2);
    drawLine(doc);
    doc.moveDown(0.3);
    doc.fontSize(7).fillColor('#aaa').text('Generiert von Jarvis v3', { align: 'center' });

    doc.end();

    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

function cleanInlineMarkdown(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1');
}

function drawLine(doc) {
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc.strokeColor('#ddd').lineWidth(0.5).moveTo(x, doc.y).lineTo(x + width, doc.y).stroke();
}
